import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './state.js';
import { stateOf, install } from './testapi.js';

const snap = (tick) => ({ t: 'snap', tick, w: 2, h: 1, tiles: [1, 2], heroes: [], minions: [], gold: [] });

test('stateOf: null before the first snapshot, then the snapshot, decoded tiles and the UI', () => {
  const store = new Store();
  const ui = { tool: 'dig', hover: 0, cursor: null };
  assert.equal(stateOf(store, ui, {}), null);
  store.apply(snap(1), 0);
  const s = stateOf(store, ui, { x: 1, y: 2, scale: 3 });
  assert.equal(s.tick, 1);
  assert.deepEqual(s.tiles.map((t) => t.kind), ['rock', 'floor']);
  assert.equal(s.ui.tool, 'dig');
  assert.equal(s.cam.scale, 3);
});

test('step sends one tick at a time and waits for each ack', async () => {
  const store = new Store();
  let hook;
  const sent = [];
  globalThis.window = {};
  install({
    store, ui: {}, cam: {}, view: {}, toScreen: () => null, now: () => 0,
    onMsg: (f) => { hook = f; },
    send: (m) => {
      sent.push(m);
      queueMicrotask(() => { // the server: a snapshot, then the ack
        const m2 = snap((store.cur?.tick || 0) + 1);
        store.apply(m2, 0); hook(m2); hook({ t: 'ticked', tick: m2.tick });
      });
    },
  });
  const api = globalThis.window.__ds;
  assert.equal(await api.step(3), 3);
  assert.deepEqual(sent, [{ t: 'tick', n: 1 }, { t: 'tick', n: 1 }, { t: 'tick', n: 1 }]);
  assert.equal(await api.ready(), true);
  delete globalThis.window;
});

test('heroPoint: the first point up from the feet that picks the hero', async () => {
  const { heroPoint } = await import('./testapi.js');
  const canvas = { getBoundingClientRect: () => ({ left: 10, top: 20 }) };
  const seen = [];
  const pick = (x, y) => { seen.push([x, y]); return y <= 70 ? 5 : 0; }; // canvas-local px
  assert.deepEqual(heroPoint({ x: 110, y: 100 }, 5, pick, canvas), { x: 110, y: 90 });
  assert.deepEqual(seen[0], [100, 80]);
  assert.equal(heroPoint({ x: 110, y: 100 }, 6, pick, canvas), null);
  assert.deepEqual(heroPoint({ x: 1, y: 2 }, 5, pick, null), { x: 1, y: 2 });
});

// A stand-in event target: listeners by type, events dispatched by hand.
class Target {
  constructor() { this.ls = {}; }
  addEventListener(t, f) { (this.ls[t] ||= []).push(f); }
  fire(t, ev) { for (const f of this.ls[t] || []) f(ev); }
}

test('recordActions: trusted input only, tagged controls, bound keys, the view', async () => {
  const { recordActions } = await import('./testapi.js');
  const doc = new Target(), win = new Target(), canvas = new Target();
  doc.defaultView = win;
  const ui = { tool: 'pen', actHooks: new Set() };
  const done = recordActions(doc, canvas, ui);
  const button = (action) => ({ closest: () => (action ? { dataset: { action } } : null) });
  doc.fire('click', { isTrusted: true, target: button('speed:2') });
  doc.fire('click', { isTrusted: false, target: button('speed:4') }); // a script's click
  doc.fire('click', { isTrusted: true, target: button(null) });
  doc.fire('input', { isTrusted: true, target: button('input:volume') });
  win.fire('keydown', { isTrusted: true, key: 'W' });
  win.fire('keydown', { isTrusted: true, key: 'x' }); // not bound
  canvas.fire('mousedown', { isTrusted: true, button: 0 });
  canvas.fire('mousedown', { isTrusted: true, button: 2 }); // main.js says what it was:
  for (const f of ui.actHooks) f('right:slap');
  canvas.fire('wheel', { isTrusted: true });
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 });
  canvas.fire('mousemove', { isTrusted: true, clientX: 100, clientY: 50 }); // the middle
  assert.ok(!done.has('mouse:edge'));
  canvas.fire('mousemove', { isTrusted: true, clientX: 100, clientY: 1 }); // the top edge
  assert.deepEqual([...done].sort(), ['input:volume', 'key:w', 'mouse:edge', 'mouse:zoom', 'right:slap', 'speed:2', 'use:pen']);
  assert.equal(recordActions(undefined, canvas, ui).size, 0);
});

test('tilePoint: the center when it picks the tile, else a visible point inside, else null', async () => {
  const { tilePoint } = await import('./testapi.js');
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  const toScreen = (fx, fy) => ({ x: fx * 10, y: fy * 10 });
  const floorPick = (px, py) => ({ x: Math.floor(px / 10), y: Math.floor(py / 10) });
  assert.deepEqual(tilePoint(3, 4, toScreen, floorPick, canvas), { x: 35, y: 45 });
  // the lower part of tile 3,4 is hidden behind the wall of row 5
  const wallPick = (px, py) => ({ x: Math.floor(px / 10), y: py >= 43 ? 5 : Math.floor(py / 10) });
  assert.deepEqual(tilePoint(3, 4, toScreen, wallPick, canvas), { x: 35, y: 42 });
  assert.equal(tilePoint(3, 4, toScreen, () => undefined, canvas), null);
  assert.deepEqual(tilePoint(3, 4, toScreen, floorPick, null), { x: 35, y: 45 });
});
