// The keeper's tools and what a click or drag with one means as a command.
// Pure: a tool, the tiles dragged over and the store in, a command (or null) out.

export const TOOLS = [
  { id: 'dig', label: 'Dig', key: '1', drag: true, hint: 'mark rock for the gremlins' },
  { id: 'undig', label: 'Undig', key: '2', drag: true, hint: 'unmark rock' },
  { id: 'pen', label: 'Monster Pen', key: '3', drag: true, cost: 100, hint: 'a long fight' },
  { id: 'spikes', label: 'Spikes', key: '4', drag: true, cost: 50, hint: 'quick and sharp' },
  { id: 'treasure', label: 'Treasure', key: '5', drag: true, cost: 80, hint: 'gold lures heroes' },
  { id: 'upgrade', label: 'Upgrade', key: '6', drag: false, hint: 'harder challenge / more gold' },
  { id: 'sell', label: 'Sell', key: '7', drag: true, hint: 'half the mana back' },
  { id: 'hand', label: 'Hand', key: '8', drag: false, hint: 'pick up a hero, put them down' },
  { id: 'library', label: 'Library', key: '9', drag: true, cost: 150, hint: 'slow, safe study' },
  { id: 'golem', label: 'Golem Forge', key: '0', drag: true, cost: 250, hint: 'a brutal, rewarding fight' },
];

// locked reports whether a tool builds a room the dungeon hasn't unlocked (snapshot.locked).
export const locked = (tool, snap) => !!snap?.locked?.includes(tool);

const rect = (a, b) => ({ x0: a.x, y0: a.y, x1: b.x, y1: b.y });

// command for a finished click/drag from tile a to tile b. heroAt(tile) returns the
// id of a hero standing there (or 0).
export function commandFor(tool, a, b, store, heroAt) {
  switch (tool) {
    case 'dig':
    case 'undig':
    case 'sell':
      return { t: tool, ...rect(a, b) };
    case 'pen':
    case 'spikes':
    case 'treasure':
    case 'library':
    case 'golem':
      return { t: 'build', room: tool, ...rect(a, b) };
    case 'upgrade':
      return { t: 'upgrade', x: b.x, y: b.y };
    case 'hand': {
      if (store.cur?.hand) return { t: 'drop', x: b.x, y: b.y };
      const id = heroAt(b);
      return id ? { t: 'pickup', id } : null;
    }
  }
  return null;
}
