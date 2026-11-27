// What the 3D view draws, as data: the tile cells for the grid mesh, the static
// decoration (room props, torches) and the moving things (figures, the heart, the
// portal, the hand), as box instances and lights. Pure: store and time in, data out,
// so it is testable headless (game/scene.test.mjs); game/render3d.js only uploads it.
import { matOf, depthOf, MAT } from '../assets/materials.js';
import { HERO, GREMLIN, HAND } from '../assets/models.js';
import { walkable } from './tiles.js';
import { chain, translate, rotY, rotX, rotZ } from '../engine/math.js';
import { Boxes } from '../engine/boxes.js';
import { SWING_MS, CONTACT_MS, SLAP_FX_MS, rightOf, handSwing, stagger, dropsOf, dropAt, slapSeed } from './slap.js';

export const DIG_TICKS = 15; // sim.DigTicks: work per dug tile at depth 0
export const digTicksAt = (d) => DIG_TICKS + 15 * d; // sim.DigTicksAt
export const WALL = 1; // block height in tiles
const SEED = 0x5eed; // the decoration's seed (torches, coins)

// hash gives a stable 0..1 per (x, y, salt).
export function hash(x, y, s = 0) {
  let h = (x * 374761393 + y * 668265263 + (s + SEED) * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const solid = (t) => !t || !walkable(t); // rock of every kind: a raised block

// cellsOf returns the gridMesh cell function for the store's tiles.
export function cellsOf(store) {
  const s = store.cur;
  const digs = new Map((s?.digs || []).map(([i, n]) => [i, n]));
  return (x, z) => {
    const t = store.tile(x, z);
    const i = z * s.w + x;
    const work = digs.get(i);
    return {
      h: solid(t) ? WALL : 0,
      mat: onDais(s, x, z, t) ? MAT.heart : matOf(t),
      a: [t.mark ? 1 : 0, t.level || 0, work ? 1 - work / digTicksAt(depthOf(z)) : 0],
    };
  };
}

// onDais: plain floor next to the Heart is part of its fleshy dais (3x3).
export const onDais = (s, x, z, t) =>
  t && t.kind === 'floor' && (!t.room || t.room === 'none') && Math.abs(x - s.heart.x) <= 1 && Math.abs(z - s.heart.y) <= 1;

// meshKey changes whenever the tile mesh must be rebuilt.
export function meshKey(store) {
  const s = store.cur;
  if (!s) return '';
  return `${s.tilesVer}|${(s.digs || []).map(([i, n]) => i * 64 + n).join(',')}`;
}

const DIRS = [[0, -1], [-1, 0], [1, 0], [0, 1]];

// torches: wall torches where a floor tile meets rock. A torch's place depends only on
// its own tile and wall (a lattice + seeded hash), so digging elsewhere never moves it.
export function torches(store) {
  const s = store.cur, out = [];
  for (let z = 0; z < s.h; z++) {
    for (let x = 0; x < s.w; x++) {
      const t = store.tile(x, z);
      if (!walkable(t) || (x + z) % 3 !== 0) continue;
      for (let d = 0; d < 4; d++) {
        const [dx, dz] = DIRS[d];
        const n = store.tile(x + dx, z + dz);
        if (!n || n.kind !== 'rock' || hash(x, z, d) > 0.55) continue;
        out.push({ x: x + 0.5 + dx * 0.47, y: 0.7, z: z + 0.5 + dz * 0.47, dx, dz });
        break;
      }
    }
  }
  return out;
}

const TORCH_LIGHT = [1.0, 0.55, 0.22];

// decor: the static props (rebuilt with the mesh): {boxes, lights}.
export function decor(store) {
  const s = store.cur, b = new Boxes(), lights = [];
  for (const t of torches(store)) {
    const f = chain(translate(t.x, t.y, t.z), rotY(Math.atan2(t.dx, t.dz)), rotX(-0.35));
    b.push(f, [0, -0.08, 0], [0.05, 0.22, 0.05], [0.3, 0.2, 0.1]);
    b.push(f, [0, 0.06, 0], [0.09, 0.06, 0.09], [0.25, 0.25, 0.28]);
    b.push(f, [0, 0.14, 0], [0.07, 0.1, 0.07], [1.0, 0.6, 0.15], 1);
    lights.push({ p: [t.x - t.dx * 0.35, t.y + 0.15, t.z - t.dz * 0.35], r: 5.5, col: TORCH_LIGHT, flicker: 0.3 });
  }
  // The Heart's chamber: a pillar with a glowing crystal at each corner of its dais.
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = s.heart.x + dx, z = s.heart.y + dz;
    if (!onDais(s, x, z, store.tile(x, z))) continue;
    const cx = x + 0.5 - dx * 0.1, cz = z + 0.5 - dz * 0.1;
    b.push(null, [cx, 0.05, cz], [0.32, 0.1, 0.32], [0.3, 0.22, 0.22]);
    b.push(null, [cx, 0.4, cz], [0.18, 0.7, 0.18], [0.35, 0.26, 0.25]);
    b.push(null, [cx, 0.78, cz], [0.26, 0.06, 0.26], [0.3, 0.22, 0.22]);
    b.push(chain(translate(cx, 0.92, cz), rotY(0.785)), [0, 0, 0], [0.1, 0.2, 0.1], [1.0, 0.2, 0.3], 0.9);
  }
  const tile = (x, z) => store.tile(x, z);
  for (let z = 0; z < s.h; z++) {
    for (let x = 0; x < s.w; x++) {
      const t = tile(x, z);
      const lv = Math.max(1, t.level || 1);
      if (t.room === 'spikes') {
        const ht = 0.14 + 0.04 * lv;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
          const cx = x + 0.2 + i * 0.3, cz = z + 0.2 + j * 0.3;
          b.push(null, [cx, ht * 0.35, cz], [0.07, ht * 0.7, 0.07], [0.45, 0.45, 0.5]);
          b.push(chain(translate(cx, ht * 0.75, cz), rotY(0.785)), [0, 0, 0], [0.035, ht * 0.5, 0.035], [0.85, 0.85, 0.92], 0.1);
        }
      } else if (t.room === 'pen') {
        // Bars along the pen's rim facing open floor, a gap in the middle for the door.
        for (let d = 0; d < 4; d++) {
          const [dx, dz] = DIRS[d];
          const n = tile(x + dx, z + dz);
          if (!n || n.room === 'pen' || solid(n)) continue;
          const ex = x + 0.5 + dx * 0.46, ez = z + 0.5 + dz * 0.46;
          const ht = 0.45 + 0.05 * lv;
          for (let k = 0; k < 7; k++) {
            const o = -0.42 + k * 0.14;
            if (Math.abs(o) < 0.1 && hash(x, z, 9 + d) < 0.5) continue; // the door
            b.push(null, [ex + dz * o, ht / 2, ez + dx * o], [0.035, ht, 0.035], [0.3, 0.3, 0.33]);
          }
          b.push(null, [ex, ht, ez], [dz ? 0.95 : 0.05, 0.05, dx ? 0.95 : 0.05], [0.25, 0.22, 0.2]);
        }
      } else if (t.room === 'treasure' && t.gold) {
        const pile = goldPile(t.gold, x * 131 + z);
        for (const l of pile.body) b.push(null, [x + 0.5, l.y, z + 0.5], [l.w, l.h, l.w], GOLD_BODY, 0.15);
        for (const c of pile.coins) {
          b.push(chain(translate(x + 0.5 + c.x, c.y, z + 0.5 + c.z), rotY(c.yaw), rotX(c.tilt)), [0, 0, 0], [0.11, 0.035, 0.11], GOLD_COIN, 0.2);
        }
        lights.push({ p: [x + 0.5, 0.3 + pile.height, z + 0.5], r: 1.2 + 1.6 * pile.k, col: [0.5, 0.38, 0.08], flicker: 0 });
      } else if (t.room === 'library') {
        library(b, lights, x, z, lv, tile);
      } else if (t.room === 'golem') {
        forge(b, lights, x, z, lv);
      }
    }
  }
  return { boxes: b, lights };
}

const GOLD_COIN = [1.0, 0.78, 0.2], GOLD_BODY = [0.85, 0.62, 0.14];
export const PILE_FULL = 54; // the most coins a treasure tile holds (sim: 6 per level, L9)

// goldPile: a treasure tile's heap of n coins, in tile-local units (centre 0, 0):
// a few coins strewn on the floor grow into a cone, then a big heap that fills the
// tile. {k: 0..1 how full, height, body: stepped gold layers under the coins
// [{y, w, h}], coins: [{x, y, z, yaw, tilt}] on the heap's surface}. Seeded (seed:
// the tile), so a heap only changes when its coin count does.
export function goldPile(n, seed) {
  const k = Math.min(1, Math.max(0, n) / PILE_FULL);
  const R = 0.16 + 0.26 * Math.sqrt(k); // the heap's foot
  const H = 0.03 + 0.5 * k ** 0.8; // its peak
  const surf = (r) => H * Math.max(0, 1 - r / R); // a cone
  const body = [];
  const L = n >= 12 ? Math.round(3 + 7 * k) : 0; // small piles are just coins
  for (let i = 0; i < L; i++) {
    const h0 = (H * i) / L, h1 = (H * (i + 1)) / L;
    body.push({ y: (h0 + h1) / 2 - 0.02, w: 2 * R * (1 - h1 / H) + 0.06, h: h1 - h0 });
  }
  const coins = [];
  const shown = Math.min(n, PILE_FULL); // the body carries the bulk under them
  for (let i = 0; i < shown; i++) {
    const a = hash(seed, i, 41) * 6.283, r = R * Math.sqrt(hash(seed, i, 42));
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    coins.push({ x, z, y: surf(r) + 0.02, yaw: a, tilt: (hash(seed, i, 43) - 0.5) * (0.3 + 1.2 * k) });
  }
  return { k, height: H, body, coins };
}

const BOOKS = [[0.5, 0.12, 0.1], [0.15, 0.3, 0.15], [0.12, 0.18, 0.45], [0.55, 0.45, 0.2], [0.35, 0.15, 0.4]];

// library: shelves of books against the walls, a reading desk and a candle in the open.
function library(b, lights, x, z, lv, tile) {
  let wall = -1;
  for (let d = 0; d < 4; d++) if (solid(tile(x + DIRS[d][0], z + DIRS[d][1]))) { wall = d; break; }
  if (wall >= 0) {
    const [dx, dz] = DIRS[wall];
    const f = chain(translate(x + 0.5 + dx * 0.36, 0, z + 0.5 + dz * 0.36), rotY(Math.atan2(-dx, -dz)));
    b.push(f, [0, 0.4, -0.04], [0.9, 0.8, 0.2], [0.28, 0.16, 0.08]);
    for (let shelf = 0; shelf < 3; shelf++) {
      for (let i = 0; i < 7; i++) {
        const ht = 0.14 + 0.07 * hash(x * 7 + i, z, shelf);
        const col = BOOKS[Math.floor(hash(x, z * 5 + i, shelf + 3) * BOOKS.length)];
        b.push(f, [-0.36 + i * 0.12, 0.07 + shelf * 0.25 + ht / 2, 0.08], [0.09, ht, 0.12], col);
      }
    }
  } else if (hash(x, z, 21) < 0.5) {
    b.push(null, [x + 0.5, 0.18, z + 0.5], [0.08, 0.36, 0.08], [0.3, 0.18, 0.09]);
    b.push(chain(translate(x + 0.5, 0.38, z + 0.5), rotX(-0.4)), [0, 0, 0], [0.34, 0.03, 0.26], [0.3, 0.18, 0.09]);
    b.push(chain(translate(x + 0.5, 0.41, z + 0.5), rotX(-0.4)), [0, 0, 0], [0.3, 0.02, 0.2], [0.9, 0.86, 0.72], 0.2);
  }
  if (hash(x, z, 22) < 0.4 + 0.1 * lv) {
    const cx = x + 0.2 + 0.6 * hash(x, z, 23), cz = z + 0.2 + 0.6 * hash(x, z, 24);
    b.push(null, [cx, 0.06, cz], [0.05, 0.12, 0.05], [0.92, 0.9, 0.8]);
    b.push(null, [cx, 0.15, cz], [0.03, 0.05, 0.03], [1.0, 0.85, 0.4], 1);
    lights.push({ p: [cx, 0.4, cz], r: 2.6, col: [0.7, 0.55, 0.25], flicker: 0.35 });
  }
}

// forge: anvils, dormant stone golems, and the forge's red heat.
function forge(b, lights, x, z, lv) {
  const h = hash(x, z, 31);
  const cx = x + 0.5, cz = z + 0.5, yaw = hash(x, z, 32) * 6.283;
  const f = chain(translate(cx, 0, cz), rotY(yaw));
  if (h < 0.35) { // an anvil
    b.push(f, [0, 0.08, 0], [0.18, 0.16, 0.14], [0.22, 0.2, 0.2]);
    b.push(f, [0, 0.2, 0], [0.34, 0.08, 0.16], [0.3, 0.3, 0.32]);
    b.push(f, [0.2, 0.21, 0], [0.1, 0.05, 0.08], [0.3, 0.3, 0.32]);
  } else if (h < 0.6) { // a dormant golem, bigger at higher levels
    const k = 0.8 + 0.1 * lv;
    const stone = [0.42, 0.4, 0.37];
    b.push(f, [0, 0.18 * k, 0], [0.4 * k, 0.36 * k, 0.3 * k], stone);
    b.push(f, [0, 0.42 * k, 0.02], [0.24 * k, 0.16 * k, 0.22 * k], stone);
    b.push(f, [-0.26 * k, 0.16 * k, 0], [0.12 * k, 0.32 * k, 0.14 * k], stone);
    b.push(f, [0.26 * k, 0.16 * k, 0], [0.12 * k, 0.32 * k, 0.14 * k], stone);
    b.push(f, [0, 0.44 * k, 0.13 * k], [0.14 * k, 0.03 * k, 0.01], [1.0, 0.45, 0.1], 1);
  }
  if ((x + z) % 2 === 0) lights.push({ p: [cx, 0.3, cz], r: 2.8, col: [0.9, 0.3, 0.08], flicker: 0.2 });
}

// facing: the yaw a figure faces, from its motion (keeps last when standing still).
export function facing(prev, cur, last = 0) {
  if (!prev || !cur) return last;
  const dx = cur.x - prev.x, dz = cur.y - prev.y;
  return Math.abs(dx) + Math.abs(dz) < 1e-6 ? last : Math.atan2(dx, dz);
}

// turnToward eases an angle toward a target by fraction k (0..1) the short way round.
export function turnToward(cur, target, k) {
  let d = (target - cur) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return cur + d * k;
}

// workYaw is the yaw from a unit at p (tiles) to the centre of the tile it works on
// (face, from the sim; x < 0: none), or null.
export function workYaw(p, face) {
  if (!face || face.x < 0) return null;
  return Math.atan2(face.x + 0.5 - p.x, face.y + 0.5 - p.y);
}

// handPose: the hand's lift, tilt and swing for its state: 'idle', 'ready' (hovering
// a unit it could slap: a wiggling wind-up) or a slap just clicked (since: ms ago),
// held cocked until the sim's slap event drives the swing (dynamic, slap.js).
export function handPose(state, t, since = Infinity) {
  if (since < SLAP_MS) return { lift: 0.45, tilt: -1.1, wiggle: 0 }; // cocked, until the sim's slap starts the swing (slap.js)
  if (state === 'ready') return { lift: 0.5, tilt: -1.0 + 0.12 * Math.sin(t * 18), wiggle: 0.15 * Math.sin(t * 9) };
  return { lift: 0, tilt: 0, wiggle: 0 };
}
export const SLAP_MS = 260;

// pick returns the vary choice for a figure: the model's list, seeded by id.
const pickVar = (model, name, id) => { const l = model.vary[name]; return l[Math.floor(hash(id, 7, name.length) * l.length)]; };

// figure pushes a posed box model: at p (x, y, z), facing yaw, swing phase ph and amount
// amp (walking), work: a fast arm swing (digging, fighting); extra: frame after the base.
export function figure(b, model, id, p, yaw, o = {}) {
  const { ph = 0, amp = 0, work = 0, extra = null, tint = null, emit = 0, size = 1 } = o;
  let base = chain(translate(p[0], p[1], p[2]), rotY(yaw));
  if (extra) base = chain(base, extra);
  if (size !== 1) base = chain(base, [size, 0, 0, 0, 0, size, 0, 0, 0, 0, size, 0, 0, 0, 0, 1]);
  const sw = Math.sin(ph) * amp;
  const swing = { legL: sw, legR: -sw, armL: -sw * 0.8, armR: work ? -1.2 - Math.sin(work) * 0.9 : sw * 0.8 };
  for (const part of model.parts) {
    let col = typeof part.col === 'string' ? pickVar(model, part.col, id) : part.col;
    if (tint) col = [col[0] * tint[0], col[1] * tint[1], col[2] * tint[2]];
    let f = base;
    const a = part.g ? swing[part.g] : 0;
    if (a) {
      // Swing about the top of the limb the part hangs from (its group's pivot).
      const py = part.g.startsWith('leg') ? 0.3 * model.height / 0.8 : 0.55 * model.height / 0.8;
      f = chain(base, translate(0, py, 0), rotX(a), translate(0, -py, 0));
    }
    b.push(f, part.c, part.s, col, Math.max(emit, part.emit || 0));
  }
}

// bar pushes an HP bar (frac 0..1) at p, turned to face a camera at yaw camYaw.
export function bar(b, p, frac, camYaw) {
  const f = chain(translate(p[0], p[1], p[2]), rotY(camYaw));
  b.push(f, [0, 0, 0], [0.52, 0.07, 0.02], [0.12, 0.02, 0.02], 1);
  const w = 0.5 * Math.max(0, Math.min(1, frac));
  const col = frac > 0.5 ? [0.45, 0.85, 0.3] : frac > 0.25 ? [0.95, 0.75, 0.2] : [1.0, 0.3, 0.2];
  if (w > 0) b.push(f, [-0.25 + w / 2, 0, 0.012], [w, 0.05, 0.01], col, 1);
}

// dynamic: everything that moves this frame: {boxes, lights}.
//   view: {yaw (camera), cursor: [x, y, z] world point under the mouse | null,
//          hover: unit id (hero or gremlin), slapAt: ms of the last slap click,
//          slaps: the running slap/sulk effects (effectsOf), newest last}
//   facings: a Map id -> yaw the caller keeps between frames (and '_now').
export function dynamic(store, now, view, facings = new Map()) {
  const s = store.cur, b = new Boxes(), lights = [];
  const t = now / 1000;
  const dt = Math.min(0.1, Math.max(0, (now - (facings.get('_now') ?? now)) / 1000));
  facings.set('_now', now);
  const ease = 1 - Math.exp(-dt * 10); // turns settle in a few tenths of a second
  // The Dungeon Heart: a beating box heart over a plinth, and its red light.
  const hx = s.heart.x + 0.5, hz = s.heart.y + 0.5;
  const beat = 1.35 * (1 + 0.12 * Math.max(0, Math.sin(t * 3)) ** 8);
  b.push(null, [hx, 0.08, hz], [0.8, 0.16, 0.8], [0.25, 0.2, 0.22]);
  b.push(null, [hx, 0.25, hz], [0.5, 0.18, 0.5], [0.32, 0.26, 0.28]);
  const hf = chain(translate(hx, 0.85 + 0.05 * Math.sin(t), hz), rotY(t * 0.5), [beat, 0, 0, 0, 0, beat, 0, 0, 0, 0, beat, 0, 0, 0, 0, 1]);
  const red = [0.9, 0.12, 0.18];
  b.push(chain(hf, rotZ(0.785)), [0, 0, 0], [0.32, 0.32, 0.3], red, 0.6);
  b.push(hf, [-0.12, 0.15, 0], [0.22, 0.22, 0.28], red, 0.6);
  b.push(hf, [0.12, 0.15, 0], [0.22, 0.22, 0.28], red, 0.6);
  lights.push({ p: [hx, 1.1, hz], r: 7, col: [1.4 * beat, 0.25, 0.3], flicker: 0 });
  // The portal: a ring of stones turning over its tile, a cold glow.
  const px = s.portal.x + 0.5, pz = s.portal.y + 0.5;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.283 + t * 0.6;
    b.push(chain(translate(px + Math.cos(a) * 0.38, 0.12 + 0.06 * Math.sin(a * 3 + t * 2), pz + Math.sin(a) * 0.38), rotY(-a)),
      [0, 0, 0], [0.1, 0.12, 0.08], [0.45, 0.75, 1.2], 0.7);
  }
  b.push(chain(translate(px, 0.5, pz), rotY(t * 1.7), rotX(t * 1.1)), [0, 0, 0], [0.16, 0.16, 0.16], [0.6, 0.9, 1.4], 1);
  lights.push({ p: [px, 0.8, pz], r: 5.5, col: [0.35, 0.6, 1.2], flicker: 0.15 });

  const prevOf = (list, id) => store.prev?.[list].find((e) => e.id === id);
  // A slapped unit staggers away from the hand (slap.js): its newest slap's offset.
  const slaps = view.slaps || [];
  const knock = (id, yaw, p) => {
    let e = null;
    for (const x of slaps) if (x.id === id) e = x;
    if (!e) return null;
    const st = stagger(now - e.at - CONTACT_MS);
    if (!st.off && !st.tilt && !st.hop) return null;
    const [rx, rz] = rightOf(e.yaw);
    const a = Math.atan2(-rx, -rz) - yaw; // the knock, in the unit's own frame
    return { p: [p.x - rx * st.off, st.hop, p.y - rz * st.off], extra: chain(rotY(a), rotX(st.tilt), rotY(-a)) };
  };
  for (const m of s.minions) {
    if (m.state === 'carried') continue;
    const p = store.pos('minions', m.id, now);
    const last = facings.get('m' + m.id) ?? 0;
    // Digging: face the rock it digs (from the sim); else face the way it moves. Eased.
    const want = (m.state === 'digging' ? workYaw(p, m.face) : null) ?? facing(prevOf('minions', m.id), m, last);
    const yaw = turnToward(last, want, ease);
    facings.set('m' + m.id, yaw);
    const moving = m.state === 'walking';
    const sulk = m.state === 'sulking' ? chain(rotX(0.5), rotZ(0.15 * Math.sin(t * 2 + m.id))) : null; // slumped, swaying
    const kn = knock(m.id, yaw, p);
    figure(b, GREMLIN, m.id, kn ? kn.p : [p.x, 0, p.y], yaw, {
      ph: t * (m.hasted ? 24 : 14) + m.id, amp: moving ? 0.7 : 0,
      work: m.state === 'digging' ? t * (m.hasted ? 22 : 12) + m.id : 0,
      emit: m.id === view.hover ? 0.35 : 0,
      extra: kn && sulk ? chain(kn.extra, sulk) : kn ? kn.extra : sulk,
    });
  }
  for (const h of s.heroes) {
    if (h.state === 'town' || h.state === 'carried' || h.state === 'gone') continue;
    const p = store.pos('heroes', h.id, now);
    const yaw = facing(prevOf('heroes', h.id), h, facings.get('h' + h.id) ?? 0);
    facings.set('h' + h.id, yaw);
    const hover = h.id === view.hover;
    if (h.state === 'dead') {
      figure(b, HERO, h.id, [p.x, 0.09, p.y], yaw, { extra: chain(rotX(-1.5708), translate(0, 0, -0.09)), tint: [0.55, 0.55, 0.6], emit: hover ? 0.3 : 0 });
      continue;
    }
    const prev = prevOf('heroes', h.id);
    const moving = prev && Math.abs(prev.x - h.x) + Math.abs(prev.y - h.y) > 0;
    const kn = knock(h.id, yaw, p);
    figure(b, HERO, h.id, kn ? kn.p : [p.x, 0, p.y], yaw, {
      ph: t * 11 + h.id, amp: moving ? 0.6 : 0, work: h.state === 'attempting' ? t * 9 + h.id : 0,
      emit: hover ? 0.3 : 0, size: 0.9 + 0.04 * Math.min(h.lvl, 5), extra: kn ? kn.extra : null,
    });
    bar(b, [p.x, 1.0, p.y], h.hp / h.maxHp, view.yaw);
  }
  // The hand: always at the cursor with its own little light; what it holds dangles
  // (the next to drop lowest, up to three shown). Over a unit with nothing held, it
  // winds up for a slap.
  if (view.cursor) {
    const [cx, cy, cz] = view.cursor;
    const held = (s.held || []).slice(-3).reverse().map((id) =>
      s.heroes.find((h) => h.id === id) ? { model: HERO, id, drop: 0.85 } : { model: GREMLIN, id, drop: 0.55 });
    const ready = !held.length && view.hover ? 'ready' : 'idle';
    const pose = handPose(ready, t, now - (view.slapAt ?? -Infinity));
    const hy = cy + (held.length ? 1.7 : 0.9) + pose.lift;
    const home = [cx + pose.wiggle, hy, cz];
    // A slap the sim reported: the hand leaves the cursor and whacks the unit (slap.js).
    const sl = slaps.length ? slaps[slaps.length - 1] : null;
    const target = sl && now - sl.at < SWING_MS && store.pos(sl.hero ? 'heroes' : 'minions', sl.id, now);
    if (target) {
      const sw = handSwing(now - sl.at, home, [target.x, sl.hero ? 0.5 : 0.25, target.y], rightOf(sl.yaw));
      figure(b, HAND, 0, sw.pos, view.yaw + Math.PI, { extra: chain(rotZ(sw.roll), rotX(sw.tilt)) });
    } else figure(b, HAND, 0, home, view.yaw + Math.PI, { extra: rotX(pose.tilt) });
    held.forEach((u, i) => {
      const wob = Math.sin(t * 6 + i) * 0.25;
      // Hanging by the collar: feet down, swinging under the hand.
      figure(b, u.model, u.id, [cx + i * 0.18, hy - 0.05 - i * 0.12, cz], view.yaw, {
        extra: chain(rotZ(wob), translate(0, -u.drop, 0)), ph: t * 20, amp: 0.9, emit: 0.15,
      });
    });
    lights.push({ p: [cx, cy + 1.6, cz], r: 4.5, col: [0.9, 0.7, 0.5], flicker: 0.05 });
  }
  return { boxes: b, lights };
}

// Effects: short shows for events, started when their snapshot arrived (at: ms).
//   {t: 'vein' | 'artifact' | 'resurrect', x, y (tiles, float centre), at}
export const EFFECT_MS = { vein: 1500, artifact: 5000, resurrect: 2500, slap: SLAP_FX_MS, sulk: SLAP_FX_MS };
export const isSlap = (e) => e.t === 'slap' || e.t === 'sulk';

// effectsOf turns a snapshot's events into effects starting at now (hero positions
// from the snapshot for events about a hero). A slap (or a slap that made a gremlin
// sulk) is about unit e.n: {t, id, hero, x, y, at, seed, yaw (the camera's, fixing
// which way is the screen's right for the whole show)}.
export function effectsOf(snap, now, yaw = 0) {
  const out = [];
  for (const e of snap.events || []) {
    if (!EFFECT_MS[e.t]) continue;
    if (isSlap(e)) {
      const u = (e.hero ? snap.heroes : snap.minions).find((x) => x.id === e.n);
      if (u) out.push({ t: e.t, id: e.n, hero: !!e.hero, x: u.x / 1000, y: u.y / 1000, at: now, seed: slapSeed(e.tick ?? snap.tick, e.n), yaw });
      continue;
    }
    let x = (e.x || 0) + 0.5, y = (e.y || 0) + 0.5;
    if (e.hero) {
      const h = snap.heroes.find((h) => h.id === e.hero);
      if (!h) continue;
      x = h.x / 1000; y = h.y / 1000;
    }
    out.push({ t: e.t, x, y, at: now });
  }
  return out;
}

const BLOOD = [0.85, 0.05, 0.08];

// effects draws the live ones into b and lights; returns those still running.
export function effects(list, now, b, lights) {
  const live = list.filter((e) => now - e.at < EFFECT_MS[e.t]);
  for (const e of live) {
    const k = (now - e.at) / EFFECT_MS[e.t]; // 0..1
    const fade = 1 - k;
    if (isSlap(e)) { // silly blood: drops arc out from the unit, land, fade as splats
      const [rx, rz] = rightOf(e.yaw);
      const c = [e.x, e.hero ? 0.55 : 0.32, e.y];
      for (const d of dropsOf(e.seed, e.hero)) {
        const s = dropAt(d, now - e.at - CONTACT_MS, c, [-rx, -rz]);
        if (s.fly) b.push(null, s.fly, [d.size, d.size, d.size], BLOOD, 0.25);
        else if (s.splat) {
          const w = s.splat.size * (0.5 + 0.5 * s.splat.fade);
          b.push(null, [s.splat.x, 0.012, s.splat.z], [w, 0.012, w * 0.8], BLOOD.map((v) => v * (0.45 + 0.55 * s.splat.fade)), 0.1);
        }
      }
    } else if (e.t === 'vein') { // a fountain of gold
      for (let i = 0; i < 14; i++) {
        const a = hash(i, e.x * 7, e.y) * 6.283, v = 0.6 + hash(i, e.y, 5) * 0.8, tt = k * 1.5;
        const y = 0.5 + v * 2.2 * tt - 3.2 * tt * tt;
        if (y < 0) continue;
        b.push(chain(translate(e.x + Math.cos(a) * v * tt * 0.6, y, e.y + Math.sin(a) * v * tt * 0.6), rotY(a + k * 9), rotX(k * 7)),
          [0, 0, 0], [0.1, 0.03, 0.1], [1.0, 0.8, 0.25], 0.6);
      }
      lights.push({ p: [e.x, 0.8, e.y], r: 3.5 * fade, col: [1.2, 0.9, 0.3], flicker: 0 });
    } else if (e.t === 'artifact' || e.t === 'resurrect') { // a pillar of light
      const col = e.t === 'artifact' ? [0.75, 0.45, 1.3] : [1.2, 1.15, 0.9];
      const w = 0.5 * (1 - k * 0.6);
      b.push(chain(translate(e.x, 3, e.y), rotY(now / 400)), [0, 0, 0], [w, 6, w], col, 1);
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + now / 300, r = 0.45, y = ((k * 3 + i / 6) % 1) * 2.5;
        b.push(null, [e.x + Math.cos(a) * r, y, e.y + Math.sin(a) * r], [0.06, 0.06, 0.06], col, 1);
      }
      lights.push({ p: [e.x, 1.2, e.y], r: 6 * Math.min(1, fade * 2), col, flicker: 0.1 });
    }
  }
  return live;
}
