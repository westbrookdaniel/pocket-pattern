import { placedNote } from './bake-note.js';
import { collectArea } from './area.js';
import { uid, placeClip } from './project.js';
export function joinArea(song, first, last, bar, end) {
  const cells = collectArea(song, first, last, bar, end);
  if (end - bar > 16) throw Error('A joined riff can span up to 16 bars.');
  const joined = {
    id: uid(),
    name: 'Joined riff',
    color: 0,
    bars: end - bar,
    channels: last - first + 1,
    notes: [],
  };
  const ids = new Set(cells.map((c) => c.id));
  for (const c of cells) {
    const r = song.riffs.find((r) => r.id === c.riff);
    for (const n of r.notes) joined.notes.push(placedNote(n, r, c, c.bar * 16, c.lane));
  }
  song.lanes.forEach((l) => (l.clips = l.clips.filter((c) => !ids.has(c.id))));
  song.riffs.push(joined);
  placeClip(song, song.lanes[first].id, joined.id, bar);
}
