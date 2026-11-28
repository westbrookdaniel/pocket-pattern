// A conductor point sets the tempo and transposition until the next point.
export function conductor({ bpm, bars, master = [] }) {
  const times = [0],
    keys = [],
    tempos = [];
  let key = 0,
    tempo = bpm,
    index = 0;
  for (let b = 0; b < bars; b++) {
    if (master[index]?.bar === b) {
      tempo = master[index].bpm;
      key = master[index].transpose;
      index++;
    }
    keys.push(key);
    tempos.push(tempo);
    times.push(times[b] + 240 / tempo);
  }
  function secondsAt(bar) {
    const i = Math.min(bars - 1, Math.max(0, Math.floor(bar)));
    return times[i] + ((bar - i) * 240) / tempos[i];
  }
  function barAt(seconds) {
    let lo = 0,
      hi = bars;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= seconds) lo = mid;
      else hi = mid;
    }
    return Math.min(bars, lo + (Math.max(0, seconds - times[lo]) * tempos[lo]) / 240);
  }
  return { secondsAt, barAt, keys, tempos };
}
