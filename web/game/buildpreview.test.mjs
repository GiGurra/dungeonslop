import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './state.js';
import { dragPlan, planMode, costLabel, planState, planMask } from './buildpreview.js';

// 4x1: floor, floor, rock, floor. Tile codes: tiles.js (kind in the low bits: floor 2, rock 1).
function store(mana) {
  const s = new Store();
  s.apply({ tick: 1, w: 4, h: 1, mana, tiles: [2, 2, 1, 2], heroes: [], minions: [], events: [],
    rooms: [{ name: 'pen', cost: 100 }, { name: 'spikes', cost: 50 }] }, 0);
  return s;
}
const drag = (tool, x0, x1) => ({ tool, drag: { a: { x: x0, y: 0 }, b: { x: x1, y: 0 } } });

test('dragPlan: only while dragging a room', () => {
  assert.equal(dragPlan(store(500), { tool: 'pen', drag: null }), null);
  assert.equal(dragPlan(store(500), drag('hand', 0, 3)), null);
  assert.equal(dragPlan(store(500), drag('sell', 0, 3)), null);
  const p = dragPlan(store(500), drag('pen', 0, 3));
  assert.equal(p.count, 3);
  assert.equal(p.cost, 300);
  assert.deepEqual(p.tiles.map((t) => t.ok), [true, true, false, true]);
});

test('affordable, too dear, nowhere: mode, label, state', () => {
  const ok = dragPlan(store(300), drag('pen', 0, 3));
  assert.equal(planMode(ok), 1);
  assert.deepEqual(costLabel(ok), { cls: 'ok', tiles: '3 tiles', cost: '300', need: '' });
  const dear = dragPlan(store(120), drag('pen', 0, 3));
  assert.equal(planMode(dear), 2);
  assert.deepEqual(costLabel(dear), { cls: 'poor', tiles: '3 tiles', cost: '300', need: 'need 180 more' });
  assert.deepEqual(planState(dear), { count: 3, cost: 300, afford: false, need: 180, bad: 1, mode: 2 });
  const rock = dragPlan(store(500), drag('spikes', 2, 2));
  assert.equal(planMode(rock), 2);
  assert.equal(costLabel(rock).need, 'no dug floor here');
  assert.equal(costLabel(dragPlan(store(500), drag('spikes', 3, 3))).tiles, '1 tile');
  assert.equal(planMode(null), 0);
  assert.equal(costLabel(null), null);
  assert.deepEqual(planState(null), { mode: 0 });
});

test('restock: dragging over treasure previews the coins to fill it', async () => {
  const s = new Store();
  // 3x1: treasure L1 (floor + treasure*8 + 1*64), treasure L2, floor. Caps 6 per level.
  s.apply({ tick: 1, w: 3, h: 1, mana: 100, tiles: [2 + 24 + 64, 2 + 24 + 128, 2], gold: [[0, 6], [1, 4]], heroes: [], minions: [], events: [],
    rooms: [], treasure: { perLevel: 6, coinCost: 5, autoEvery: 30 } }, 0);
  const p = dragPlan(s, { tool: 'restock', drag: { a: { x: 0, y: 0 }, b: { x: 2, y: 0 } } });
  assert.deepEqual(p.tiles.map((t) => t.ok), [false, true, false]); // full, 8 short, not treasure
  assert.equal(p.coins, 8);
  assert.deepEqual(costLabel(p), { cls: 'ok', tiles: '1 tile · 8 coins', cost: '40', need: '' });
  const full = dragPlan(s, { tool: 'restock', drag: { a: { x: 0, y: 0 }, b: { x: 0, y: 0 } } });
  assert.equal(costLabel(full).need, 'no treasure to fill here');
});

test('planMask: a byte per map tile, 255 takes it, 128 does not, 0 outside', () => {
  const m = planMask({ tiles: [{ x: 1, y: 0, ok: true }, { x: 2, y: 0, ok: false }, { x: 9, y: 9, ok: true }] }, 3, 2);
  assert.deepEqual(Array.from(m), [0, 255, 128, 0, 0, 0]);
  assert.deepEqual(Array.from(planMask(null, 2, 1)), [0, 0]);
});
