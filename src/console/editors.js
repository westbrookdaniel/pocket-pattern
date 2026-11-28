import { box, bevel, clamp, digits, scroll, text } from './paint.js';
const bankColors = ['#fa174a', '#00aaf8', '#d329ef', '#afe221'];
const faceColors = ['#10874a', '#595498', '#b93a43', '#9c477f'];
const keys = ['1234', 'qwer', 'asdf', 'zxcv'];
function wedge(g, cx, cy, inner, outer, a, b, color) {
  g.beginPath();
  g.arc(cx, cy, outer, a, b);
  g.arc(cx, cy, inner, b, a, true);
  g.closePath();
  const fill = g.createRadialGradient(cx, cy, inner, cx, cy, outer);
  fill.addColorStop(0, '#172537');
  fill.addColorStop(0.08, color);
  fill.addColorStop(0.72, color);
  fill.addColorStop(0.94, color);
  fill.addColorStop(1, '#303548');
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = '#25303b';
  g.lineWidth = 2;
  g.stroke();
}
export function jamScreen(ui) {
  const { g, hit } = ui;
  const bg = g.createRadialGradient(240, 180, 8, 240, 180, 290);
  bg.addColorStop(0, '#152f59');
  bg.addColorStop(0.42, '#030b29');
  bg.addColorStop(0.82, '#08050c');
  bg.addColorStop(1, '#340d39');
  box(g, 0, 0, 480, 360, bg);
  for (let bank = 0; bank < 4; bank++) {
    const right = bank % 2,
      low = bank > 1,
      cx = right ? 306 : 174,
      cy = low ? 204 : 156;
    const sx = right ? -1 : 1,
      sy = low ? -1 : 1;
    const point = (x, y) => ({ x: cx + x * sx, y: cy + y * sy });
    g.save();
    g.translate(cx, cy);
    g.scale(sx, sy);
    const glow = g.createRadialGradient(0, 0, 70, 0, 0, 215);
    glow.addColorStop(0, '#200311');
    glow.addColorStop(0.75, bankColors[bank]);
    glow.addColorStop(1, '#26335d');
    g.fillStyle = glow;
    g.beginPath();
    g.roundRect(-180, -162, 211, 161, [4, 8, 12, 5]);
    g.fill();
    g.strokeStyle = bankColors[bank];
    g.lineWidth = 4;
    g.stroke();
    for (let j = 0; j < 12; j++) {
      g.beginPath();
      g.strokeStyle = '#ffffff0a';
      g.lineWidth = 3;
      g.arc(-50, -40, 60 + j * 10, 3.5, 5);
      g.stroke();
    }
    wedge(g, 0, 0, 62, 154, Math.PI, Math.PI * 1.5, bankColors[bank]);
    wedge(g, 0, 0, 60, 98, Math.PI, Math.PI * 1.5, '#0a5485');
    for (let i = 0; i < 4; i++) {
      const a = Math.PI + (i * Math.PI) / 8,
        b = a + Math.PI / 8;
      const active = ui.jam.down(bank, i);
      wedge(g, 0, 0, 99, 149, a + 0.008, b - 0.008, active ? '#fff889' : faceColors[i]);
      const p = point(Math.cos((a + b) / 2) * 124, Math.sin((a + b) / 2) * 124);
      g.save();
      g.translate(Math.cos((a + b) / 2) * 124, Math.sin((a + b) / 2) * 124);
      g.scale(sx, sy);
      text(g, ['△', '×', '○', '□'][i], -11, -13, 24, active ? 'white' : '#292738');
      g.restore();
      hit(p.x - 20, p.y - 18, 40, 37, 'Player ' + (bank + 1) + ' pad ' + keys[bank][i], () =>
        ui.jam.trigger(bank, i),
      );
    }
    g.restore();
    for (let i = 0; i < 4; i++) {
      const p = point(-35 + (i % 2) * 30, -136 + Math.floor(i / 2) * 27);
      bevel(g, p.x - 12, p.y - 11, 25, 23, '#76817d');
      text(g, ['L1', 'R1', 'L2', 'R2'][i], p.x - 9, p.y - 7, 13, '#202c34');
      hit(p.x - 12, p.y - 11, 25, 23, 'Player ' + (bank + 1) + ' break ' + (i + 1), () =>
        ui.jam.break(bank, i),
      );
    }
    const p = point(-4, -52);
    box(g, p.x - 17, p.y - 6, 33, 12, '#343e45');
    box(g, p.x - 6, p.y - 17, 12, 33, '#343e45');
    text(g, 'P' + (bank + 1), p.x - 8, p.y - 7, 11, '#e5eff0');
    hit(p.x - 16, p.y - 17, 33, 34, 'Player ' + (bank + 1) + ' assignments', () =>
      ui.assignments(bank),
    );
    if (keys[bank].split('').some((_, i) => ui.jam.down(bank, i))) {
      const q = point(-96, -54);
      g.save();
      g.font = 'italic 900 34px Arial';
      g.textBaseline = 'top';
      g.lineJoin = 'round';
      g.lineWidth = 7;
      g.strokeStyle = '#06121d';
      g.strokeText('GO!', q.x - 26, q.y - 20);
      g.lineWidth = 3;
      g.strokeStyle = '#127688';
      g.strokeText('GO!', q.x - 26, q.y - 20);
      const gold = g.createLinearGradient(0, q.y - 17, 0, q.y + 12);
      gold.addColorStop(0, '#fbff41');
      gold.addColorStop(1, '#ff8a0c');
      g.fillStyle = gold;
      g.fillText('GO!', q.x - 26, q.y - 20);
      g.restore();
    }
  }
  bevel(g, 173, 157, 134, 46, '#102541');
  box(g, 181, 165, 118, 10, '#040b17');
  text(g, String(ui.song.bpm), 224, 163, 15);
  text(g, ui.jam.elapsed(), 206, 181, 12, '#f3f6ff');
  hit(174, 157, 133, 46, 'Jam menu', ui.context);
}
export function sampleScreen(ui) {
  const { g, hit, sample } = ui,
    info = sample.snapshot();
  if (!info) {
    text(g, 'Sample palette', 40, 120);
    return;
  }
  const { current: a, cursor, first, last } = info,
    x0 = 52,
    y0 = 112,
    w = 280,
    h = 147,
    mid = y0 + h / 2;
  box(g, 33, 110, 15, h + 3, '#53606d');
  for (let i = 0; i < 32; i++) box(g, 35, 112 + i * 4.5, 10, 2, '#202d3e');
  box(g, x0, y0, w, h, '#07135c');
  const pos = (n) => clamp(Math.round(((n - first) * w) / (last - first)), 0, w);
  box(g, x0 + pos(a.start), y0, pos(a.end) - pos(a.start), h, '#0c278f');
  const samples = a.channels[0];
  for (let x = 0; x < w; x++) {
    const start = first + Math.floor(((last - first) * x) / w),
      end = Math.min(last, first + Math.ceil(((last - first) * (x + 1)) / w));
    let lo = 0,
      hi = 0;
    for (let k = start; k < end; k += Math.max(1, Math.floor((end - start) / 120))) {
      lo = Math.min(lo, samples[k]);
      hi = Math.max(hi, samples[k]);
    }
    box(g, x0 + x, mid - hi * h * 0.48, 1, Math.max(1, (hi - lo) * h * 0.48), '#27ebe8');
  }
  for (const [frame, col] of [
    [a.start, '#99ff57'],
    [a.end, '#99ff57'],
    [cursor, '#faf9c6'],
  ]) {
    const x = x0 + Math.min(w - 1, pos(frame));
    box(g, x, y0, 1, h, col);
    box(g, x - 2, y0, 5, 3, col);
  }
  hit(x0, y0, w, h, 'Move sample marker', (_, p) =>
    ui.mark(first + Math.round(clamp((p.x - x0) / w, 0, 1) * (last - first))),
  );
  const fields = [
    ['↔', a.frames, 'Frames'],
    ['▶', cursor, 'Cursor'],
    ['◀', a.start, 'Start'],
    ['▶', a.end, 'End'],
    ['↻', a.loopPoint ?? 0, 'Loop point'],
    ['♫', a.rate, 'Rate Hz'],
    ['±', a.pitch, 'Pitch'],
  ];
  fields.forEach(([icon, value, label], i) => {
    const y = 113 + i * 20;
    bevel(g, 339, y, 112, 17, '#154c65', false);
    text(g, icon, 341, y + 1, 12, '#b4fbe6');
    text(g, digits(value, 6), 382, y + 1, 12, 'white', 64);
    hit(340, y, 110, 18, label, () => ui.sampleField(label));
  });
  scroll(g, x0, 262, w, 9, false, first, a.frames, last - first);
  const choices = ['Cursor', 'Start', 'End', 'Loop point'];
  choices.forEach((label, i) => {
    const x = 34 + i * 99;
    bevel(g, x, 287, 97, 17, ui.s.marker === label ? '#1d48c4' : '#364554');
    text(g, label, x + 4, 289, 10);
    hit(x, 285, 96, 20, 'Set ' + label + ' marker', () => ui.sampleField(label));
  });
  text(g, '♫  ' + a.name, 32, 315, 11, '#dce6f1', 240);
  hit(27, 311, 250, 17, 'Sample palette', ui.samplesMenu);
}

export function fileScreen(ui) {
  const { g, s, hit } = ui,
    files = ui.fileList(),
    slot = files[s.slot];
  box(g, 25, 104, 433, 224, '#30444f');
  bevel(g, 30, 110, 192, 125, '#10171c', false);
  const colors = ['#078c98', '#7d3268', '#a4601e', '#8b8e28', '#1c796f'];
  for (let i = 0; i < 15; i++) {
    const index = s.bank * 15 + i,
      x = 36 + (i % 5) * 35,
      y = 115 + Math.floor(i / 5) * 39;
    bevel(g, x, y, 29, 31, files[index] ? colors[i % 5] : '#919899');
    if (files[index]) {
      box(g, x + 8, y + 12, 12, 9, '#d2e1e3');
      box(g, x + 9, y + 13, 7, 6, '#182d36');
    }
    if (index === s.slot) {
      g.strokeStyle = '#8af852';
      g.strokeRect(x - 1, y - 1, 31, 33);
    }
    hit(x - 2, y - 2, 34, 37, 'Select song slot ' + (index + 1), () => ui.chooseSlot(index));
  }
  scroll(g, 210, 111, 8, 119, true, s.bank, Math.max(2, Math.ceil(files.length / 15)), 1);
  hit(208, 110, 12, 123, 'Scroll file slots', (_, p) =>
    ui.fileBank(
      Math.round(clamp((p.y - 110) / 123, 0, 1) * Math.max(1, Math.ceil(files.length / 15) - 1)),
    ),
  );
  for (const [i, label] of ['⇦ 1', '⇦ 2', '⇦ ●'].entries()) {
    const y = 112 + i * 41;
    bevel(g, 233, y, 70, 36, (s.fileDisc ? i === 2 : i === s.bank) ? '#28a61d' : '#187719');
    text(g, label, 243, y + 3, 23);
    hit(233, y, 70, 36, ['Memory card one', 'Memory card two', 'Demo disc'][i], () =>
      ui.fileBank(i === 2 ? -1 : i),
    );
  }
  const cmds = [
    ['♫', 'Load selected song', ui.loadSlot],
    ['▤', 'File actions', ui.files],
    ['▣', 'Save project file', ui.exportFile],
    ['▴', 'Open project file', ui.importFile],
  ];
  cmds.forEach(([icon, label, act], i) => {
    const x = 311 + (i % 2) * 68,
      y = 113 + Math.floor(i / 2) * 51;
    bevel(g, x, y, 61, 44, '#132c90');
    text(g, icon, x + 15, y + 5, 25);
    hit(x, y, 61, 44, label, act);
  });
  box(g, 28, 242, 421, 1, '#6c7c83');
  text(g, 'Name:', 33, 247, 12, '#71c5d4');
  text(g, slot?.name ?? 'Empty', 98, 247, 13);
  box(g, 28, 265, 421, 1, '#566970');
  text(g, 'Type:', 33, 270, 12, '#71c5d4');
  text(g, slot ? 'Music song' : '—', 98, 270, 13);
  bevel(g, 32, 294, 72, 28, '#185abc');
  text(g, 'Load', 47, 298, 14);
  hit(32, 294, 72, 28, 'Load song slot', ui.loadSlot);
  bevel(g, 109, 294, 72, 28, '#185abc');
  text(g, 'Save', 125, 298, 14);
  hit(109, 294, 72, 28, 'Save to selected slot', ui.saveSlot);
  beepMeter(g, 301, 295, 143, 24, files.length);
}
function beepMeter(g, x, y, w, h, used) {
  bevel(g, x, y, w, h, '#0c2b11', false);
  for (let i = 0; i < 28; i++)
    box(g, x + 4 + i * 4.8, y + 4, 3.7, h - 9, i < used ? '#6abb12' : '#163e12');
}
