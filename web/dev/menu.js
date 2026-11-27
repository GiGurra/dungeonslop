// Build menu gallery: the menu (game/buildmenu.js) in fixed states, hover cards shown,
// for eyes and screenshots: rich, poor, locked rooms, each tab.
import { h, render } from 'preact';
import htm from 'htm';
import { BuildMenu } from '../game/buildmenu.js';

const html = htm.bind(h);
const ROOMS = [
  { name: 'pen', cost: 100, ticks: 30, harm: 40, xp: 12, unlocked: true },
  { name: 'spikes', cost: 50, ticks: 10, harm: 35, xp: 8, burst: 60, unlocked: true },
  { name: 'treasure', cost: 80, ticks: 5, gold: 3, unlocked: true },
  { name: 'library', cost: 150, ticks: 50, harm: 8, xp: 7, unlock: 'library', unlocked: true },
  { name: 'golem', cost: 250, ticks: 40, harm: 55, xp: 22, unlock: 'golem', unlocked: false },
];
const ui = (tool) => ({ tool, listeners: new Set(), setTool() {}, changed() {} });
const HEROES = [{ id: 5, name: 'Sir Reginald' }, { id: 6, name: 'Dame Agatha the Unwise' }];
const store = (mana, held = []) => ({ cur: { mana, maxLevel: 4, locked: ['golem'], rooms: ROOMS, held, heroes: HEROES }, hero: (id) => HEROES.find((x) => x.id === id) || null });
const CASES = [
  ['rooms, 400 mana, the pen hovered, 3 gremlins and 2 heroes in hand', store(400, [10, 11, 5, 12, 6]), 'pen', { id: 'pen', x: 60 }],
  ['rooms, 120 mana: library and golem out of reach, the locked golem hovered', store(120), 'treasure', { id: 'golem', x: 320 }],
  ['traps, a gremlin in hand', store(400, [10]), 'spikes', { id: 'spikes', x: 60 }],
  ['actions', store(400), 'upgrade', { id: 'upgrade', x: 150 }],
];
render(html`${CASES.map(([title, st, tool, hover]) => html`
  <h1>${title}</h1>
  <div class="stage"><${BuildMenu} store=${st} ui=${ui(tool)} hover=${hover} /></div>`)}`, document.getElementById('root'));
