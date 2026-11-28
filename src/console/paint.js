// Source artwork for the console texture, LCD digits and instrument glyphs.
export const W = 480,
  H = 360;
export const digits = (n, size = 3) => String(n).padStart(size, '0');
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export function box(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}
export function text(g, value, x, y, size = 12, ink = '#f4f4f5', max = 450) {
  g.font = '600 ' + size + 'px Trebuchet MS, Arial, sans-serif';
  g.letterSpacing = '.22px';
  g.textBaseline = 'top';
  g.fillStyle = '#11191e';
  g.fillText(value, x + 1, y + 1, max);
  g.fillStyle = ink;
  g.fillText(value, x, y, max);
}
export function bevel(g, x, y, w, h, face = '#34454d', raised = true) {
  const radius = Math.min(5, Math.ceil(h / 6), Math.ceil(w / 5));
  function rim(dx, dy, dw, dh, r, color) {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x + dx, y + dy, w - dw, h - dh, Math.max(0, r));
    g.fill();
  }
  rim(2, 3, 0, 0, radius, '#020609');
  const edge = g.createLinearGradient(x, y, x + 2, y + h);
  edge.addColorStop(0, raised ? '#8e9c9b' : '#070a0c');
  edge.addColorStop(0.12, raised ? '#52666b' : '#191f22');
  edge.addColorStop(0.78, raised ? '#3c5056' : '#37464d');
  edge.addColorStop(1, raised ? '#142127' : '#627378');
  rim(0, 0, 0, 0, radius, edge);
  rim(2, 2, 5, 5, radius - 2, face);
  if (raised) {
    box(g, x + radius, y + 1, w - radius * 2, 1, '#d2ead226');
    box(g, x + w - 3, y + radius, 1, h - radius * 2, '#080f1644');
  }
}
function line(g, pts, ink, width = 1) {
  g.strokeStyle = ink;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(...pts[0]);
  for (const p of pts.slice(1)) g.lineTo(...p);
  g.stroke();
}
function ellipse(g, x, y, rx, ry, color, angle = 0) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  g.fill();
}
let texture;
export function background(g) {
  if (!texture) {
    texture = document.createElement('canvas');
    texture.width = W;
    texture.height = H;
    const c = texture.getContext('2d'),
      data = c.createImageData(W, H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const a = x / 39 + 1.4 * Math.sin(y / 45),
          b = y / 36 + 0.9 * Math.sin(x / 63);
        const curl = Math.sin(a * 2.2 + Math.cos(b * 2.5) * 2.8) + Math.cos(b * 1.7 + a);
        const k = clamp((Math.abs(curl) - 0.16) * 1.5, 0, 1) * (0.55 + 0.45 * Math.sin(a - b) ** 2);
        const i = 4 * (y * W + x);
        data.data.set([2 + k * 2, 7 + k * 24, 15 + k * 35, 255], i);
      }
    c.putImageData(data, 0, 0);
  }
  g.drawImage(texture, 0, 0);
}
export const modes = [
  'Song track',
  'Video track',
  'Music jam',
  'Load and save',
  'CD player',
  'Options',
];
export function symbol(g, i, x, y, active) {
  g.save();
  g.translate(x, y);
  const light = active ? '#f5f8fb' : '#626469',
    dark = '#121316';
  if (i === 0) {
    ellipse(g, 13, 15, 10, 13, dark, -0.25);
    ellipse(g, 13, 14, 9, 12, light, -0.25);
    for (const [a, b] of [
      [9, 7],
      [13, 14],
      [16, 20],
    ])
      ellipse(g, a, b, 2.3, 3, '#07090d', -0.35);
  } else if (i === 1) {
    box(g, 3, 7, 21, 17, dark);
    box(g, 5, 9, 17, 11, light);
    box(g, 9, 23, 10, 2, dark);
    box(g, 8, 4, 3, 3, dark);
    box(g, 17, 4, 3, 3, dark);
  } else if (i === 2) {
    ellipse(g, 13, 7, 4, 5, dark);
    line(
      g,
      [
        [1, 12],
        [6, 14],
        [12, 22],
        [13, 24],
        [18, 16],
        [25, 12],
      ],
      light,
      3,
    );
    line(
      g,
      [
        [2, 11],
        [7, 12],
        [13, 20],
        [17, 14],
        [24, 10],
      ],
      dark,
      3,
    );
  } else if (i === 3) {
    box(g, 2, 4, 23, 23, dark);
    box(g, 4, 6, 19, 19, light);
    box(g, 5, 7, 17, 8, dark);
    line(
      g,
      [
        [8, 19],
        [13, 24],
        [18, 19],
        [8, 19],
      ],
      dark,
      2,
    );
  } else if (i === 4) {
    ellipse(g, 13, 15, 11, 12, dark);
    ellipse(g, 13, 15, 9, 10, light);
    for (let j = 0; j < 7; j++) {
      const a = (j * 2 * Math.PI) / 7;
      line(
        g,
        [
          [13, 15],
          [13 + Math.cos(a) * 9, 15 + Math.sin(a) * 9],
        ],
        dark,
        2.3,
      );
    }
    ellipse(g, 13, 15, 2, 3, dark);
  } else
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 3; col++) {
        ellipse(g, 5 + col * 8, 6 + row * 8, 3.6, 4, dark);
        ellipse(g, 5 + col * 8, 5 + row * 8, 2, 2.5, light);
      }
  g.restore();
}
const numbers = [
  '01110/10001/10001/10001/10001/10001/01110',
  '00100/01100/00100/00100/00100/00100/00100',
  '11110/00001/00001/01110/10000/10000/11111',
  '11110/00001/00001/01110/00001/00001/11110',
  '10010/10010/10010/11111/00010/00010/00010',
  '11111/10000/10000/11110/00001/00001/11110',
  '01111/10000/10000/11110/10001/10001/01110',
  '11111/00001/00010/00100/01000/01000/01000',
  '01110/10001/10001/01110/10001/10001/01110',
  '01110/10001/10001/01111/00001/00001/11110',
].map((v) => v.split('/'));
export function displayNumber(g, value, x, y, w, h) {
  const str = String(value),
    unit = w / (str.length * 6 - 1),
    dy = h / 7;
  [...str].forEach((c, i) => {
    const glyph = numbers[Number(c)] ?? ['0', '0', '1', '0', '0', '1', '0'];
    glyph.forEach((row, j) => {
      for (let k = 0; k < row.length; k++)
        if (row[k] === '1') {
          const left = x + (i * 6 + k) * unit,
            top = y + j * dy;
          box(g, left, top, unit + 0.15, dy + 0.15, '#f3f5f3');
        }
    });
  });
}
export function projectLevels(song, samples) {
  return [
    Math.min(1, samples / 16),
    Math.min(1, (song.riffs.length + song.lanes.length) / 64),
    Math.min(1, song.visuals.length / 32),
    Math.min(1, JSON.stringify({ bars: song.bars, lanes: song.lanes.length }).length / 256),
  ];
}
export function tileGlyph(g, x, y, w, h, kind, variant) {
  const k = Math.min(1, (w - 2) / 17, (h - 3) / 20);
  g.save();
  g.translate(x + Math.round((w - 16 * k) / 2), y + Math.round((h - 19 * k) / 2));
  g.scale(k, k);
  if (['Keys', 'Pad', 'Drums'].includes(kind)) {
    box(g, 0, 0, 16, 19, '#161a16');
    box(g, 2, 2, 12, 15, '#eff3e5');
    for (const i of [5, 10]) {
      box(g, i, 2, 2, 15, '#30322e');
      box(g, i - 1, 2, 3, 9, '#060a0b');
    }
  } else if (kind === 'Bass') {
    ellipse(g, 8, 7, 7.5, 5, '#182000');
    ellipse(g, 8, 6, 6, 4, '#e5ef4e');
    box(g, 6, 0, 4, 5, '#faf7a8');
    box(g, 2, 10, 12, 4, '#263000');
    box(g, 4, 11, 9, 2, '#e7f557');
    box(g, 6, 14, 5, 5, '#17180f');
    box(g, 7, 14, 3, 4, '#e3e8c4');
  } else if (kind === 'Lead' || kind === 'Sample') {
    ellipse(g, 8, 9, 7, 9, '#122325');
    ellipse(g, 8, 8, 6, 8, '#f4f6f1');
    ellipse(g, 8, 12, 3, 4, '#152126');
    box(g, 3, 3, 10, 3, '#72d4bf');
    box(g, 1, 12, 3, 5, '#ecedef');
  } else {
    for (const [a, b, rot] of [
      [5, 9, 0.5],
      [11, 6, -0.5],
    ]) {
      line(
        g,
        [
          [a, b],
          [a + 2, 17],
        ],
        '#252119',
        3,
      );
      ellipse(g, a, b, 4, 5, '#522216', rot);
      ellipse(g, a, b - 1, 3, 4, variant ? '#e54a27' : '#f76b22', rot);
      box(g, a - 1, b - 2, 2, 3, '#ffca34');
    }
  }
  g.restore();
}
