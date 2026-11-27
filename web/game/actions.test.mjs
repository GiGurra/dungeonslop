import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { actionList, BOUND_KEYS, keyName, CONTROLS } from './actions.js';
import { TOOLS } from './tools.js';

test('actionList: unique ids, every tool used and from the menu, B and the number keys, every bound key once', () => {
  const all = actionList();
  assert.equal(new Set(all).size, all.length);
  for (const t of TOOLS) for (const id of [`use:${t.id}`, `toolbar:${t.id}`]) assert.ok(all.includes(id), id);
  for (const k of ['b', '1', '5', '9', '0']) assert.ok(all.includes(`key:${k}`), k);
  assert.equal(new Set(BOUND_KEYS.map(keyName)).size, BOUND_KEYS.length, 'a key bound twice');
});

// The controls are tagged where they are made, so a click on one is recorded.
test('the HUD tags its controls with their action ids', () => {
  const src = ['hud.js', 'buildmenu.js', 'audio.js'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
  assert.match(src, /data-action=\$\{`toolbar:\$\{t\.id\}`\}/);
  assert.match(src, /data-action=\$\{`tab:\$\{t\.id\}`\}/);
  assert.match(src, /data-action=\$\{`speed:\$\{v\}`\}/);
  for (const c of CONTROLS) assert.ok(src.includes(`"${c}"`), `${c} not tagged`);
});
