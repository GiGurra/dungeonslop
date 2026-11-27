// Asset gallery: plays every sound recipe and every voice line, and tunes lines live.
import { SOUNDS, initAudio, setVolume } from '../assets/sounds/index.js';
import { LINES, VOICES, sayPhonemes } from '../assets/voice/index.js';
import { RULES } from '../game/narrator.js';

const $ = (id) => document.getElementById(id);
setVolume(0.8, false);

for (const [name, play] of Object.entries(SOUNDS)) {
  const b = document.createElement('button');
  b.textContent = name;
  b.onclick = () => { initAudio(); play(); };
  $('sounds').appendChild(b);
}

// Which event says each line (from the narrator rules).
const usedBy = {};
for (const [ev, r] of Object.entries(RULES)) for (const l of r.lines) usedBy[l] = ev;
usedBy.welcome = 'start'; usedBy.heroHey = 'pickup'; usedBy.heroRude = 'drop';

for (const v of Object.keys(VOICES)) $('voice').add(new Option(v, v));
const SLIDERS = ['pitch', 'rate', 'shift', 'robot', 'fx'];
let current = { ...LINES.welcome };
$('ph').value = current.ph;

function tweaks() {
  for (const id of SLIDERS) $(id).nextElementSibling.textContent = +$(id).value < 0 ? 'voice' : (+$(id).value).toFixed(2);
  const set = {};
  if (+$('robot').value >= 0) set.robot = +$('robot').value;
  if (+$('fx').value >= 0) set.fxMix = +$('fx').value;
  return { mul: { pitch: +$('pitch').value, rate: +$('rate').value, shift: +$('shift').value }, set };
}

function speak() {
  initAudio();
  const { mul, set } = tweaks(), voice = $('voice').value || current.voice || 'dungeon';
  let r;
  try { r = sayPhonemes(current.ph, voice, mul, set); } catch (e) { $('info').textContent = e.message; return; }
  $('caption').textContent = current.text || '';
  $('info').textContent = `${voice} · ${(r.samples.length / r.sampleRate).toFixed(2)} s · ${current.ph}`;
  drawWave($('wave'), r.samples);
}

for (const [id, l] of Object.entries(LINES)) {
  const b = document.createElement('button');
  b.innerHTML = `<small>${usedBy[id] || '-'}</small>`;
  b.append(l.text);
  b.title = `${id}: ${l.ph}`;
  b.onclick = () => {
    $('lines').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    current = { ...l };
    $('ph').value = l.ph;
    speak();
  };
  $('lines').appendChild(b);
}
$('say').onclick = () => { current = { ph: $('ph').value, voice: current.voice }; speak(); };
$('ph').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('say').onclick(); });
for (const id of SLIDERS) { $(id).addEventListener('input', tweaks); $(id).addEventListener('change', speak); }
$('voice').addEventListener('change', speak);
tweaks();

function drawWave(cv, x) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = '#e0304a';
  g.beginPath();
  for (let c = 0; c < W; c++) {
    let m = 0;
    for (let i = Math.floor((c * x.length) / W); i < ((c + 1) * x.length) / W; i++) m = Math.max(m, Math.abs(x[i]));
    g.moveTo(c + 0.5, H / 2 - m * H * 0.48);
    g.lineTo(c + 0.5, H / 2 + m * H * 0.48);
  }
  g.stroke();
}
