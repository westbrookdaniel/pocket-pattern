import { RATE, median } from './signal.js';

// YIN difference function on a decimated voiced frame, with parabolic refinement.
function fundamental(frame) {
  const n = 180,
    max = 115,
    diff = new Float64Array(max + 1);
  let sum = 0;
  for (let tau = 1; tau <= max; tau++) {
    let d = 0;
    for (let i = 0; i < n; i++) d += (frame[i] - frame[i + tau]) ** 2;
    sum += d;
    diff[tau] = sum ? (d * tau) / sum : 1;
  }
  for (let t = 8; t < max - 1; t++) {
    if (diff[t] > 0.16) continue;
    while (t < max - 1 && diff[t + 1] < diff[t]) t++;
    const a = diff[t - 1],
      b = diff[t],
      c = diff[t + 1],
      denom = 2 * (a + c - 2 * b);
    const period = t + (denom ? (a - c) / denom : 0);
    return { pitch: 69 + 12 * Math.log2(RATE / 2 / period / 440), clarity: 1 - b };
  }
  return null;
}
export function melodyNotes(samples, contour = []) {
  const hop = 160,
    frames = [];
  for (let start = 0; start + 600 < samples.length; start += hop) {
    let power = 0;
    for (let i = 0; i < 300; i++)
      power += ((samples[start + 2 * i] + samples[start + 2 * i + 1]) / 2) ** 2;
    frames.push({ rms: Math.sqrt(power / 300), pitch: null, start });
  }
  const peak = frames.reduce((p, f) => Math.max(p, f.rms), 0);
  for (const f of frames) {
    if (f.rms < Math.max(0.0015, peak * 0.055)) continue;
    const frame = Float32Array.from(
      { length: 300 },
      (_, i) => (samples[f.start + 2 * i] + samples[f.start + 2 * i + 1]) / 2,
    );
    const voice = fundamental(frame);
    if (voice) {
      f.pitch = Math.round(voice.pitch);
      f.clarity = voice.clarity;
      contour.push({ time: (f.start + 200) / RATE, pitch: voice.pitch });
    }
  }
  const pitches = frames.map((f, i) => {
    if (f.pitch === null) return null;
    const near = frames
      .slice(Math.max(0, i - 1), i + 2)
      .map((x) => x.pitch)
      .filter((x) => x !== null);
    return median(near);
  });
  const notes = [];
  for (let i = 0; i < pitches.length; ) {
    const first = i,
      pitch = pitches[i++];
    while (i < pitches.length && pitches[i] === pitch) i++;
    if (pitch === null || i - first < 5) continue;
    notes.push({
      time: (first * hop + 200) / RATE,
      duration: ((i - first) * hop) / RATE,
      pitch,
      velocity: 0.8,
      uncertain: i - first < 8 || median(frames.slice(first, i).map((f) => f.clarity ?? 0)) < 0.91,
    });
  }
  return notes;
}
