import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './state.js';
import { treasureRoom, treasureInfo } from './roominfo.js';

// 4x2: a room of three treasure tiles (two L1, one L2, auto on) and a lone one not
// touching it. Codes (tiles.js): floor 2 + treasure 3*8 + level*64 + auto 2048.
const T = (lv, auto = false) => 2 + 24 + lv * 64 + (auto ? 2048 : 0);
function store() {
  const s = new Store();
  s.apply({ tick: 1, w: 4, h: 2, mana: 100, maxLevel: 3, tiles: [T(1, true), T(1, true), 2, T(1), 2, T(2, true), 2, 2],
    gold: [[0, 6], [1, 2], [3, 1], [5, 4]], heroes: [], minions: [], events: [],
    treasure: { perLevel: 6, coinCost: 27, autoEvery: 50 } }, 0);
  return s;
}

test('treasureRoom: the connected treasure tiles (4-neighbours), nothing off treasure', () => {
  const s = store();
  assert.deepEqual(treasureRoom(s, 0, 0).map((t) => `${t.x},${t.y}`).sort(), ['0,0', '1,0', '1,1']);
  assert.deepEqual(treasureRoom(s, 3, 0), [{ x: 3, y: 0 }]);
  assert.deepEqual(treasureRoom(s, 2, 0), []);
});

test('treasureInfo: level(s), gold and caps for the room and the tile, auto, prices', () => {
  const i = treasureInfo(store(), { x: 1, y: 1 });
  assert.deepEqual(i, { tiles: 3, level: '1-2', maxLevel: 3, gold: 12, cap: 24, tileGold: 4, tileCap: 12, auto: true, every: 5, coinCost: 27, fillCost: 12 * 27 });
  const lone = treasureInfo(store(), { x: 3, y: 0 });
  assert.equal(lone.level, '1');
  assert.equal(lone.auto, false);
  assert.equal(treasureInfo(store(), { x: 2, y: 0 }), null);
  assert.equal(treasureInfo(store(), null), null);
});
