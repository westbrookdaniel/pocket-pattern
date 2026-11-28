// Envelope time is a fraction of the note. Gain, pan and pitch have separate value ranges.
export const curves = {
  levelCurve: { title: 'Volume envelope', min: 0, max: 1, base: 1 },
  panCurve: { title: 'Pan envelope', min: -1, max: 1, base: 0 },
  pitchCurve: { title: 'Pitch envelope', min: -12, max: 12, base: 0 },
};
export function validCurve(points, key) {
  const f = curves[key];
  return (
    Array.isArray(points) &&
    points.length >= 2 &&
    points.length <= 32 &&
    points.every(
      (p, i) =>
        Array.isArray(p) &&
        p.length === 2 &&
        p.every(Number.isFinite) &&
        p[0] >= 0 &&
        p[0] <= 1 &&
        (!i ? p[0] === 0 : p[0] > points[i - 1][0]) &&
        p[1] >= f.min &&
        p[1] <= f.max,
    ) &&
    points.at(-1)[0] === 1
  );
}
export function curveValue(points, t) {
  const hi = points.findIndex((p) => p[0] >= t);
  if (hi < 0) return points.at(-1)[1];
  if (!hi) return points[0][1];
  const [x, y] = points[hi - 1],
    [xx, yy] = points[hi];
  return y + ((yy - y) * (t - x)) / (xx - x);
}
export function scheduleCurve(param, points, time, duration, offset, total, convert = (v) => v) {
  const from = Math.min(1, offset / total),
    to = Math.min(1, (offset + duration) / total);
  param.setValueAtTime(convert(curveValue(points, from), from), time);
  for (const [x, y] of points)
    if (x > from && x < to) param.linearRampToValueAtTime(convert(y, x), time + x * total - offset);
  if (to > from)
    param.linearRampToValueAtTime(convert(curveValue(points, to), to), time + to * total - offset);
}
export function sampleOffset(note) {
  const full = note.fullDuration,
    stop = Math.min(1, note.offset / full),
    bend = note.bend ?? 0;
  if (!stop) return 0;
  const points = note.pitchCurve ?? [
      [0, 0],
      [1, 0],
    ],
    times = [0, ...points.map((p) => p[0]).filter((x) => x > 0 && x < stop), stop];
  let seconds = 0;
  for (let i = 1; i < times.length; i++) {
    const a = times[i - 1],
      b = times[i],
      v = curveValue(points, a) + bend * a;
    const delta = ((curveValue(points, b) + bend * b - v) * Math.LN2) / 12;
    seconds +=
      (b - a) * full * 2 ** (v / 12) * (Math.abs(delta) < 1e-8 ? 1 : Math.expm1(delta) / delta);
  }
  return seconds;
}
