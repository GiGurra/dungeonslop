// The slap, as curves: the hand's whack (wind-up, swing, follow-through, back), the
// slapped unit's stagger, and a few silly blood drops that arc out and land as splats.
// Pure: time and positions in, poses out (slap.test.mjs); scene.js draws them, started
// by the sim's slap/sulk events (scene.js effectsOf), so a snapshot shows the same.
//
// Directions are camera-relative: the hand comes in from the screen's right and swings
// left, so the unit is knocked to the screen's left, whatever way the camera faces.

export const SWING_MS = 350; // the whole whack
export const CONTACT = 0.4; // when in the swing the hand hits (fraction)
export const CONTACT_MS = SWING_MS * CONTACT;
export const STAGGER_MS = 600; // knocked back and wobbling home, from contact
export const SPLAT_MS = 2000; // a splat fades over this after landing
export const GRAVITY = 7; // tiles/s², for the drops
export const SLAP_FX_MS = 2800; // the whole effect's life (drops land well before)

// rightOf: the screen's right as a ground direction [x, z] for camera yaw (camera.js:
// yaw 0 looks towards -z, so right is +x).
export const rightOf = (yaw) => [Math.cos(yaw), -Math.sin(yaw)];

const lerp = (a, b, k) => a + (b - a) * k;
const lerp3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const clamp01 = (k) => Math.max(0, Math.min(1, k));
const easeOut = (k) => 1 - (1 - k) ** 2;
const easeIn = (k) => k * k;
const easeInOut = (k) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2);

// handSwing: where the hand is at ms into a slap. home: the hand's resting point by the
// cursor [x, y, z]; unit: the slapped unit's side to hit [x, y, z] (its middle, at
// hitting height); right: rightOf(yaw). {pos, tilt (rotX), roll (rotZ), done}.
export function handSwing(ms, home, unit, right) {
  const k = clamp01(ms / SWING_MS);
  const [rx, rz] = right;
  const at = (p, side, up = 0) => [p[0] + rx * side, p[1] + up, p[2] + rz * side];
  const wind = at(home, 0.25, 0.45); // raised and cocked back to the right
  const contact = at(unit, 0.22); // palm against the unit's right side
  const follow = at(unit, -0.4, -0.08); // carried on through, past it
  let pos, tilt, roll;
  if (k < 0.2) { // wind up
    const u = easeOut(k / 0.2);
    pos = lerp3(home, wind, u); tilt = lerp(0, -1.1, u); roll = lerp(0, -0.5, u);
  } else if (k < CONTACT) { // the swing: fast, accelerating into the hit
    const u = easeIn((k - 0.2) / (CONTACT - 0.2));
    pos = lerp3(wind, contact, u); tilt = lerp(-1.1, 0.2, u); roll = lerp(-0.5, 1.3, u);
  } else if (k < 0.55) { // follow-through
    const u = easeOut((k - CONTACT) / (0.55 - CONTACT));
    pos = lerp3(contact, follow, u); tilt = 0.2; roll = lerp(1.3, 1.6, u);
  } else { // back to the cursor
    const u = easeInOut((k - 0.55) / 0.45);
    pos = lerp3(follow, home, u); tilt = lerp(0.2, 0, u); roll = lerp(1.6, 0, u);
  }
  return { pos, tilt, roll, done: ms >= SWING_MS };
}

// stagger: the slapped unit's knock-back ms after contact (ms < 0: not hit yet):
// {off: tiles along the knock direction, tilt: radians away from the hand, hop: lift}.
// It flies out fast, then wobbles back to where the sim has it.
export function stagger(ms) {
  if (ms < 0 || ms >= STAGGER_MS) return { off: 0, tilt: 0, hop: 0 };
  const u = ms / STAGGER_MS;
  const rise = Math.min(1, ms / 70);
  const back = (1 - u) ** 2;
  return {
    off: 0.45 * rise * back, // peaks ~0.35 tiles at 70 ms
    tilt: 0.55 * rise * (1 - u) * Math.cos((ms / 1000) * 20),
    hop: 0.12 * Math.sin(Math.PI * Math.min(1, ms / 220)),
  };
}

// hash01: a stable 0..1 per (seed, i, salt).
export function hash01(seed, i, salt = 0) {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt + 7, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// slapSeed: the drops' seed for an event (its tick and the unit), so a replay matches.
export const slapSeed = (tick, id) => (tick * 1000 + id) | 0;

// dropsOf: the blood drops of one slap: 5-8 for a gremlin, 3-4 for a hero. Each:
// {along, side, up (tiles/s: along the knock, across it, upwards), size}.
export function dropsOf(seed, hero = false) {
  const n = hero ? 3 + Math.floor(hash01(seed, 0, 1) * 2) : 5 + Math.floor(hash01(seed, 0, 2) * 4);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      along: 0.7 + 1.0 * hash01(seed, i, 3),
      side: -0.6 + 1.2 * hash01(seed, i, 4),
      up: 1.1 + 1.2 * hash01(seed, i, 5),
      size: 0.05 + 0.04 * hash01(seed, i, 6),
    });
  }
  return out;
}

// dropAt: drop d ms after contact, from the contact point c [x, y, z], knocked along
// dir [x, z] (unit). {fly: [x, y, z] while airborne, else null; splat: {x, z, size,
// fade 1..0} once landed (null before, and after it has faded)}.
export function dropAt(d, ms, c, dir) {
  if (ms < 0) return { fly: null, splat: null };
  const [dx, dz] = dir;
  const px = -dz, pz = dx; // across the knock
  const vx = dx * d.along + px * d.side, vz = dz * d.along + pz * d.side;
  const land = (d.up + Math.sqrt(d.up * d.up + 2 * GRAVITY * c[1])) / GRAVITY; // s, when y hits 0
  const t = ms / 1000;
  if (t < land) return { fly: [c[0] + vx * t, c[1] + d.up * t - 0.5 * GRAVITY * t * t, c[2] + vz * t], splat: null };
  const fade = 1 - (ms - land * 1000) / SPLAT_MS;
  if (fade <= 0) return { fly: null, splat: null };
  return { fly: null, splat: { x: c[0] + vx * land, z: c[2] + vz * land, size: d.size * 2.4, fade } };
}
