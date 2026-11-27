// The keeper's tools and what a click or drag with one means as a command.
// Pure: a tool, the tiles dragged over and the store in, a command (or null) out.
//
// The Hand is the default tool (Dungeon Keeper style): left click on a unit picks it
// up, left click or drag on rock marks it for digging (the first tile decides: a drag
// that starts on a marked tile unmarks), right click drops what the hand holds (last
// picked first) or, with nothing held, slaps the unit under it. Right click works
// with any tool.

export const TOOLS = [
  { id: 'hand', label: 'Hand', key: '1', drag: true, hint: 'left: pick up / mark rock to dig / open a treasure room · right: drop / slap' },
  { id: 'restock', label: 'Restock', key: '2', drag: true, hint: 'refill treasure to the brim' },
  { id: 'pen', label: 'Monster Pen', key: '3', drag: true, cost: 100, hint: 'a long fight' },
  { id: 'spikes', label: 'Spikes', key: '4', drag: true, cost: 50, hint: 'quick and sharp' },
  { id: 'treasure', label: 'Treasure', key: '5', drag: true, cost: 80, hint: 'gold lures heroes' },
  { id: 'upgrade', label: 'Upgrade', key: '6', drag: false, hint: 'harder challenge / more gold' },
  { id: 'sell', label: 'Sell', key: '7', drag: true, hint: 'half the mana back' },
  { id: 'library', label: 'Library', key: '9', drag: true, cost: 150, hint: 'slow, safe study' },
  { id: 'golem', label: 'Golem Forge', key: '0', drag: true, cost: 250, hint: 'a brutal, rewarding fight' },
];

export const ROOM_TOOLS = ['pen', 'spikes', 'treasure', 'library', 'golem'];

// locked reports whether a tool builds a room the dungeon hasn't unlocked (snapshot.locked).
export const locked = (tool, snap) => !!snap?.locked?.includes(tool);

const rect = (a, b) => ({ x0: a.x, y0: a.y, x1: b.x, y1: b.y });
const same = (a, b) => a.x === b.x && a.y === b.y;

// commandFor: the command for a finished left click/drag from tile a to tile b with a
// tool. unit is the hero or gremlin id under the press (0: none).
export function commandFor(tool, a, b, store, unit = 0) {
  switch (tool) {
    case 'hand':
      if (unit && same(a, b)) return { t: 'pickup', id: unit };
      return { t: 'mark', ...rect(a, b) };
    case 'sell':
    case 'restock':
      return { t: tool, ...rect(a, b) };
    case 'pen':
    case 'spikes':
    case 'treasure':
    case 'library':
    case 'golem':
      return { t: 'build', room: tool, ...rect(a, b) };
    case 'upgrade':
      return { t: 'upgrade', x: b.x, y: b.y };
  }
  return null;
}

// rightCommand: a right click on tile b (unit: the hero or gremlin under it): drop the
// hand's top unit there, or slap the unit when the hand is empty.
export function rightCommand(b, store, unit = 0) {
  if (store.cur?.held?.length) return b ? { t: 'drop', x: b.x, y: b.y } : null;
  if (unit) return { t: 'slap', id: unit };
  return null;
}

// restockPlan previews a restock drag: every treasure tile below its cap and the
// coins that fill it, at the sim's price (snapshot.treasure). Same shape as buildPlan.
export function restockPlan(store, a, b) {
  const s = store.cur;
  const rules = s?.treasure;
  if (!s || !rules) return null;
  const gold = new Map((s.gold || []).map(([i, g]) => [i, g]));
  const tiles = [];
  let coins = 0;
  for (let y = Math.max(0, Math.min(a.y, b.y)); y <= Math.min(s.h - 1, Math.max(a.y, b.y)); y++) {
    for (let x = Math.max(0, Math.min(a.x, b.x)); x <= Math.min(s.w - 1, Math.max(a.x, b.x)); x++) {
      const t = store.tile(x, y);
      const cap = t?.room === 'treasure' ? rules.perLevel * t.level : 0;
      const missing = cap ? Math.max(0, cap - (gold.get(y * s.w + x) || 0)) : 0;
      coins += missing;
      tiles.push({ x, y, ok: missing > 0 });
    }
  }
  const count = tiles.filter((t) => t.ok).length;
  const cost = coins * rules.coinCost;
  return { tiles, count, coins, cost, mana: s.mana, afford: count > 0 && cost <= s.mana, need: Math.max(0, cost - s.mana) };
}

// treasureAt: the tile at t when it is a treasure room (a Hand click there opens the
// room's panel: auto-restock), else null.
export const treasureAt = (store, t) => (t && store.tile(t.x, t.y)?.room === 'treasure' ? t : null);

// buildPlan previews a room drag from a to b: which tiles take the room (dug floor
// without a room: the sim's rule, cmd.go "build") and what it costs at the sim's own
// price (snapshot.rooms). {tiles: [{x, y, ok}], count, cost, mana, afford, need}.
export function buildPlan(store, a, b, room) {
  const s = store.cur;
  const def = s?.rooms?.find((r) => r.name === room);
  if (!s || !def) return null;
  const tiles = [];
  for (let y = Math.max(0, Math.min(a.y, b.y)); y <= Math.min(s.h - 1, Math.max(a.y, b.y)); y++) {
    for (let x = Math.max(0, Math.min(a.x, b.x)); x <= Math.min(s.w - 1, Math.max(a.x, b.x)); x++) {
      const t = store.tile(x, y);
      tiles.push({ x, y, ok: !!t && t.kind === 'floor' && t.room === 'none' });
    }
  }
  const count = tiles.filter((t) => t.ok).length;
  const cost = count * def.cost;
  return { tiles, count, cost, mana: s.mana, afford: count > 0 && cost <= s.mana, need: Math.max(0, cost - s.mana) };
}
