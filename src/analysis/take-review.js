// Times stay in captured seconds until the last mapping to project steps.
export function recordingLatency(ctx, settings = {}) {
  const seconds = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
  return Math.min(
    1,
    seconds(ctx.baseLatency) + seconds(ctx.outputLatency) + seconds(settings.latency),
  );
}
export function snapPitch(pitch, root, scale) {
  const allowed =
    scale === 'major' ? [0, 2, 4, 5, 7, 9, 11] : scale === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : null;
  if (!allowed) return pitch;
  const inside = (n) => n >= 0 && n <= 127 && allowed.includes((((n - root) % 12) + 12) % 12);
  for (let d = 0; d <= 12; d++) {
    if (inside(pitch - d)) return pitch - d;
    if (inside(pitch + d)) return pitch + d;
  }
  return pitch;
}
export function alignOffset(events, offset, bpm, stepAt) {
  const tick = 15 / bpm;
  const residuals = events
    .map((e) => {
      const t = e.time - offset;
      if (!stepAt) return t - Math.round(t / tick) * tick;
      const step = stepAt(t);
      const rate = (stepAt(t + 0.001) - step) / 0.001;
      return rate > 0 ? (step - Math.round(step)) / rate : 0;
    })
    .sort((a, b) => a - b);
  return offset + (residuals[Math.floor(residuals.length / 2)] ?? 0);
}
export function thumbnail(peaks, count = 64) {
  return Array.from({ length: count }, (_, x) => {
    let max = 0;
    for (
      let i = Math.floor((x * peaks.length) / count);
      i < Math.ceil(((x + 1) * peaks.length) / count);
      i++
    )
      max = Math.max(max, peaks[i]);
    return Math.round(Math.min(1, max) * 255);
  });
}
