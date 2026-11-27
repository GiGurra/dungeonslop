// What the dungeon says and plays for each snapshot. Pure and seeded: snapshots in,
// cues out ({ lines: [id], sounds: [name] }). Time is the sim tick, so cooldowns run
// with the game speed and a recorded game replays the same cues.
import { mulberry32 } from '../gen/rng.js';

// Narrator rules per event type: candidate lines, how long (ticks) before this event
// may speak again, and priority when several happen in one snapshot (higher wins).
export const RULES = {
  artifact: { lines: ['artifact1', 'artifact2', 'artifact3'], cooldown: 0, prio: 10 },
  vein: { lines: ['vein1', 'vein2'], cooldown: 300, prio: 3 },
  death: { lines: ['death1', 'death2', 'death3'], cooldown: 50, prio: 9 },
  resurrect: { lines: ['resurrect1', 'resurrect2'], cooldown: 50, prio: 9 },
  gone: { lines: ['gone1'], cooldown: 100, prio: 8 },
  levelup: { lines: ['levelup1', 'levelup2'], cooldown: 120, prio: 7 },
  firstDig: { lines: ['firstDig'], cooldown: 0, prio: 8 },
  error: { lines: ['error1', 'error2'], cooldown: 40, prio: 6 },
  broke: { lines: ['broke'], cooldown: 60, prio: 6 },
  arrive: { lines: ['arrive1', 'arrive2', 'arrive3'], cooldown: 200, prio: 5 },
  flee: { lines: ['flee1', 'flee2'], cooldown: 150, prio: 4 },
  drop: { lines: ['dropTeach'], cooldown: 300, prio: 3, chance: 0.5 },
  complete: { lines: ['complete1', 'complete2', 'complete3'], cooldown: 250, prio: 2, chance: 0.6 },
  loot: { lines: ['loot1', 'loot2'], cooldown: 300, prio: 2, chance: 0.6 },
  leave: { lines: ['leave1'], cooldown: 400, prio: 1, chance: 0.5 },
};
export const NARRATOR_GAP = 40; // ticks between any two narrator lines
export const HEART_EVERY = 12; // ticks between ambient heartbeats
export const CHATTER_EVERY = 25; // ticks between gremlin chatter while they dig

export class Narrator {
  constructor(seed = 1) {
    this.rand = mulberry32(seed);
    this.last = {}; // event type -> tick it last spoke
    this.lastLine = {}; // event type -> line id it last said (no repeats in a row)
    this.spokeAt = -Infinity;
    this.dug = false;
    this.welcomed = false;
    this.lastTick = null;
  }

  // onSnap takes a snapshot (and roomAt(x, y) -> 'pen' | 'spikes' | ... for completes)
  // and returns the cues for it.
  onSnap(snap, roomAt = () => 'none') {
    const lines = [], sounds = [];
    const t = snap.tick;
    if (this.lastTick !== null && t < this.lastTick) { // a new dungeon (reconnect): forget the old one
      this.last = {}; this.lastLine = {}; this.spokeAt = -Infinity; this.dug = false; this.lastTick = null;
    }
    const prevTick = this.lastTick;
    this.lastTick = t;
    if (!this.welcomed) {
      this.welcomed = true;
      lines.push('welcome');
      this.spokeAt = t;
    }

    // Sounds: every event gets its sound, no cooldown.
    const said = [];
    for (const e of snap.events || []) {
      switch (e.t) {
        case 'dug': sounds.push('dig'); break;
        case 'vein': sounds.push('vein'); break;
        case 'artifact': sounds.push('relic'); break;
        case 'arrive': case 'leave': sounds.push('portal'); break;
        case 'loot': sounds.push('coins'); break;
        case 'levelup': sounds.push('levelup'); break;
        case 'death': sounds.push('death'); break;
        case 'resurrect': sounds.push('resurrect'); break;
        case 'gone': sounds.push('death'); break;
        case 'flee': sounds.push('flee'); break;
        case 'error': sounds.push('error'); break;
        case 'pickup': sounds.push('grab'); break;
        case 'drop': sounds.push('thud'); break;
        case 'slap': case 'sulk': sounds.push('slap'); break;
        case 'complete': {
          const r = roomAt(e.x, e.y);
          sounds.push(r === 'spikes' ? 'spikes' : r === 'pen' ? 'scuffle' : 'complete');
          break;
        }
      }
      // Hero yelps: always, they are short and the player caused them. (Gremlins
      // don't complain: they're used to it.)
      if (e.hero && e.t === 'pickup') lines.push('heroHey');
      if (e.hero && e.t === 'drop') lines.push('heroRude');
      if (e.hero && e.t === 'slap') lines.push('heroOw');

      let kind = e.t;
      if (kind === 'dug') {
        if (this.dug) continue;
        this.dug = true;
        kind = 'firstDig';
      }
      if (kind === 'error' && /mana/.test(e.msg || '')) kind = 'broke';
      if (RULES[kind]) said.push(kind);
    }

    // Ambient: a quiet heartbeat and gremlin chatter on tick boundaries (skipped ones
    // included, so a dropped snapshot doesn't skip a beat).
    if (prevTick !== null && t > prevTick) {
      const crossed = (every) => Math.floor(t / every) > Math.floor(prevTick / every);
      if (crossed(HEART_EVERY)) sounds.push('heartbeat');
      if ((snap.digs || []).length > 0 && crossed(CHATTER_EVERY) && this.rand() < 0.6) sounds.push('chatter');
    }

    // Narrator: the highest-priority eligible event, if the gap since the last line is up.
    said.sort((a, b) => RULES[b].prio - RULES[a].prio);
    for (const kind of said) {
      const r = RULES[kind];
      const gap = kind === 'artifact' ? 0 : kind === 'firstDig' || kind === 'error' || kind === 'broke' ? 10 : NARRATOR_GAP;
      if (t - this.spokeAt < gap) break;
      if (this.last[kind] !== undefined && t - this.last[kind] < r.cooldown) continue;
      if (r.chance !== undefined && this.rand() >= r.chance) {
        this.last[kind] = t; // a skipped chance still waits a cooldown, so it stays rare
        continue;
      }
      const pool = r.lines.length > 1 ? r.lines.filter((l) => l !== this.lastLine[kind]) : r.lines;
      const line = pool[Math.floor(this.rand() * pool.length)];
      this.last[kind] = t;
      this.lastLine[kind] = line;
      this.spokeAt = t;
      lines.push(line);
      break;
    }
    return { lines, sounds };
  }
}
