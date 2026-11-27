import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, TICK_MS } from './state.js';
import { decode } from './tiles.js';
import { commandFor, rightCommand, buildPlan, restockPlan, locked } from './tools.js';

const snap = (tick, x, extra = {}) => ({
  tick, w: 2, h: 1, hand: 0, heroes: [{ id: 5, x, y: 500 }], minions: [], events: [], ...extra,
});

test('decode', () => {
  assert.deepEqual(decode(2 + 1 * 8 + 3 * 64), { kind: 'floor', room: 'pen', level: 3, mark: false, auto: false });
  assert.equal(decode(2 + 3 * 8 + 64 + 2048).auto, true);
  assert.equal(decode(1 + 1024).mark, true);
});

test('interpolates between the last two snapshots', () => {
  const s = new Store();
  s.apply(snap(1, 500, { tiles: [1, 2] }), 0);
  s.apply(snap(2, 1500), 1000);
  assert.deepEqual(s.pos('heroes', 5, 1000), { x: 0.5, y: 0.5 });
  assert.deepEqual(s.pos('heroes', 5, 1000 + TICK_MS / 2), { x: 1, y: 0.5 });
  assert.deepEqual(s.pos('heroes', 5, 1000 + 5 * TICK_MS), { x: 1.5, y: 0.5 });
});

test('keeps tiles when a snapshot omits them, drops old snapshots', () => {
  const s = new Store();
  s.apply(snap(1, 500, { tiles: [1, 2] }), 0);
  s.apply(snap(2, 500), 100);
  assert.equal(s.tile(1, 0).kind, 'floor');
  assert.equal(s.apply(snap(1, 900), 200), false);
  assert.equal(s.cur.heroes[0].x, 500);
});

// Paused, the server's snapshots repeat the tick; the speed in them must still land
// (the HUD's pause button showed the old speed forever).
test('a repeated tick (paused) updates cur, keeps prev, the clock and the log', () => {
  const s = new Store();
  let seen = 0;
  s.listeners.add(() => seen++);
  s.apply(snap(1, 500, { tiles: [1, 2], speed: 1 }), 0);
  s.apply(snap(2, 1500, { speed: 1, events: [{ t: 'arrive', hero: 5 }] }), 100);
  assert.equal(s.apply(snap(2, 1500, { speed: 0, events: [{ t: 'arrive', hero: 5 }] }), 150), true);
  assert.equal(s.cur.speed, 0);
  assert.equal(s.prev.tick, 1);
  assert.equal(s.curAt, 100);
  assert.equal(s.log.length, 1);
  assert.equal(seen, 3);
  assert.equal(s.tile(1, 0).kind, 'floor');
});

test('tool commands', () => {
  const s = new Store();
  s.apply(snap(1, 500, { tiles: [2, 2] }), 0);
  const a = { x: 1, y: 2 }, b = { x: 3, y: 4 };
  assert.deepEqual(commandFor('pen', a, b, s), { t: 'build', room: 'pen', x0: 1, y0: 2, x1: 3, y1: 4 });
  assert.deepEqual(commandFor('upgrade', a, b, s), { t: 'upgrade', x: 3, y: 4 });
  assert.deepEqual(commandFor('golem', a, b, s), { t: 'build', room: 'golem', x0: 1, y0: 2, x1: 3, y1: 4 });
  assert.equal(locked('golem', { locked: ['library', 'golem'] }), true);
  assert.equal(locked('pen', { locked: ['library', 'golem'] }), false);
});

test('the hand: left click picks up, left click/drag marks, right drops or slaps', () => {
  const s = new Store();
  s.apply(snap(1, 500, { tiles: [2, 2], held: [] }), 0);
  const a = { x: 1, y: 2 }, b = { x: 3, y: 4 };
  assert.deepEqual(commandFor('hand', a, a, s, 7), { t: 'pickup', id: 7 }, 'click on a unit');
  assert.deepEqual(commandFor('hand', a, a, s, 0), { t: 'mark', x0: 1, y0: 2, x1: 1, y1: 2 }, 'click on rock');
  assert.deepEqual(commandFor('hand', a, b, s, 7), { t: 'mark', x0: 1, y0: 2, x1: 3, y1: 4 }, 'a drag marks, even from a unit');
  assert.deepEqual(rightCommand(b, s, 7), { t: 'slap', id: 7 }, 'empty hand: right slaps');
  assert.equal(rightCommand(b, s, 0), null, 'empty hand, nobody there');
  s.cur.held = [3, 9];
  assert.deepEqual(rightCommand(b, s, 7), { t: 'drop', x: 3, y: 4 }, 'holding: right drops, even over a unit');
});

test('buildPlan prices a drag like the sim', () => {
  const s = new Store();
  // 3x1: floor, floor with a room (pen level 1: 2 + 1*8 + 1*64), rock.
  s.apply({ ...snap(1, 500), w: 3, h: 1, mana: 150, tiles: [2, 2 + 8 + 64, 1], rooms: [{ name: 'pen', cost: 100 }] }, 0);
  const p = buildPlan(s, { x: 0, y: 0 }, { x: 2, y: 0 }, 'pen');
  assert.deepEqual(p.tiles.map((t) => t.ok), [true, false, false]);
  assert.equal(p.count, 1);
  assert.equal(p.cost, 100);
  assert.equal(p.afford, true);
  s.cur.mana = 40;
  const q = buildPlan(s, { x: 2, y: 0 }, { x: 0, y: 0 }, 'pen');
  assert.equal(q.afford, false);
  assert.equal(q.need, 60);
  assert.equal(buildPlan(s, { x: 2, y: 0 }, { x: 2, y: 0 }, 'pen').afford, false, 'nothing to build on');
});

test('restockPlan fills treasure to its level cap at the sim price', () => {
  const s = new Store();
  // 3x1: treasure L1 (2 gold), treasure L2 (12 gold: full), floor.
  const tr = (l) => 2 + 3 * 8 + l * 64;
  s.apply({ ...snap(1, 500), w: 3, h: 1, mana: 100, tiles: [tr(1), tr(2), 2], gold: [[0, 2], [1, 12]],
    treasure: { perLevel: 6, coinCost: 27, autoEvery: 50 } }, 0);
  const p = restockPlan(s, { x: 0, y: 0 }, { x: 2, y: 0 });
  assert.deepEqual(p.tiles.map((t) => t.ok), [true, false, false]);
  assert.equal(p.coins, 4);
  assert.equal(p.cost, 108);
  assert.equal(p.afford, false);
  assert.equal(p.need, 8);
});
