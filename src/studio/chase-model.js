import { shapes } from './video-shapes.js';

export const directions = ['Forward', 'Reverse', 'Ping-pong'];
export const triggers = [
  'Timeline',
  'Sixteenth',
  'Beat',
  'First beat',
  'Random',
  'Channel',
  'Controller',
];
export const blend = ['Linear', 'Hold'];
const pose = () => ({ step: 0, x: 0, y: 0, scale: 1, rotation: 0 });
export const makeObject = (shape) => ({ shape, color: 2, frames: [pose()] });
const finite = (n, lo, hi) => Number.isFinite(n) && n >= lo && n <= hi;
export function validChases(song) {
  const list = song.chases ?? [];
  if (!Array.isArray(list) || list.length > 512) return false;
  const ids = new Set();
  for (const c of list) {
    if (
      !c ||
      typeof c.id !== 'string' ||
      !c.id ||
      ids.has(c.id) ||
      typeof c.name !== 'string' ||
      !c.name.trim() ||
      c.name.length > 100 ||
      !Number.isInteger(c.bars) ||
      !finite(c.bars, 1, 16) ||
      !directions.includes(c.direction) ||
      !blend.includes(c.interpolation) ||
      !triggers.includes(c.trigger) ||
      !Number.isInteger(c.channel) ||
      !finite(c.channel, 0, 23) ||
      !finite(c.threshold, 0, 1) ||
      !Array.isArray(c.objects) ||
      !finite(c.objects.length, 1, 16)
    )
      return false;
    ids.add(c.id);
    for (const o of c.objects) {
      if (
        !o ||
        !shapes.includes(o.shape) ||
        !Number.isInteger(o.color) ||
        !finite(o.color, 0, 5) ||
        !Array.isArray(o.frames) ||
        !finite(o.frames.length, 1, 256)
      )
        return false;
      let last = -1;
      for (const f of o.frames) {
        if (
          !f ||
          !Number.isInteger(f.step) ||
          !finite(f.step, last + 1, c.bars * 16 - 1) ||
          !finite(f.x, -1, 1) ||
          !finite(f.y, -1, 1) ||
          !finite(f.z ?? 0, -0.9, 0.9) ||
          !finite(f.tiltX ?? 0, -180, 180) ||
          !finite(f.tiltY ?? 0, -180, 180) ||
          !finite(f.scale, 0.05, 5) ||
          !finite(f.rotation, -360, 360)
        )
          return false;
        last = f.step;
      }
    }
  }
  return song.visuals.every((v) => v && (v.chase === undefined || ids.has(v.chase)));
}
export function chasePose(c, object, step) {
  const last = c.bars * 16 - 1;
  let t = Math.min(last, Math.max(0, step));
  if (c.direction === 'Reverse') t = last - t;
  if (c.direction === 'Ping-pong') t = last - Math.abs(last - 2 * t);
  const a = object.frames.findLast((f) => f.step <= t) ?? object.frames[0];
  const b = object.frames.find((f) => f.step > t) ?? a;
  const mix =
    c.interpolation === 'Hold' || b === a ? 0 : Math.max(0, (t - a.step) / (b.step - a.step));
  return Object.fromEntries(
    ['x', 'y', 'z', 'tiltX', 'tiltY', 'scale', 'rotation'].map((k) => [
      k,
      (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * mix,
    ]),
  );
}
