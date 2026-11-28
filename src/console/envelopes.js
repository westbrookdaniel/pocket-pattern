import { box, bevel, clamp, text } from './paint.js';
import { curves } from '../audio/expression.js';
export const defaultPoints = (key) => [
  [0, curves[key].base],
  [1, curves[key].base],
];
function plot(g, x, y, w, h, points, field) {
  box(g, x, y, w, h, '#030825');
  g.strokeStyle = '#142755';
  g.lineWidth = 1;
  for (let i = 1; i < 8; i++) box(g, x + (w * i) / 8, y, 1, h, '#142755');
  for (let i = 1; i < 4; i++) box(g, x, y + (h * i) / 4, w, 1, '#132145');
  const coords = points.map(([t, v]) => [
    x + t * (w - 1),
    y + ((field.max - v) / (field.max - field.min)) * (h - 1),
  ]);
  g.strokeStyle = '#84b6ed';
  g.beginPath();
  coords.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  return coords;
}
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
export function parameterBank(ui) {
  const { g, hit } = ui,
    n = ui.note(),
    left = 331;
  const controls = [
    ['◀', 'Mute', 0, 0, 40, 24],
    ['↱', 'Bend', 42, 0, 39, 24],
    ['∿', 'Vibrato', 83, 0, 39, 24],
    ['◀', 'Velocity', 0, 28, 60, 23],
    ['⇥', 'Repeat', 62, 28, 60, 23],
    ['∿', 'Vibrato rate', 0, 53, 60, 23],
    ['↗', 'Sample start', 62, 53, 60, 23],
    ['↔', 'Pan', 0, 78, 60, 16],
    ['↦', 'Length', 62, 78, 60, 16],
  ];
  for (const [symbol, name, dx, dy, w, h] of controls) {
    const x = left + dx,
      y = 106 + dy;
    bevel(g, x, y, w, h, '#101e90', false);
    glyph(
      g,
      name,
      x + 3,
      y + 2,
      w > 45 ? 17 : w - 8,
      h - 5,
      name === 'Mute' && n?.muted ? '#ff5455' : '#f1f4ff',
    );
    if (w > 45) {
      box(g, x + 22, y + 4, w - 26, h - 8, '#04071e');
      for (let k = 0; k < 5; k++) box(g, x + 24 + k * 6, y + h - 8, 2, 3, '#344eaf');
    }
    hit(x, y, w, h, 'Change ' + name, () => ui.param(name));
  }
  Object.entries(curves).forEach(([key, f], i) => {
    const x = left,
      y = 205 + i * 30;
    bevel(g, x, y, 122, 27, '#0a1976', false);
    glyph(g, key, x + 3, y + 4, 18, 19);
    plot(g, x + 24, y + 4, 94, 19, n?.[key] ?? defaultPoints(key), f);
    hit(x, y, 122, 27, f.title, () => ui.envelope(key));
  });
}
export function envelopeScreen(ui) {
  const { g, s, hit } = ui,
    key = s.curve,
    f = curves[key],
    n = ui.note(),
    points = n?.[key] ?? defaultPoints(key);
  bevel(g, 30, 108, 328, 188, '#172d36');
  const x = 36,
    y = 114,
    w = 314,
    h = 174,
    coords = plot(g, x, y, w, h, points, f);
  for (const [i, [xx, yy]] of coords.entries())
    box(g, xx - 2, yy - 2, 5, 5, i === s.point ? '#8ffb56' : '#d8e9ef');
  hit(x, y, w, h, 'Edit envelope graph', (_, p) =>
    ui.plotPoint(clamp((p.x - x) / (w - 1), 0, 1), clamp((p.y - y) / (h - 1), 0, 1)),
  );
  const names = ['Flat', 'Attack', 'Decay', 'Triangle', 'Add point', 'Delete point', 'Back'];
  names.forEach((name, i) => {
    const yy = 109 + 26 * i;
    bevel(g, 364, yy, 87, 23, '#293d64');
    text(g, name, 369, yy + 4, 11);
    hit(364, yy, 87, 23, name, () => ui.curveAction(name));
  });
  text(g, f.title + '  ·  ' + (s.point + 1) + ' / ' + points.length, 32, 308, 12);
}
