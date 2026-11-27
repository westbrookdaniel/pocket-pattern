// The canvas has a real pixel buffer at device resolution. Peaks are cached
// on each take so animating playback never rescans the recording.
export function waveform(samples, count = 420) {
  const peaks = new Float32Array(count);
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const bin = Math.floor((i * count) / samples.length);
    peaks[bin] = Math.max(peaks[bin], Math.abs(samples[i]));
    peak = Math.max(peak, peaks[bin]);
  }
  return peaks.map((v) => v / (peak || 1));
}
