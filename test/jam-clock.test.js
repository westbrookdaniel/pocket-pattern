import assert from 'node:assert/strict';
import test from 'node:test';
import { jamClock } from '../src/studio/jam-clock.js';
test('pads share a launch beat and a tempo change preserves their phase', () => {
  let now = 0,
    bpm = 120,
    backing;
  const grid = jamClock(
    () => now,
    () => bpm,
    () => backing,
  );
  const start = grid.timeAt(grid.next());
  now = 0.12;
  const a = grid.next();
  now = 0.31;
  assert.equal(grid.next(), a);
  assert.equal(grid.timeAt(a), start + 0.5);
  const phase = grid.beatAt(now);
  bpm = 90;
  assert.equal(grid.beatAt(now), phase);
  assert.ok(Math.abs(grid.timeAt(a + 4) - grid.timeAt(a) - 240 / 90) < 1e-8);
  backing = { beatAt: (t) => 4 * t, timeAt: (b) => b / 4 };
  const beat = grid.next();
  assert.equal(grid.beatAt(grid.timeAt(beat)), beat);
  assert.equal((grid.timeAt(beat) * 4) % 1, 0);
  const onTransport = grid.beatAt(now);
  backing = null;
  assert.equal(grid.beatAt(now), onTransport);
});
