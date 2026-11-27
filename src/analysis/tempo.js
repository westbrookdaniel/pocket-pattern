// The first performance is a two-bar phrase. Score the sixteenth grid,
// common beat accents and phrase length. Its first attack is a provisional downbeat.
export function estimateTempo(events) {
  if (events.length < 3) return null;
  const first = events[0].time,
    span = events.at(-1).time - first;
  if (span < 0.35) return null;
  let best;
  for (let bpm = 48; bpm <= 220; bpm++) {
    const step = 15 / bpm;
    for (let nudge = -4; nudge <= 4; nudge++) {
      const offset = first + (nudge * step) / 16;
      let total = 0,
        weight = 0;
      for (const event of events) {
        const pos = (event.time - offset) / step,
          cell = Math.round(pos);
        const w = 0.5 + (event.strength ?? 0.5);
        const accent = cell % 4 === 0 ? 0 : cell % 2 === 0 ? 0.018 : 0.055;
        total += w * (Math.min(0.16, (pos - cell) ** 2) + accent);
        weight += w;
      }
      const last = span / step;
      const lengthCost = last > 31.6 ? (last - 31.6) * 0.025 : Math.max(0, 27 - last) * 0.006;
      const score = total / weight + lengthCost + 0.004 * Math.abs(Math.log2(bpm / 112));
      if (!best || score < best.score) best = { bpm, offset, score };
    }
  }
  return { bpm: best.bpm, offset: best.offset };
}
