import assert from 'node:assert/strict';
import test from 'node:test';
import { renderWav } from '../src/studio-audio/index.js';
import { mixTail } from '../src/studio-audio/mixer.js';
import {
  automationCurve,
  compileSong,
  curveValue,
  normalizeMix,
  songPosition,
} from '../src/studio-audio/timeline.js';
import { encodeWav } from '../src/studio-audio/wav.js';

test('a playback start chases held samples and clips notes to the song', () => {
  const score = {
    bpm: 120,
    bars: 3,
    lanes: [
      {
        id: 'one',
        events: [
          { step: 46, length: 5, pitch: 36, velocity: 0.8, instrument: 'Bass' },
          { step: 8, length: 12, pitch: 60, velocity: 1, instrument: 'Sample', sampleId: 'take' },
          { step: 12, length: 12, pitch: 36, velocity: 1, instrument: 'Drums' },
          { step: 16, length: 4, pitch: 66, velocity: 0, instrument: 'Lead' },
        ],
      },
    ],
  };
  const timeline = compileSong(score, 1);
  assert.deepEqual(
    timeline.events.map(({ laneId, time, duration, offset, fullDuration }) => [
      laneId,
      time,
      duration,
      offset,
      fullDuration,
    ]),
    [
      ['one', 0, 0.5, 1, 1.5],
      ['one', 3.75, 0.25, 0, 0.625],
    ],
  );
  assert.equal(songPosition(timeline, -0.06, true), 1);
  assert.equal(songPosition(timeline, 3, true), 2.5);
  assert.equal(songPosition(timeline, 4.5, true), 1.25);
  assert.equal(songPosition(timeline, 4.5, false), 3);
});

test('automation interpolates from the mix and holds the last keyframe', () => {
  const points = automationCurve(
    [
      { bar: 4, param: 'pan', value: 1 },
      { bar: 1, param: 'pan', value: 0 },
      { bar: 1, param: 'volume', value: 0.4 },
      { bar: 4, param: 'pan', value: 0.5 },
    ],
    'pan',
    -1,
    8,
  );
  assert.equal(curveValue(points, 0.5), -0.5);
  assert.equal(curveValue(points, 2.5), 0.25);
  assert.equal(curveValue(points, 8), 0.5);
  assert.equal(
    curveValue(automationCurve([{ bar: 0, param: 'pan', value: 3 }], 'pan', 0, 4), 0),
    1,
  );
  assert.equal(normalizeMix({ cutoff: 0, delay: 2 }).cutoff, 20);
  assert.equal(normalizeMix({ cutoff: 0, delay: 2 }).delay, 1);
});

test('WAV encoding interleaves and clips 16-bit stereo across chunks', async () => {
  const length = 65_537;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  left[0] = -2;
  right[0] = 2;
  left[length - 1] = 0.5;
  right[length - 1] = -0.5;
  const wav = encodeWav({
    length,
    sampleRate: 44100,
    getChannelData: (channel) => (channel ? right : left),
  });
  assert.equal(wav.type, 'audio/wav');
  const bytes = await wav.arrayBuffer();
  const data = new DataView(bytes);
  assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), 'RIFF');
  assert.equal(new TextDecoder().decode(bytes.slice(8, 12)), 'WAVE');
  assert.equal(data.getUint32(4, true), bytes.byteLength - 8);
  assert.equal(data.getUint16(20, true), 1);
  assert.equal(data.getUint16(22, true), 2);
  assert.equal(data.getUint32(24, true), 44100);
  assert.equal(data.getUint32(40, true), length * 4);
  assert.equal(data.getInt16(44, true), -32768);
  assert.equal(data.getInt16(46, true), 32767);
  assert.equal(data.getInt16(bytes.byteLength - 4, true), 16384);
  assert.equal(data.getInt16(bytes.byteLength - 2, true), -16384);
});

test('WAV export bounds the rendered duration and leaves room for releases and effects', async () => {
  await assert.rejects(renderWav({ bpm: 30, bars: 128, lanes: [] }), /eight minutes/);
  const timeline = {
    duration: 4,
    events: [{ instrument: 'Sample', time: 3, duration: 1, adsr: { release: 1.5 } }],
  };
  assert.equal(mixTail(120, [{ delay: 1, reverb: 1 }], timeline), 3.77);
});

test('tempo and key markers align an overdub, held note and playhead across a tempo change', () => {
  const score = {
    bpm: 120,
    bars: 2,
    master: [{ bar: 1, bpm: 60, transpose: 2 }],
    lanes: [
      {
        id: 'a',
        events: [
          { instrument: 'Keys', pitch: 60, step: 12, length: 8, velocity: 1 },
          { instrument: 'Keys', pitch: 60, step: 16, length: 4, velocity: 1 },
        ],
      },
    ],
  };
  const timeline = compileSong(score);
  assert.equal(timeline.duration, 6);
  assert.equal(timeline.events[0].duration, 1.5);
  assert.equal(timeline.events[1].pitch, 62);
  assert.equal(songPosition(timeline, 4, false), 1.5);
});
