import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, TICK_MS } from './state.js';
import { decode } from './tiles.js';
import { commandFor, locked } from './tools.js';

const snap = (tick, x, extra = {}) => ({
  tick, w: 2, h: 1, hand: 0, heroes: [{ id: 5, x, y: 500 }], minions: [], events: [], ...extra,
});

test('decode', () => {
  assert.deepEqual(decode(2 + 1 * 8 + 3 * 64), { kind: 'floor', room: 'pen', level: 3, mark: false });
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
  assert.deepEqual(commandFor('pen', a, b, s, () => 0), { t: 'build', room: 'pen', x0: 1, y0: 2, x1: 3, y1: 4 });
  assert.deepEqual(commandFor('dig', a, b, s, () => 0), { t: 'dig', x0: 1, y0: 2, x1: 3, y1: 4 });
  assert.deepEqual(commandFor('upgrade', a, b, s, () => 0), { t: 'upgrade', x: 3, y: 4 });
  assert.deepEqual(commandFor('golem', a, b, s, () => 0), { t: 'build', room: 'golem', x0: 1, y0: 2, x1: 3, y1: 4 });
  assert.equal(locked('golem', { locked: ['library', 'golem'] }), true);
  assert.equal(locked('pen', { locked: ['library', 'golem'] }), false);
  assert.deepEqual(commandFor('hand', a, b, s, () => 5), { t: 'pickup', id: 5 });
  assert.equal(commandFor('hand', a, b, s, () => 0), null);
  s.cur.hand = 5;
  assert.deepEqual(commandFor('hand', a, b, s, () => 0), { t: 'drop', x: 3, y: 4 });
});
