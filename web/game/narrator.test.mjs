// The narrator's cue rules, headless: snapshots in, { lines, sounds } out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Narrator, RULES, NARRATOR_GAP, HEART_EVERY } from './narrator.js';
import { LINES } from '../assets/voice/lines.js';

const snap = (tick, events = [], extra = {}) => ({ tick, events, digs: [], ...extra });
const noHeart = (c) => ({ lines: c.lines, sounds: c.sounds.filter((s) => s !== 'heartbeat') }); // ambient, tested on its own

test('every rule line exists in lines.js', () => {
  for (const [k, r] of Object.entries(RULES)) for (const l of r.lines) assert.ok(LINES[l], `${k}: ${l}`);
});

test('welcome once, then events map to their lines and sounds', () => {
  const n = new Narrator(1);
  assert.deepEqual(n.onSnap(snap(1)).lines, ['welcome']);
  assert.deepEqual(n.onSnap(snap(2)).lines, []);
  const c = n.onSnap(snap(100, [{ t: 'death', hero: 1 }]));
  assert.equal(c.lines.length, 1);
  assert.ok(RULES.death.lines.includes(c.lines[0]));
  assert.ok(c.sounds.includes('death'));
});

test('the gap between lines and per-event cooldowns stop the babble', () => {
  const n = new Narrator(1);
  n.onSnap(snap(1));
  assert.equal(n.onSnap(snap(10, [{ t: 'death', hero: 1 }])).lines.length, 0, 'too soon after welcome');
  assert.equal(n.onSnap(snap(1 + NARRATOR_GAP, [{ t: 'death', hero: 1 }])).lines.length, 1);
  const t2 = 1 + NARRATOR_GAP + RULES.death.cooldown - 1;
  assert.equal(n.onSnap(snap(t2, [{ t: 'death', hero: 2 }])).lines.length, 0, 'death on cooldown');
  assert.equal(n.onSnap(snap(t2 + 1, [{ t: 'death', hero: 2 }])).lines.length, 1);
});

test('one line per snapshot: the highest priority wins', () => {
  const n = new Narrator(1);
  n.onSnap(snap(1));
  const c = n.onSnap(snap(200, [{ t: 'arrive', hero: 1 }, { t: 'levelup', hero: 2, n: 2 }, { t: 'death', hero: 3 }]));
  assert.equal(c.lines.length, 1);
  assert.ok(RULES.death.lines.includes(c.lines[0]));
  assert.deepEqual(noHeart(c).sounds.sort(), ['death', 'levelup', 'portal']);
});

test('the first dig gets its line, later digs only the thunk', () => {
  const n = new Narrator(1);
  n.onSnap(snap(1));
  assert.deepEqual(noHeart(n.onSnap(snap(20, [{ t: 'dug', x: 3, y: 4 }]))), { lines: ['firstDig'], sounds: ['dig'] });
  assert.deepEqual(noHeart(n.onSnap(snap(300, [{ t: 'dug', x: 4, y: 4 }]))), { lines: [], sounds: ['dig'] });
});

test('hero yelps on every pickup and drop, regardless of the narrator', () => {
  const n = new Narrator(1);
  n.onSnap(snap(1));
  assert.deepEqual(n.onSnap(snap(2, [{ t: 'pickup', hero: 1 }])).lines, ['heroHey']);
  assert.ok(n.onSnap(snap(3, [{ t: 'drop', hero: 1, x: 1, y: 1 }])).lines.includes('heroRude'));
  assert.deepEqual(n.onSnap(snap(4, [{ t: 'pickup', hero: 1 }])).lines, ['heroHey']);
});

test('gremlins are picked up, dropped and slapped without a word; a slapped hero says ow', () => {
  const n = new Narrator(1);
  n.onSnap(snap(1));
  const g = n.onSnap(snap(2, [{ t: 'pickup', n: 3 }, { t: 'slap', n: 4 }]));
  assert.deepEqual(g.lines, []);
  assert.deepEqual(g.sounds.filter((x) => x === 'grab' || x === 'slap'), ['grab', 'slap']);
  assert.deepEqual(n.onSnap(snap(3, [{ t: 'slap', hero: 5, n: 5 }])).lines, ['heroOw']);
});

test('errors: mana errors get their own line', () => {
  const n = new Narrator(1);
  n.onSnap(snap(1));
  const c = noHeart(n.onSnap(snap(20, [{ t: 'error', msg: 'not enough mana: 50 needed' }])));
  assert.deepEqual(c, { lines: ['broke'], sounds: ['error'] });
  assert.ok(RULES.error.lines.includes(n.onSnap(snap(40, [{ t: 'error', msg: 'nothing to sell' }])).lines[0]));
});

test('completes sound like their room', () => {
  const n = new Narrator(1);
  const room = (x) => ['spikes', 'pen', 'none'][x];
  n.onSnap(snap(1));
  const c = n.onSnap(snap(2, [0, 1, 2].map((x) => ({ t: 'complete', hero: 1, x, y: 0, n: 5 }))), room);
  assert.deepEqual(c.sounds, ['spikes', 'scuffle', 'complete']);
});

test('heartbeat every HEART_EVERY ticks, also across skipped ticks', () => {
  const n = new Narrator(1);
  let beats = 0;
  n.onSnap(snap(0));
  for (let t = 5; t <= HEART_EVERY * 10; t += 5) beats += n.onSnap(snap(t)).sounds.filter((s) => s === 'heartbeat').length;
  assert.equal(beats, 10);
});

test('seeded: the same snapshots give the same cues; a new dungeon resets cooldowns', () => {
  const run = (seed) => {
    const n = new Narrator(seed), out = [];
    for (let t = 1; t < 3000; t += 7) {
      const ev = [{ t: ['arrive', 'complete', 'loot', 'flee', 'leave'][t % 5], hero: 1, x: 0, y: 0, n: 3 }];
      out.push(n.onSnap(snap(t, ev, { digs: [[1, 2]] })));
    }
    return out;
  };
  assert.deepEqual(run(5), run(5));
  const n = new Narrator(1);
  n.onSnap(snap(1));
  n.onSnap(snap(100, [{ t: 'death', hero: 1 }]));
  assert.equal(n.onSnap(snap(110, [{ t: 'death', hero: 2 }])).lines.length, 0);
  assert.equal(n.onSnap(snap(1, [{ t: 'death', hero: 2 }])).lines.length, 1, 'tick went back: a new dungeon');
});

test('no line repeats twice in a row for the same event', () => {
  const n = new Narrator(3);
  n.onSnap(snap(1));
  let prev = null;
  for (let t = 100; t < 5000; t += RULES.death.cooldown + NARRATOR_GAP) {
    const [l] = n.onSnap(snap(t, [{ t: 'death', hero: 1 }])).lines;
    assert.notEqual(l, prev);
    prev = l;
  }
});

test('a relic always gets a line and its sting, even right after another line', () => {
  const n = new Narrator(1);
  n.onSnap(snap(1));
  const c = n.onSnap(snap(2, [{ t: 'death', hero: 1 }, { t: 'artifact', msg: 'a shard' }]));
  assert.ok(RULES.artifact.lines.includes(c.lines[0]));
  assert.ok(c.sounds.includes('relic'));
  assert.ok(RULES.artifact.lines.includes(n.onSnap(snap(3, [{ t: 'artifact', msg: 'another' }])).lines[0]));
});

test('veins: a rumble of coins and, now and then, a line', () => {
  const n = new Narrator(1);
  n.onSnap(snap(1));
  const c = noHeart(n.onSnap(snap(100, [{ t: 'vein', n: 40 }])));
  assert.deepEqual(c.sounds, ['vein']);
  assert.ok(RULES.vein.lines.includes(c.lines[0]));
});
