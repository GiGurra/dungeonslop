import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tileColor, toMap, fromMap } from './minimap.js';
import { camera, footprint } from '../engine/camera.js';

const t = (kind, room = 'none', mark = false) => ({ kind, room, mark, level: 1 });

test('tileColor: rooms over kinds, marks show, deep rock is darker, relics hide', () => {
  assert.deepEqual(tileColor(t('floor', 'pen'), 5), tileColor(t('floor', 'pen'), 50));
  assert.notDeepEqual(tileColor(t('floor', 'pen'), 5), tileColor(t('floor'), 5));
  assert.deepEqual(tileColor(t('rock', 'none', true), 5), [230, 180, 60]);
  const shallow = tileColor(t('rock'), 5), deep = tileColor(t('rock'), 80);
  assert.ok(deep[0] < shallow[0]);
  assert.deepEqual(tileColor(t('artifact'), 40), tileColor(t('rock'), 40));
  assert.deepEqual(tileColor(null, 0), [0, 0, 0]);
});

test('minimap px <-> tiles round trip', () => {
  assert.deepEqual(fromMap(...toMap(7.5, 33.25, 3), 3), [7.5, 33.25]);
});

test('footprint: the view covers its target; wider at the top of the screen (farther)', () => {
  const c = camera({ tx: 20, tz: 30 });
  const f = footprint(c, 1.6);
  const xs = f.map((p) => p[0]), zs = f.map((p) => p[1]);
  assert.ok(Math.min(...xs) < 20 && Math.max(...xs) > 20 && Math.min(...zs) < 30 && Math.max(...zs) > 30);
  const bottom = f[1][0] - f[0][0], top = f[2][0] - f[3][0];
  assert.ok(top > bottom);
  assert.ok(f[3][1] < f[0][1]); // the top edge is further up the map (smaller z)
  // Looking almost level, the far corners are cut off at maxDist.
  const flat = footprint(camera({ tx: 0, tz: 0, pitch: 0.2, fov: 1.2 }), 1, 50);
  for (const p of flat) assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]));
});
