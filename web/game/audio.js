// Sound and voice for the game: listens to the store's snapshots, asks the narrator
// (narrator.js) for cues and plays them. Audio starts on the first user gesture. Also
// owns the HUD's mute / volume control (its own element outside the Preact HUD).
import { Narrator } from './narrator.js';
import { SOUNDS, initAudio, setVolume, getVolume, seedAudio } from '../assets/sounds/index.js';
import { say, warmup } from '../assets/voice/index.js';

const KEY = 'dungeonslop.audio';

function loadPrefs() {
  try { return { volume: 0.6, muted: false, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { volume: 0.6, muted: false }; }
}
function savePrefs() {
  try { localStorage.setItem(KEY, JSON.stringify(getVolume())); } catch { /* private mode: fine */ }
}

// cue plays a narrator cue list ({ lines, sounds }).
export function cue({ lines, sounds }) {
  for (const s of sounds) SOUNDS[s]?.();
  for (const l of lines) say(l);
}

export function mountAudio({ store, ui, parent = document.body, seed = 1 }) {
  const prefs = loadPrefs();
  setVolume(prefs.volume, prefs.muted);
  seedAudio(seed);
  const narrator = new Narrator(seed);

  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    initAudio();
    warmup();
  };
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, start, { capture: true });

  store.listeners.add((snap) => {
    const c = narrator.onSnap(snap, (x, y) => store.tile(x, y)?.room || 'none');
    if (started) cue(c);
  });

  let tool = ui.tool;
  ui.listeners.add(() => {
    if (ui.tool !== tool) { tool = ui.tool; if (started) SOUNDS.click(); }
  });

  // The control: a mute toggle and a volume slider, top right.
  const el = document.createElement('div');
  el.className = 'audio panel';
  el.innerHTML = '<button title="Mute (M)" data-action="button:mute"></button><input type="range" min="0" max="1" step="0.05" title="Volume" data-action="input:volume">';
  const btn = el.querySelector('button'), range = el.querySelector('input');
  const show = () => {
    const v = getVolume();
    btn.textContent = v.muted || v.volume === 0 ? '🔇' : '🔊';
    range.value = v.volume;
  };
  btn.onclick = () => { const v = getVolume(); setVolume(v.volume, !v.muted); savePrefs(); show(); };
  range.oninput = () => { setVolume(+range.value, false); savePrefs(); show(); };
  window.addEventListener('keydown', (ev) => { if (ev.key === 'm' || ev.key === 'M') btn.onclick(); });
  show();
  parent.appendChild(el);
}
