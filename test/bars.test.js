import test from 'node:test';
import assert from 'node:assert/strict';
import { duplicateLastBar, replaceRange } from '../src/sequencer/bars.js';
import { blankPattern, validPattern } from '../src/sequencer/pattern.js';

test('clearing a middle bar preserves both ends of a held note', () => {
  const note = { step: 12, length: 24, pitch: 55, velocity: 0.75 };
  assert.deepEqual(replaceRange([note], 16, 16), [
    { ...note, length: 4 },
    { ...note, step: 32, length: 4 },
  ]);
});
test('adding a bar copies the audible part of a note crossing into the final bar', () => {
  const p = blankPattern(),
    note = { step: 12, length: 8, pitch: 55, velocity: 0.75 };
  p.tracks.Lead = [note];
  const copy = duplicateLastBar(p);
  assert.deepEqual(copy.tracks.Lead, [note, { ...note, step: 32, length: 4 }]);
  assert.deepEqual(p.tracks.Lead, [note]);
  assert.ok(validPattern(copy));
});
