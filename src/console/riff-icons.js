// Pixel artwork on the same small raster as the console's instrument tiles.
const white = '#edf5f1';
const silver = '#96afb4';
const cyan = '#69d6db';
const lime = '#aaf26a';
const ink = '#13232d';

const page = [
  [white, 'M3 1h10l4 4v13H3z'],
  [silver, 'M12 2v5h4V5z M4 16h10v1H4z'],
  [ink, 'M5 7h5v2H5z M5 11h4v2H5z'],
];
const back = 'M1 9l7-7v5h4c5 0 7 3 7 8v2h-3v-2c0-3-1-5-5-5H8v5z';

const artwork = {
  newRiff: [
    ...page,
    [ink, 'M11 9h5v3h3v5h-3v3h-5v-3H8v-5h3z'],
    [lime, 'M12 10h3v3h3v3h-3v3h-3v-3H9v-3h3z'],
  ],
  next: [...page, [ink, 'M9 10h4V7l7 6-7 7v-4H9z'], [lime, 'M9 12h5V9l5 4-5 5v-4H9z']],
  library: [
    [silver, 'M3 2h12v1h2v10H3z'],
    [ink, 'M5 4h10v7H5z'],
    [cyan, 'M1 6h7l2 2h8v8H1z'],
    [white, 'M2 10h17l-3 8H2z'],
    [silver, 'M3 16h13v2H3z'],
    [ink, 'M7 12h2v2H7z M10 11h4v2h-4z'],
  ],
  Pointer: [[white, 'M4 1l13 11h-6l3 5-3 2-3-6-4 4z']],
  Pencil: [
    [white, 'M2 17l1-5L14 1l5 5L8 17l-7 2z'],
    ['#ffc775', 'M4 12l8-8 4 4-8 8z'],
    [ink, 'M2 16l2 2-3 1z M12 4l1-1 4 4-1 1z'],
  ],
  repeat: [
    [white, 'M2 6l3-3h8V0l6 5-6 5V7H6L4 9v2H2z'],
    [cyan, 'M18 14l-3 3H7v3l-6-5 6-5v3h7l2-2V9h2z'],
  ],
  variation: [
    [white, 'M3 18V9l6-6V1h3v4l-6 6v7z'],
    [lime, 'M5 12l7-5h3V4l5 5-5 5v-4h-2l-7 5z'],
    [silver, 'M1 16h7v3H1z'],
  ],
  undo: [[white, back]],
  redo: [[white, back]],
  options: [[white, 'M2 8h4v4H2z M8 8h4v4H8z M14 8h4v4h-4z']],
};

export function riffIcon(g, action) {
  if (action === 'redo') {
    g.translate(20, 0);
    g.scale(-1, 1);
  }
  for (const [color, shape] of artwork[action]) {
    g.fillStyle = color;
    g.fill(new Path2D(shape));
  }
}

// The outer path of each tool is its silhouette. Leave a transparent margin so
// the dark stroke remains intact even at the pencil tip.
export function paintToolCursor(g, tool) {
  g.translate(2, 2);
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  g.strokeStyle = '#101722';
  g.stroke(new Path2D(artwork[tool][0][1]));
  riffIcon(g, tool);
}
