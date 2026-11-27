import { test } from 'node:test';
import assert from 'node:assert/strict';
import { helpRows } from './help.js';
import { TOOLS } from './tools.js';
import { BOUND_KEYS, keyName } from './actions.js';

test('the help names every tool key and every bound key', () => {
  const keys = helpRows().flatMap(([, rows]) => rows.map(([k]) => k)).join(' | ');
  const toolRow = helpRows().flatMap(([, rows]) => rows).find(([, what]) => what.startsWith('pick a tool'));
  for (const t of TOOLS) assert.ok(toolRow[0].split('/').includes(t.key), `tool key ${t.key}`);
  const words = keys.toLowerCase();
  for (const k of BOUND_KEYS) {
    const n = keyName(k).toLowerCase();
    const said = n.startsWith('arrow') ? words.includes('arrows') : n.length === 1 ? new RegExp(`(^|[^a-z])${n}([^a-z]|$)`).test(words) : words.includes(n);
    assert.ok(said, `key ${keyName(k)} not in the help`);
  }
});
