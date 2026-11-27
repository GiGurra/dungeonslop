// Every game sound, by name. Synthesized on the WebAudio graph from gen/synth
// primitives: no samples. Each recipe is silent until audio is live (first gesture).
import { live, now, env, osc, noise, filter, vibrato, dest, rnd } from '../../gen/synth/core.js';

export { initAudio, setVolume, getVolume, audioState, seedAudio } from '../../gen/synth/core.js';

const out = () => dest();

// A pickaxe into rock: a low thunk plus a gritty crumble.
export function dig() {
  if (!live()) return;
  const t = now();
  env(osc('triangle', 140 * rnd(0.9, 1.1), 55, t, 0.12), t, 0.7, 0.002, 0.12).connect(out());
  env(noise(t, 0.08, 'bandpass', 900, 1.5), t, 0.5, 0.001, 0.07).connect(out());
  for (let i = 0; i < 4; i++) {
    const dt = 0.06 + i * rnd(0.03, 0.06);
    env(noise(t + dt, 0.04, 'bandpass', rnd(1800, 3500), 4), t + dt, 0.15, 0.002, 0.03).connect(out());
  }
}

// Gremlins muttering while they work: a few squeaky formant blips.
export function chatter() {
  if (!live()) return;
  const t = now();
  const n = 3 + Math.floor(rnd(0, 4));
  for (let i = 0; i < n; i++) {
    const dt = i * rnd(0.06, 0.11), f = rnd(380, 720);
    const o = osc('sawtooth', f, f * rnd(0.7, 1.4), t + dt, 0.07);
    env(filter(filter(o, 'bandpass', rnd(900, 1600), 6), 'lowpass', 3000), t + dt, 0.6, 0.005, 0.06).connect(out());
  }
}

// Coins: a little cascade of bright metallic pings.
export function coins() {
  if (!live()) return;
  const t = now();
  for (let i = 0; i < 5; i++) {
    const dt = i * rnd(0.04, 0.08), f = rnd(2400, 4200);
    env(osc('sine', f, f * 0.98, t + dt, 0.15), t + dt, 0.18, 0.001, 0.14).connect(out());
    env(osc('sine', f * 1.51, f * 1.5, t + dt, 0.1), t + dt, 0.07, 0.001, 0.08).connect(out());
  }
}

// Spikes: a metallic shink up, then a clank.
export function spikes() {
  if (!live()) return;
  const t = now();
  env(noise(t, 0.12, 'highpass', 4000, 2), t, 0.35, 0.005, 0.1).connect(out());
  env(osc('square', 600, 1800, t, 0.06), t, 0.08, 0.002, 0.05).connect(out());
  env(osc('triangle', 320, 300, t + 0.08, 0.2), t + 0.08, 0.25, 0.001, 0.2).connect(out());
  env(osc('triangle', 870, 860, t + 0.08, 0.15), t + 0.08, 0.1, 0.001, 0.14).connect(out());
}

// A pen fight: a scuffle of thumps and whooshes.
export function scuffle() {
  if (!live()) return;
  const t = now();
  for (let i = 0; i < 6; i++) {
    const dt = i * rnd(0.05, 0.1);
    if (rnd(0, 1) < 0.5) env(osc('sine', rnd(90, 140), 50, t + dt, 0.08), t + dt, 0.5, 0.002, 0.08).connect(out());
    else env(noise(t + dt, 0.08, 'bandpass', rnd(500, 1200), 1), t + dt, 0.3, 0.01, 0.06).connect(out());
  }
}

// A gold vein opens: a rumble, then a shower of coins.
export function vein() {
  if (!live()) return;
  const t = now();
  env(noise(t, 0.4, 'lowpass', 300), t, 0.5, 0.02, 0.35).connect(out());
  for (let i = 0; i < 9; i++) {
    const dt = 0.1 + i * rnd(0.03, 0.06), f = rnd(2200, 4400);
    env(osc('sine', f, f * 0.98, t + dt, 0.15), t + dt, 0.15, 0.001, 0.14).connect(out());
  }
}

// A relic comes up: a low drone and a dissonant, slightly wrong chord. Something old.
export function relic() {
  if (!live()) return;
  const t = now(), d = 2.2;
  env(filter(osc('sawtooth', 55, 52, t, d), 'lowpass', 400), t, 0.25, 0.3, d - 0.3).connect(out());
  for (const [f, g] of [[220, 0.12], [311.1, 0.1], [466.2, 0.07], [659.3, 0.04]]) {
    const o = osc('sine', f, f * 0.985, t + 0.15, d);
    vibrato(o, 0.7 + f / 900, f * 0.004, t + 0.15, d);
    env(o, t + 0.15, g, 0.5, d - 0.6).connect(out());
  }
  env(noise(t, 0.5, 'highpass', 5000, 1), t, 0.08, 0.002, 0.45).connect(out());
}

// A plain challenge done: a soft wooden knock.
export function complete() {
  if (!live()) return;
  const t = now();
  env(osc('triangle', 420, 380, t, 0.08), t, 0.2, 0.002, 0.08).connect(out());
}

// The Dungeon Heart: lub-dub, very low and quiet, ambient.
export function heartbeat() {
  if (!live()) return;
  const t = now(), o = out();
  env(osc('sine', 58, 42, t, 0.14), t, 0.22, 0.006, 0.13).connect(o);
  env(osc('sine', 52, 40, t + 0.2, 0.12), t + 0.2, 0.15, 0.006, 0.11).connect(o);
}

// The portal: a filtered noise whoosh with a rising shimmer.
export function portal() {
  if (!live()) return;
  const t = now(), d = 0.7;
  const n = noise(t, d, 'bandpass', 400, 2);
  const f = filter(n, 'peaking', 800, 3);
  f.frequency.setValueAtTime(300, t);
  f.frequency.exponentialRampToValueAtTime(2400, t + d);
  env(f, t, 0.35, 0.25, 0.45).connect(out());
  const o = osc('sine', 300, 1200, t, d);
  vibrato(o, 9, 30, t, d);
  env(o, t, 0.06, 0.3, 0.4).connect(out());
}

// Level up: a cheerful little arpeggio, slightly smug.
export function levelup() {
  if (!live()) return;
  const t = now();
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    const dt = i * 0.09;
    env(osc('square', f, f, t + dt, 0.2), t + dt, 0.07, 0.005, 0.18).connect(out());
    env(osc('sine', f * 2, f * 2, t + dt, 0.25), t + dt, 0.05, 0.005, 0.22).connect(out());
  });
}

// A hero dies: a low, sad bell.
export function death() {
  if (!live()) return;
  const t = now();
  for (const [f, g] of [[110, 0.3], [221, 0.15], [331, 0.07]]) env(osc('sine', f, f * 0.97, t, 1.4), t, g, 0.005, 1.3).connect(out());
}

// A hero comes back from the brink: the death bell, reversed into a rising swell.
export function resurrect() {
  if (!live()) return;
  const t = now();
  for (const [f, g] of [[220, 0.3], [330, 0.2], [440, 0.12]]) env(osc('sine', f * 0.5, f, t, 0.9), t, g, 0.6, 0.3).connect(out());
  env(noise(t, 0.9, 'bandpass', 2000, 3), t, 0.08, 0.6, 0.3).connect(out());
}

// A hero flees: a descending whine.
export function flee() {
  if (!live()) return;
  const t = now();
  const o = osc('triangle', 900, 250, t, 0.4);
  vibrato(o, 14, 40, t, 0.4);
  env(o, t, 0.1, 0.01, 0.38).connect(out());
}

// The hand grabs a hero / puts one down.
export function grab() {
  if (!live()) return;
  const t = now();
  env(osc('sine', 300, 700, t, 0.08), t, 0.15, 0.003, 0.07).connect(out());
}
export function thud() {
  if (!live()) return;
  const t = now();
  env(osc('sine', 120, 45, t, 0.12), t, 0.5, 0.002, 0.12).connect(out());
  env(noise(t, 0.05, 'lowpass', 700), t, 0.3, 0.001, 0.05).connect(out());
}

// A slap: a sharp, wet crack (a noise snap through a resonant band) and a squeak.
export function slap() {
  if (!live()) return;
  const t = now();
  env(noise(t, 0.06, 'bandpass', 2200, 1.2), t, 0.9, 0.0005, 0.05).connect(out());
  env(osc('sine', 260, 90, t, 0.06), t, 0.4, 0.001, 0.05).connect(out());
  const o = osc('sawtooth', 700, 1300, t + 0.07, 0.12);
  env(filter(o, 'bandpass', 1400, 5), t + 0.07, 0.35, 0.005, 0.1).connect(out());
}

// UI: a click, and a "no" buzz.
export function click() {
  if (!live()) return;
  const t = now();
  env(noise(t, 0.03, 'bandpass', 2600, 4), t, 0.3, 0.001, 0.025).connect(out());
}
export function error() {
  if (!live()) return;
  const t = now();
  env(filter(osc('sawtooth', 110, 100, t, 0.22), 'lowpass', 900), t, 0.18, 0.005, 0.2).connect(out());
}

// name -> play, for the event cues (game/narrator.js names) and the dev gallery.
export const SOUNDS = { dig, vein, relic, chatter, coins, spikes, scuffle, complete, heartbeat, portal, levelup, death, resurrect, flee, grab, thud, slap, click, error };
