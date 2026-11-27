import { test } from 'node:test';
import assert from 'node:assert/strict';
import { iconOps, ICON_IDS } from './icons.js';
import { TOOLS } from './tools.js';

const TAGS = ['rect', 'circle', 'ellipse', 'path', 'line'];

test('every tool has its own icon, every icon is drawing ops on the 32x32 board', () => {
  for (const t of TOOLS) assert.ok(ICON_IDS.includes(t.id), `${t.id} has no icon`);
  const seen = new Set();
  for (const id of ICON_IDS) {
    const ops = iconOps(id);
    assert.ok(ops.length >= 3, `${id}: too plain`);
    for (const [tag, a] of ops) {
      assert.ok(TAGS.includes(tag), `${id}: ${tag}`);
      for (const k of ['x', 'y', 'cx', 'cy', 'x1', 'y1', 'x2', 'y2']) {
        if (k in a) assert.ok(a[k] >= 0 && a[k] <= 32, `${id}: ${k}=${a[k]} off the board`);
      }
      if (tag === 'path') assert.match(a.d, /^M/);
    }
    const key = JSON.stringify(ops);
    assert.ok(!seen.has(key), `${id} looks like another icon`);
    seen.add(key);
  }
});

test('an unknown id gets the locked rune, and ops are fresh each call', () => {
  assert.deepEqual(iconOps('nope'), iconOps('unknown'));
  const a = iconOps('pen');
  a[0][1].fill = 'x';
  assert.notEqual(iconOps('pen')[0][1].fill, 'x');
});
