import { test } from 'node:test';
import assert from 'node:assert/strict';
import { helpRows } from './help.js';
import { BOUND_KEYS, keyName } from './actions.js';

test('the help names every bound key (the number keys as the range 1-9, 0)', () => {
  const words = helpRows().flatMap(([, rows]) => rows.map(([k]) => k)).join(' | ').toLowerCase();
  assert.ok(words.includes('1-9, 0'));
  for (const k of BOUND_KEYS) {
    const n = keyName(k).toLowerCase();
    const said = /^[0-9]$/.test(n) ? words.includes('1-9, 0')
      : n.startsWith('arrow') ? words.includes('arrows')
      : n.length === 1 ? new RegExp(`(^|[^a-z])${n}([^a-z]|$)`).test(words) : words.includes(n);
    assert.ok(said, `key ${keyName(k)} not in the help`);
  }
});
