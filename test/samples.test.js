import assert from 'node:assert/strict';
import test from 'node:test';
import {
  changeSample, copySelection, createSample, cutSelection, decodeSample, encodeSample,
  pasteSelection, renderSample, sampleInfo, trimSample, trimSelection,
} from '../src/samples/model.js';
import { factorySamples } from '../src/samples/factory.js';
import { applyEnvelope } from '../src/samples/effects.js';

const audio = {
  createBuffer(numberOfChannels, length, sampleRate) {
    const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    return { numberOfChannels, length, sampleRate, getChannelData: (i) => channels[i] };
  },
};
const make = (channels = [[0, 0.125, 0.25, 0.5, 0.25, 0]]) =>
  createSample('Test', 24000, channels.map((values) => Float32Array.from(values)), 'test-sample');

test('trim guards both edges and leaves at least one source frame', () => {
  let sample = trimSample(make(), 'start', 100);
  assert.equal(sample.start, 5);
  sample = trimSample(sample, 'end', -100);
  assert.equal(sample.end, 6);
  assert.equal(sampleInfo(sample).duration, 1 / 24000);
});

test('playback renders trimmed, pitched, reversed stereo and normalizes globally', () => {
  let sample = make([[0, 0.125, 0.25, 0.5, 0.25, 0], [0, 0.0625, 0.125, 0.25, 0.125, 0]]);
  sample = changeSample(sample, { start: 1, end: 5, reverse: true, pitch: 12, normalize: true });
  const result = renderSample(audio, sample);
  assert.equal(result.sampleRate, 24000);
  assert.equal(result.numberOfChannels, 2);
  assert.equal(result.length, 2);
  assert.deepEqual([...result.getChannelData(0)], [...new Float32Array([0.98, 0.98])]);
  assert.deepEqual([...result.getChannelData(1)], [...new Float32Array([0.49, 0.49])]);
  assert.deepEqual([...sample.channels[0]], [0, 0.125, 0.25, 0.5, 0.25, 0]);
});

test('clipboard edits share IDs and preserve audition settings through a destructive trim', () => {
  const sample = changeSample(make(), { start: 1, end: 4, loop: true, loopPoint: 2 });
  const clipboard = copySelection(sample);
  const cut = cutSelection(sample);
  const pasted = pasteSelection(cut, clipboard, 1);
  assert.equal(pasted.id, sample.id);
  assert.deepEqual(pasted.channels, sample.channels);
  assert.equal(pasted.start, 1);
  assert.equal(pasted.end, 4);
  const trimmed = trimSelection(sample);
  assert.equal(trimmed.loop, true);
  assert.equal(trimmed.loopPoint, 1);
  assert.deepEqual(trimmed.channels, clipboard.channels);
  assert.throws(() => cutSelection(make()), /one frame/);
});

test('clipboard audio from a different rate and channel count can be pasted', () => {
  const source = createSample('Stereo', 48000, [
    new Float32Array([0.75, 0.75, 0.25, 0.25]),
    new Float32Array([0.25, 0.25, 0.75, 0.75]),
  ], 'stereo');
  const result = pasteSelection(make(), copySelection(source), 2);
  assert.deepEqual([...result.channels[0]], [0, 0.125, 0.5, 0.5, 0.25, 0.5, 0.25, 0]);
});

test('project assets round trip exact audio, original edit range, loop point and ADSR', () => {
  const adsr = { attack: 0.05, decay: 0.02, sustain: 0.8, release: 0.1 };
  const sample = changeSample(make(), {
    start: 1, end: 5, reverse: true, normalize: false, pitch: -12, loop: true, loopPoint: 3, adsr,
  });
  const wire = JSON.parse(JSON.stringify(encodeSample(sample)));
  assert.equal(typeof wire.channels[0], 'string');
  assert.deepEqual(decodeSample(wire), sample);
  assert.equal(sampleInfo(sample).loopStart, 2 / 24000);
  assert.equal(sampleInfo(sample).duration, 8 / 24000);
  assert.equal(sampleInfo(changeSample(sample, { loopPoint: 0 })).loopStart, 0);
});

test('invalid sample project data cannot become playable', () => {
  const asset = encodeSample(make());
  assert.throws(() => decodeSample({ ...asset, frames: 1e10 }), /settings/);
  assert.throws(() => decodeSample({ ...asset, end: 0 }), /settings/);
  assert.throws(() => decodeSample({ ...asset, id: 'invalid sample id' }), /settings/);
  assert.throws(() => decodeSample({ ...asset, adsr: { ...sampleInfo(make()).adsr, attack: 8 } }), /settings/);
  assert.throws(() => decodeSample({ ...asset, channels: ['!!!'] }), /audio/);
  const badPCM = btoa(String.fromCharCode(0, 0, 128, 127));
  assert.throws(() => decodeSample({ ...asset, frames: 1, end: 1, channels: [badPCM] }), /audio/);
});

test('factory bank synthesizes distinctive editable clips', () => {
  const bank = factorySamples();
  assert.equal(bank.length, 4);
  assert.equal(new Set(bank.map(({ id }) => id)).size, bank.length);
  for (const sample of bank) assert.ok(sample.channels[0].some((value) => Math.abs(value) > 0.2));
  assert.equal(new Set(bank.map((sample) => encodeSample(sample).channels[0])).size, bank.length);
});

test('ADSR audition ramps to sustain and finishes release within the source length', () => {
  const events = [];
  const param = {
    setValueAtTime: (value, at) => events.push(['set', value, at]),
    linearRampToValueAtTime: (value, at) => events.push(['ramp', value, at]),
  };
  applyEnvelope(param, { attack: 0.125, decay: 0.125, sustain: 0.5, release: 0.25 }, 1, 1);
  assert.deepEqual(events, [
    ['set', 0, 1], ['ramp', 1, 1.125], ['ramp', 0.5, 1.25], ['set', 0.5, 1.75], ['ramp', 0, 2],
  ]);
});
