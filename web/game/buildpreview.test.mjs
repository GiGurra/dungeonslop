import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './state.js';
import { dragPlan, planMode, costLabel, planState } from './buildpreview.js';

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
