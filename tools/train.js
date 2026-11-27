// Usage: node tools/train.js /path/to/AVP_Dataset/Personal
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readWav, writeWav } from './wav.js';
import { resample, RATE } from '../src/analysis/signal.js';
import { drumFeatures, drumClass, drumOnsets, distance } from '../src/analysis/drums.js';

const root = process.argv[2];
if (!root) throw Error('Pass the extracted AVP_Dataset/Personal directory.');
const labels = ['kd', 'sd', 'hhc'];
const groupFor = (l) => (l === 'hho' ? 2 : labels.indexOf(l));
const training = [[], [], []],
  held = [],
  demonstration = [[], [], []],
  personal = new Map();
const people = readdirSync(root)
  .filter((n) => /^Participant_\d+$/.test(n))
  .map((n) => Number(n.split('_')[1]))
  .sort((a, b) => a - b);
for (const person of people) {
  const dir = join(root, 'Participant_' + person);
  for (const filename of readdirSync(dir)
    .filter((n) => n.endsWith('.csv') && !n.startsWith('.'))
    .sort()) {
    const wav = readWav(join(dir, filename.replace(/\.csv$/, '.wav')));
    const pcm = resample(wav.samples, wav.rate);
    const references = readFileSync(join(dir, filename), 'utf8')
      .trim()
      .split(/\r?\n/)
      .map((line) => {
        const [t, label] = line.trim().split(',');
        return { time: Number(t), label: groupFor(label?.trim()) };
      })
      .filter((e) => Number.isFinite(e.time) && e.label >= 0);
    if (person <= 22) {
      for (const e of references) training[e.label].push(drumFeatures(pcm, e.time));
      if (person === 8 && /_(Kick|Snare|HHclosed)_/.test(filename)) {
        for (const { time, label } of references)
          demonstration[label].push(
            pcm.slice(
              Math.max(0, Math.round((time - 0.016) * RATE)),
              Math.round((time + 0.135) * RATE),
            ),
          );
      }
    } else {
      held.push({ person, pcm, references, mixed: filename.includes('Improvisation') });
      if (/_(Kick|Snare|HHclosed)_/.test(filename)) {
        if (!personal.has(person)) personal.set(person, [[], [], []]);
        personal.get(person)[references[0].label] = drumOnsets(pcm)
          .slice(0, 20)
          .map((h) => drumFeatures(pcm, h.time));
      }
    }
  }
}

// Fixed-seed Lloyd iterations. Ship the centroids, without distributing the training corpus.
function centroids(rows) {
  let seed = 7;
  const next = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  let centers = Array.from({ length: 24 }, () => rows[Math.floor(next() * rows.length)]);
  for (let pass = 0; pass < 20; pass++) {
    const sums = centers.map((c) => c.map(() => 0)),
      counts = centers.map(() => 0);
    for (const row of rows) {
      const d = centers.map((c) => distance(c, row)),
        k = d.indexOf(Math.min(...d));
      counts[k]++;
      row.forEach((n, i) => (sums[k][i] += n));
    }
    centers = centers.map((c, k) => (counts[k] ? sums[k].map((n) => n / counts[k]) : c));
  }
  return centers.map((c) => c.map((n) => Math.round(n * 1000) / 1000));
}
const groups = training.map(centroids);
writeFileSync('src/analysis/model.json', JSON.stringify({ groups }) + '\n');
let correct = 0,
  total = 0,
  matches = 0,
  detected = 0,
  expected = 0;
function matchedHits(hits, pcm, groups, references) {
  const used = new Set();
  for (const p of hits) {
    const label = drumClass(drumFeatures(pcm, p.time), groups);
    let nearest = -1,
      best = 0.05;
    references.forEach((e, i) => {
      const d = Math.abs(e.time - p.time);
      if (!used.has(i) && e.label === label && d < best) {
        best = d;
        nearest = i;
      }
    });
    if (nearest >= 0) used.add(nearest);
  }
  return used.size;
}
let calibratedMatches = 0;
for (const { person, pcm, references, mixed } of held) {
  for (const e of references) {
    total++;
    if (drumClass(drumFeatures(pcm, e.time), groups) === e.label) correct++;
  }
  if (!mixed) continue;
  const hits = drumOnsets(pcm);
  expected += references.length;
  detected += hits.length;
  matches += matchedHits(hits, pcm, groups, references);
  calibratedMatches += matchedHits(hits, pcm, personal.get(person), references);
}
console.log({
  trainingHits: training.map((r) => r.length),
  knownOnset: { correct, total },
  improvisations: { matches, calibratedMatches, detected, expected },
  f1: (2 * matches) / (detected + expected),
  calibratedF1: (2 * calibratedMatches) / (detected + expected),
});

// A deterministic two-bar example assembled from three real, attributed vocal hits.
const demo = new Float32Array(Math.ceil(((8 * 60) / 108 + 0.18) * RATE));
const steps = [
  [0, 6, 10, 16, 23, 26],
  [4, 12, 20, 28],
  [2, 8, 14, 18, 22, 24, 29, 30],
];
steps.forEach((seq, label) => {
  const clip =
    demonstration[label].find((samples) => {
      const hits = drumOnsets(samples);
      return (
        hits.length === 1 &&
        hits[0].time < 0.035 &&
        drumClass(drumFeatures(samples, hits[0].time), groups) === label
      );
    }) ?? demonstration[label][0];
  const peak = clip.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  for (const step of seq) {
    const first = Math.round((0.08 + (step * 15) / 108) * RATE);
    for (let i = 0; i < clip.length; i++)
      demo[first + i] += ((0.72 * clip[i]) / peak) * Math.min(1, (clip.length - i) / 160);
  }
});
writeWav('src/audio/example.wav', demo, RATE);
