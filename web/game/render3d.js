// The keeper's view: WebGL2, an angled perspective look down on the tile grid. Rock is
// raised blocks, dug floor sits at the bottom, everything is shaded by procedural GLSL
// materials (assets/materials.js) under torch light. The scene itself is built as data
// by game/scene.js; this file owns the GL, the camera and picking.
import { prelude } from '../gen/glsl/index.js';
import { MAX_LIGHTS } from '../gen/glsl/torchlight.js';
import { TILE_GLSL } from '../assets/materials.js';
import { gridMesh, STRIDE } from '../engine/gridmesh.js';
import { unitCube, BOX_FLOATS } from '../engine/boxes.js';
import { program, attribs } from '../engine/glutil.js';
import * as C from '../engine/camera.js';
import { project } from '../engine/math.js';
import { rayGrid, rayCapsule } from '../engine/gridpick.js';
import { dragPlan, planMode, planMask, PLAN_COLORS } from './buildpreview.js';
import { cellsOf, meshKey, decor, dynamic, effectsOf, effects, isSlap, solid, WALL } from './scene.js';

const TILE_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aCell;
layout(location=3) in float aMat; layout(location=4) in vec3 aAttr; layout(location=5) in float aAo;
uniform mat4 uVP;
out vec3 vWorld; out vec3 vNrm; out float vAo; flat out vec2 vCell; flat out int vMat; flat out vec3 vAttr;
void main(){ vWorld = aPos; vNrm = aNrm; vAo = aAo; vCell = aCell; vMat = int(aMat + 0.5); vAttr = aAttr;
  gl_Position = uVP * vec4(aPos, 1.0); }`;

// Shared tail of both fragment shaders: light, glow, gloom, tone.
const FINISH = `
vec3 finish(vec3 col, vec3 world, vec3 n, float ao, float emit){
  vec3 lit = torchLight(col, world, n, ao);
  vec3 c = mix(lit, col * 1.3, clamp(emit, 0.0, 1.0));
  c = gloom(c, world);
  return vec3(1.0) - exp(-c * 1.9); // soft tone curve: lamps glow without clipping
}`;

const TILE_FS = `${prelude()}
in vec3 vWorld; in vec3 vNrm; in float vAo; flat in vec2 vCell; flat in int vMat; flat in vec3 vAttr;
uniform vec4 uSel; // tile rect x0, z0, x1, z1 (inclusive); x0 > x1: none
uniform vec3 uSelCol;
uniform float uPlan; // a room drag (buildpreview.js planMode): 0 none, 1 affordable, 2 too dear
uniform highp usampler2D uPlanMask; // per tile (buildpreview.js planMask): 255 takes it, 128 doesn't
out vec4 outCol;
float gEmit;
${TILE_GLSL}
${FINISH}
void main(){
  vec3 n = normalize(vNrm);
  gEmit = 0.0;
  vec3 col = tileShade(vMat, vWorld, n, vCell, vAttr);
  vec3 c = finish(col, vWorld, n, vAo, gEmit);
  if (vCell.x >= uSel.x && vCell.x <= uSel.z && vCell.y >= uSel.y && vCell.y <= uSel.w) {
    vec2 q = vWorld.xz;
    if (uPlan > 0.5) {
      // Tiles the drag takes: tinted (too dear: red and hatched, not just red).
      // Anything else under the drag: greyed out with an X on top.
      if (texelFetch(uPlanMask, ivec2(vCell), 0).r > 200u) {
        float hatch = uPlan > 1.5 ? step(0.5, fract((q.x + q.y) * 3.0)) : 0.0;
        c = mix(c, uSelCol, 0.3 + 0.35 * hatch);
      } else {
        c = mix(c, vec3(0.22), 0.55);
        vec2 f = fract(q);
        float x = min(abs(f.x - f.y), abs(f.x + f.y - 1.0));
        c = mix(c, vec3(0.7), (n.y > 0.5 ? 0.8 : 0.0) * (1.0 - smoothstep(0.03, 0.06, x)));
      }
    }
    float edge = 0.0;
    if (n.y > 0.5) {
      vec2 lo = uSel.xy, hi = uSel.zw + 1.0;
      float d = min(min(q.x - lo.x, hi.x - q.x), min(q.y - lo.y, hi.y - q.y));
      edge = 1.0 - smoothstep(0.03, 0.07, d);
    }
    c = mix(c + uSelCol * 0.12, uSelCol, edge * 0.85);
  }
  outCol = vec4(c, 1.0);
}`;

const BOX_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aM0; layout(location=3) in vec4 aM1; layout(location=4) in vec4 aM2; layout(location=5) in vec4 aM3;
layout(location=6) in vec4 aCol;
uniform mat4 uVP;
out vec3 vWorld; out vec3 vNrm; out vec4 vCol;
void main(){ mat4 m = mat4(aM0, aM1, aM2, aM3); vec4 w = m * vec4(aPos, 1.0);
  vWorld = w.xyz; vNrm = mat3(m) * aNrm; vCol = aCol; gl_Position = uVP * w; }`;

const BOX_FS = `${prelude()}
in vec3 vWorld; in vec3 vNrm; in vec4 vCol;
out vec4 outCol;
${FINISH}
void main(){
  vec3 n = normalize(vNrm);
  float ao = mix(0.6, 1.0, smoothstep(0.0, 0.5, vWorld.y));
  vec3 v = normalize(uEye - vWorld);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 c = finish(vCol.rgb, vWorld, n, ao, vCol.a) + rim * 0.12 * vCol.rgb;
  outCol = vec4(c, 1.0);
}`;

export class Render3D {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.cam = C.camera();
    this.focused = false;
    this.facings = new Map();
    this.fx = []; // running effects (scene.js effects)
    this.fxTick = -1;
    this.tileProg = program(gl, TILE_VS, TILE_FS);
    this.boxProg = program(gl, BOX_VS, BOX_FS);
    // The drag plan's per-tile mask (uploadPlan); an integer texture, so nearest only.
    this.planTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.planTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, 1, 1, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, new Uint8Array(1));
    this.planKey = '';
    // Tiles
    this.tileVao = gl.createVertexArray();
    this.tileBuf = gl.createBuffer();
    this.tileIdx = gl.createBuffer();
    gl.bindVertexArray(this.tileVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tileBuf);
    attribs(gl, [[0, 3], [1, 3], [2, 2], [3, 1], [4, 3], [5, 1]], STRIDE);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.tileIdx);
    this.tileCount = 0;
    // Boxes: a cube, instanced
    const cube = unitCube();
    this.boxVao = gl.createVertexArray();
    gl.bindVertexArray(this.boxVao);
    const cb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, cube.data, gl.STATIC_DRAW);
    attribs(gl, [[0, 3], [1, 3]], 6);
    const ci = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ci);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cube.idx, gl.STATIC_DRAW);
    this.cubeCount = cube.idx.length;
    this.instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    attribs(gl, [[2, 4], [3, 4], [4, 4], [5, 4], [6, 4]], BOX_FLOATS, 1);
    gl.bindVertexArray(null);
    this.key = null;
    this.decor = null;
    this.lightPos = new Float32Array(MAX_LIGHTS * 4);
    this.lightCol = new Float32Array(MAX_LIGHTS * 4);
  }

  // The camera object stays the same (others hold it: the test API); its fields change.
  // Any move counts as placed: the first snapshot's look at the heart won't undo it.
  setCam(c) { Object.assign(this.cam, c); this.focused = true; }

  // toScreen: a point in tiles (on the floor, or on a block's top) to CSS px relative
  // to the canvas: pick's inverse.
  toScreen(fx, fy, store) {
    const y = store && solid(store.tile(Math.floor(fx), Math.floor(fy))) ? WALL : 0;
    const m = C.matrices(this.cam, this.aspect);
    const q = project(m.vp, [fx, y, fy]);
    return { x: (q[0] + 1) / 2 * this.canvas.clientWidth, y: (1 - q[1]) / 2 * this.canvas.clientHeight };
  }

  resize() {
    const dpr = window.devicePixelRatio || 1, c = this.canvas;
    c.width = Math.round(c.clientWidth * dpr);
    c.height = Math.round(c.clientHeight * dpr);
  }

  get aspect() { return this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight); }
  ndc(px, py) { return C.ndc(px, py, this.canvas.clientWidth, this.canvas.clientHeight); }

  // Camera controls, in CSS pixels relative to the canvas.
  panStart(px, py) { this.panFrom = this.ndc(px, py); }
  panTo(px, py) {
    if (!this.panFrom) return;
    const to = this.ndc(px, py);
    this.setCam(C.dragPan(this.cam, this.aspect, this.panFrom, to));
    this.panFrom = to;
  }
  panEnd() { this.panFrom = null; }
  zoom(k, px, py) { this.setCam(C.zoomAt(this.cam, this.aspect, k, this.ndc(px, py))); }
  // edgePan: pan by [right, fwd] (-1..1 each, engine/camera.js edgeDir) for dt seconds.
  edgePan(d, dt) {
    if (d[0] || d[1]) this.setCam(C.move(this.cam, d[0] * this.cam.dist * 0.9 * dt, d[1] * this.cam.dist * 0.9 * dt));
  }
  // nudge: keyboard camera, keys a Set of held key names, dt seconds.
  nudge(keys, dt) {
    const sp = this.cam.dist * 0.9 * dt;
    const k = (...ns) => ns.some((n) => keys.has(n));
    let r = 0, f = 0;
    if (k('d', 'ArrowRight')) r += sp;
    if (k('a', 'ArrowLeft')) r -= sp;
    if (k('w', 'ArrowUp')) f += sp;
    if (k('s', 'ArrowDown')) f -= sp;
    if (r || f) this.setCam(C.move(this.cam, r, f));
    if (k('q')) this.setCam(C.rotate(this.cam, -1.6 * dt));
    if (k('e')) this.setCam(C.rotate(this.cam, 1.6 * dt));
  }

  // focus looks at the point (x, y) in tiles; footprint: the ground in view ([x, y] x4).
  focus(x, y) { this.setCam({ tx: x, tz: y }); }
  // reset: the default view over the Dungeon Heart (a middle click, Home).
  reset(store) {
    const s = store.cur;
    this.setCam({ ...C.camera(), ...(s ? { tx: s.heart.x + 0.5, tz: s.heart.y + 1 } : {}) });
  }
  footprint() { return C.footprint(this.cam, this.aspect); }

  // pick: what is under the CSS pixel: {t: tile {x, y}, f: ground point in tiles,
  // p: the world point hit, hero: id under the cursor (0: none)}, or null off the map.
  pick(px, py, store, now) {
    const s = store.cur;
    if (!s) return null;
    const m = C.matrices(this.cam, this.aspect);
    const r = C.ray(m, ...this.ndc(px, py));
    let hero = 0, minion = 0, best = Infinity;
    for (const h of s.heroes) {
      if (h.state === 'dead' || h.state === 'town' || h.state === 'carried' || h.state === 'gone') continue;
      const p = store.pos('heroes', h.id, now);
      const t = rayCapsule(r, [p.x, -0.15, p.y], 1.0, 0.3); // from below the feet: a click at the feet (y 0) picks too
      if (t != null && t < best) { best = t; hero = h.id; }
    }
    for (const g of s.minions) {
      if (g.state === 'carried') continue;
      const p = store.pos('minions', g.id, now);
      const t = rayCapsule(r, [p.x, -0.15, p.y], 0.7, 0.28);
      if (t != null && t < best) { best = t; minion = g.id; hero = 0; }
    }
    if (minion && hero) minion = 0;
    const hit = rayGrid(r, s.w, s.h, (x, z) => (solid(store.tile(x, z)) ? WALL : 0));
    if (!hit) return hero || minion ? { t: null, f: null, p: null, hero, minion } : null;
    return { t: { x: hit.x, y: hit.z }, f: { x: hit.p[0], y: hit.p[2] }, p: hit.p, hero, minion };
  }

  draw(store, now, ui) {
    const { gl, canvas } = this;
    const s = store.cur;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.02, 0.015, 0.015, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!s) return;
    if (!this.focused) { // start looking at the heart
      this.setCam({ tx: s.heart.x + 0.5, tz: s.heart.y + 1 });
    }
    this.setCam(C.clampTo(this.cam, s.w, s.h));
    const key = meshKey(store);
    if (key !== this.key) {
      const mesh = gridMesh(s.w, s.h, cellsOf(store));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tileBuf);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
      gl.bindVertexArray(this.tileVao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.tileIdx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this.tileCount = mesh.idx.length;
      this.key = key;
    }
    const goldKey = (s.gold || []).map((g) => g.join(':')).join(',');
    if (!this.decor || this.decorKey !== key + goldKey) {
      this.decor = decor(store);
      this.decorKey = key + goldKey;
    }
    if (s.tick !== this.fxTick) { // a new snapshot: start its events' effects
      if (this.fxTick >= 0) this.fx.push(...effectsOf(s, store.curAt, this.cam.yaw)); // from when it came in
      this.fxTick = s.tick;
    }
    const slaps = this.fx.filter(isSlap);
    const dyn = dynamic(store, now, { yaw: this.cam.yaw, cursor: ui.cursorP || null, hover: ui.hover, slapAt: ui.slapAt, slaps }, this.facings);
    this.fx = effects(this.fx, now, dyn.boxes, dyn.lights);
    const m = C.matrices(this.cam, this.aspect);
    this.setLights([...dyn.lights, ...this.decor.lights]);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    const common = (p) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(p.u('uVP'), false, m.vp);
      gl.uniform3fv(p.u('uEye'), m.eye);
      gl.uniform3f(p.u('uFocus'), this.cam.tx, 0, this.cam.tz);
      gl.uniform1f(p.u('uTime'), now / 1000);
      gl.uniform4fv(p.u('uLightPos'), this.lightPos);
      gl.uniform4fv(p.u('uLightCol'), this.lightCol);
      gl.uniform1i(p.u('uLightN'), this.lightN);
    };
    // Tiles
    const tp = this.tileProg;
    common(tp);
    const sel = ui.drag ? [ui.drag.a, ui.drag.b] : ui.cursor ? [ui.cursor, ui.cursor] : null;
    if (sel) {
      const [a, b] = sel;
      gl.uniform4f(tp.u('uSel'), Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y));
    } else gl.uniform4f(tp.u('uSel'), 1, 1, 0, 0);
    const plan = dragPlan(store, ui);
    const mode = planMode(plan);
    gl.uniform1f(tp.u('uPlan'), mode);
    if (mode) this.uploadPlan(plan, s.w, s.h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.planTex);
    gl.uniform1i(tp.u('uPlanMask'), 0);
    gl.uniform3fv(tp.u('uSelCol'), mode ? PLAN_COLORS[mode] : ui.tool === 'sell' ? [1, 0.4, 0.3] : [1, 0.85, 0.4]);
    gl.bindVertexArray(this.tileVao);
    gl.drawElements(gl.TRIANGLES, this.tileCount, gl.UNSIGNED_INT, 0);
    // Boxes
    const bp = this.boxProg;
    common(bp);
    gl.bindVertexArray(this.boxVao);
    for (const list of [this.decor.boxes, dyn.boxes]) {
      if (!list.n) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
      gl.bufferData(gl.ARRAY_BUFFER, list.data, gl.DYNAMIC_DRAW);
      gl.drawElementsInstanced(gl.TRIANGLES, this.cubeCount, gl.UNSIGNED_SHORT, 0, list.n);
    }
    gl.bindVertexArray(null);
  }

  // uploadPlan puts a drag plan's per-tile mask in planTex (only when it changed).
  uploadPlan(plan, w, h) {
    const gl = this.gl;
    const key = `${w}x${h}:` + plan.tiles.map((t) => (t.ok ? 1 : 0)).join('') + `@${plan.tiles[0]?.x},${plan.tiles[0]?.y},${plan.tiles.length}`;
    if (key === this.planKey) return;
    this.planKey = key;
    gl.bindTexture(gl.TEXTURE_2D, this.planTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, w, h, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, planMask(plan, w, h));
  }

  // setLights keeps the MAX_LIGHTS lights nearest the camera's focus (dynamic ones
  // first in the list win ties: the heart, the portal, the hand).
  setLights(all) {
    const fx = this.cam.tx, fz = this.cam.tz;
    const d = (l) => Math.hypot(l.p[0] - fx, l.p[2] - fz) - l.r;
    const ls = all.map((l, i) => ({ l, k: d(l) + i * 1e-6 })).sort((a, b) => a.k - b.k).slice(0, MAX_LIGHTS);
    ls.forEach(({ l }, i) => {
      this.lightPos.set([l.p[0], l.p[1], l.p[2], l.r], i * 4);
      this.lightCol.set([l.col[0], l.col[1], l.col[2], l.flicker], i * 4);
    });
    this.lightN = ls.length;
  }
}
