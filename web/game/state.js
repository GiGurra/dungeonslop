// The client's copy of the world: the latest snapshot, the one before it (for
// interpolation) and the tiles (sent only when they change). Pure: no DOM, no clock;
// callers pass the frame time.
import { decode } from './tiles.js';

export const TICK_MS = 100; // sim.TickHz = 10
export const UNIT = 1000; // sim.Unit: a tile in position units

export class Store {
  constructor() {
    this.cur = null;
    this.prev = null;
    this.curAt = 0;
    this.tiles = [];
    this.log = [];
    this.listeners = new Set();
  }

  // apply takes a snapshot message, received at time now (ms, the frame clock).
  // A paused game's snapshots repeat the tick: they still carry what the keeper
  // changed (the speed), so they replace cur, but keep prev and the frame clock
  // (nothing moved) and their events (none: no step ran) out of the log.
  apply(snap, now) {
    if (this.cur && snap.tick < this.cur.tick) return false; // old
    const same = this.cur && snap.tick === this.cur.tick;
    if (snap.tiles) this.tiles = snap.tiles.map(decode);
    for (const [i, g] of snap.gold || []) if (this.tiles[i]) this.tiles[i].gold = g;
    if (same) {
      this.cur = snap;
      for (const f of this.listeners) f(snap);
      return true;
    }
    this.prev = this.cur;
    this.cur = snap;
    this.curAt = now;
    for (const e of snap.events || []) {
      this.log.push(e);
      if (this.log.length > 50) this.log.shift();
    }
    for (const f of this.listeners) f(snap);
    return true;
  }

  tile(x, y) {
    const s = this.cur;
    if (!s || x < 0 || y < 0 || x >= s.w || y >= s.h) return null;
    return this.tiles[y * s.w + x];
  }

  hero(id) {
    return this.cur?.heroes.find((h) => h.id === id) || null;
  }

  // alpha is how far between prev and cur to draw at time now: 0..1. Snapshots
  // come one per tick, so the view runs one tick behind and stays smooth.
  alpha(now) {
    return Math.max(0, Math.min(1, (now - this.curAt) / TICK_MS));
  }

  // pos returns an entity's interpolated position in tiles (float), or null.
  pos(list, id, now) {
    const c = this.cur?.[list].find((e) => e.id === id);
    if (!c) return null;
    const p = this.prev?.[list].find((e) => e.id === id);
    const a = this.alpha(now);
    const from = p && Math.abs(p.x - c.x) + Math.abs(p.y - c.y) < 3 * UNIT ? p : c; // no smear across a teleport
    return { x: (from.x + (c.x - from.x) * a) / UNIT, y: (from.y + (c.y - from.y) * a) / UNIT };
  }
}
