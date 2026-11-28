import { node, button } from './arranger.js';
import { placeClip, colors } from './project.js';

export function collectArea(s, first, last, bar, end) {
  if (
    ![first, last, bar, end].every(Number.isInteger) ||
    first < 0 ||
    first > last ||
    last >= s.lanes.length ||
    bar < 0 ||
    bar >= end ||
    end > s.bars
  )
    throw Error('Choose a range inside the song.');
  const spans = new Map(s.riffs.map((r) => [r.id, r.bars])),
    items = [];
  const heights = new Map(s.riffs.map((r) => [r.id, r.channels ?? 1]));
  for (let i = 0; i <= last; i++)
    for (const c of s.lanes[i].clips) {
      const tail = c.bar + spans.get(c.riff);
      if (c.bar >= end || tail <= bar || i + heights.get(c.riff) <= first) continue;
      if (c.bar < bar || tail > end || i < first || i + heights.get(c.riff) > last + 1)
        throw Error('Include the entire region or split it first.');
      items.push({ ...c, lane: i - first, bar: c.bar - bar });
    }
  if (!items.length) throw Error('There are no regions in that selection.');
  return items;
}
export function pasteArea(s, items, laneIndex, start) {
  for (const source of items) {
    const target = s.lanes[laneIndex + source.lane];
    if (!target) throw Error('Add channels for the copied selection first.');
    const c = placeClip(s, target.id, source.riff, start + source.bar);
    c.gain = source.gain;
    if (source.gainEnd !== undefined) c.gainEnd = source.gainEnd;
    c.transpose = source.transpose;
  }
}
export function areaControls(host, { current, selection, change, select, report }) {
  const summary = node('summary', '', 'World view & area editing'),
    map = node('canvas', 'world-map');
  map.width = 1100;
  map.height = 110;
  const fields = node('div', 'field-row');
  let copied;
  const inputs = ['First channel', 'Last channel', 'From bar', 'Through bar'].map((text) => {
    const el = node('input'),
      label = node('label', '', text);
    el.type = 'number';
    el.min = 1;
    el.value = 1;
    el.ariaLabel = text;
    label.append(el);
    fields.append(label);
    return el;
  });
  const bounds = () => inputs.map((el, i) => el.valueAsNumber - (i === 3 ? 0 : 1));
  function copy(cut) {
    try {
      const s = current(),
        items = collectArea(s, ...bounds());
      if (cut) {
        const ids = new Set(items.map((c) => c.id));
        if (
          !change('cut area', (s) =>
            s.lanes.forEach((l) => (l.clips = l.clips.filter((c) => !ids.has(c.id)))),
          )
        )
          return;
      }
      copied = { project: s.id, items };
      paste.disabled = false;
      report(items.length + ' regions copied. Select a channel and destination bar.');
    } catch (e) {
      report(e.message);
    }
  }
  const paste = button('Paste at cursor', () => {
    const s = current(),
      sel = selection();
    if (!copied || s.id !== copied.project) return;
    change('paste area', (s) =>
      pasteArea(
        s,
        copied.items,
        s.lanes.findIndex((l) => l.id === sel.laneId),
        sel.bar,
      ),
    );
  });
  fields.append(
    button('Copy area', () => copy(false)),
    button('Cut area', () => copy(true)),
    paste,
  );
  host.append(summary, map, fields);
  map.onclick = (e) => {
    const s = current(),
      rect = map.getBoundingClientRect();
    const i = Math.min(
      s.lanes.length - 1,
      Math.floor(((e.clientY - rect.top) / rect.height) * s.lanes.length),
    );
    const bar = Math.min(s.bars - 1, Math.floor(((e.clientX - rect.left) / rect.width) * s.bars)),
      l = s.lanes[i];
    const c = l.clips.find(
      (c) => c.bar <= bar && c.bar + s.riffs.find((r) => r.id === c.riff).bars > bar,
    );
    select(l.id, c?.id ?? null, bar);
    inputs[0].value = inputs[1].value = i + 1;
    inputs[2].value = inputs[3].value = bar + 1;
  };
  function draw() {
    if (!host.open) return;
    const s = current(),
      riffs = new Map(s.riffs.map((r) => [r.id, r])),
      g = map.getContext('2d'),
      dx = map.width / s.bars,
      dy = map.height / s.lanes.length;
    g.fillStyle = '#121c38';
    g.fillRect(0, 0, map.width, map.height);
    s.lanes.forEach((l, i) =>
      l.clips.forEach((c) => {
        const r = riffs.get(c.riff);
        g.fillStyle = colors[r.color];
        g.fillRect(c.bar * dx + 1, i * dy + 1, r.bars * dx - 2, Math.max(1, dy - 2));
      }),
    );
    const sel = selection();
    g.strokeStyle = '#efffc3';
    g.lineWidth = 2;
    g.strokeRect(
      sel.bar * dx + 1,
      s.lanes.findIndex((l) => l.id === sel.laneId) * dy + 1,
      dx - 2,
      dy - 2,
    );
    paste.disabled = copied?.project !== s.id;
    inputs.forEach((el, i) => (el.max = i < 2 ? s.lanes.length : s.bars));
  }
  host.ontoggle = draw;
  return draw;
}
