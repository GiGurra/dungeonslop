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

test('describe: hero and gremlin hand events, slaps and sulks', async () => {
  const { describe } = await import('./herotext.js');
  const name = (id) => (id === 5 ? 'Sir Reginald' : 'Someone');
  assert.equal(describe({ t: 'pickup', n: 9 }, name), 'You grab a gremlin.');
  assert.equal(describe({ t: 'pickup', hero: 5, n: 5 }, name), 'You grab Sir Reginald. "Hey!"');
  assert.match(describe({ t: 'drop', n: 9 }, name), /^You put a gremlin down/);
  assert.match(describe({ t: 'drop', hero: 5, n: 5 }, name), /Sir Reginald down/);
  assert.equal(describe({ t: 'slap', n: 9 }, name), 'You slap a gremlin. It works faster, resentfully.');
  assert.match(describe({ t: 'slap', hero: 5, n: 5 }, name), /^You slap Sir Reginald/);
  assert.equal(describe({ t: 'sulk', n: 9 }, name), 'The gremlin sulks.');
  assert.equal(describe({ t: 'tick' }, name), null);
});

test('gremlin cards and the hand summary', async () => {
  const { unitCard, heldSummary } = await import('./herotext.js');
  const s = new Store();
  s.apply({ tick: 1, w: 3, h: 1, tiles: [2, 2, 2], events: [],
    heroes: [hero({ id: 5, state: 'carried' }), hero({ id: 6, name: 'Dame Agatha' })],
    minions: [{ id: 9, state: 'digging', hp: 6, maxHp: 10, hasted: true, face: { x: 2, y: 0 } }, { id: 10, state: 'carried', hp: 10, maxHp: 10, face: { x: -1, y: -1 } }, { id: 11, state: 'sulking', hp: 1, maxHp: 10, face: { x: -1, y: -1 } }],
    held: [10, 5] }, 0);
  const g = unitCard(9, s);
  assert.equal(g.title, 'Gremlin #9');
  assert.match(g.lines[0], /^digging .* at 2,0$/);
  assert.equal(g.lines[1], 'HP 6/10');
  assert.match(g.lines.join('|'), /double time/);
  assert.match(unitCard(11, s).lines[0], /sulking/);
  assert.equal(unitCard(5, s).title, 'Sir Reginald, level 2');
  assert.equal(unitCard(99, s), null);
  assert.deepEqual(heldSummary(s), { count: 2, gremlins: 1, heroes: ['Sir Reginald'], next: 'Sir Reginald' });
  s.apply({ ...s.cur, tick: 2, held: [5, 10] }, 0);
  assert.equal(heldSummary(s).next, 'a gremlin');
  s.apply({ ...s.cur, tick: 3, held: [] }, 0);
  assert.deepEqual(heldSummary(s), { count: 0, gremlins: 0, heroes: [], next: '' });
});
