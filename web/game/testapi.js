// The test API, window.__ds, on ?test=1 pages only (main.js). cmd/sim drives the game
// through it; an agent with a browser can too. Against a server in --test mode the page
// steps the server's clock itself: step(n) runs n ticks, one at a time, each acked
// before the page's frames move on. With cmd/sim's virtual clock (cmd/sim/vclock.js,
// injected before the page loads) the frames run on game time too: 100 ms of frames
// per tick, so interpolation is the same on every run. Nothing here changes a rule.
import { TICK_MS } from './state.js';
import { actionList, BOUND_KEYS, keyName } from './actions.js';
import { edgeDir } from '../engine/camera.js';
import { openTab } from './buildcards.js';
import { dragPlan, planState } from './buildpreview.js';

// stateOf is what assertions read: the latest snapshot, its tiles decoded (tile x,y at
// tiles[y*w+x]), and the client's own state (tool, camera, the hand's hero, the build menu's open tab).
export function stateOf(store, ui, cam, audio) {
  const s = store.cur;
  if (!s) return null;
  return { ...s, tiles: store.tiles, ui: { tool: ui.tool, hover: ui.hover, cursor: ui.cursor, relicsSeen: ui.relicsSeen || 0, menu: openTab(ui), help: !!ui.help, roomAt: ui.roomAt || false, plan: planState(dragPlan(store, ui)) }, cam: { ...cam }, audio: audio?.() || null };
}

// tilePoint: see tileScreen. toScreen maps tiles to viewport px; pickTile maps
// canvas px to the picked tile ({x, y}, or undefined).
export function tilePoint(x, y, toScreen, pickTile, canvas) {
  const center = toScreen(x + 0.5, y + 0.5);
  if (!canvas || !canvas.getBoundingClientRect) return center;
  const r = canvas.getBoundingClientRect();
  const hits = (p) => { const t = pickTile(p.x - r.left, p.y - r.top); return t && t.x === x && t.y === y; };
  if (hits(center)) return center;
  for (const fy of [0.2, 0.35, 0.65, 0.8, 0.5]) {
    for (const fx of [0.5, 0.2, 0.8, 0.35, 0.65]) {
      const p = toScreen(x + fx, y + fy);
      if (hits(p)) return p;
    }
  }
  return null;
}

// heroPoint: from where a hero's feet are drawn (viewport px), the first point up
// the screen that the view's pick says is that hero, so a click lands where a
// player's would. A view without pick takes the feet.
export function heroPoint(feet, id, pickHero, canvas) {
  if (!canvas || !canvas.getBoundingClientRect) return feet;
  const r = canvas.getBoundingClientRect();
  for (let dy = 0; dy <= 80; dy += 2) {
    if (pickHero(feet.x - r.left, feet.y - dy - r.top) === id) return { x: feet.x, y: feet.y - dy };
  }
  return null;
}

// recordActions records the registry ids that trusted (real) input performs on the
// page: clicks and input on tagged controls, bound keys, the mouse on the view.
export function recordActions(doc, canvas, ui) {
  const done = new Set();
  if (!doc) return done;
  const bound = new Set(BOUND_KEYS.map(keyName));
  const tagged = (ev) => {
    const a = ev.isTrusted && ev.target.closest?.('[data-action]');
    if (a) done.add(a.dataset.action);
  };
  doc.addEventListener('click', tagged, true);
  doc.addEventListener('input', tagged, true);
  doc.defaultView?.addEventListener('keydown', (ev) => {
    if (ev.isTrusted && bound.has(keyName(ev.key))) done.add(`key:${keyName(ev.key)}`);
  }, true);
  canvas?.addEventListener('mousedown', (ev) => {
    if (ev.isTrusted && ev.button === 0) done.add(`use:${ui.tool}`);
  }, true);
  // What a press turned out to be (pick up, mark, drop, slap, pan, reset): main.js
  // reports it for trusted input.
  ui?.actHooks?.add((id) => done.add(id));
  canvas?.addEventListener('wheel', (ev) => { if (ev.isTrusted) done.add('mouse:zoom'); }, true);
  canvas?.addEventListener('mousemove', (ev) => {
    if (!ev.isTrusted) return;
    const r = canvas.getBoundingClientRect();
    const [dx, dy] = edgeDir(ev.clientX - r.left, ev.clientY - r.top, r.width, r.height);
    if (dx || dy) done.add('mouse:edge');
  }, true);
  return done;
}

export function install(d) {
  const { store, ui, cam, view, toScreen, send, onMsg } = d;
  const waiters = []; // [pred, resolve]
  onMsg((m) => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i][0](m)) { waiters[i][1](m); waiters.splice(i, 1); }
    }
  });
  const next = (pred) => new Promise((ok) => waiters.push([pred, ok]));
  const vclock = () => window.__vclock;
  let audio = null; // the sound module's getVolume, once loaded (main.js loads it)
  import('../assets/sounds/index.js').then((m) => { audio = m.getVolume; }, () => {});
  const done = recordActions(globalThis.document, view.canvas, ui);

  const api = {
    // ready resolves once the first snapshot is in.
    async ready() {
      if (!store.cur) await next(() => !!store.cur);
      return true;
    },
    state: () => stateOf(store, ui, cam, audio),
    // actions: the registry (actions.js), what real input has done on this page, and
    // any button or input not tagged with a data-action (it would escape the registry).
    actions() {
      const untagged = [...(globalThis.document?.querySelectorAll('button, input, select, textarea, a[href]') || [])]
        .filter((e) => !e.closest('[data-action]')).map((e) => e.outerHTML.slice(0, 80));
      return { all: actionList(), done: [...done].sort(), untagged };
    },
    // grant gives the dungeon artifact n (a test-mode setup message: --test only).
    grant(n) { send({ t: 'grant', n }); return true; },
    // step runs n server ticks (needs --test) and, after each, a tick of frames.
    async step(n = 1) {
      for (let i = 0; i < n; i++) {
        const acked = next((m) => m.t === 'ticked');
        send({ t: 'tick', n: 1 });
        await acked;
        await api.frames(TICK_MS);
      }
      return store.cur.tick;
    },
    // frames moves the page's clock ms on (virtual clock: its frames run; else no-op).
    async frames(ms) {
      if (vclock()) await vclock().advance(ms);
      return true;
    },
    // send queues a command for the next tick, as a tool would.
    send(cmd) { send({ t: 'cmd', cmd }); return true; },
    setTool(id) { ui.setTool(id); return true; },
    // screen: a point in tiles (float) in viewport px, for real mouse input.
    screen(x, y) { return toScreen(x, y); },
    // tileScreen: a point in viewport px where a click picks tile x,y (the center
    // if the view says so, else the first of a grid of points inside it; null: the
    // tile is hidden, e.g. behind a wall). A view without pick takes the center.
    tileScreen(x, y) {
      return tilePoint(x, y, toScreen, (px, py) => view.pick?.(px, py, store, d.now())?.t, view.canvas);
    },
    // heroScreen: a point in viewport px where a click hits unit id (a hero or a
    // gremlin) now (null: none).
    heroScreen(id) {
      const p = store.pos('heroes', id, d.now()) || store.pos('minions', id, d.now());
      const pickUnit = (x, y) => { const k = view.pick?.(x, y, store, d.now()); return k?.hero || k?.minion; };
      return p && heroPoint(toScreen(p.x, p.y), id, pickUnit, view.canvas);
    },
    // draw renders one frame now (a snapshot's PNG shows this).
    draw() { view.draw(store, d.now(), ui); return true; },
  };
  window.__ds = api;
}
