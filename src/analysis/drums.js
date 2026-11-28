import { RATE, spectrum, median } from './signal.js';

const hop = 80; // five milliseconds
export function drumOnsets(samples) {
  let last = new Float64Array(128);
  const flux = [],
    energy = [];
  for (let start = 0; start + 256 <= samples.length; start += hop) {
    const bins = spectrum(samples, start);
    let change = 0,
      power = 0;
    for (let i = 1; i < bins.length; i++) {
      const value = Math.log1p(6 * bins[i]);
      change += Math.max(0, value - last[i]);
      power += bins[i] * bins[i];
      last[i] = value;
    }
    flux.push(change);
    energy.push(power);
  }
  if (!flux.length) return [];
  const ceiling = Math.max(...flux),
    floor = Math.max(0.12, ceiling * 0.015);
  const attacks = [];
  for (let i = 0; i < flux.length; i++) {
    if (flux[i] < floor || flux[i] < (flux[i - 1] ?? 0) || flux[i] <= (flux[i + 1] ?? 0)) continue;
    const local = flux.slice(Math.max(0, i - 18), i + 15);
    if (flux[i] < median(local) * 2.6 + floor || energy[i] < 0.001) continue;
    const previous = attacks.at(-1);
    if (previous && ((i - previous.index) * hop) / RATE < 0.075) {
      // Keep the leading edge even if an aspirated tail is louder.
      continue;
    }
    attacks.push({
      index: i,
      time: Math.max(0, (i * hop + 64) / RATE),
      strength: flux[i] / ceiling,
    });
  }
  return attacks;
}

const edges = [1, 3, 6, 10, 16, 25, 40, 64, 91, 128];
export function drumFeatures(samples, time) {
  const start = Math.max(0, Math.round(time * RATE) - 64);
  const result = [],
    energies = [];
  for (const [first, count] of [
    [0, 3],
    [3, 6],
  ]) {
    const bands = Array(edges.length - 1).fill(0);
    for (let f = first; f < first + count; f++) {
      const spec = spectrum(samples, start + 128 * f);
      for (let b = 0; b < bands.length; b++) {
        for (let k = edges[b]; k < edges[b + 1]; k++) bands[b] += spec[k] * spec[k];
      }
    }
    const total = bands.reduce((s, n) => s + n, 0) + 1e-9;
    result.push(...bands.map((n) => Math.log(0.002 + n / total)));
    energies.push(total / count);
  }
  result.push(Math.log((energies[1] + 0.00001) / (energies[0] + 0.00001)));
  return result;
}
export function distance(a, b) {
  let cost = 0;
  for (let i = 0; i < a.length; i++) cost += (a[i] - b[i]) ** 2;
  return cost;
}
function classification(features, groups) {
  // Three nearest neighbours vote, weighted by distance. A group's size
  // cannot drown out the others merely by contributing many distant hits.
  const candidates = groups.flatMap((group, label) =>
    group.map((v) => ({ label, d: distance(v, features) })),
  );
  const votes = [0, 0, 0];
  for (const { label, d } of candidates.sort((a, b) => a.d - b.d).slice(0, 3))
    votes[label] += 1 / (0.001 + d);
  const label = votes.indexOf(Math.max(...votes));
  return { label, confidence: votes[label] / (votes.reduce((a, b) => a + b, 0) || 1) };
}
export function drumClass(features, groups) {
  return classification(features, groups).label;
}
export const drumPitches = [36, 38, 42];
export function transcribeDrums(samples, attacks, groups) {
  return attacks.map(({ time, strength }) => {
    const { label, confidence } = classification(drumFeatures(samples, time), groups);
    return {
      time,
      duration: 0,
      velocity: Math.min(1, 0.48 + 0.52 * Math.sqrt(strength)),
      pitch: drumPitches[label],
      confidence,
      uncertain: confidence < 0.72,
    };
  });
}
