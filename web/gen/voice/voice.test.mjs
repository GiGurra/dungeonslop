// SlopVox renders headless: samples out, seeded, every line in lines.js parses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { render, parse } from './index.js';
import { LINES, VOICES } from '../../assets/voice/lines.js';

const peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test('a line renders to finite, audible samples of about the right length', () => {
  const r = render(LINES.welcome.ph, VOICES.dungeon);
  const secs = r.samples.length / r.sampleRate;
  assert.ok(secs > 1 && secs < 6, `${secs} s`);
  assert.ok(r.samples.every(Number.isFinite));
  assert.ok(peak(r.samples) > 0.5 && peak(r.samples) <= 0.86);
});

test('seeded: same line and voice give identical samples; another seed differs', () => {
  const a = render(LINES.heroHey.ph, VOICES.hero), b = render(LINES.heroHey.ph, VOICES.hero);
  assert.deepEqual(a.samples, b.samples);
  const c = render(LINES.heroHey.ph, { ...VOICES.hero, seed: 99 });
  assert.notDeepEqual(c.samples, a.samples);
});

test('every line parses and names a known voice', () => {
  for (const [id, l] of Object.entries(LINES)) {
    assert.ok(parse(l.ph).segs.length > 0, id);
    assert.ok(VOICES[l.voice || 'dungeon'], `${id}: voice ${l.voice}`);
    assert.ok(l.text, id);
  }
});

test('unknown phonemes throw', () => {
  assert.throws(() => parse('HH XX1'), /unknown phoneme/);
});

test('hidden lore: no line gives the game away', () => {
  for (const [id, l] of Object.entries(LINES)) assert.doesNotMatch(l.text, /nano|matrix|bot/i, id);
});

test('the dungeon is deeper than the hero', () => {
  assert.ok(VOICES.dungeon.pitch < VOICES.hero.pitch / 1.5);
});
