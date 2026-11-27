// A flat top-down debug view on canvas 2D: the first renderer, until the WebGL one.
// Everything is drawn from code (colours, a seeded per-tile speckle): no images.
import { dragPlan, planMode, PLAN_COLORS } from './buildpreview.js';

const rgb = ([r, g, b], a = 1) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;

const COLORS = {
  bedrock: '#0b0807', rock: '#4a3a30', floor: '#8a6e52', heart: '#8a6e52', portal: '#8a6e52',
  gold: '#6a5a28', artifact: '#4a3a50',
  pen: '#6a4a7a', spikes: '#7a5a50', treasure: '#9a8040', library: '#3a5a6a', golem: '#5a5a5a',
};

// hash gives a stable 0..1 per tile (and salt), so speckle doesn't shimmer.
function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class Render2D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 20.5, y: 12, scale: 28 };
  }

  // The view interface (as game/render3d.js): camera controls and picking, CSS px
  // relative to the canvas.
  panStart(px, py) { this.panFrom = { px, py, x: this.cam.x, y: this.cam.y }; }
  panTo(px, py) {
    const f = this.panFrom;
    if (!f) return;
    this.cam.x = f.x - (px - f.px) / this.cam.scale;
    this.cam.y = f.y - (py - f.py) / this.cam.scale;
  }
  panEnd() { this.panFrom = null; }
  zoom(k) { this.cam.scale = Math.max(8, Math.min(96, this.cam.scale / k)); }
  nudge(keys, dt) {
    const sp = (600 / this.cam.scale) * dt, k = (...ns) => ns.some((n) => keys.has(n));
    if (k('d', 'ArrowRight')) this.cam.x += sp;
    if (k('a', 'ArrowLeft')) this.cam.x -= sp;
    if (k('w', 'ArrowUp')) this.cam.y -= sp;
    if (k('s', 'ArrowDown')) this.cam.y += sp;
  }
  // pick: {t: tile, f: point in tiles, p: world point (x, 0, y), hero: id under it}.
  pick(px, py, store, now) {
    const { cam, canvas } = this;
    const fx = cam.x + (px - canvas.clientWidth / 2) / cam.scale;
    const fy = cam.y + (py - canvas.clientHeight / 2) / cam.scale;
    let hero = 0, bestD = 0.5;
    for (const h of store.cur?.heroes || []) {
      if (h.state === 'dead' || h.state === 'gone' || h.state === 'town' || h.state === 'carried') continue;
      const p = store.pos('heroes', h.id, now);
      const d = Math.hypot(p.x - fx, p.y - fy);
      if (d < bestD) { hero = h.id; bestD = d; }
    }
    let minion = 0;
    if (!hero) {
      for (const g of store.cur?.minions || []) {
        if (g.state === 'carried') continue;
        const p = store.pos('minions', g.id, now);
        const d = Math.hypot(p.x - fx, p.y - fy);
        if (d < bestD) { minion = g.id; bestD = d; }
      }
    }
    return { t: { x: Math.floor(fx), y: Math.floor(fy) }, f: { x: fx, y: fy }, p: [fx, 0, fy], hero, minion };
  }
  edgePan(d, dt) { const sp = (600 / this.cam.scale) * dt; this.cam.x += d[0] * sp; this.cam.y -= d[1] * sp; }
  focus(x, y) { this.cam.x = x; this.cam.y = y; }
  reset(store) {
    const s = store.cur;
    Object.assign(this.cam, { x: s ? s.heart.x + 0.5 : 20.5, y: s ? s.heart.y + 0.5 : 12, scale: 28 });
  }
  footprint() {
    const { cam, canvas } = this, hw = canvas.clientWidth / 2 / cam.scale, hh = canvas.clientHeight / 2 / cam.scale;
    return [[cam.x - hw, cam.y + hh], [cam.x + hw, cam.y + hh], [cam.x + hw, cam.y - hh], [cam.x - hw, cam.y - hh]];
  }
  // toScreen: a point in tiles to CSS px relative to the canvas (pick's inverse).
  toScreen(fx, fy) {
    const { cam, canvas } = this;
    return { x: canvas.clientWidth / 2 + (fx - cam.x) * cam.scale, y: canvas.clientHeight / 2 + (fy - cam.y) * cam.scale };
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const c = this.canvas;
    c.width = Math.round(c.clientWidth * dpr);
    c.height = Math.round(c.clientHeight * dpr);
    this.dpr = dpr;
  }

  // draw one frame. this.cam: {x, y, scale} (tile at screen centre, CSS px per tile).
  draw(store, now, ui) {
    const { ctx, canvas, cam } = this;
    const s = store.cur;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#120c0a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!s) return;
    const k = cam.scale * this.dpr;
    ctx.setTransform(k, 0, 0, k, canvas.width / 2 - cam.x * k, canvas.height / 2 - cam.y * k);
    ctx.lineWidth = 1 / k;

    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) this.tile(store.tile(x, y), x, y, now);
    }
    const digs = new Map(s.digs.map(([i, n]) => [i, n]));
    for (const [i] of digs) {
      ctx.fillStyle = 'rgba(255,220,120,0.5)';
      ctx.fillRect((i % s.w) + 0.3, Math.floor(i / s.w) + 0.3, 0.4, 0.4);
    }
    this.heart(s.heart, now);
    this.portal(s.portal, now);

    for (const m of s.minions) {
      if (m.state === 'carried') continue;
      const p = store.pos('minions', m.id, now);
      ctx.fillStyle = '#7ad04a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const h of s.heroes) {
      if (h.state === 'town' || h.state === 'carried' || h.state === 'gone') continue;
      const p = store.pos('heroes', h.id, now);
      this.hero(h, p, h.id === ui.hover);
    }
    const plan = dragPlan(store, ui);
    if (plan) this.plan(plan, k);
    if (ui.drag) {
      const { a, b } = ui.drag;
      ctx.strokeStyle = plan ? rgb(PLAN_COLORS[planMode(plan)]) : '#ffe080';
      ctx.lineWidth = 2 / k;
      ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x) + 1, Math.abs(a.y - b.y) + 1);
    } else if (ui.cursor) {
      ctx.strokeStyle = 'rgba(255,224,128,0.6)';
      ctx.strokeRect(ui.cursor.x, ui.cursor.y, 1, 1);
    }
    // The hand: a carried hero dangles at the cursor.
    if (s.hand && ui.cursorF) {
      const h = s.heroes.find((h) => h.id === s.hand) || s.minions.find((m) => m.id === s.hand);
      const wob = Math.sin(now / 120) * 0.08;
      if (h) this.hero(h, { x: ui.cursorF.x + wob, y: ui.cursorF.y - 0.3 }, true);
    }
  }

  // plan tints a room drag (buildpreview.js): floor that takes it blue, or red and
  // hatched when too dear; anything else greyed with an X.
  plan(plan, k) {
    const { ctx } = this;
    const mode = planMode(plan);
    ctx.save();
    for (const t of plan.tiles) {
      if (t.ok) {
        ctx.fillStyle = rgb(PLAN_COLORS[mode], 0.35);
        ctx.fillRect(t.x, t.y, 1, 1);
        if (mode === 2) {
          ctx.beginPath();
          ctx.rect(t.x, t.y, 1, 1);
          ctx.clip();
          ctx.strokeStyle = rgb(PLAN_COLORS[mode], 0.8);
          ctx.lineWidth = 0.08;
          for (let i = -1; i <= 1; i += 0.33) { ctx.beginPath(); ctx.moveTo(t.x + i, t.y + 1); ctx.lineTo(t.x + i + 1, t.y); ctx.stroke(); }
          ctx.restore();
          ctx.save();
        }
      } else {
        ctx.fillStyle = 'rgba(40,40,40,0.55)';
        ctx.fillRect(t.x, t.y, 1, 1);
        ctx.strokeStyle = 'rgba(200,200,200,0.7)';
        ctx.lineWidth = 2 / k;
        ctx.beginPath();
        ctx.moveTo(t.x + 0.25, t.y + 0.25); ctx.lineTo(t.x + 0.75, t.y + 0.75);
        ctx.moveTo(t.x + 0.75, t.y + 0.25); ctx.lineTo(t.x + 0.25, t.y + 0.75);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  tile(t, x, y, now) {
    if (!t) return;
    const { ctx } = this;
    const solid = t.kind === 'rock' || t.kind === 'bedrock';
    ctx.fillStyle = t.room !== 'none' ? COLORS[t.room] : COLORS[t.kind];
    ctx.fillRect(x, y, 1, 1);
    // speckle
    ctx.fillStyle = solid ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(x + hash(x, y, i) * 0.85, y + hash(x, y, i + 7) * 0.85, 0.12, 0.12);
    }
    if (!solid) {
      ctx.strokeStyle = 'rgba(0,0,0,0.15)';
      ctx.strokeRect(x, y, 1, 1);
    }
    if (t.mark) {
      ctx.fillStyle = `rgba(255,200,60,${0.25 + 0.1 * Math.sin(now / 200)})`;
      ctx.fillRect(x + 0.05, y + 0.05, 0.9, 0.9);
    }
    if (t.room === 'spikes') {
      ctx.fillStyle = '#d0d0d8';
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        const cx = x + 0.2 + i * 0.3, cy = y + 0.25 + j * 0.3;
        ctx.moveTo(cx - 0.07, cy + 0.07); ctx.lineTo(cx, cy - 0.1); ctx.lineTo(cx + 0.07, cy + 0.07);
        ctx.fill();
      }
    } else if (t.room === 'pen') {
      ctx.strokeStyle = '#2a1a30';
      ctx.lineWidth = 0.06;
      for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x + i * 0.25, y); ctx.lineTo(x + i * 0.25, y + 1); ctx.stroke(); }
      ctx.lineWidth = 0.01;
    } else if (t.room === 'treasure' && t.gold) {
      ctx.fillStyle = '#ffd84a';
      for (let i = 0; i < Math.min(t.gold, 9); i++) {
        ctx.beginPath();
        ctx.arc(x + 0.25 + (i % 3) * 0.25, y + 0.25 + Math.floor(i / 3) * 0.25, 0.09, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (t.level > 1) {
      ctx.fillStyle = '#fff';
      ctx.font = '0.35px monospace';
      ctx.fillText(String(t.level), x + 0.05, y + 0.35);
    }
  }

  heart(p, now) {
    const { ctx } = this;
    const beat = 0.32 + 0.05 * Math.max(0, Math.sin(now / 160)) ** 8;
    ctx.fillStyle = '#e0304a';
    ctx.beginPath();
    ctx.arc(p.x + 0.5, p.y + 0.5, beat, 0, Math.PI * 2);
    ctx.fill();
  }

  portal(p, now) {
    const { ctx } = this;
    ctx.strokeStyle = '#6ab0ff';
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.arc(p.x + 0.5, p.y + 0.5, 0.35 + 0.04 * Math.sin(now / 300), 0, Math.PI * 2);
    ctx.stroke();
  }

  hero(h, p, hover) {
    const { ctx } = this;
    const dead = h.state === 'dead';
    ctx.fillStyle = dead ? '#ddd8cc' : '#f0c070';
    ctx.beginPath();
    ctx.arc(p.x, p.y, dead ? 0.15 : 0.25, 0, Math.PI * 2);
    ctx.fill();
    if (hover) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 0.05;
      ctx.stroke();
    }
    if (dead) return;
    ctx.fillStyle = '#300';
    ctx.fillRect(p.x - 0.3, p.y - 0.42, 0.6, 0.08);
    ctx.fillStyle = '#8bd36a';
    ctx.fillRect(p.x - 0.3, p.y - 0.42, 0.6 * Math.max(0, h.hp / h.maxHp), 0.08);
  }
}
