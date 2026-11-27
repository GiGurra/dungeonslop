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
