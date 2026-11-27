// Glue: the socket, the camera, the mouse and keys, the frame loop.
import { Store } from './state.js';
import { TOOLS, commandFor } from './tools.js';
import { Render2D } from './render2d.js';
import { Render3D } from './render3d.js';
import { mountHud } from './hud.js';
import { createTip } from './herotip.js';
import { Minimap } from './minimap.js';
import { edgeDir } from '../engine/camera.js';
import { mountAudio } from './audio.js';

const store = new Store();
const canvas = document.getElementById('view');
// The 3D view, or the flat 2D one on ?view=2d (or when WebGL2 is missing).
function makeView() {
  if (new URLSearchParams(location.search).get('view') !== '2d') {
    try { return new Render3D(canvas); } catch (e) { console.warn('3D view unavailable, using 2D:', e); }
  }
  return new Render2D(canvas);
}
const view = makeView();
const cam = view.cam;
let now = 0; // frame clock (ms), from requestAnimationFrame

let ws = null;
const msgHooks = new Set(); // extra listeners on server messages (testapi.js)
const send = (m) => ws?.readyState === 1 && ws.send(JSON.stringify(m));

const ui = {
  tool: 'dig',
  drag: null, // {a, b} tiles while dragging
  cursor: null, // tile under the mouse
  cursorF: null, // the mouse in tiles (float)
  hover: 0, // hero id under the mouse
  listeners: new Set(),
  setTool(t) { ui.tool = t; ui.changed(); },
  setSpeed(n) { send({ t: 'speed', speed: n }); },
  send(m) { send(m); },
  changed() { for (const f of ui.listeners) f(); },
};

function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}${location.pathname.replace(/[^/]*$/, '')}ws`);
  ws.onopen = () => { store.cur = store.prev = null; }; // a new connection is a new dungeon
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === 'snap') store.apply(m, now);
    for (const f of msgHooks) f(m);
  };
  ws.onclose = () => { ws = null; requestAnimationFrame(reconnectSoon); };
}
let waitFrames = 0;
function reconnectSoon() {
  if (++waitFrames < 120) { requestAnimationFrame(reconnectSoon); return; } // ~2 s of frames
  waitFrames = 0;
  connect();
}

// local: the mouse event in CSS px relative to the canvas.
function local(ev) {
  const r = canvas.getBoundingClientRect();
  return [ev.clientX - r.left, ev.clientY - r.top];
}

// toScreen: a point in tiles (float) to viewport px.
function toScreen(fx, fy) {
  const r = canvas.getBoundingClientRect();
  const p = view.toScreen(fx, fy, store);
  return { x: r.left + p.x, y: r.top + p.y };
}

let panning = false, lastMouse = null;
let overView = false; // the pointer is on the game view itself (not the HUD, not outside): edge pan
document.addEventListener('mouseover', (ev) => { overView = ev.target === canvas; });
document.addEventListener('mouseout', (ev) => { if (!ev.relatedTarget) overView = false; });
function hover(ev) {
  lastMouse = local(ev);
  const k = view.pick(...lastMouse, store, now);
  ui.cursor = k?.t || null;
  ui.cursorF = k?.f || null;
  ui.cursorP = k?.p || null;
  ui.hover = k?.hero || 0;
  return k;
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (ev) => {
  if (ev.button === 2 || ev.button === 1) { panning = true; view.panStart(...local(ev)); return; }
  const t = hover(ev)?.t;
  if (!t) return;
  const tool = TOOLS.find((x) => x.id === ui.tool);
  if (tool.drag) ui.drag = { a: t, b: t };
  else fire(t, t);
});
window.addEventListener('mousemove', (ev) => {
  if (panning) { view.panTo(...local(ev)); return; }
  const t = hover(ev)?.t;
  if (ui.drag && t) ui.drag.b = t;
});
window.addEventListener('mouseup', () => {
  if (panning) { panning = false; view.panEnd(); }
  if (ui.drag) { fire(ui.drag.a, ui.drag.b); ui.drag = null; }
});
canvas.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  view.zoom(ev.deltaY < 0 ? 1 / 1.15 : 1.15, ...local(ev));
}, { passive: false });
const keys = new Set(); // held keys, for the camera (WASD/arrows, Q/E)
window.addEventListener('keydown', (ev) => {
  const t = TOOLS.find((x) => x.key === ev.key);
  if (t) ui.setTool(t.id);
  if (ev.key === ' ') { ev.preventDefault(); ui.setSpeed(store.cur?.speed ? 0 : 1); } // not also a click on a focused HUD button
  keys.add(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key);
});
window.addEventListener('keyup', (ev) => keys.delete(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key));
window.addEventListener('blur', () => keys.clear());

function fire(a, b) {
  const cmd = commandFor(ui.tool, a, b, store, () => ui.hover);
  if (cmd) send({ t: 'cmd', cmd });
}

function frame(t) {
  const dt = Math.min(0.1, (t - now) / 1000);
  now = t;
  if (canvas.width !== Math.round(canvas.clientWidth * (window.devicePixelRatio || 1))) view.resize();
  if (keys.size) view.nudge(keys, dt);
  if (lastMouse && overView && !panning && document.hasFocus()) view.edgePan(edgeDir(...lastMouse, canvas.clientWidth, canvas.clientHeight), dt);
  // The world moves under a still mouse (and the camera with the keys): re-pick.
  if (lastMouse && !panning) {
    const k = view.pick(...lastMouse, store, now);
    ui.cursor = k?.t || null; ui.cursorF = k?.f || null; ui.cursorP = k?.p || null; ui.hover = k?.hero || 0;
    if (ui.drag && k?.t) ui.drag.b = k.t;
  }
  if (ui.hover !== shownHover) { shownHover = ui.hover; ui.changed(); } // the hero list marks them
  const r = canvas.getBoundingClientRect();
  tip(ui.hover && !panning ? store.hero(ui.hover) : null, store, r.left + (lastMouse?.[0] || 0), r.top + (lastMouse?.[1] || 0));
  if (!window.__dsNoDraw) view.draw(store, now, ui); // cmd/sim pages draw only when asked (__ds.draw)
  minimap.draw(store, now, view.footprint());
  requestAnimationFrame(frame);
}

mountHud(document.getElementById('hud'), store, ui);
const tip = createTip(document.body);
const minimap = new Minimap(document.body, (x, y) => view.focus(x, y));
let shownHover = 0;
mountAudio({ store, ui });
connect();
if (new URLSearchParams(location.search).has('test')) { // the test API (window.__ds): cmd/sim, TESTING.md
  import('./testapi.js').then((m) => m.install({ store, ui, cam, view, toScreen, send, onMsg: (f) => msgHooks.add(f), now: () => now }));
}
requestAnimationFrame(frame);
