import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignOffset,
  recordingLatency,
  snapPitch,
  thumbnail,
} from '../src/analysis/take-review.js';
test('guided timing combines available input and output estimates in seconds', () => {
  assert.equal(recordingLatency({}, {}), 0);
  assert.ok(
    Math.abs(
      recordingLatency({ baseLatency: 0.01, outputLatency: 0.03 }, { latency: 0.02 }) - 0.06,
    ) < 1e-8,
  );
  assert.equal(recordingLatency({ baseLatency: NaN }, { latency: -0.01 }), 0);
});
test('aligning early or late onsets preserves the intended grid beat', () => {
  const events = [0, 1, 3].map((n) => ({ time: 0.27 + n * 0.125 }));
  assert.ok(Math.abs(alignOffset(events, 0.25, 120) - 0.27) < 1e-8);
  assert.ok(Math.abs(alignOffset(events, 0.25, 100, (t) => t * 8) - 0.27) < 1e-8);
});
test('scale snapping handles shifted roots and the MIDI range', () => {
  assert.equal(snapPitch(61, 0, 'major'), 60);
  assert.equal(snapPitch(61, 1, 'minor'), 61);
  assert.equal(snapPitch(61, 0, ''), 61);
  assert.ok(snapPitch(0, 1, 'major') >= 0 && snapPitch(127, 1, 'minor') <= 127);
});
test('a take thumbnail keeps short transients and has a bounded serialized size', () => {
  const peaks = new Float32Array(420);
  peaks[98] = 1;
  const result = thumbnail(peaks);
  assert.equal(result.length, 64);
  assert.equal(Math.max(...result), 255);
});
