import { placeClip } from './project.js';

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
