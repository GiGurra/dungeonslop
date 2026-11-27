// The tile wire format (sim.Tile.Code): kind + room*8 + level*64 + mark*1024 + auto*2048.
// The name lists mirror internal/sim (kindNames, Rooms); TestJSMirrorsSim pins them.

export const KINDS = ['bedrock', 'rock', 'floor', 'heart', 'portal', 'gold', 'artifact'];
export const ROOMS = ['none', 'pen', 'spikes', 'treasure', 'library', 'golem'];

export function decode(code) {
  return {
    kind: KINDS[code & 7],
    room: ROOMS[(code >> 3) & 7],
    level: (code >> 6) & 15,
    mark: (code & 1024) !== 0,
    auto: (code & 2048) !== 0, // treasure: auto-restock on
  };
}

export const walkable = (t) => t.kind === 'floor' || t.kind === 'heart' || t.kind === 'portal';
