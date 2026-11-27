import test from 'node:test';
import assert from 'node:assert/strict';
import { drumOnsets, drumFeatures, drumClass } from '../src/analysis/drums.js';
import { RATE, resample } from '../src/analysis/signal.js';
import { estimateTempo } from '../src/analysis/tempo.js';
import { melodyNotes } from '../src/analysis/melody.js';
import { quantize, putNote, blankPattern, validPattern } from '../src/sequencer/pattern.js';
import { readWav } from '../tools/wav.js';

test('a recorded vocal example goes from raw samples to the intended tempo', () => {
  const { samples, rate } = readWav('src/audio/example.wav');
  const hits = drumOnsets(resample(samples, rate));
  assert.ok(hits.length >= 12 && hits.length < 36);
  const t = estimateTempo(hits);
  assert.ok(Math.abs(t.bpm - 108) <= 2);
  assert.ok(Math.abs(t.offset - 0.08) < 0.04);
});
test('tempo follows a sparse two-bar performance with a late microphone start', () => {
  for (const bpm of [72, 105, 147, 181]) {
    const ref = [0, 4, 8, 11, 14, 16, 20, 23, 26, 28, 30].map((s, i) => ({
      time: 0.51 + (s * 15) / bpm + Math.sin(i) * 0.006,
    }));
    assert.ok(Math.abs(estimateTempo(ref).bpm - bpm) <= 1);
  }
  assert.equal(estimateTempo([{ time: 0 }]), null);
});
test('dead air produces no notes and exact personal examples vote for their drum', () => {
  const silence = new Float32Array(RATE);
  assert.deepEqual(drumOnsets(silence), []);
  assert.deepEqual(melodyNotes(silence), []);
  const { samples } = readWav('src/audio/example.wav');
  const features = [0, 4, 2].map((s) => drumFeatures(samples, 0.08 + (s * 15) / 108));
  features.forEach((f, i) =>
    assert.equal(
      drumClass(
        f,
        features.map((f) => [f]),
      ),
      i,
    ),
  );
});
test('pitch tracking keeps repeated syllables and held notes', () => {
  const pcm = new Float32Array(RATE * 2);
  for (const [time, length, hz] of [
    [0.1, 0.26, 220],
    [0.46, 0.26, 220],
    [0.85, 0.6, 329.63],
  ]) {
    const off = Math.round(time * RATE);
    for (let i = 0; i < Math.round(length * RATE); i++)
      pcm[off + i] = 0.4 * Math.sin((i * 2 * Math.PI * hz) / RATE);
  }
  const out = melodyNotes(pcm);
  assert.deepEqual(
    out.map((n) => n.pitch),
    [57, 57, 64],
  );
  assert.ok(out[2].duration > 0.54);
  const bass = quantize(out, 'Bass', 120, 0.1);
  assert.deepEqual(
    bass.map((n) => n.pitch),
    [45, 45, 52],
  );
});
test('moving a note preserves the earlier portion of an overlapping held note', () => {
  const old = { step: 1, length: 8, pitch: 60, velocity: 1 };
  const n = { ...old, step: 4, length: 2, pitch: 64 };
  assert.deepEqual(putNote([old], 'Lead', n), [{ ...old, length: 3 }, n]);
  assert.equal(putNote([old], 'Drums', n).length, 2);
  const session = blankPattern();
  assert.ok(validPattern(session));
  session.tracks.Bass = [{ ...n, step: 31, length: 2 }];
  assert.equal(validPattern(session), false);
});
