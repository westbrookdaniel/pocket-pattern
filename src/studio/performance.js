import { MAX_SONG_BARS, makeLane, uid, placeClip } from './project.js';
// Keep simultaneous triggers and releases on the sixteenth grid when turning a jam into regions.
export function writePerformance(song, hits) {
  const banks = new Map();
  for (const hit of hits) {
    const riff = song.riffs.find((r) => r.id === hit.riff);
    if (!riff || hit.end <= hit.start) continue;
    if (hit.end > MAX_SONG_BARS * 16)
      throw Error('The performance exceeds the 999-bar song limit.');
    const notes = banks.get(hit.bank) ?? [];
    banks.set(hit.bank, notes);
    const period = hit.note ? 16 : riff.bars * 16;
    for (let cycle = hit.start - ((hit.offset ?? 0) % period); cycle < hit.end; cycle += period) {
      for (const n of hit.note ? [hit.note] : riff.notes) {
        const step = cycle + n.step;
        const start = Math.max(step, hit.start),
          end = Math.min(step + n.length, hit.end);
        if (end <= start) continue;
        notes.push({
          ...n,
          velocity: n.velocity * (hit.volume ?? 1),
          pitch:
            n.instrument === 'Drums'
              ? n.pitch
              : Math.min(127, Math.max(0, n.pitch + 12 * (hit.octave ?? 0))),
          channel: 0,
          step: start,
          length: end - start,
        });
      }
    }
  }
  if (song.lanes.length + banks.size > 24) throw Error('The performance needs more free channels.');
  for (const [bank, notes] of banks) {
    if (!notes.length) continue;
    const lane = makeLane('Jam ' + (bank + 1));
    song.lanes.push(lane);
    const end = Math.ceil(notes.reduce((end, n) => Math.max(end, n.step + n.length), 0) / 16);
    song.bars = Math.max(song.bars, end);
    for (let b = 0; b < end; b += 16) {
      const bars = Math.min(16, end - b),
        lo = b * 16,
        hi = lo + bars * 16;
      const part = notes
        .filter((n) => n.step < hi && n.step + n.length > lo)
        .map((n) => ({
          ...n,
          step: Math.max(n.step, lo) - lo,
          length: Math.min(n.step + n.length, hi) - Math.max(n.step, lo),
        }));
      if (!part.length) continue;
      const r = {
        id: uid(),
        name: 'Jam ' + (bank + 1) + ' · ' + (b + 1),
        bars,
        notes: part,
        color: bank % 6,
      };
      song.riffs.push(r);
      placeClip(song, lane.id, r.id, b);
    }
  }
}
