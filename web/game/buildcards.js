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

// openTab: the tab shown. It follows the tool (picking one by key opens its tab) until
// the player opens another tab by hand (ui.menuTab, picked while ui.menuTabTool was
// the tool); picking a tool again then wins.
export function openTab(ui) {
  if (ui.menuTab && ui.menuTabTool === ui.tool) return ui.menuTab;
  return tabOf(ui.tool);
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

// cards: the open tab's cards, in TOOLS order.
export function cards(tools, snap, ui, tab = openTab(ui)) {
  return tools.filter((t) => tabOf(t.id) === tab).map((t) => ({ tool: t, ...cardState(t, snap, ui) }));
}

// slots: how many card slots the panel has (the fullest tab's count); the rest of a
// tab's slots show empty sockets.
export const slots = (tools) => Math.max(...TABS.map((t) => tools.filter((x) => tabOf(x.id) === t.id).length));

const secs = (ticks) => `${+(ticks / 10).toFixed(1)} s`;

// cardInfo: the hover card for a tool: {title, hint, stats: [[label, value]], note}.
export function cardInfo(tool, snap) {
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
  stats.push(['key', tool.key]);
  let note = '';
  if (st.cost && !st.affordable) note = `You have ${snap?.mana ?? 0} mana: not enough.`;
  else if (tool.id === 'upgrade') note = 'Click a room: one level up. Relics raise the max.';
  else if (tool.id === 'sell') note = 'Drag over rooms: half their mana back.';
  else if (room?.gold) note = 'Gold lures heroes in.';
  else if (room) note = 'A hero gets more XP for a stretch.';
  return { title: tool.label, hint: tool.hint, stats, note };
}
