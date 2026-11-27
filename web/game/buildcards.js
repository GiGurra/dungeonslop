// The build menu's rules for what it shows, pure (buildcards.test.mjs): which tab a
// tool is under, which tab is open, each card's state (cost, affordable, locked,
// selected) and its hover card's text. buildmenu.js draws them.
import { locked } from './tools.js';

export const TABS = [
  { id: 'rooms', label: 'Rooms' },
  { id: 'traps', label: 'Traps' },
  { id: 'actions', label: 'Actions' },
];

const ROOMS = ['pen', 'treasure', 'library', 'golem'];
const TRAPS = ['spikes'];

// tabOf: the tab a tool's card is under (anything not a room or trap is an action).
export const tabOf = (id) => (ROOMS.includes(id) ? 'rooms' : TRAPS.includes(id) ? 'traps' : 'actions');

// openTab: the tab shown, or 'closed' (the panel folded to its tab strip). The player
// picks it (a tab click, or B: cycleTab); it starts on Rooms.
export const openTab = (ui) => ui.menuTab || 'rooms';

// CYCLE: what B steps through (Shift+B backwards).
export const CYCLE = [...TABS.map((t) => t.id), 'closed'];
export function cycleTab(tab, back = false) {
  const i = CYCLE.indexOf(tab);
  return CYCLE[(i + (back ? CYCLE.length - 1 : 1)) % CYCLE.length];
}

// SLOT_KEYS: the number keys, by card position (1 is the first card, 0 the tenth).
export const SLOT_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
export const MENU_KEY = 'b';

// menuKey: what a key does to the menu: {tab, tool} to set (either may be absent), or
// null when the key is not the menu's. B cycles the tabs (closing the menu puts the
// Hand back); a number picks the open tab's card at that position (a locked '???' card
// holds its place but does nothing; with the menu closed numbers do nothing).
export function menuKey(key, shift, ui, tools, snap) {
  if (key.toLowerCase() === MENU_KEY) {
    const tab = cycleTab(openTab(ui), shift);
    return tab === 'closed' ? { tab, tool: 'hand' } : { tab };
  }
  const i = SLOT_KEYS.indexOf(key);
  if (i < 0) return null;
  const tab = openTab(ui);
  if (tab === 'closed') return {};
  const c = cards(tools, snap, ui, tab)[i];
  return c && !c.locked ? { tool: c.id } : {};
}

// roomDef: the sim's table row for a tool's room (snapshot.rooms), if it builds one.
export const roomDef = (id, snap) => snap?.rooms?.find((r) => r.name === id) || null;

// cardState: what a tool's card shows now.
export function cardState(tool, snap, ui) {
  const room = roomDef(tool.id, snap);
  const cost = room?.cost ?? tool.cost ?? 0;
  const isLocked = room ? room.unlocked === false : locked(tool.id, snap);
  return {
    id: tool.id,
    cost,
    locked: isLocked,
    affordable: !cost || (snap?.mana ?? 0) >= cost,
    selected: ui.tool === tool.id,
    maxLevel: room || cost ? snap?.maxLevel ?? 1 : 0, // 0: not a room, no level to show
  };
}

// cards: the open tab's cards, in TOOLS order, each with its number key (slotKey).
export function cards(tools, snap, ui, tab = openTab(ui)) {
  return tools.filter((t) => tabOf(t.id) === tab).map((t, i) => ({ tool: t, slotKey: SLOT_KEYS[i] || '', ...cardState(t, snap, ui) }));
}

// slots: how many card slots the panel has (the fullest tab's count); the rest of a
// tab's slots show empty sockets.
export const slots = (tools) => Math.max(...TABS.map((t) => tools.filter((x) => tabOf(x.id) === t.id).length));

const secs = (ticks) => `${+(ticks / 10).toFixed(1)} s`;

// cardInfo: the hover card for a tool: {title, hint, stats: [[label, value]], note}.
export function cardInfo(tool, snap, slotKey = '') {
  const st = cardState(tool, snap, {});
  if (st.locked) return { title: '???', hint: 'Something sleeps in the deep rock.', stats: [], note: 'Dig deeper: a relic will reveal it.' };
  const room = roomDef(tool.id, snap);
  const max = snap?.maxLevel ?? 1;
  const stats = [];
  if (st.cost) stats.push(['cost', `${st.cost} mana a tile`], ['upgrade to L', `${st.cost}×L mana`]);
  if (room?.gold) stats.push(['gold', `+${room.gold} a tile per build or upgrade`]);
  if (room && (room.harm || room.xp)) {
    stats.push(['a try', secs(room.ticks)], ['harm', `${room.harm}% of HP${room.burst ? `, ${room.burst}% up front` : ''}`]);
    stats.push(['XP', `${room.xp} per room level`]);
  }
  if (st.maxLevel || tool.id === 'upgrade') stats.push(['max level', `L${max}`]);
  if (slotKey) stats.push(['key', slotKey]);
  let note = '';
  if (st.cost && !st.affordable) note = `You have ${snap?.mana ?? 0} mana: not enough.`;
  else if (tool.id === 'upgrade') note = 'Click a room: one level up. Relics raise the max.';
  else if (tool.id === 'sell') note = 'Drag over rooms: half their mana back.';
  else if (room?.gold) note = 'Gold lures heroes in.';
  else if (room) note = 'A hero gets more XP for a stretch.';
  return { title: tool.label, hint: tool.hint, stats, note };
}
