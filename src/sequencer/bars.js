import { TRACKS, BAR_STEPS, MAX_BARS, barsIn, stepsIn } from './pattern.js';

// A held note may cross either edge. Split off the portions outside a punch-in.
export function replaceRange(notes, start, count, insert = []) {
  const end = start + count,
    result = [];
  for (const note of notes) {
    const tail = note.step + note.length;
    if (tail <= start || note.step >= end) {
      result.push(note);
      continue;
    }
    if (note.step < start) result.push({ ...note, length: start - note.step });
    if (tail > end) result.push({ ...note, step: end, length: tail - end });
  }
  return [...result, ...insert].sort((a, b) => a.step - b.step || a.pitch - b.pitch);
}

export function duplicateLastBar(pattern) {
  const end = stepsIn(pattern),
    start = end - BAR_STEPS;
  if (barsIn(pattern) >= MAX_BARS) return pattern;
  const tracks = {};
  for (const track of TRACKS) {
    const notes = pattern.tracks[track];
    const copies = notes
      .filter((n) => n.step + n.length > start)
      .map((n) => {
        const begin = Math.max(start, n.step);
        return { ...n, step: begin + BAR_STEPS, length: n.step + n.length - begin };
      });
    tracks[track] = [...notes, ...copies];
  }
  return { ...pattern, bars: barsIn(pattern) + 1, tracks };
}
