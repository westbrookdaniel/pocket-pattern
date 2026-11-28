import test from 'node:test';
import assert from 'node:assert/strict';
import { emptySong, validSong, placeClip, makeLane } from '../src/studio/project.js';
import { songTake, restoreRegionTake, clearCells, duplicateBar } from '../src/studio/song-takes.js';
import { joinNext, splitRegion } from '../src/studio/regions.js';
import { compileSong, songPosition } from '../src/studio-audio/timeline.js';
const bass = (step, pitch = 42, length = 1) => ({
  step,
  pitch,
  length,
  instrument: 'Bass',
  velocity: 0.8,
  channel: 0,
});
test('take folders restore independent notes after a join, split, and source edit', () => {
  const s = emptySong(),
    lane = s.lanes[0];
  const c = songTake(s, 0, 0, 1, 'Bass').apply(s, [bass(0)], 100);
  const b = duplicateBar(s, 0, 0);
  songTake(s, 0, 1, 1, 'Bass').apply(s, [bass(1, 48)], 100);
  const source = s.riffs.find((r) => r.id === b.takeFolder[0].riff);
  source.notes[0].pitch = 61;
  b.transpose = 2;
  b.gain = 0.5;
  joinNext(s, lane.id, c.id);
  assert.ok(validSong(s));
  splitRegion(s, lane.id, c.id, 1);
  const split = lane.clips[1];
  restoreRegionTake(s, 0, split, split.takeFolder[0]);
  const notes = s.riffs.find((r) => r.id === split.riff).notes;
  assert.deepEqual(
    notes.map((n) => [n.step, n.pitch, n.velocity]),
    [[0, 44, 0.4]],
  );
  assert.ok(validSong(s));
  split.takeFolder[0].notes[0].bend = 99;
  assert.equal(validSong(s), false);
});
test('clearing one channel of a shared region preserves other placements and gain at cut edges', () => {
  const s = emptySong();
  s.lanes.push(makeLane('Channel 02'));
  const lane = s.lanes[0],
    note = { ...bass(0, 40, 48), gainRamps: [[0, 0.75]] };
  const riff = {
    id: 'shared',
    name: 'Three bars',
    bars: 3,
    channels: 2,
    color: 2,
    notes: [note, { ...bass(16, 50), channel: 1 }],
  };
  s.riffs.push(riff);
  const c = placeClip(s, lane.id, riff.id, 0),
    other = placeClip(s, lane.id, riff.id, 3);
  clearCells(s, 0, 0, 1, 1);
  const edited = s.riffs.find((r) => r.id === c.riff);
  assert.equal(other.riff, riff.id);
  assert.deepEqual(
    edited.notes.filter((n) => n.channel === 1),
    [riff.notes[1]],
  );
  assert.deepEqual(
    edited.notes.filter((n) => !n.channel).map((n) => [n.step, n.length, n.gainRamps[0]]),
    [
      [0, 16, [0, 0.25]],
      [32, 16, [0.5, 0.75]],
    ],
  );
  assert.ok(validSong(s));
});
test('cycle playback chases held notes, clips their ends and wraps at the ruler boundary', () => {
  const t = compileSong(
    { bpm: 120, bars: 8, lanes: [{ id: 'lead', events: [bass(0, 42, 80), bass(60, 44, 1)] }] },
    1,
    3,
  );
  assert.equal(t.duration, 4);
  assert.equal(t.events.length, 1);
  assert.deepEqual([t.events[0].time, t.events[0].offset, t.events[0].duration], [0, 2, 4]);
  assert.equal(songPosition(t, 4, true), 1);
  assert.equal(songPosition(t, 4.5, true), 1.25);
});
