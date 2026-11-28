// Beat zero starts on the first launch. Tempo edits preserve the beat under the playhead.
export function jamClock(now, tempo, transport = () => null) {
  let origin = now() + 0.025,
    baseBeat = 0,
    bpm = tempo();
  let backing = null,
    offset = 0;
  function sync() {
    const nextBacking = transport();
    if (nextBacking !== backing) {
      const t = now();
      const previous = backing ? backing.beatAt(t) + offset : baseBeat + ((t - origin) * bpm) / 60;
      if (nextBacking) offset = Math.round(previous - nextBacking.beatAt(t));
      else {
        baseBeat = previous;
        origin = t;
      }
      backing = nextBacking;
    }
    const next = tempo();
    if (next === bpm) return;
    const t = now();
    baseBeat += ((t - origin) * bpm) / 60;
    origin = t;
    bpm = next;
  }
  function beatAt(time) {
    sync();
    return backing ? backing.beatAt(time) + offset : baseBeat + ((time - origin) * bpm) / 60;
  }
  function timeAt(beat) {
    sync();
    return backing ? backing.timeAt(beat - offset) : origin + ((beat - baseBeat) * 60) / bpm;
  }
  return { beatAt, timeAt, next: () => Math.max(0, Math.ceil(beatAt(now() + 0.008) - 1e-8)) };
}
