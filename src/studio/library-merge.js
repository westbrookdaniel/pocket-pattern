// Merge independent song fields. When both tabs changed the same field, keep a playable copy.
import { uid, validSong } from './project.js';
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function entries(lib) {
  return new Map(
    ['songs', 'deleted'].flatMap((kind) => lib[kind].map((song) => [song.id, { kind, song }])),
  );
}
export function mergeLibrary(base, local, remote) {
  const before = entries(base),
    ours = entries(local),
    result = entries(remote);
  let conflict = false,
    current = local.current;
  for (const [id, item] of ours) {
    const old = before.get(id),
      other = result.get(id);
    if (equal(item, old)) continue;
    if (!other || equal(other, old) || equal(other, item)) {
      result.set(id, item);
      continue;
    }
    const merged = { ...other.song };
    let overlaps = !old || other.kind !== item.kind;
    for (const field of Object.keys({ ...old?.song, ...item.song })) {
      if (equal(old?.song[field], item.song[field])) continue;
      if (
        !equal(old?.song[field], other.song[field]) &&
        !equal(item.song[field], other.song[field])
      )
        overlaps = true;
      if (item.song[field] === undefined) delete merged[field];
      else merged[field] = item.song[field];
    }
    if (!overlaps && validSong(merged)) result.set(id, { kind: item.kind, song: merged });
    else {
      const song = {
        ...item.song,
        id: uid(),
        name: item.song.name.slice(0, 80) + ' (conflict copy)',
      };
      result.set(song.id, { kind: 'songs', song });
      if (id === current) current = song.id;
      conflict = true;
    }
  }
  const group = (kind) => [...result.values()].filter((v) => v.kind === kind).map((v) => v.song);
  const songs = group('songs');
  return {
    library: {
      version: 1,
      current: songs.some((s) => s.id === current) ? current : songs[0].id,
      songs,
      deleted: group('deleted'),
    },
    conflict,
  };
}
