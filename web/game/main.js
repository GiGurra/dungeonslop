// Glue: the socket, the camera, the mouse and keys, the frame loop.
import { Store } from './state.js';
import { TOOLS, commandFor } from './tools.js';
import { Render2D } from './render2d.js';
import { mountHud } from './hud.js';
import { mountAudio } from './audio.js';

const store = new Store();
const canvas = document.getElementById('view');
const view = new Render2D(canvas);
const cam = { x: 20.5, y: 12, scale: 28 };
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

function toTile(ev) {
  const r = canvas.getBoundingClientRect();
  const fx = cam.x + (ev.clientX - r.left - r.width / 2) / cam.scale;
  const fy = cam.y + (ev.clientY - r.top - r.height / 2) / cam.scale;
  return { f: { x: fx, y: fy }, t: { x: Math.floor(fx), y: Math.floor(fy) } };
}

// toScreen is toTile's inverse: a point in tiles (float) to viewport px.
function toScreen(fx, fy) {
  const r = canvas.getBoundingClientRect();
  return { x: r.left + r.width / 2 + (fx - cam.x) * cam.scale, y: r.top + r.height / 2 + (fy - cam.y) * cam.scale };
}

function heroNear(f) {
  let best = 0, bestD = 0.5;
  for (const h of store.cur?.heroes || []) {
    if (h.state === 'dead' || h.state === 'gone' || h.state === 'town' || h.state === 'carried') continue;
    const p = store.pos('heroes', h.id, now);
    const d = Math.hypot(p.x - f.x, p.y - f.y);
    if (d < bestD) { best = h.id; bestD = d; }
  }
  return best;
}

let panFrom = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (ev) => {
  const { t } = toTile(ev);
  if (ev.button === 2 || ev.button === 1) { panFrom = { x: ev.clientX, y: ev.clientY, cx: cam.x, cy: cam.y }; return; }
  const tool = TOOLS.find((x) => x.id === ui.tool);
  if (tool.drag) ui.drag = { a: t, b: t };
  else fire(t, t);
});
window.addEventListener('mousemove', (ev) => {
  if (panFrom) {
    cam.x = panFrom.cx - (ev.clientX - panFrom.x) / cam.scale;
    cam.y = panFrom.cy - (ev.clientY - panFrom.y) / cam.scale;
    return;
  }
  const { f, t } = toTile(ev);
  ui.cursor = t;
  ui.cursorF = f;
  ui.hover = heroNear(f);
  if (ui.drag) ui.drag.b = t;
});
window.addEventListener('mouseup', () => {
  panFrom = null;
  if (ui.drag) { fire(ui.drag.a, ui.drag.b); ui.drag = null; }
});
canvas.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  cam.scale = Math.max(8, Math.min(96, cam.scale * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
}, { passive: false });
window.addEventListener('keydown', (ev) => {
  const t = TOOLS.find((x) => x.key === ev.key);
  if (t) ui.setTool(t.id);
  if (ev.key === ' ') ui.setSpeed(store.cur?.speed ? 0 : 1);
});

function fire(a, b) {
  const cmd = commandFor(ui.tool, a, b, store, () => ui.hover);
  if (cmd) send({ t: 'cmd', cmd });
}

function frame(t) {
  now = t;
  if (canvas.width !== Math.round(canvas.clientWidth * (window.devicePixelRatio || 1))) view.resize();
  view.draw(store, cam, now, ui);
  requestAnimationFrame(frame);
}

mountHud(document.getElementById('hud'), store, ui);
mountAudio({ store, ui });
connect();
if (new URLSearchParams(location.search).has('test')) { // the test API (window.__ds): cmd/sim, TESTING.md
  import('./testapi.js').then((m) => m.install({ store, ui, cam, view, toScreen, send, onMsg: (f) => msgHooks.add(f), now: () => now }));
}
requestAnimationFrame(frame);
