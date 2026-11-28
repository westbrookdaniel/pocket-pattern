import test from 'node:test';
import assert from 'node:assert/strict';
import { consoleDemo } from '../src/studio/factory.js';
import { compileSong, placeClip, riffSong, validSong } from '../src/studio/project.js';
import { collectArea } from '../src/studio/area.js';
import { clipAt, ownerAt } from '../src/console/tracks.js';
import { curveValue, sampleOffset, scheduleCurve } from '../src/audio/expression.js';

test('a multi-channel riff occupies all of its rectangle and compiles each part to its own mixer strip', () => {
  const p = consoleDemo(),
    c = clipAt(p, 1, 1),
    r = p.riffs.find((r) => r.id === c.riff);
  assert.ok(validSong(p));
  assert.equal(ownerAt(p, 1, 1), 0);
  assert.throws(() => placeClip(p, p.lanes[1].id, p.riffs.at(-1).id, 1));
  assert.throws(() => collectArea(p, 1, 1, 0, 2));
  assert.equal(collectArea(p, 0, 1, 0, 2).length, 1);
  const music = compileSong(riffSong(p, r));
  assert.equal(music.lanes.length, 2);
  assert.equal(music.lanes[1].events[0].instrument, 'Drums');
  p.bars = 999;
  placeClip(p, p.lanes[8].id, r.id, 997);
  assert.ok(validSong(p));
  p.lanes[9].clips.push({ ...c, id: 'overlap', bar: 998, riff: p.riffs.at(-1).id });
  assert.equal(validSong(p), false);
});
test('per-note curves use the same interpolated value when seeking into a note', () => {
  const pts = [
      [0, 0],
      [0.5, 1],
      [1, 0],
    ],
    events = [],
    param = {
      setValueAtTime: (...a) => events.push(a),
      linearRampToValueAtTime: (...a) => events.push(a),
    };
  scheduleCurve(param, pts, 10, 1.25, 0.5, 2);
  assert.deepEqual(events, [
    [0.5, 10],
    [1, 10.5],
    [0.25, 11.25],
  ]);
  assert.equal(curveValue(pts, 0.75), 0.5);
  assert.equal(
    sampleOffset({
      offset: 0.5,
      fullDuration: 1,
      pitchCurve: [
        [0, 12],
        [1, 12],
      ],
    }),
    1,
  );
  const p = consoleDemo();
  p.riffs[0].notes[0].levelCurve = [
    [0, 1],
    [0.75, 0],
    [0.5, 0],
    [1, 1],
  ];
  assert.equal(validSong(p), false);
});
