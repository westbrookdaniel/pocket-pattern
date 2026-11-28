import { libraryRows } from './riff-catalog.js';
import { assignment } from './jam-settings.js';

// Existing performances can carry four custom pad maps. Keep their positions and
// append every other loop, so picking a keyboard set never changes the song.
export function jamSets(song) {
  const loops = libraryRows(song, true);
  const legacy = song.jam || song.jamMelody || song.jamMix || song.jamBreaks;
  const sets = legacy
    ? Array.from({ length: 4 }, (_, bank) =>
        Array.from(
          { length: 4 },
          (_, pad) =>
            song.riffs.find((r) => r.id === assignment(song, bank, pad)) ??
            loops[(bank * 4 + pad) % loops.length],
        ),
      )
    : [];
  // A melody-mode set plays pitches. Its underlying loops still need regular launch cells.
  const used = new Set(
    sets.flatMap((row, bank) => (song.jamMelody?.[bank] ? [] : row.map((r) => r.id))),
  );
  const rest = loops.filter((r) => !used.has(r.id));
  for (let i = 0; i < rest.length; i += 4) sets.push(rest.slice(i, i + 4));
  return sets;
}
