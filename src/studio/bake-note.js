// Bake placement transforms into a joined riff so its playback is independent of source regions.
export function placedNote(note, riff, clip, stepOffset, channelOffset = 0) {
  const n = { ...note, step: note.step + stepOffset };
  if (channelOffset) n.channel = (note.channel ?? 0) + channelOffset;
  const route = note.amTarget ?? riff.amChannels?.[note.channel ?? 0];
  if (route !== undefined) n.amTarget = channelOffset + route;
  if (clip.transpose) {
    n.originalPitch = note.originalPitch ?? note.pitch;
    if (note.instrument !== 'Drums' || route !== undefined)
      n.pitch = Math.min(127, Math.max(0, note.pitch + clip.transpose));
  }
  if (route === undefined) {
    if (clip.gainEnd !== undefined && clip.gain !== clip.gainEnd) {
      const at = (step) => clip.gain + ((clip.gainEnd - clip.gain) * step) / (riff.bars * 16);
      n.gainRamps = [...(n.gainRamps ?? []), [at(note.step), at(note.step + note.length)]];
    } else n.velocity *= clip.gain;
  }
  return n;
}
export function cropRamps(note, from, to) {
  if (!note.gainRamps) return {};
  return { gainRamps: note.gainRamps.map(([a, b]) => [a + (b - a) * from, a + (b - a) * to]) };
}

export function cropNotes(notes, from, count) {
  return notes.flatMap((n) => {
    const a = Math.max(n.step, from),
      b = Math.min(n.step + n.length, from + count);
    return a >= b
      ? []
      : [
          {
            ...n,
            ...cropRamps(n, (a - n.step) / n.length, (b - n.step) / n.length),
            step: a,
            length: b - a,
          },
        ];
  });
}

// Preserve the gain at each cut edge of a held note.
export function replaceNoteRange(notes, start, count, insert = []) {
  const end = start + count,
    result = [];
  for (const n of notes) {
    const tail = n.step + n.length;
    if (tail <= start || n.step >= end) result.push(n);
    else {
      if (n.step < start)
        result.push({
          ...n,
          ...cropRamps(n, 0, (start - n.step) / n.length),
          length: start - n.step,
        });
      if (tail > end)
        result.push({
          ...n,
          ...cropRamps(n, (end - n.step) / n.length, 1),
          step: end,
          length: tail - end,
        });
    }
  }
  return [...result, ...insert].sort((a, b) => a.step - b.step || a.pitch - b.pitch);
}
