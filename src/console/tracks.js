import { masterLanes } from './master-controls.js';
import { parameterBank } from './envelopes.js';
import { MAX_SONG_BARS } from '../studio/project.js';
import { box, bevel, clamp, cursor, digits, scroll, text, tile } from './paint.js';
export const laneCount = 24,
  maxBars = MAX_SONG_BARS;
let layoutSong, coverage;
export function trackLayout(song) {
  if (song === layoutSong) return coverage;
  layoutSong = song;
  coverage = song.lanes.map(() => []);
  const riffs = new Map(song.riffs.map((r) => [r.id, r]));
  for (const [row, l] of song.lanes.entries())
    for (const clip of l.clips) {
      const r = riffs.get(clip.riff),
        cell = { clip, r, owner: row };
      for (let j = row; j < row + (r.channels ?? 1); j++)
        for (let b = clip.bar; b < clip.bar + r.bars; b++) coverage[j][b] = cell;
    }
  return coverage;
}
export const clipAt = (song, lane, bar) => trackLayout(song)[lane]?.[bar]?.clip;
export const ownerAt = (song, lane, bar) => trackLayout(song)[lane]?.[bar]?.owner ?? lane;
export const instrument = (r) => r?.notes[0]?.instrument ?? 'Keys';
export function keepVisible(origin, value, count, limit) {
  return clamp(Math.min(value, Math.max(origin, value - count + 1)), 0, Math.max(0, limit - count));
}
export function trackScreen(ui, video = false) {
  const { g, song, s, hit } = ui;
  const rows = s.world && !video ? 24 : 8,
    cols = s.world && !video ? 50 : 18;
  const left = 69,
    top = 106,
    width = 377,
    height = 198;
  const row = video ? s.videoLane : s.lane,
    bar = s.bar;
  const firstRow = video ? 0 : keepVisible(s.firstLane, row, rows, s.world ? 24 : 28);
  const firstBar = keepVisible(s.firstBar, bar, cols, maxBars);
  s.firstBar = firstBar;
  if (!video) s.firstLane = firstRow;
  const cw = width / cols,
    rh = height / rows;
  for (let j = 0; j < rows; j++) {
    const lane = firstRow + j,
      y = top + Math.round(j * rh),
      h = Math.round((j + 1) * rh) - Math.round(j * rh);
    const laneColor = video ? (j < 4 ? '#690000' : j === 4 ? '#640064' : '#300078') : '#061039';
    box(g, 27, y, 41, h - 1, laneColor);
    if (rows === 8) {
      box(g, 28, y + 1, 39, 5, video ? '#a52526' : '#194dc0');
      box(g, 29, y + 2, 18, 2, '#050d20');
      box(g, 28, y + 7, 39, h - 9, '#202125');
      text(
        g,
        video && j >= 4
          ? ['◉', '◈', '✺', '▶'][j - 4]
          : lane >= 24
            ? ['VOL', 'REV', 'BPM', 'KEY'][lane - 24]
            : digits(lane + 1, 2),
        28,
        y + 8,
        14,
      );
      text(g, '➜', 54, y + 8, 13, lane === row ? '#48eb26' : '#6b6c71');
    } else text(g, digits(lane + 1, 2), 32, y, 7);
    if (!video || j < 8)
      hit(27, y, 41, h, 'Channel ' + (lane + 1), () => ui.trackClick(lane, bar, false));
    for (let k = 0; k < cols; k++) {
      const b = firstBar + k,
        x = left + Math.round(k * cw),
        w = Math.round((k + 1) * cw) - Math.round(k * cw);
      const color = video
        ? j < 4
          ? b % 4
            ? '#490407'
            : '#9b090a'
          : j === 4
            ? '#71056c'
            : j === 5
              ? '#38037b'
              : '#101d22'
        : b % 4
          ? '#03092d'
          : '#09206a';
      box(g, x, y, w, h, color);
      box(g, x + w - 1, y + h - 2, 1, 2, '#000b18');
      box(g, x, y + h - 1, w, 1, '#00081355');
      if (video) {
        const cue = song.visuals.find((c) => (c.layer ?? 0) === j && c.bar === b);
        if (cue) {
          tile(g, x, y, w, h, 'Bass', false);
          box(g, x + 3, y + 4, 10, 10, '#e0e6e1');
          box(g, x + 4, y + 5, 8, 8, '#474a52');
        }
      } else if (lane >= 24) {
        const key = ['volume', 'reverb', 'bpm', 'mode'][lane - 24];
        const m = song.master?.findLast(
          (m) =>
            m.bar <= b && (m[key] !== undefined || (key === 'mode' && m.transpose !== undefined)),
        );
        if (m && (m.bar === b || b < (m[key]?.endBar ?? m.tempoRamp?.endBar ?? 0))) {
          bevel(g, x + 1, y + 2, w - 2, h - 4, '#375447');
          if (b === m.bar)
            text(g, key === 'bpm' ? String(m.bpm) : '◆', x + 2, y + 4, 9, '#d2ff92', w - 3);
        }
      } else {
        const cell = trackLayout(song)[lane]?.[b];
        if (cell)
          tile(
            g,
            x,
            y,
            w,
            h,
            instrument(cell.r),
            cell.clip.bar === b && cell.owner === lane,
            cell.r.color,
          );
      }
      hit(
        x,
        y,
        w,
        h,
        (video
          ? 'Cue ' + (lane + 1)
          : lane >= 24
            ? masterLanes[lane - 24]
            : 'Track ' + (lane + 1)) +
          ', bar ' +
          (b + 1),
        () => ui.trackClick(lane, b, true),
      );
    }
  }
  const x = left + Math.round((bar - firstBar) * cw),
    y = top + Math.round((row - firstRow) * rh);
  cursor(g, x, y, Math.round(cw), Math.round(rh));
  if (s.anchor) {
    const { lane, bar: b } = s.anchor;
    const a = clamp(left + (b - firstBar) * cw, left, left + width),
      z = clamp(top + (lane - firstRow) * rh, top, top + height);
    g.strokeStyle = '#f3e66a';
    g.strokeRect(Math.min(x, a), Math.min(y, z), Math.abs(a - x) + cw, Math.abs(z - y) + rh);
  }
  for (let k = 0; k < cols; k++) {
    const b = firstBar + k;
    if (b % 4 !== 0 && k !== 0) continue;
    const x = left + Math.round(k * cw);
    box(
      g,
      x,
      305,
      Math.min(width + left - x, Math.ceil(cw * 4) - 1),
      12,
      video ? '#3c0607' : '#040d32',
    );
    box(g, x + 1, 306, 1, 9, '#5894af');
    text(g, '⚑' + digits(b + 1), x + 2, 305, 10, '#f4f6fa', Math.min(cw * 4 - 3, 445 - x));
  }
  const length = Math.max(50, song.bars, firstBar + cols);
  scroll(g, left, 318, width, 9, false, firstBar, length, cols);
  scroll(g, 448, 106, 8, 198, true, firstRow, video ? 8 : s.world ? 24 : 28, rows);
  hit(left, 317, width, 11, 'Scroll song horizontally', (_, p) =>
    ui.goBar(Math.round(((p.x - left) / width) * (length - 1))),
  );
  hit(447, 105, 10, 199, 'Scroll channels', (_, p) =>
    ui.goLane(Math.floor(((p.y - 105) / 199) * (video ? 8 : s.world ? 24 : 28))),
  );
  if (video) {
    bevel(g, 278, 223, 165, 89, '#24343d');
    const canvas = document.querySelector('.chase-preview');
    if (canvas) g.drawImage(canvas, 284, 229, 151, 75);
    hit(279, 224, 164, 86, 'Edit video cue', ui.cueMenu);
  }
}
export function riffScreen(ui) {
  const { g, s, hit } = ui,
    r = ui.riff();
  if (!r) return;
  const x0 = 85,
    y0 = 106,
    cw = 15,
    rh = 15.5;

  for (let i = 0; i < 6; i++) {
    const y = 106 + i * 31;
    box(g, 26, y, 29, 30, ['#123abc', '#2e5ba4', '#298a80', '#45a366', '#6d9c2c', '#548c0e'][i]);
    text(g, String(6 - i), 29, y + 2, 18, '#101c24');
    text(g, '⇧', 42, y + 12, 11, '#42656c');
    hit(26, y, 29, 30, 'Octave ' + (6 - i), () => ui.octave(6 - i));
  }
  for (let j = 0; j < 12; j++) {
    const pitch = s.oct * 12 + 11 - j,
      y = y0 + Math.round(j * rh),
      h = Math.round((j + 1) * rh) - Math.round(j * rh);
    const black = [1, 3, 6, 8, 10].includes(pitch % 12);
    box(g, 56, y, 28, h - 1, black ? '#83888a' : '#f1f0ef');
    if (black) {
      box(g, 56, y, 17, h - 2, '#171a1b');
      box(g, 56, y + 1, 15, 2, '#45494d');
    }
    hit(55, y, 29, h, 'Audition pitch ' + pitch, () => ui.notePreview(pitch));
    for (let i = 0; i < 16; i++) {
      const step = s.riffBar * 16 + i,
        x = x0 + i * cw;
      box(g, x, y, cw - 1, h - 1, i % 4 ? '#1b2227' : '#334753');
      if (i % 4 === 0) box(g, x, y, 1, h - 1, '#588ca7');
      const matches = (n) => n.pitch === pitch && n.step <= step && n.step + n.length > step;
      const active = r.notes.find(
        (n) => matches(n) && (n.channel ?? 0) === (s.channel ?? 0) && n.instrument === s.inst,
      );
      const n = active ?? r.notes.find(matches);
      if (n) {
        box(g, x, y + 2, cw - 1, h - 4, !active || n.muted ? '#232b4b' : '#051c8b');
        if (n.step === step)
          text(g, digits(r.notes.indexOf(n) + 1, 2), x + 1, y + 3, 9, '#e5effc', 13);
      }
      hit(x, y, cw, h, 'Note ' + pitch + ' step ' + (step + 1), () => ui.noteClick(pitch, i));
    }
  }
  cursor(g, x0 + s.step * cw, y0 + Math.round((s.oct * 12 + 11 - s.pitch) * rh), cw, 15);
  scroll(g, 85, 303, 240, 8, false, s.riffBar, r.bars, 1);
  hit(85, 300, 240, 12, 'Choose riff bar', (_, p) =>
    ui.riffPage(Math.floor(((p.x - 85) / 240) * r.bars)),
  );
  text(g, '⚑' + digits(s.riffBar + 1), 86, 292, 10);
  parameterBank(ui);
  const channels = r.channels ?? 1,
    first = Math.floor((s.channel ?? 0) / 12) * 12;
  for (let i = first; i < Math.min(first + 12, channels); i++) {
    const x = 28 + (i - first) * 34;
    bevel(g, x, 315, 32, 13, i === (s.channel ?? 0) ? '#264ad9' : '#303953');
    text(g, String(i + 1) + ' ▣', x + 2, 315, 11);
    hit(x, 313, 33, 16, 'Riff channel ' + (i + 1), () => ui.chooseChannel(i));
  }
  if (channels > 12) {
    text(g, '▶', 438, 315, 12);
    hit(433, 312, 21, 17, 'More riff channels', () => ui.chooseChannel(first ? 0 : 12));
  }
}
