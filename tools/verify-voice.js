// Evaluate labeled recordings through the same tempo, transcription and grid code as the recorder.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { readWav } from './wav.js';
import { analyzeTake } from '../src/analysis/take.js';
import { quantize } from '../src/sequencer/pattern.js';

const path = process.argv[2];
if (!path) throw Error('Pass a JSON manifest of labeled WAV recordings.');
const cases = JSON.parse(readFileSync(path, 'utf8'));
if (!Array.isArray(cases) || !cases.length) throw Error('No labeled recordings in manifest.');
const results = cases.map(({ file, track, bpm, downbeat, bars, notes }) => {
  const raw = readWav(resolve(dirname(path), file));
  const { events, tempo } = analyzeTake(raw, track, [[], [], []], bars * 16);
  const detected = tempo ? quantize(events, track, tempo.bpm, tempo.offset, bars * 16) : [];
  const key = (n) => [n.step, n.pitch, n.length ?? 1].join('/');
  const expected = new Set(notes.map(key)),
    actual = new Set(detected.map(key));
  const add = [...expected].filter((n) => !actual.has(n)).length,
    remove = [...actual].filter((n) => !expected.has(n)).length;
  return {
    file,
    track,
    bpm,
    estimated: tempo?.bpm ?? null,
    bpmError: tempo ? Math.abs(tempo.bpm - bpm) : null,
    downbeatErrorMs: tempo ? Math.round((tempo.offset - downbeat) * 1000) : null,
    expected: expected.size,
    add,
    remove,
  };
});
console.table(results);
console.log(
  'Each grid correction counted as an insertion or deletion; replacing a note counts as both.',
);
