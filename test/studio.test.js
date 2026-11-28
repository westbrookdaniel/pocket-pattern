import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSong } from '../src/studio/factory.js';
import { validSong, compileSong, placeClip } from '../src/studio/project.js';
import { joinNext, splitRegion, cloneRegion } from '../src/studio/regions.js';
import { writePerformance } from '../src/studio/performance.js';
import { session } from '../src/studio/session.js';

test('the demo compiles and independent regions preserve the sound when joined and split', () => {
  const s = demoSong(),
    l = s.lanes[0],
    c = l.clips[0];
  c.gain = 0.5;
  c.transpose = 3;
  const snapshot = compileSong(s).lanes[0].events;
  const previous = c.riff;
  cloneRegion(s, l.id, c.id);
  assert.notEqual(c.riff, previous);
  joinNext(s, l.id, c.id);
  splitRegion(s, l.id, c.id, 1);
  assert.ok(validSong(s));
  assert.deepEqual(compileSong(s).lanes[0].events, snapshot);
});
test('a failed placement preserves the source and undo/redo retains a valid serialized song', () => {
  const storage = new Map(),
    s = session(
      { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) },
      assert.fail,
    ),
    p = s.song;
  const c = p.lanes[0].clips[0];
  assert.throws(() => s.change('move', (d) => placeClip(d, d.lanes[0].id, c.riff, 1, c.id)));
  assert.equal(s.song, p);
  assert.equal(s.past.length, 0);
  s.change('level', (p) => (p.lanes[0].mix.volume = 0.2));
  s.undo();
  assert.equal(s.song, p);
  s.redo();
  assert.equal(s.song.lanes[0].mix.volume, 0.2);
  assert.ok(validSong(JSON.parse([...storage.values()][0]).songs[0]));
});
test('project validation rejects broken references, overlapping clips, malformed automation and nonfinite note FX', () => {
  for (const edit of [
    (p) => (p.lanes[0].clips[0].riff = 'missing'),
    (p) => (p.lanes[0].clips[1].bar = 0),
    (p) => (p.lanes[0].automation = [{ param: 'volume', bar: 1, value: 9 }]),
    (p) => (p.riffs[0].notes[0].bend = Infinity),
  ]) {
    const s = demoSong();
    edit(s);
    assert.equal(validSong(s), false);
  }
});
test('jam recording keeps overlapping loops and stops them on the released sixteenth', () => {
  const s = demoSong(),
    id = s.riffs[0].id;
  writePerformance(s, [
    { bank: 0, riff: id, start: 1, end: 18 },
    { bank: 0, riff: s.riffs[2].id, start: 3, end: 7 },
  ]);
  const perf = compileSong(s).lanes.at(-1).events;
  assert.ok(validSong(s));
  assert.ok(perf.some((n) => n.instrument === 'Drums' && n.step === 17));
  assert.ok(perf.some((n) => n.instrument === 'Bass' && n.step === 3));
  assert.ok(perf.every((n) => n.step + n.length <= 18));
});
test('song switch and recovery survive reopening the library', () => {
  const db = new Map(),
    storage = { getItem: (k) => db.get(k), setItem: (k, v) => db.set(k, v) };
  const a = session(storage, assert.fail),
    first = a.song.id,
    next = demoSong();
  a.replace('new', next);
  a.remove();
  const b = session(storage, assert.fail);
  assert.equal(b.song.id, first);
  b.recover(next.id);
  assert.equal(b.song.id, next.id);
  b.activate(first);
  assert.equal(b.song.id, first);
});
