// Every sound and the voice queue on a fake WebAudio graph (node has none): each recipe
// builds nodes connected onward, with finite parameters scheduled in the future.
import test from 'node:test';
import assert from 'node:assert/strict';

const nodes = [];
const fin = (v, what) => assert.ok(Number.isFinite(v), `${what}: ${v}`);
class Param {
  constructor() { this.value = 0; }
  setValueAtTime(v, t) { fin(v, 'value'); fin(t, 'time'); }
  exponentialRampToValueAtTime(v, t) { fin(v, 'ramp'); assert.ok(v > 0, `exponential ramp to ${v}`); fin(t, 'ramp time'); }
  linearRampToValueAtTime(v, t) { fin(v, 'ramp'); fin(t, 'ramp time'); }
}
class Node {
  constructor(kind) { this.kind = kind; this.outs = []; this.gain = new Param(); this.frequency = new Param(); this.Q = new Param(); this.pan = new Param(); nodes.push(this); }
  connect(n) { assert.ok(n, `${this.kind} connects to nothing`); this.outs.push(n); return n; }
  start(t = 0) { fin(t, 'start'); assert.ok(t >= 0); this.started = true; }
  stop(t = 0) { fin(t, 'stop'); }
}
class FakeContext {
  constructor() { this.state = 'running'; this.currentTime = 1; this.sampleRate = 8000; this.destination = new Node('destination'); }
  resume() {}
  createDynamicsCompressor() { return new Node('compressor'); }
  createGain() { return new Node('gain'); }
  createStereoPanner() { return new Node('panner'); }
  createOscillator() { return new Node('osc'); }
  createBufferSource() { return new Node('source'); }
  createBiquadFilter() { return new Node('filter'); }
  createConvolver() { return new Node('convolver'); }
  createBuffer(ch, len) { const d = Array.from({ length: ch }, () => new Float32Array(len)); return { length: len, copyToChannel: (s, c) => d[c].set(s), getChannelData: (c) => d[c] }; }
}
globalThis.AudioContext = FakeContext;

const sounds = await import('./index.js');
const voice = await import('../voice/index.js');

test('silent before the first gesture', () => {
  const before = nodes.length;
  sounds.SOUNDS.dig();
  assert.equal(nodes.length, before);
  assert.equal(voice.say('welcome'), false);
});

test('every sound builds a connected graph', () => {
  sounds.initAudio();
  for (const [name, play] of Object.entries(sounds.SOUNDS)) {
    const before = nodes.length;
    play();
    const made = nodes.slice(before);
    assert.ok(made.length > 0, name);
    for (const n of made) if (n.kind !== 'destination') assert.ok(n.outs.length > 0 || n.kind === 'convolver', `${name}: a dangling ${n.kind}`);
  }
});

test('every narrator cue name is a sound', async () => {
  const { Narrator } = await import('../../game/narrator.js');
  const src = (await import('node:fs')).readFileSync(new URL('../../game/narrator.js', import.meta.url), 'utf8');
  for (const [, name] of src.matchAll(/sounds\.push\('(\w+)'\)/g)) assert.ok(sounds.SOUNDS[name], name);
  assert.ok(Narrator);
});

test('voice: narrator lines queue one at a time, the newest waiting one wins; yelps cut in', () => {
  const said = [];
  voice.setVoice({ onLine: (l) => said.push(l.id) });
  const sources = () => nodes.filter((n) => n.kind === 'source' && n.onended !== undefined);
  assert.ok(voice.say('welcome'));
  assert.ok(voice.say('arrive1'));
  assert.ok(voice.say('arrive2')); // replaces arrive1 in the wait slot
  assert.ok(voice.say('heroHey'));
  assert.deepEqual(said, ['welcome', 'heroHey']);
  const playing = sources().at(-1);
  playing.onended();
  assert.deepEqual(said, ['welcome', 'heroHey', 'arrive2']);
  assert.throws(() => voice.say('nope'), /no line/);
});

test('volume and mute', () => {
  sounds.setVolume(0.3, true);
  assert.deepEqual(sounds.getVolume(), { volume: 0.3, muted: true });
  sounds.setVolume(0.7, false);
  assert.deepEqual(sounds.getVolume(), { volume: 0.7, muted: false });
});
