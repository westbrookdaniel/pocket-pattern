import test from 'node:test';
import assert from 'node:assert/strict';
import { emptySong, placeClip, validSong } from '../src/studio/project.js';
import {
  catalog,
  factoryLoops,
  catalogSource,
  importPicked,
  libraryRows,
  unusedRiffs,
  removeProjectRiffs,
} from '../src/studio/riff-catalog.js';
import { jamSets } from '../src/studio/jam-sets.js';
import { paintSlots } from '../src/console/arrangement-edits.js';
import { cloneRegion } from '../src/studio/regions.js';
test('browse or cancel leaves the project empty and placing the same loop imports it once', () => {
  const song = emptySong(),
    loop = catalog[0];
  assert.equal(libraryRows(song, true).length, catalog.length);
  assert.equal(song.riffs.length, 0);
  const local = importPicked(song, loop);
  assert.equal(local.source, loop.id);
  assert.notEqual(local.id, loop.id);
  assert.equal(importPicked(song, loop), local);
  local.name = 'Edited';
  assert.ok(!libraryRows(song, true).includes(loop));
  const old = { ...structuredClone(loop), id: 'legacy' };
  assert.equal(catalogSource(old), loop.id);
  old.notes[0].pitch++;
  assert.equal(catalogSource(old), undefined);
});
test('paint previews complete spans, skips overlaps and respects the last bar', () => {
  const song = emptySong(),
    r = importPicked(song, factoryLoops[0]);
  r.bars = 2;
  song.bars = 10;
  placeClip(song, song.lanes[0].id, r.id, 3);
  assert.deepEqual(
    paintSlots(song, 0, 7, 0, r).map((x) => x.free),
    [true, false, false, true],
  );
  assert.equal(paintSlots(song, 0, 998, 998, r)[0].free, false);
});
test('a variation repoints one placement while unused cleanup preserves assigned loops', () => {
  const s = emptySong();
  s.bars = 4;
  const a = importPicked(s, catalog[0]),
    b = importPicked(s, catalog[1]);
  const lane = s.lanes[0],
    c = placeClip(s, lane.id, a.id, 0),
    d = placeClip(s, lane.id, a.id, 1);
  d.gain = 0.5;
  const variation = cloneRegion(s, lane.id, d.id);
  assert.equal(c.riff, a.id);
  assert.notEqual(variation, a.id);
  assert.equal(d.gain, 0.5);
  assert.deepEqual(unusedRiffs(s), [b]);
  s.jam = Array.from({ length: 4 }, () => Array(4).fill(null));
  s.jam[3][0] = b.id;
  assert.deepEqual(unusedRiffs(s), []);
  removeProjectRiffs(s, new Set([b.id]));
  assert.equal(s.jam[3][0], null);
  assert.ok(validSong(s));
});
test('Jam exposes the whole library and retains the positions of saved pad assignments', () => {
  const song = emptySong();
  const sets = jamSets(song);
  assert.deepEqual(
    sets.flat().map((r) => r.id),
    catalog.map((r) => r.id),
  );
  const local = importPicked(song, catalog[3]);
  song.jam = Array.from({ length: 4 }, () => Array(4).fill(null));
  song.jam[2][1] = local.id;
  assert.equal(jamSets(song)[2][1].id, local.id);
  assert.equal(
    new Set(
      jamSets(song)
        .flat()
        .map((r) => r.id),
    ).size,
    catalog.length,
  );
});
