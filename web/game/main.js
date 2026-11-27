// Glue: the socket, the camera, the mouse and keys, the frame loop.
import { Store } from './state.js';
import { TOOLS, commandFor, rightCommand, treasureAt } from './tools.js';
import { menuKey } from './buildcards.js';
import { Render2D } from './render2d.js';
import { Render3D } from './render3d.js';
import { mountHud } from './hud.js';
import { createTip } from './herotip.js';
import { createCostTag } from './costtag.js';
import { dragPlan } from './buildpreview.js';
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
const params = new URLSearchParams(location.search);
// dungeonQuery names this browser's dungeon, so a reload or reconnect (or a deploy)
// comes back to it: a random id kept in localStorage. Test pages (?test=1, cmd/sim)
// play a fresh dungeon each time. ?new=1 starts over.
function dungeonQuery() {
  if (params.has('test')) return '';
  try {
    let id = params.has('new') ? null : localStorage.getItem('ds-dungeon');
    if (!id) {
      id = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('ds-dungeon', id);
      if (params.has('new')) { params.delete('new'); history.replaceState(null, '', '?' + params); }
    }
    return `?d=${id}`;
  } catch {
    return ''; // no storage: a fresh dungeon per connection, as before
  }
}
const msgHooks = new Set(); // extra listeners on server messages (testapi.js)
const send = (m) => ws?.readyState === 1 && ws.send(JSON.stringify(m));

const ui = {
  tool: 'hand',
  drag: null, // {a, b, unit} tiles while dragging (unit: the hero or gremlin pressed on)
  cursor: null, // tile under the mouse
  cursorF: null, // the mouse in tiles (float)
  hover: 0, // hero or gremlin id under the mouse
  slapAt: -Infinity, // frame time of the last slap (the hand's swing)
  listeners: new Set(),
  actHooks: new Set(), // (action id) for what real input did (testapi.js: the registry)
  setTool(t) { ui.tool = t; ui.changed(); },
  setSpeed(n) { send({ t: 'speed', speed: n }); },
  send(m) { send(m); },
  changed() { for (const f of ui.listeners) f(); },
};

function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}${location.pathname.replace(/[^/]*$/, '')}ws${dungeonQuery()}`);
  ws.onopen = () => { store.cur = store.prev = null; }; // the server resends the whole dungeon
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === 'snap' && staleBuild(m.build)) return;
    if (m.t === 'snap') store.apply(m, now);
    for (const f of msgHooks) f(m);
  };
  ws.onclose = (ev) => {
    ws = null;
    if (ev.code === 4001) { // the dungeon was opened in another tab: that one plays it now
      document.body.dataset.away = 'This dungeon is open in another tab. Reload to play it here.';
      return;
    }
    requestAnimationFrame(reconnectSoon);
  };
}
// staleBuild: the server serves another client build than this page's (a deploy
// landed): reload once to get it. A dev server (build "dev") never reloads.
const pageBuild = document.querySelector('meta[name="ds-build"]')?.content;
function staleBuild(build) {
  if (!build || !pageBuild || build === pageBuild || build === 'dev') return false;
  location.reload();
  return true;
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
  ui.hover = k?.hero || k?.minion || 0;
  return k;
}
// act reports what a real (trusted) input did, for the action registry (actions.js).
const act = (ev, id) => { if (ev.isTrusted) for (const f of ui.actHooks) f(id); };

// Mouse (Dungeon Keeper style): left: the tool (the Hand picks up and marks rock),
// right click: drop / slap, middle: drag pans, a click resets the camera.
// No browser menu anywhere on the page.
document.addEventListener('contextmenu', (e) => e.preventDefault());
let middle = null; // {x, y, moved} while the middle button is down
canvas.addEventListener('mousedown', (ev) => {
  if (ev.button === 1) {
    ev.preventDefault(); // no autoscroll
    middle = { x: ev.clientX, y: ev.clientY, moved: false };
    view.panStart(...local(ev));
    return;
  }
  const k = hover(ev);
  if (ev.button === 2) {
    const cmd = rightCommand(k?.t, store, ui.hover);
    if (cmd) {
      if (cmd.t === 'slap') ui.slapAt = now;
      act(ev, cmd.t === 'slap' ? 'right:slap' : 'right:drop');
      send({ t: 'cmd', cmd });
    }
    return;
  }
  if (ev.button !== 0 || !k?.t) return;
  const tool = TOOLS.find((x) => x.id === ui.tool);
  if (tool.drag) ui.drag = { a: k.t, b: k.t, unit: ui.hover };
  else fire(k.t, k.t, ui.hover);
});
window.addEventListener('mousemove', (ev) => {
  if (middle) {
    if (Math.abs(ev.clientX - middle.x) + Math.abs(ev.clientY - middle.y) > 4) middle.moved = panning = true;
    if (panning) { view.panTo(...local(ev)); act(ev, 'mouse:pan'); }
    return;
  }
  const t = hover(ev)?.t;
  if (ui.drag && t) ui.drag.b = t;
});
window.addEventListener('mouseup', (ev) => {
  if (middle && ev.button === 1) {
    if (panning) view.panEnd();
    else { view.reset(store); act(ev, 'mouse:reset'); } // a middle click: back over the Heart
    middle = null;
    panning = false;
  }
  if (ui.drag && ev.button === 0) {
    const { a, b, unit } = ui.drag;
    // The Hand clicking a treasure tile (no drag, no unit) opens its room's panel.
    const room = ui.tool === 'hand' && !unit && a.x === b.x && a.y === b.y && treasureAt(store, a);
    if (room) { ui.roomAt = room; act(ev, 'hand:room'); ui.drag = null; ui.changed(); return; }
    const cmd = fire(ui.drag.a, ui.drag.b, ui.drag.unit);
    if (cmd?.t === 'pickup') act(ev, 'hand:pickup');
    if (cmd?.t === 'mark') act(ev, 'hand:mark');
    ui.drag = null;
    ui.changed();
  }
});
canvas.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  view.zoom(ev.deltaY < 0 ? 1 / 1.15 : 1.15, ...local(ev));
}, { passive: false });
const keys = new Set(); // held keys, for the camera (WASD/arrows, Q/E)
window.addEventListener('keydown', (ev) => {
  const m = !ev.ctrlKey && !ev.metaKey && !ev.altKey && menuKey(ev.key, ev.shiftKey, ui, TOOLS, store.cur); // B, 1-0
  if (m) {
    if (m.tab) ui.menuTab = m.tab;
    if (m.tool) ui.setTool(m.tool); else ui.changed();
  }
  if (ev.key === ' ') { ev.preventDefault(); ui.setSpeed(store.cur?.speed ? 0 : 1); } // not also a click on a focused HUD button
  if (ev.key === 'Home') { ev.preventDefault(); view.reset(store); }
  if (ev.key === 'Escape') { ui.roomAt = null; ui.setTool('hand'); }
  keys.add(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key);
});
window.addEventListener('keyup', (ev) => keys.delete(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key));
window.addEventListener('blur', () => keys.clear());

function fire(a, b, unit) {
  const cmd = commandFor(ui.tool, a, b, store, unit);
  if (cmd) send({ t: 'cmd', cmd });
  return cmd;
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
    ui.cursor = k?.t || null; ui.cursorF = k?.f || null; ui.cursorP = k?.p || null; ui.hover = k?.hero || k?.minion || 0;
    if (ui.drag && k?.t) ui.drag.b = k.t;
  }
  if (ui.hover !== shownHover) { shownHover = ui.hover; ui.changed(); } // the hero list marks them
  const r = canvas.getBoundingClientRect();
  tip(ui.hover && !panning ? ui.hover : 0, store, r.left + (lastMouse?.[0] || 0), r.top + (lastMouse?.[1] || 0));
  costTag(panning ? null : dragPlan(store, ui), r.left + (lastMouse?.[0] || 0), r.top + (lastMouse?.[1] || 0));
  if (!window.__dsNoDraw) view.draw(store, now, ui); // cmd/sim pages draw only when asked (__ds.draw)
  minimap.draw(store, now, view.footprint());
  requestAnimationFrame(frame);
}

mountHud(document.getElementById('hud'), store, ui);
const tip = createTip(document.body);
const costTag = createCostTag(document.body);
const minimap = new Minimap(document.body, (x, y) => view.focus(x, y));
let shownHover = 0;
mountAudio({ store, ui });
connect();
if (new URLSearchParams(location.search).has('test')) { // the test API (window.__ds): cmd/sim, TESTING.md
  import('./testapi.js').then((m) => m.install({ store, ui, cam, view, toScreen, send, onMsg: (f) => msgHooks.add(f), now: () => now }));
}
requestAnimationFrame(frame);
