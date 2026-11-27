import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SWING_MS, CONTACT_MS, STAGGER_MS, SPLAT_MS, rightOf, handSwing, stagger, dropsOf, dropAt, slapSeed } from './slap.js';

const near = (a, b, e = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < e);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('rightOf: the screen right on the ground for a camera yaw', () => {
  assert.ok(near(rightOf(0), [1, 0])); // yaw 0 looks to -z: right is +x
  assert.ok(near(rightOf(Math.PI / 2), [0, -1]));
});

test('handSwing: from the cursor, cocked up and right, whacks the unit side-on, follows through, comes home', () => {
  const home = [10, 2, 10], unit = [12, 0.3, 10], right = [1, 0];
  assert.ok(near(handSwing(0, home, unit, right).pos, home));
  const wind = handSwing(0.2 * SWING_MS, home, unit, right);
  assert.ok(wind.pos[1] > home[1] && wind.pos[0] > home[0], 'raised and cocked to the right');
  assert.ok(wind.tilt < 0);
  const hit = handSwing(CONTACT_MS, home, unit, right);
  assert.ok(near(hit.pos, [12.22, 0.3, 10]), `contact on the unit's right side: ${hit.pos}`);
  assert.ok(hit.roll > 1, 'palm side-on');
  const through = handSwing(0.55 * SWING_MS, home, unit, right);
  assert.ok(through.pos[0] < unit[0], 'carried on past the unit to the left');
  // The swing into the hit is the fast part.
  const v = (a, b) => dist(handSwing(a, home, unit, right).pos, handSwing(b, home, unit, right).pos) / (b - a);
  assert.ok(v(CONTACT_MS - 20, CONTACT_MS) > v(0.6 * SWING_MS, 0.6 * SWING_MS + 20));
  const end = handSwing(SWING_MS, home, unit, right);
  assert.ok(near(end.pos, home) && end.done);
  assert.ok(!hit.done);
  assert.ok(near(handSwing(5000, home, unit, right).pos, home));
});

test('stagger: none before the hit, out fast to ~0.35 tiles, wobbles home within 0.6 s', () => {
  assert.deepEqual(stagger(-10), { off: 0, tilt: 0, hop: 0 });
  assert.equal(stagger(0).off, 0);
  const peak = Math.max(...Array.from({ length: 60 }, (_, i) => stagger(i * 10).off));
  assert.ok(peak > 0.3 && peak <= 0.4, `peak ${peak}`);
  assert.ok(stagger(70).off > stagger(300).off && stagger(300).off > stagger(550).off);
  const tilts = Array.from({ length: 60 }, (_, i) => stagger(i * 10).tilt);
  assert.ok(tilts.some((t) => t > 0.1) && tilts.some((t) => t < -0.05), 'wobbles both ways');
  assert.deepEqual(stagger(STAGGER_MS), { off: 0, tilt: 0, hop: 0 });
});

test('drops: 5-8 for a gremlin, 3-4 for a hero, the same for the same slap', () => {
  for (let seed = 0; seed < 200; seed++) {
    const g = dropsOf(slapSeed(seed, 3)), h = dropsOf(slapSeed(seed, 3), true);
    assert.ok(g.length >= 5 && g.length <= 8, `${g.length}`);
    assert.ok(h.length >= 3 && h.length <= 4, `${h.length}`);
  }
  assert.deepEqual(dropsOf(slapSeed(41, 7)), dropsOf(slapSeed(41, 7)));
  assert.notDeepEqual(dropsOf(slapSeed(41, 7)), dropsOf(slapSeed(42, 7)));
  const counts = new Set(Array.from({ length: 100 }, (_, i) => dropsOf(i).length));
  assert.ok(counts.size >= 3, 'the count varies');
});

test('a drop arcs out along the knock, lands as a splat, the splat fades', () => {
  const d = { along: 1.2, side: 0.3, up: 1.5, size: 0.06 };
  const c = [5, 0.32, 5], dir = [-1, 0];
  assert.deepEqual(dropAt(d, -1, c, dir), { fly: null, splat: null });
  assert.ok(near(dropAt(d, 0, c, dir).fly, c));
  const up = dropAt(d, 100, c, dir).fly;
  assert.ok(up[1] > c[1] && up[0] < c[0], 'up and away along the knock');
  let ms = 0;
  while (dropAt(d, ms, c, dir).fly) ms += 5;
  assert.ok(ms > 200 && ms < 1000, `lands after ${ms} ms`);
  const s = dropAt(d, ms, c, dir).splat;
  assert.ok(s && s.fade > 0.95 && s.x < c[0]);
  assert.ok(dropAt(d, ms + SPLAT_MS / 2, c, dir).splat.fade < 0.55);
  assert.deepEqual(dropAt(d, ms + SPLAT_MS + 10, c, dir), { fly: null, splat: null });
});
