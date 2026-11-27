export const TRACKS = ['Drums', 'Lead', 'Bass'];
export const STEPS = 32;
export const blankPattern = () => ({ bpm: null, tracks: { Drums: [], Lead: [], Bass: [] } });

export function putNote(notes, track, note) {
  const next = [];
  const end = note.step + note.length;
  for (const old of notes) {
    const oldEnd = old.step + old.length;
    if ((track === 'Drums' && old.pitch !== note.pitch) || oldEnd <= note.step || old.step >= end) {
      next.push(old);
    } else if (old.step < note.step) next.push({ ...old, length: note.step - old.step });
  }
  return [...next, note].sort((a, b) => a.step - b.step || a.pitch - b.pitch);
}

export function quantize(events, track, bpm, offset) {
  const tick = 15 / bpm;
  let notes = [];
  for (const event of events) {
    const step = Math.round((event.time - offset) / tick);
    if (step < 0 || step >= STEPS) continue;
    const end = Math.round((event.time + event.duration - offset) / tick);
    const length = track === 'Drums' ? 1 : Math.max(1, Math.min(STEPS - step, end - step));
    const pitch = event.pitch - (track === 'Bass' ? 12 : 0);
    notes = putNote(notes, track, {
      step,
      length,
      pitch: Math.max(0, Math.min(127, pitch)),
      velocity: event.velocity,
    });
  }
  return notes;
}

export function validPattern(value) {
  if (
    !value ||
    !(value.bpm === null || (Number.isFinite(value.bpm) && value.bpm >= 30 && value.bpm <= 300))
  )
    return false;
  return TRACKS.every(
    (track) =>
      Array.isArray(value.tracks?.[track]) &&
      value.tracks[track].length <= 96 &&
      value.tracks[track].every(
        (n) =>
          n &&
          Number.isInteger(n.step) &&
          n.step >= 0 &&
          n.step < STEPS &&
          Number.isInteger(n.length) &&
          n.length > 0 &&
          n.step + n.length <= STEPS &&
          Number.isInteger(n.pitch) &&
          n.pitch >= 0 &&
          n.pitch <= 127 &&
          Number.isFinite(n.velocity) &&
          n.velocity >= 0 &&
          n.velocity <= 1 &&
          (track !== 'Drums' || [36, 38, 42].includes(n.pitch)),
      ),
  );
}
