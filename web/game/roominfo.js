// What the treasure room panel says (hud.js RoomPanel), pure (roominfo.test.mjs): the
// room a tile belongs to (a connected patch of treasure tiles, as the sim's
// treasureRoom: 4-neighbours) and its numbers.

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// treasureRoom: the tiles [{x, y}] of the treasure room at x, y (empty: not treasure).
export function treasureRoom(store, x, y) {
  const s = store.cur;
  if (!s || store.tile(x, y)?.room !== 'treasure') return [];
  const seen = new Set([y * s.w + x]);
  const queue = [[x, y]];
  for (let i = 0; i < queue.length; i++) {
    const [cx, cy] = queue[i];
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy, k = ny * s.w + nx;
      if (!seen.has(k) && store.tile(nx, ny)?.room === 'treasure') { seen.add(k); queue.push([nx, ny]); }
    }
  }
  return queue.map(([qx, qy]) => ({ x: qx, y: qy }));
}

// treasureInfo: the panel's numbers for the room at tile at, or null when there is no
// treasure there (any more). Gold per tile from snapshot.gold, caps from
// snapshot.treasure.perLevel x the tile's level.
export function treasureInfo(store, at) {
  const s = store.cur;
  const rules = s?.treasure;
  if (!at || !rules) return null;
  const tiles = treasureRoom(store, at.x, at.y);
  if (!tiles.length) return null;
  const gold = new Map((s.gold || []).map(([i, g]) => [i, g]));
  let sum = 0, cap = 0, lo = Infinity, hi = 0;
  for (const t of tiles) {
    const lv = store.tile(t.x, t.y).level || 1;
    sum += gold.get(t.y * s.w + t.x) || 0;
    cap += rules.perLevel * lv;
    lo = Math.min(lo, lv); hi = Math.max(hi, lv);
  }
  const here = store.tile(at.x, at.y);
  const missing = cap - sum;
  return {
    tiles: tiles.length,
    level: lo === hi ? `${lo}` : `${lo}-${hi}`,
    maxLevel: s.maxLevel,
    gold: sum, cap,
    tileGold: gold.get(at.y * s.w + at.x) || 0, tileCap: rules.perLevel * (here.level || 1),
    auto: !!here.auto,
    every: rules.autoEvery / 10, // s (10 ticks a second)
    coinCost: rules.coinCost,
    fillCost: missing * rules.coinCost,
  };
}
