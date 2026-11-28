import { createSample } from './model.js';

const RATE = 24000;
const TAU = 2 * Math.PI;
const tail = (time, duration) => Math.min(1, (duration - time) * 180);
export const factorySampleIds = ['kick', 'snare', 'hat', 'lead'].map((id) => 'factory-' + id);

function voice(id, name, duration, frame) {
  let seed = 1057;
  let previous = 0;
  const pcm = Float32Array.from({ length: Math.round(duration * RATE) }, (_, index) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const time = index / RATE;
    const value = frame(time, noise, previous);
    previous = noise;
    return value * tail(time, duration);
  });
  return createSample(name, RATE, [pcm], 'factory-' + id);
}

export function factorySamples() {
  return [
    voice(
      'kick',
      'Circuit Kick',
      0.36,
      (t) => 0.92 * Math.sin(TAU * (46 * t + 3.8 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 11),
    ),
    voice(
      'snare',
      'Dust Snare',
      0.23,
      (t, noise, last) =>
        (0.44 * (noise - 0.35 * last) * Math.exp(-t * 21) +
          0.54 * Math.sin(TAU * 178 * t) * Math.exp(-t * 38)) *
        Math.min(1, t * 1100),
    ),
    voice(
      'hat',
      'Glass Hat',
      0.1,
      (t, noise, last) => 0.43 * (noise - last) * Math.exp(-t * 54) * Math.min(1, t * 1300),
    ),
    voice(
      'lead',
      'Pulse Lead',
      0.28,
      (t) =>
        (0.51 * (Math.sin(TAU * 261.626 * t) > 0.5 ? 1 : -0.55) +
          0.13 * Math.sin(TAU * 523.252 * t)) *
        Math.exp(-t * 3.6) *
        Math.min(1, t * 220),
    ),
  ];
}
