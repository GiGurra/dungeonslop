import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './state.js';
import { goldPile, PILE_FULL } from './scene.js';
import { cellsOf, meshKey, torches, decor, dynamic, facing, effectsOf, effects, digTicksAt, DIG_TICKS, WALL } from './scene.js';
import { Boxes } from '../engine/boxes.js';
import { MAT } from '../assets/materials.js';
import { gridMesh } from '../engine/gridmesh.js';
import { BOX_FLOATS, unitCube } from '../engine/boxes.js';
import { cross, sub, dot } from '../engine/math.js';

// Tile codes (game/tiles.js): kind + room*8 + level*64 + mark*1024.
const ROCK = 1, FLOOR = 2, HEART = 3, PORTAL = 4;
const code = { g: 5, a: 6, l: FLOOR + 32, f: FLOOR + 40, '#': ROCK, '.': FLOOR, H: HEART, P: PORTAL, m: ROCK + 1024, p: FLOOR + 8, s: FLOOR + 16 + 2 * 64, t: FLOOR + 24 };

function storeOf(rows, extra = {}) {
  const w = rows[0].length, h = rows.length;
  const tiles = rows.join('').split('').map((c) => code[c]);
  const find = (c) => { const i = rows.join('').indexOf(c); return { x: i % w, y: Math.floor(i / w) }; };
  const s = new Store();
  s.apply({ tick: 1, w, h, tilesVer: 1, tiles, gold: [], digs: [], heroes: [], minions: [], events: [], hand: 0,
    heart: find('H'), portal: find('P'), ...extra }, 0);
  return s;
}

const MAP = [
  '##########',
  '#H..pp..P#',
  '#...pp...#',
  '#..ss.tt.#',
  '#m########',
];

test('cells: rock is raised, floor sunken, rooms and marks carried to the shader', () => {
  const st = storeOf(MAP, { digs: [[41, 5]] });
  const c = cellsOf(st);
  assert.equal(c(0, 0).h, WALL);
  assert.equal(c(2, 1).h, 0);
  assert.equal(c(4, 1).mat, MAT.pen);
  assert.equal(c(3, 3).mat, MAT.spikes);
  assert.equal(c(3, 3).a[1], 2); // level
  assert.equal(c(1, 1).mat, MAT.heart);
  assert.deepEqual(c(1, 4).a.slice(0, 1), [1]); // marked
  assert.ok(Math.abs(c(1, 4).a[2] - (1 - 5 / DIG_TICKS)) < 1e-9); // being dug
  assert.equal(c(2, 4).a[2], 0);
  // The mesh builds and has sides where rock meets floor.
  const m = gridMesh(st.cur.w, st.cur.h, c);
  assert.ok(m.quads > 50);
});

test('meshKey changes with the tiles and the dig progress, not otherwise', () => {
  const a = storeOf(MAP), k = meshKey(a);
  const b = storeOf(MAP); assert.equal(meshKey(b), k);
  assert.notEqual(meshKey(storeOf(MAP, { tilesVer: 2 })), k);
  assert.notEqual(meshKey(storeOf(MAP, { digs: [[41, 3]] })), k);
});

test('torches: on walls next to floor, stable when rock is dug elsewhere', () => {
  const st = storeOf(MAP);
  const ts = torches(st);
  assert.ok(ts.length >= 2, `only ${ts.length} torches`);
  for (const t of ts) {
    const wall = st.tile(Math.floor(t.x + t.dx * 0.1), Math.floor(t.z + t.dz * 0.1));
    assert.equal(wall.kind, 'rock');
  }
  // Dig a rock tile far from them: the existing torches stay put.
  const rows = MAP.slice(); rows[4] = '#m#######.';
  const after = torches(storeOf(rows));
  for (const t of ts) assert.ok(after.some((u) => u.x === t.x && u.z === t.z), 'a torch moved');
});

test('decor: spikes per spike tile, bars on the pen rim, gold piles grow with the gold', () => {
  const st = storeOf(MAP);
  const none = decor(st).boxes.n;
  const rich = storeOf(MAP, { gold: [[36, 3], [37, 30]] });
  const gold = decor(rich).boxes.n - none;
  assert.equal(gold, 3 + 30 + goldPile(30, 0).body.length); // coins (and a heap's body) per tile
  assert.ok(decor(rich).lights.length > decor(st).lights.length);
  // A map without pens or spikes has fewer props.
  const plain = storeOf(MAP.map((r) => r.replace(/[pst]/g, '.')));
  assert.ok(decor(plain).boxes.n < none - 18);
});

test('dynamic: heroes drawn with HP bars, carried ones only at the cursor', () => {
  const hero = (id, state) => ({ id, name: 'X', lvl: 1, hp: 5, maxHp: 10, state, x: 2500, y: 1500 });
  const base = dynamic(storeOf(MAP), 0, { yaw: 0, cursor: null, hover: 0 }).boxes.n;
  const one = dynamic(storeOf(MAP, { heroes: [hero(1, 'seeking')] }), 0, { yaw: 0, cursor: null, hover: 0 }).boxes.n;
  assert.ok(one - base > 10); // a figure + a bar
  const carried = storeOf(MAP, { heroes: [hero(1, 'carried')], hand: 1, held: [1] });
  assert.equal(dynamic(carried, 0, { yaw: 0, cursor: null, hover: 0 }).boxes.n, base);
  const atCursor = dynamic(carried, 0, { yaw: 0, cursor: [3, 0, 2], hover: 0 });
  assert.ok(atCursor.boxes.n > one); // the hand + the dangling hero
  // Every box's matrix is finite.
  const d = atCursor.boxes.data;
  for (let i = 0; i < d.length; i++) assert.ok(Number.isFinite(d[i]));
  assert.equal(d.length % BOX_FLOATS, 0);
});

test('facing follows motion and keeps the last yaw when standing', () => {
  assert.equal(facing({ x: 0, y: 0 }, { x: 0, y: 5 }, 1), 0); // +z
  assert.ok(Math.abs(facing({ x: 0, y: 0 }, { x: 5, y: 0 }) - Math.PI / 2) < 1e-9);
  assert.equal(facing({ x: 1, y: 1 }, { x: 1, y: 1 }, 0.7), 0.7);
  assert.equal(facing(null, { x: 1, y: 1 }, 0.3), 0.3);
});

test('unit cube faces wind outwards', () => {
  const c = unitCube();
  const P = (i) => [c.data[i * 6], c.data[i * 6 + 1], c.data[i * 6 + 2]];
  const N = (i) => [c.data[i * 6 + 3], c.data[i * 6 + 4], c.data[i * 6 + 5]];
  for (let t = 0; t < c.idx.length; t += 3) {
    const [a, b, d] = [c.idx[t], c.idx[t + 1], c.idx[t + 2]];
    assert.ok(dot(cross(sub(P(b), P(a)), sub(P(d), P(a))), N(a)) > 0);
  }
});

test('gold veins and artifacts are raised rock with their own look; deep digs take longer', () => {
  const st = storeOf(['#gaH', '#..P']);
  const c = cellsOf(st);
  assert.equal(c(1, 0).h, WALL);
  assert.equal(c(1, 0).mat, MAT.gold);
  assert.equal(c(2, 0).mat, MAT.artifact);
  assert.equal(digTicksAt(0), DIG_TICKS);
  // A tile in band 2 (row 48+), half dug.
  const rows = Array.from({ length: 50 }, (_, y) => (y === 0 ? 'H..P' : '####'));
  const i = 49 * 4 + 1, work = digTicksAt(2) / 2;
  const deep = storeOf(rows, { digs: [[i, work]] });
  assert.ok(Math.abs(cellsOf(deep)(1, 49).a[2] - 0.5) < 1e-9);
});

test('library and golem forge rooms get props and lights', () => {
  const base = decor(storeOf(['######', '#H..P#', '#....#', '######']));
  const rooms = decor(storeOf(['######', '#Hll P#'.replace(' ', ''), '#ffff#', '######']));
  assert.ok(rooms.boxes.n > base.boxes.n + 20, `${rooms.boxes.n} vs ${base.boxes.n}`);
  assert.ok(rooms.lights.length > base.lights.length);
});

test('effects: events start shows that end on time; hero events follow the hero', () => {
  const snap = { heroes: [{ id: 3, x: 4500, y: 2500 }], events: [
    { t: 'vein', x: 2, y: 3 }, { t: 'artifact', x: 5, y: 6 }, { t: 'resurrect', hero: 3 }, { t: 'arrive', hero: 3 },
  ] };
  const fx = effectsOf(snap, 1000);
  assert.deepEqual(fx.map((e) => [e.t, e.x, e.y]), [['vein', 2.5, 3.5], ['artifact', 5.5, 6.5], ['resurrect', 4.5, 2.5]]);
  const b = new Boxes(), lights = [];
  assert.equal(effects(fx, 1500, b, lights).length, 3);
  assert.ok(b.n > 0 && lights.length === 3);
  assert.deepEqual(effects(fx, 3000, new Boxes(), []).map((e) => e.t), ['artifact', 'resurrect']);
  assert.deepEqual(effects(fx, 7000, new Boxes(), []), []);
});

test('the Heart sits on a 3x3 dais of plain floor, with corner pillars', async () => {
  const { onDais } = await import('./scene.js');
  const st = storeOf(['#####', '#...#', '#.Hp#', '#...#', '#####']);
  const c = cellsOf(st);
  assert.equal(c(1, 1).mat, MAT.heart); // plain floor next to the heart
  assert.equal(c(3, 2).mat, MAT.pen); // a room keeps its own floor
  assert.equal(c(0, 0).mat, MAT.rock);
  assert.ok(!onDais(st.cur, 0, 2, st.tile(0, 2)));
  // Four corners, four pillars of four boxes each, compared with no free corners.
  const cramped = storeOf(['###', '#H#', '#P#']);
  assert.ok(decor(st).boxes.n >= decor(cramped).boxes.n + 16);
});

test('turnToward eases the short way round; workYaw faces the work tile', async () => {
  const { turnToward, workYaw, handPose } = await import('./scene.js');
  assert.ok(Math.abs(turnToward(0, 1, 0.5) - 0.5) < 1e-9);
  // From just below +pi to just above -pi: a small step across, not a full turn back.
  const a = turnToward(3.1, -3.1, 0.5);
  assert.ok(Math.abs(a - (3.1 + 0.0416)) < 0.01, `got ${a}`);
  assert.equal(workYaw({ x: 2.5, y: 2.5 }, { x: -1, y: -1 }), null);
  assert.ok(Math.abs(workYaw({ x: 2.5, y: 2.5 }, { x: 3, y: 2 }) - Math.PI / 2) < 1e-9); // +x
  assert.ok(Math.abs(workYaw({ x: 2.5, y: 2.5 }, { x: 2, y: 3 })) < 1e-9); // +z
  // The hand: still when idle, raised and wiggling when ready, swinging through a slap.
  assert.deepEqual(handPose('idle', 1), { lift: 0, tilt: 0, wiggle: 0 });
  assert.equal(handPose('ready', 1).lift, 0.5);
  assert.notEqual(handPose('ready', 1).wiggle, handPose('ready', 1.05).wiggle);
  // A slap click: cocked back until the sim's slap event drives the swing (slap.js).
  assert.deepEqual(handPose('idle', 1, 0), { lift: 0.45, tilt: -1.1, wiggle: 0 });
  assert.deepEqual(handPose('idle', 1, 1000), { lift: 0, tilt: 0, wiggle: 0 });
});

test('a digging gremlin turns toward its rock, eased over frames', async () => {
  const { dynamic } = await import('./scene.js');
  const g = { id: 1, state: 'digging', x: 2500, y: 2500, face: { x: 3, y: 2 }, hp: 20, maxHp: 20 };
  const st = storeOf(MAP, { minions: [g] });
  const f = new Map();
  dynamic(st, 0, { yaw: 0, cursor: null, hover: 0 }, f);
  const y1 = dynamic(st, 16, { yaw: 0, cursor: null, hover: 0 }, f) && f.get('m1');
  for (let t = 32; t <= 1000; t += 16) dynamic(st, t, { yaw: 0, cursor: null, hover: 0 }, f); // a second of frames
  const y2 = f.get('m1');
  assert.ok(y1 > 0 && y1 < Math.PI / 2, `eased first step ${y1}`);
  assert.ok(Math.abs(y2 - Math.PI / 2) < 0.2, `settled ${y2}`);
});

test('a slap event: the effect carries its unit, seed and camera; the hand whacks, the unit staggers, drops fly', async () => {
  const { effectsOf, effects, dynamic, EFFECT_MS } = await import('./scene.js');
  const { CONTACT_MS, SLAP_FX_MS, dropsOf, slapSeed } = await import('./slap.js');
  const g = { id: 4, state: 'idle', x: 3500, y: 2500, face: { x: -1, y: -1 }, hp: 16, maxHp: 20 };
  const st = storeOf(MAP, { minions: [g], events: [{ tick: 9, t: 'slap', n: 4 }] });
  const fx = effectsOf(st.cur, 1000, 0.3);
  assert.deepEqual(fx, [{ t: 'slap', id: 4, hero: false, x: 3.5, y: 2.5, at: 1000, seed: slapSeed(9, 4), yaw: 0.3 }]);
  assert.equal(EFFECT_MS.slap, SLAP_FX_MS);
  assert.equal(effectsOf({ ...st.cur, events: [{ tick: 9, t: 'sulk', n: 4 }] }, 0, 0)[0].t, 'sulk');
  // Drawn: the gremlin moved off its sim spot at the hit, back after.
  const at = (now, slaps) => {
    const d = dynamic(st, now, { yaw: 0, cursor: [8, 0, 8], hover: 0, slaps }, new Map());
    return d.boxes;
  };
  const still = at(1000 + CONTACT_MS + 150, []).data;
  const hit = at(1000 + CONTACT_MS + 150, fx).data;
  assert.notDeepEqual(Array.from(hit), Array.from(still));
  assert.deepEqual(Array.from(at(1000 + 3000, fx).data), Array.from(at(1000 + 3000, []).data));
  // Drops while it runs, as many as the seed says; gone (and the effect over) after.
  const b = new Boxes();
  assert.equal(effects(fx, 1000 + CONTACT_MS + 50, b, []).length, 1);
  assert.equal(b.n, dropsOf(fx[0].seed).length);
  assert.equal(effects(fx, 1000 + SLAP_FX_MS + 1, new Boxes(), []).length, 0);
});

test('goldPile: a few coins on the floor grow into a heap that fills the tile, the same each time', () => {
  const few = goldPile(3, 7), some = goldPile(18, 7), full = goldPile(PILE_FULL, 7);
  assert.equal(few.coins.length, 3);
  assert.equal(few.body.length, 0, 'a few coins are just coins');
  assert.ok(few.height < 0.1);
  assert.ok(few.height < some.height && some.height < full.height);
  assert.ok(full.height > 0.45 && full.k === 1);
  assert.ok(full.body.length > some.body.length && some.body.length > 0);
  for (const p of [few, some, full]) {
    for (const c of p.coins) assert.ok(Math.hypot(c.x, c.z) <= 0.43, 'stays on its tile');
    for (const l of p.body) assert.ok(l.w <= 0.95 && l.y < p.height);
  }
  const reach = (p) => Math.max(...p.coins.map((c) => Math.hypot(c.x, c.z)));
  assert.ok(reach(full) > reach(few));
  assert.deepEqual(goldPile(18, 7), goldPile(18, 7));
  assert.notDeepEqual(goldPile(18, 7).coins, goldPile(18, 8).coins);
  assert.equal(goldPile(200, 1).coins.length, PILE_FULL, 'coins drawn are capped');
});
