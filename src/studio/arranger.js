import { colors } from './project.js';
export function node(tag, cls, value) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (value !== undefined) el.textContent = value;
  return el;
}
export function button(label, fn, cls = '') {
  const el = node('button', cls, label);
  el.type = 'button';
  el.onclick = fn;
  return el;
}
export function drawNotes(canvas, riff) {
  const ctx = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const pitches = riff.notes.map((n) => n.pitch),
    lo = Math.min(...pitches),
    span = Math.max(4, Math.max(...pitches) - lo);
  ctx.fillStyle = 'rgba(12,22,39,.74)';
  for (const n of riff.notes) {
    ctx.fillRect(
      (n.step / (riff.bars * 16)) * w,
      2 + (1 - (n.pitch - lo) / span) * (h - 6),
      Math.max(2, (n.length / (riff.bars * 16)) * w - 1),
      2,
    );
  }
}
const painted = new WeakMap();
export function arrange(host, s, selection, actions) {
  const { laneId, clipId, bar } = selection;
  if (painted.get(host) === s) {
    for (const el of host.querySelectorAll('[data-channel]'))
      el.classList.toggle('selected', el.dataset.channel === laneId);
    for (const el of host.querySelectorAll('[data-clip]'))
      el.classList.toggle('selected', el.dataset.clip === clipId);
    return;
  }
  painted.set(host, s);
  const grid = node('div', 'timeline');
  grid.style.setProperty('--bars', s.bars);
  const corner = node('div', 'track-head', 'Channel');
  grid.append(corner);
  for (let b = 0; b < s.bars; b++) {
    const ruler = button(String(b + 1).padStart(3, '0'), () => actions.seek(b), 'ruler');
    ruler.classList.toggle('cursor', b === bar);
    ruler.setAttribute('aria-label', 'Seek bar ' + (b + 1));
    grid.append(ruler);
  }
  const riffs = new Map(s.riffs.map((r) => [r.id, r]));
  const starts = s.lanes.map(() => new Map());
  for (const [i, l] of s.lanes.entries())
    for (const clip of l.clips) {
      for (let channel = 0; channel < (riffs.get(clip.riff).channels ?? 1); channel++)
        starts[i + channel].set(clip.bar, { clip, owner: l });
    }
  for (const [i, l] of s.lanes.entries()) {
    const head = button('', () => actions.select(l.id, null, selection.bar), 'channel-name');
    head.append(node('small', '', String(i + 1).padStart(2, '0')), node('span', '', l.name));
    head.dataset.channel = l.id;
    head.classList.toggle('selected', laneId === l.id);
    grid.append(head);
    for (let b = 0; b < s.bars; ) {
      const occupied = starts[i].get(b),
        c = occupied?.clip,
        r = c ? riffs.get(c.riff) : null,
        pos = b;
      const cell = button(
        '',
        () =>
          c
            ? actions.select(occupied.owner.id, c.id, pos)
            : actions.place(l.id, selection.riffId, pos),
        c ? 'region' : 'slot',
      );
      cell.setAttribute(
        'aria-label',
        l.name + ', bar ' + (b + 1) + (r ? ', ' + r.name : ', place selected riff'),
      );
      cell.dataset.bar = b;
      if (c) {
        cell.dataset.clip = c.id;
        cell.style.gridColumn = 'span ' + r.bars;
        cell.style.setProperty('--clip', colors[r.color]);
        cell.append(node('span', '', r.name));
        const canvas = node('canvas');
        canvas.width = 132;
        canvas.height = 16;
        cell.append(canvas);
        drawNotes(canvas, r);
        cell.classList.toggle('selected', c.id === clipId);
        cell.draggable = true;
        cell.ondragstart = (e) => e.dataTransfer.setData('application/x-pocket-clip', c.id);
        cell.ondblclick = () => actions.edit(r.id);
      }
      cell.ondragover = (e) => e.preventDefault();
      cell.ondrop = (e) => {
        e.preventDefault();
        const moving = e.dataTransfer.getData('application/x-pocket-clip');
        const source = s.lanes.flatMap((x) => x.clips).find((x) => x.id === moving);
        actions.place(
          l.id,
          source?.riff ?? e.dataTransfer.getData('application/x-pocket-riff'),
          pos,
          moving || null,
        );
      };
      grid.append(cell);
      b += r?.bars ?? 1;
    }
  }
  const scroll = host.scrollLeft;
  host.replaceChildren(grid);
  host.scrollLeft = scroll;
}
export function palette(host, s, selected, onPick) {
  host.replaceChildren();
  for (const r of s.riffs) {
    const row = button('', () => onPick(r.id), 'riff-choice');
    row.setAttribute('aria-pressed', selected === r.id);
    row.draggable = true;
    row.style.setProperty('--clip', colors[r.color]);
    row.ondragstart = (e) => e.dataTransfer.setData('application/x-pocket-riff', r.id);
    row.append(
      node('i', 'swatch'),
      node('span', '', r.name),
      node('small', '', String(r.bars) + 'b'),
    );
    host.append(row);
  }
}
