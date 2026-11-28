import { placedNote, cropRamps } from './bake-note.js';
import { uid, placeClip } from './project.js';
const source = (s, id) => s.riffs.find((r) => r.id === id);
export function cloneRegion(s, laneId, id) {
  const clip = s.lanes.find((l) => l.id === laneId).clips.find((c) => c.id === id),
    r = source(s, clip.riff);
  const copy = { ...structuredClone(r), id: uid(), name: r.name.slice(0, 88) + ' copy' };
  delete copy.source;
  s.riffs.push(copy);
  clip.riff = copy.id;
  return copy.id;
}
export function splitRegion(s, laneId, id, at) {
  const lane = s.lanes.find((l) => l.id === laneId),
    clip = lane.clips.find((c) => c.id === id),
    r = source(s, clip.riff);
  if (at <= 0 || at >= r.bars) throw Error('Choose a split point inside a multi-bar riff.');
  const left = { ...r, id: uid(), name: r.name.slice(0, 90) + ' A', bars: at, notes: [] };
  const right = { ...r, id: uid(), name: r.name.slice(0, 90) + ' B', bars: r.bars - at, notes: [] };
  const step = at * 16;
  for (const n of r.notes) {
    if (n.step < step)
      left.notes.push({
        ...n,
        ...cropRamps(n, 0, Math.min(1, (step - n.step) / n.length)),
        length: Math.min(n.length, step - n.step),
      });
    if (n.step + n.length > step)
      right.notes.push({
        ...n,
        ...cropRamps(n, Math.max(0, (step - n.step) / n.length), 1),
        step: Math.max(0, n.step - step),
        length: n.step + n.length - Math.max(step, n.step),
      });
  }
  delete left.source;
  delete right.source;
  s.riffs.push(left, right);
  const folder = clip.takeFolder;
  delete clip.takeFolder;
  clip.riff = left.id;
  const c = placeClip(s, laneId, right.id, clip.bar + at);
  if (folder) {
    for (const [part, offset, end] of [
      [clip, 0, at],
      [c, at, r.bars],
    ]) {
      const kept = [];
      for (const t of folder) {
        const a = Math.max(t.bar, offset),
          b = Math.min(t.bar + t.count, end);
        if (a >= b) continue;
        const notes = t.notes.flatMap((n) => {
          const first = Math.max(n.step, a * 16),
            last = Math.min(n.step + n.length, b * 16);
          return first >= last
            ? []
            : [
                {
                  ...n,
                  ...cropRamps(n, (first - n.step) / n.length, (last - n.step) / n.length),
                  step: first - offset * 16,
                  length: last - first,
                },
              ];
        });
        kept.push({ ...t, bar: a - offset, count: b - a, notes });
      }
      if (kept.length) part.takeFolder = kept;
    }
  }
  c.gain = clip.gain;
  if (clip.gainEnd !== undefined) {
    c.gainEnd = clip.gainEnd;
    clip.gainEnd = clip.gain + ((clip.gainEnd - clip.gain) * at) / r.bars;
    c.gain = clip.gainEnd;
  }
  c.transpose = clip.transpose;
}
export function joinNext(s, laneId, id) {
  const lane = s.lanes.find((l) => l.id === laneId),
    i = lane.clips.findIndex((c) => c.id === id),
    a = lane.clips[i],
    b = lane.clips[i + 1],
    r = source(s, a.riff);
  if (!b || b.bar !== a.bar + r.bars)
    throw Error('Join needs an adjacent region on the same channel.');
  const next = source(s, b.riff);
  if (r.bars + next.bars > 16) throw Error('A riff can span up to 16 bars.');
  const notes = (riff, c, at) => riff.notes.map((n) => placedNote(n, riff, c, at));
  const joined = {
    ...r,
    id: uid(),
    name: r.name.slice(0, 86) + ' joined',
    bars: r.bars + next.bars,
    channels: Math.max(r.channels ?? 1, next.channels ?? 1),
    notes: [...notes(r, a, 0), ...notes(next, b, r.bars * 16)],
  };
  delete joined.source;
  delete joined.amChannels;
  s.riffs.push(joined);
  if (a.takeFolder || b.takeFolder) {
    a.takeFolder = [
      [a, r, 0],
      [b, next, r.bars],
    ]
      .flatMap(([clip, riff, offset]) =>
        (clip.takeFolder ?? []).map((t) => ({
          ...t,
          bar: t.bar + offset,
          notes: t.notes.map((n) => placedNote(n, riff, clip, offset * 16)),
        })),
      )
      .slice(-16);
  }
  a.riff = joined.id;
  a.gain = 1;
  delete a.gainEnd;
  a.transpose = 0;
  lane.clips.splice(i + 1, 1);
}
