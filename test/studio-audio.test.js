import assert from 'node:assert/strict';
import test from 'node:test';
import { renderWav } from '../src/studio-audio/index.js';
import { mixTail } from '../src/studio-audio/mixer.js';
import { impulseResponse } from '../src/studio-audio/master-reverb.js';
import {
  conductor,
  reverbRoomLabel,
  reverbRooms,
  validReverbRoom,
} from '../src/sequencer/conductor.js';
import {
  automationCurve,
  compileSong,
  curveValue,
  masterRanges,
  masterValue,
  normalizeMix,
  songPosition,
} from '../src/studio-audio/timeline.js';
import { encodeWav } from '../src/studio-audio/wav.js';
import {
  compileSong as compileProject,
  emptySong,
  makeLane,
  placeClip,
  validSong,
} from '../src/studio/project.js';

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

test('WAV export streams the full 999 bars in bounded stereo chunks', async () => {
  let length = 0,
    largest = 0,
    declaredSize,
    percent = 0;
  const writable = new WritableStream({
    write(chunk) {
      if (length === 0) declaredSize = new DataView(chunk.buffer).getUint32(40, true);
      length += chunk.length;
      largest = Math.max(largest, chunk.length);
    },
  });
  await renderWav(
    { bpm: 30, bars: 999, lanes: [] },
    {
      writable,
      onProgress(value) {
        assert.ok(value >= percent);
        percent = value;
      },
    },
  );
  const frames = Math.ceil((999 * 8 + 0.2) * 44100);
  assert.equal(length, 44 + frames * 4);
  assert.equal(declaredSize, frames * 4);
  assert.equal(largest, 65_536 * 4);
  assert.equal(percent, 1);
});

test('WAV export leaves room for releases and effects', () => {
  const timeline = {
    duration: 4,
    events: [{ instrument: 'Sample', time: 3, duration: 1, adsr: { release: 1.5 } }],
  };
  assert.equal(mixTail(120, [{ delay: 1, reverb: 1 }], timeline), 3.77);
});

test('tempo ramps integrate in musical time and major/minor changes preserve the clock', () => {
  const score = {
    bpm: 120,
    bars: 6,
    master: [
      { bar: 0, tempoRamp: { endBar: 4, bpm: 240 }, mode: 'minor' },
      { bar: 2, mode: 'major', transpose: 2 },
      { bar: 5, bpm: 60 },
    ],
  };
  const map = conductor(score);
  assert.deepEqual(map.tempos, [120, 150, 180, 210, 240, 60]);
  assert.ok(Math.abs(map.secondsAt(4) - 8 * Math.log(2)) < 1e-10);
  for (const bar of [0, 0.25, 1.7, 2, 3.2, 4, 5.5, 6])
    assert.ok(Math.abs(map.barAt(map.secondsAt(bar)) - bar) < 1e-10);
  const timeline = compileSong({
    ...score,
    lanes: [
      {
        id: 'x',
        events: [
          { instrument: 'Keys', pitch: 64, step: 0, length: 4, velocity: 1 },
          { instrument: 'Keys', pitch: 64, step: 32, length: 4, velocity: 1 },
        ],
      },
    ],
  });
  assert.deepEqual(
    timeline.events.map((n) => n.pitch),
    [63, 66],
  );
});

test('master ranges hold, interpolate, and let a later range take over', () => {
  const points = masterRanges(
    [
      { bar: 1, volume: { endBar: 5, from: 1, to: 0 }, reverb: { endBar: 2, from: 0, to: 1 } },
      { bar: 3, volume: { endBar: 4, from: 0.5, to: 0.8 } },
    ],
    'volume',
  );
  assert.equal(points[0].stop, 3);
  assert.equal(masterValue(points, 0.5, 0.3), 0.3);
  assert.equal(masterValue(points, 2, 1), 0.75);
  assert.equal(masterValue(points, 3.5, 1), 0.65);
  assert.equal(masterValue(points, 8, 1), 0.8);
});

test('master room presets keep distinct names and accept older room names', () => {
  assert.deepEqual(reverbRooms.map(reverbRoomLabel), [
    'Room',
    'Studio A',
    'Studio B',
    'Studio C',
    'Hall',
    'Space',
    'Echo',
    'Delay',
    'Pipe',
  ]);
  assert.equal(validReverbRoom('chamber'), true);
  assert.equal(validReverbRoom('plate'), true);
  assert.equal(validReverbRoom('garage'), false);
  const ctx = {
    sampleRate: 8000,
    createBuffer(channels, length) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { length, getChannelData: (channel) => data[channel] };
    },
  };
  const impulses = reverbRooms.map((room) => impulseResponse(ctx, room));
  assert.equal(new Set(impulses.map((impulse) => impulse.length)).size, reverbRooms.length);
  assert.ok(
    impulses.every((impulse) =>
      impulse.getChannelData(0).some((sample) => Math.abs(sample) > 0.01),
    ),
  );
});

test('region faders, repeat styles, and silent AM channels survive compilation', () => {
  const song = emptySong();
  song.lanes.push(makeLane('Modulator'));
  song.riffs.push({
    id: 'riff',
    name: 'Riff',
    bars: 1,
    color: 0,
    channels: 2,
    amChannels: { 1: 0 },
    notes: [
      {
        instrument: 'Keys',
        step: 0,
        length: 16,
        pitch: 64,
        velocity: 0.9,
        effect: 'echo',
        gainRamps: [[0, 1]],
        subdivisions: ['dry', 'off', 'reverb', 'off'],
        am: { rate: 3, depth: 0.7 },
      },
      { instrument: 'Bass', channel: 1, step: 0, length: 16, pitch: 28, velocity: 0.8 },
    ],
  });
  const clip = placeClip(song, song.lanes[0].id, 'riff', 0);
  clip.gain = 0.2;
  clip.gainEnd = 1;
  song.master = [{ bar: 0, mode: 'minor', reverb: { endBar: 1, from: 0, to: 1 } }];
  assert.equal(validSong(song), true);
  const score = compileProject(song);
  assert.deepEqual(score.lanes[1].events, []);
  const events = compileSong(score).events;
  assert.deepEqual(
    events.map((n) => [n.step, n.length, n.pitch, n.subdivision, Boolean(n.modulator)]),
    [
      [0, 4, 63, 'dry', false],
      [0, 16, 27, undefined, true],
      [8, 4, 63, 'reverb', false],
    ],
  );
  assert.deepEqual(events[0].regionCurve, [
    [0, 0.2],
    [1, 0.4],
  ]);
  assert.deepEqual(events[2].regionCurve, [
    [0, 0.6000000000000001],
    [1, 0.8],
  ]);
  assert.equal(events[0].effect, 'echo');
  assert.deepEqual(events[0].am, { rate: 3, depth: 0.7 });
  assert.deepEqual(events[0].gainCurves, [
    [
      [0, 0],
      [1, 0.25],
    ],
  ]);
  assert.deepEqual(events[2].gainCurves, [
    [
      [0, 0.5],
      [1, 0.75],
    ],
  ]);
  assert.equal(events[1].regionCurve, undefined);
  assert.equal(
    validSong({ ...song, master: [{ bar: 0, tempoRamp: { endBar: 0, bpm: 200 } }] }),
    false,
  );
  song.riffs[0].amChannels = { 0: 1, 1: 0 };
  assert.equal(validSong(song), false);
  delete song.riffs[0].amChannels;
  song.riffs[0].notes[1].amTarget = 0;
  assert.equal(validSong(song), true);
  assert.equal(compileProject(song).lanes[0].events[1].modulator, true);
  song.riffs[0].notes[1].amTarget = 1;
  assert.equal(validSong(song), false);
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
