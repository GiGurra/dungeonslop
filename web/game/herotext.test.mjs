import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './state.js';
import { heroStatus, heroCard, moodWord } from './herotext.js';

const hero = (o = {}) => ({ id: 5, name: 'Sir Reginald', lvl: 2, xp: 30, next: 80, hp: 40, maxHp: 75, gold: 0, mood: 0, state: 'seeking', target: -1, reach: 3, ...o });

function store() {
  const s = new Store();
  // 3x1: floor, a pen (floor + pen*8), spikes (floor + spikes*8)
  s.apply({ tick: 1, w: 3, h: 1, tiles: [2, 2 + 8, 2 + 16], heroes: [], minions: [], events: [] }, 0);
  return s;
}

test('status names the room a hero is after', () => {
  const st = store();
  assert.equal(heroStatus(hero(), st), 'looking for trouble');
  assert.equal(heroStatus(hero({ target: 1 }), st), 'off to the monster pen');
  assert.equal(heroStatus(hero({ state: 'attempting', target: 2 }), st), 'in the spikes');
  assert.equal(heroStatus(hero({ state: 'carried' }), st), 'in your hand');
  assert.equal(heroStatus(hero({ state: 'gone' }), st), 'gone for good');
});

test('the card has name, level, reach and mood; the dead get no HP line', () => {
  const c = heroCard(hero({ mood: 4, gold: 12 }), store());
  assert.equal(c.title, 'Sir Reginald, level 2');
  assert.ok(c.lines.some((l) => l.includes('up to L3')));
  assert.ok(c.lines.some((l) => l.includes('thrilled')));
  assert.ok(c.lines.some((l) => l.includes('12 gold')));
  assert.ok(!heroCard(hero({ state: 'dead' }), store()).lines.some((l) => l.startsWith('HP')));
  assert.equal(moodWord(-5), '😫 miserable');
});
