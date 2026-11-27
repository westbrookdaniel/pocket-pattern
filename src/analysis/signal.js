// Analysis uses one sample rate so microphone and training features match.
export const RATE = 16000;
export function resample(input, rate) {
  if (rate === RATE) return input;
  const stride = rate / RATE;
  const output = new Float32Array(Math.floor(input.length / stride));
  for (let i = 0; i < output.length; i++) {
    const left = i * stride,
      right = Math.min(input.length, left + stride);
    let sum = 0;
    for (let j = Math.floor(left); j < right; j++) {
      sum += input[j] * (Math.min(j + 1, right) - Math.max(j, left));
    }
    output[i] = sum / (right - left);
  }
  return output;
}

// Fixed 256-point Hann-window FFT. Return positive-frequency magnitudes.
const N = 256;
const hann = Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
const reversed = Array.from({ length: N }, (_, i) =>
  parseInt(i.toString(2).padStart(8, '0').split('').reverse().join(''), 2),
);
const cos = hann.map((_, i) => Math.cos((-2 * Math.PI * i) / N));
const sin = hann.map((_, i) => Math.sin((-2 * Math.PI * i) / N));
export function spectrum(samples, offset) {
  const re = new Float64Array(N),
    im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[reversed[i]] = (samples[offset + i] || 0) * hann[i];
  for (let size = 2; size <= N; size *= 2) {
    const half = size / 2;
    for (let base = 0; base < N; base += size) {
      for (let j = 0; j < half; j++) {
        const k = (j * N) / size,
          a = base + j,
          b = a + half;
        const x = re[b] * cos[k] - im[b] * sin[k],
          y = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
  return re.slice(0, N / 2).map((v, i) => Math.hypot(v, im[i]));
}
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
}
