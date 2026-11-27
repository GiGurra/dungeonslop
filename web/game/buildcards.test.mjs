import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TABS, tabOf, openTab, cycleTab, CYCLE, menuKey, SLOT_KEYS, cardState, cards, cardInfo, slots } from './buildcards.js';
import { TOOLS } from './tools.js';

const tool = (id) => TOOLS.find((t) => t.id === id) || { id, label: id, hint: id };
const ROOMS = [
  { name: 'pen', cost: 100, ticks: 30, harm: 40, xp: 12, unlocked: true },
  { name: 'spikes', cost: 50, ticks: 10, harm: 35, xp: 8, burst: 60, unlocked: true },
  { name: 'treasure', cost: 80, ticks: 5, gold: 3, unlocked: true },
  { name: 'library', cost: 150, ticks: 50, harm: 8, xp: 7, unlock: 'library', unlocked: false },
  { name: 'golem', cost: 250, ticks: 40, harm: 55, xp: 22, unlock: 'golem', unlocked: false },
];
const snap = (o = {}) => ({ mana: 120, maxLevel: 3, locked: ['library', 'golem'], rooms: ROOMS, ...o });

test('tabs: rooms, traps, actions; every tool lands in one', () => {
  assert.deepEqual(TABS.map((t) => t.id), ['rooms', 'traps', 'actions']);
  assert.equal(tabOf('pen'), 'rooms');
  assert.equal(tabOf('golem'), 'rooms');
  assert.equal(tabOf('spikes'), 'traps');
  assert.equal(tabOf('upgrade'), 'actions');
  assert.equal(tabOf('sell'), 'actions');
  assert.equal(tabOf('hand'), 'actions');
  const all = TABS.flatMap((t) => cards(TOOLS, snap(), { tool: 'hand' }, t.id).map((c) => c.id));
  assert.deepEqual([...all].sort(), TOOLS.map((t) => t.id).sort());
});

test('openTab: Rooms until the player picks; B cycles Rooms, Traps, Actions, closed (Shift+B back)', () => {
  assert.equal(openTab({ tool: 'spikes' }), 'rooms');
  assert.equal(openTab({ menuTab: 'closed' }), 'closed');
  assert.deepEqual(CYCLE, ['rooms', 'traps', 'actions', 'closed']);
  assert.equal(cycleTab('rooms'), 'traps');
  assert.equal(cycleTab('closed'), 'rooms');
  assert.equal(cycleTab('rooms', true), 'closed');
  assert.equal(cycleTab('actions', true), 'traps');
});

test('menuKey: B cycles (closing puts the Hand back), numbers pick by position in the open tab', () => {
  const snapL = snap(); // library and golem locked
  const ui = { tool: 'pen', menuTab: 'rooms' };
  assert.deepEqual(menuKey('b', false, ui, TOOLS, snapL), { tab: 'traps' });
  assert.deepEqual(menuKey('B', true, ui, TOOLS, snapL), { tab: 'closed', tool: 'hand' });
  assert.deepEqual(menuKey('b', false, { tool: 'pen', menuTab: 'actions' }, TOOLS, snapL), { tab: 'closed', tool: 'hand' });
  // Rooms: pen, treasure, library (locked), golem (locked).
  assert.deepEqual(menuKey('1', false, ui, TOOLS, snapL), { tool: 'pen' });
  assert.deepEqual(menuKey('2', false, ui, TOOLS, snapL), { tool: 'treasure' });
  assert.deepEqual(menuKey('3', false, ui, TOOLS, snapL), {}, 'a locked card holds its place, does nothing');
  assert.deepEqual(menuKey('3', false, ui, TOOLS, snap({ rooms: ROOMS.map((r) => ({ ...r, unlocked: true })) })), { tool: 'library' });
  assert.deepEqual(menuKey('9', false, ui, TOOLS, snapL), {}, 'no card there');
  assert.deepEqual(menuKey('1', false, { tool: 'pen', menuTab: 'traps' }, TOOLS, snapL), { tool: 'spikes' });
  const acts = cards(TOOLS, snapL, { menuTab: 'actions' });
  assert.deepEqual(menuKey('2', false, { tool: 'pen', menuTab: 'actions' }, TOOLS, snapL), { tool: acts[1].id });
  assert.deepEqual(menuKey('1', false, { tool: 'pen', menuTab: 'closed' }, TOOLS, snapL), {}, 'closed: numbers do nothing');
  assert.equal(menuKey('x', false, ui, TOOLS, snapL), null);
  assert.equal(menuKey('Escape', false, ui, TOOLS, snapL), null);
});

test('cards carry their number key by position; 0 is the tenth', () => {
  assert.deepEqual(cards(TOOLS, snap(), { menuTab: 'rooms' }).map((c) => c.slotKey), ['1', '2', '3', '4']);
  assert.equal(SLOT_KEYS[9], '0');
});

test('cardState: cost, affordable, locked, selected, level', () => {
  const ui = { tool: 'pen' };
  assert.deepEqual(cardState(tool('pen'), snap(), ui), { id: 'pen', cost: 100, locked: false, affordable: true, selected: true, maxLevel: 3 });
  const g = cardState(tool('golem'), snap(), ui);
  assert.equal(g.locked, true);
  assert.equal(g.affordable, false);
  assert.equal(g.selected, false);
  assert.equal(cardState(tool('pen'), snap({ mana: 99 }), ui).affordable, false);
  assert.equal(cardState(tool('pen'), snap({ mana: 100 }), ui).affordable, true);
  const up = cardState(tool('upgrade'), snap({ mana: 0 }), ui);
  assert.equal(up.cost, 0);
  assert.equal(up.affordable, true);
  assert.equal(up.maxLevel, 0);
  // Before snapshot.rooms: the tool's own cost and snapshot.locked.
  const old = { mana: 120, maxLevel: 2, locked: ['library'] };
  assert.equal(cardState(tool('library'), old, ui).locked, true);
  assert.equal(cardState(tool('library'), old, ui).cost, 150);
  assert.equal(cardState(tool('golem'), old, ui).locked, false);
  // The room table wins over snapshot.locked.
  assert.equal(cardState(tool('library'), snap({ locked: [], rooms: ROOMS }), ui).locked, true);
});

test('cards: the open tab only, in tool order', () => {
  assert.deepEqual(cards(TOOLS, snap(), { tool: 'pen' }).map((c) => c.id), ['pen', 'treasure', 'library', 'golem']);
  assert.deepEqual(cards(TOOLS, snap(), { tool: 'pen', menuTab: 'traps' }).map((c) => c.id), ['spikes']);
});

test('cardInfo: the room numbers, mystery when locked, a warning when poor', () => {
  const text = (i) => [i.title, i.hint, ...i.stats.map((r) => r.join(': ')), i.note].join('\n');
  const p = text(cardInfo(tool('pen'), snap(), '1'));
  assert.match(p, /cost: 100 mana a tile/);
  assert.match(p, /a try: 3 s/);
  assert.match(p, /harm: 40% of HP/);
  assert.match(p, /XP: 12 per room level/);
  assert.match(p, /max level: L3/);
  assert.match(p, /key: 1/);
  assert.doesNotMatch(text(cardInfo(tool('pen'), snap())), /key:/);
  assert.doesNotMatch(p, /not enough/);
  assert.match(text(cardInfo(tool('spikes'), snap())), /60% up front/);
  assert.match(text(cardInfo(tool('treasure'), snap())), /\+3 a tile/);
  assert.match(cardInfo(tool('pen'), snap({ mana: 10 })).note, /You have 10 mana: not enough/);
  const g = cardInfo(tool('golem'), snap());
  assert.equal(g.title, '???');
  assert.doesNotMatch(text(g), /250/);
  assert.match(text(cardInfo(tool('upgrade'), snap())), /max level: L3/);
});

test('slots: the most cards any tab has, so the panel keeps its width', () => {
  assert.equal(slots(TOOLS), Math.max(...TABS.map((t) => TOOLS.filter((x) => tabOf(x.id) === t.id).length)));
  assert.equal(slots([{ id: 'pen' }, { id: 'golem' }, { id: 'spikes' }]), 2);
});
