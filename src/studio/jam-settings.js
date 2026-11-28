export const defaultJamMix = () => Array.from({ length: 4 }, () => ({ volume: 1, octave: 0 }));
export function assignment(song, bank, pad, shoulder = false) {
  const fallback = song.riffs[(bank * 4 + pad) % song.riffs.length]?.id;
  return (shoulder ? song.jamBreaks?.[bank]?.[pad] : null) ?? song.jam?.[bank]?.[pad] ?? fallback;
}
export function rotatePlayers(s) {
  const pads = Array.from({ length: 4 }, (_, bank) =>
    Array.from({ length: 4 }, (_, i) => assignment(s, bank, i) ?? null),
  );
  const rotate = (a) => [a[3], ...a.slice(0, 3)];
  s.jam = rotate(pads);
  for (const key of ['jamBreaks', 'jamMelody', 'jamMix']) if (s[key]) s[key] = rotate(s[key]);
}
