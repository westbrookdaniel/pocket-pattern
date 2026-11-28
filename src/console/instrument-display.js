import { box } from './paint.js';
import { defaultPoints } from './envelopes.js';
function glyph(g, name, x, y, w, h, ink = '#f3f4ff') {
  g.save();
  g.translate(x, y);
  g.scale(w / 24, h / 20);
  g.lineWidth = 2.2;
  g.lineJoin = 'round';
  g.strokeStyle = ink;
  g.fillStyle = ink;
  function path(points, fill = false) {
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    if (fill) {
      g.closePath();
      g.fill();
    } else g.stroke();
  }
  if (['Mute', 'Velocity', 'levelCurve'].includes(name)) {
    path(
      [
        [3, 7],
        [8, 7],
        [16, 1],
        [16, 19],
        [8, 13],
        [3, 13],
      ],
      name !== 'Mute',
    );
    if (name === 'Mute')
      path([
        [18, 4],
        [23, 9],
        [18, 15],
      ]);
  } else if (name === 'Vibrato' || name === 'Vibrato rate') {
    path(Array.from({ length: 25 }, (_, i) => [i, 10 + Math.sin(i * 0.62) * 6]));
  } else if (name === 'Length') {
    path([
      [3, 5],
      [3, 15],
      [21, 15],
      [21, 5],
    ]);
    path([
      [8, 11],
      [8, 15],
    ]);
    path([
      [13, 9],
      [13, 15],
    ]);
    path([
      [17, 11],
      [17, 15],
    ]);
  } else if (name === 'Bend') {
    path([
      [2, 16],
      [7, 16],
      [9, 12],
      [12, 13],
      [16, 9],
      [16, 3],
      [22, 3],
    ]);
    path(
      [
        [17, 5],
        [17, 1],
        [23, 4],
      ],
      true,
    );
  } else if (name === 'Repeat') {
    for (let i = 0; i < 4; i++)
      path([
        [i * 6 + 1, 6],
        [i * 6 + 4, 10],
        [i * 6 + 1, 14],
      ]);
  } else if (name === 'Sample start') {
    path([
      [2, 17],
      [10, 9],
      [5, 9],
      [13, 3],
    ]);
    path(
      [
        [11, 4],
        [16, 1],
        [15, 7],
      ],
      true,
    );
  } else if (name === 'pitchCurve') {
    path([
      [6, 16],
      [11, 16],
      [11, 5],
      [17, 2],
      [21, 5],
      [21, 13],
      [16, 15],
    ]);
    box(g, 3, 14, 6, 5, ink);
  } else {
    path([
      [2, 10],
      [22, 10],
    ]);
    path(
      [
        [1, 10],
        [6, 5],
        [6, 15],
      ],
      true,
    );
    path(
      [
        [23, 10],
        [18, 5],
        [18, 15],
      ],
      true,
    );
  }
  g.restore();
}

export function parameterIcon(name) {
  const canvas = document.createElement('canvas');
  canvas.width = 24;
  canvas.height = 20;
  canvas.ariaHidden = 'true';
  glyph(canvas.getContext('2d'), name, 0, 0, 24, 20);
  return canvas;
}
export function envelopeTrace(key, field, note) {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 20;
  canvas.ariaHidden = 'true';
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#03081d';
  ctx.fillRect(0, 0, 96, 20);
  ctx.fillStyle = '#102249';
  for (let x = 0; x < 96; x += 12) ctx.fillRect(x, 0, 1, 20);
  ctx.strokeStyle = '#9bff40';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  (note?.[key] ?? defaultPoints(key)).forEach(([t, v], i) =>
    ctx[i ? 'lineTo' : 'moveTo'](1 + t * 93, 2 + (15 * (field.max - v)) / (field.max - field.min)),
  );
  ctx.stroke();
  return canvas;
}
