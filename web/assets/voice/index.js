// Voice playback: renders lines with SlopVox (cached) and plays them on a voice bus.
// Narrator lines play one at a time (one more may wait; a newer one replaces it); hero
// yelps play at once, over the narrator. Lines and voices are data in lines.js.
import { render } from '../../gen/voice/index.js';
import { audioCtx, master, live } from '../../gen/synth/core.js';
import { playSamples } from '../../gen/synth/fx.js';
import { LINES, VOICES } from './lines.js';

export { LINES, VOICES } from './lines.js';

let bus = null, playing = null, pending = null, onLine = null;
const cache = new Map();

// onLine({ id, text, voice }) fires as each line starts (captions).
export function setVoice({ onLine: f = onLine } = {}) { onLine = f; }

function voiceBus() {
  if (!bus) {
    bus = audioCtx().createGain();
    bus.gain.value = 0.9;
    bus.connect(master());
  }
  return bus;
}

// Render (or fetch from cache) a phoneme string in a voice. mul scales the voice's own
// numbers ({ pitch: 1.2 }); set replaces them ({ robot: 1 }).
export function renderVoice(ph, voiceName = 'dungeon', mul = {}, set = {}) {
  const key = JSON.stringify([ph, voiceName, mul, set]);
  if (!cache.has(key)) {
    const o = { ...(VOICES[voiceName] || VOICES.dungeon), ...set };
    for (const [k, m] of Object.entries(mul)) if (m !== undefined && typeof o[k] === 'number') o[k] *= m;
    if (cache.size > 64) cache.delete(cache.keys().next().value);
    cache.set(key, render(ph, o));
  }
  return cache.get(key);
}

function play(r, voiceName) {
  const v = VOICES[voiceName] || VOICES.dungeon;
  return playSamples(r.samples, r.sampleRate, { dest: voiceBus(), rev: v.reverb, wet: v.reverb?.wet || 0 });
}

// Play a phoneme string now, ignoring the queue (the gallery). Returns the render.
export function sayPhonemes(ph, voiceName = 'dungeon', mul = {}, set = {}) {
  const r = renderVoice(ph, voiceName, mul, set);
  if (!live()) return r;
  return { ...r, src: play(r, voiceName) };
}

// Say a line by id. Silent (and returns false) until audio is live.
export function say(id) {
  const l = LINES[id];
  if (!l) throw new Error(`no line "${id}"`);
  if (!live()) return false;
  const voice = l.voice || 'dungeon';
  if (voice !== 'dungeon') { // a yelp: right now
    play(renderVoice(l.ph, voice), voice);
    onLine?.({ id, text: l.text, voice });
    return true;
  }
  if (playing) { pending = id; return true; }
  playing = play(renderVoice(l.ph, voice), voice);
  onLine?.({ id, text: l.text, voice });
  playing.onended = () => {
    playing = null;
    const n = pending;
    pending = null;
    if (n) say(n);
  };
  return true;
}

// Render every line ahead of time, one per idle slot, so the first one doesn't hitch.
export function warmup(idle = globalThis.requestIdleCallback || ((f) => requestAnimationFrame(f))) {
  const ids = Object.keys(LINES);
  const step = () => {
    const id = ids.shift();
    if (!id) return;
    renderVoice(LINES[id].ph, LINES[id].voice);
    idle(step);
  };
  idle(step);
}
