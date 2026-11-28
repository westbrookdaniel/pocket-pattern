const roomLabels = {
  room: 'Room',
  'studio-a': 'Studio A',
  'studio-b': 'Studio B',
  'studio-c': 'Studio C',
  hall: 'Hall',
  space: 'Space',
  echo: 'Echo',
  delay: 'Delay',
  pipe: 'Pipe',
  chamber: 'Chamber',
  plate: 'Plate',
};
export const reverbRooms = [
  'room',
  'studio-a',
  'studio-b',
  'studio-c',
  'hall',
  'space',
  'echo',
  'delay',
  'pipe',
];
export const validReverbRoom = (room) => Object.hasOwn(roomLabels, room);
export const reverbRoomLabel = (room) => roomLabels[room];

export function conductor({ bpm, bars, master = [] }) {
  const times = [0],
    keys = [],
    modes = [],
    tempos = [],
    slopes = [],
    rampBreaks = [];
  let key = 0,
    mode = 'chromatic',
    tempo = bpm,
    ramp,
    index = 0;
  for (let b = 0; b < bars; b++) {
    if (ramp) {
      tempo = ramp.bpm + (b - ramp.bar) * ramp.slope;
      if (b === ramp.end) ramp = undefined;
    }
    if (master[index]?.bar === b) {
      const point = master[index++];
      if ((point.bpm !== undefined || point.tempoRamp) && rampBreaks.at(-1) !== b)
        rampBreaks.push(b);
      key = point.transpose ?? key;
      mode = point.mode ?? mode;
      if (point.bpm !== undefined) {
        tempo = point.bpm;
        ramp = undefined;
      }
      if (point.tempoRamp) {
        const end = point.tempoRamp.endBar;
        ramp = { bar: b, bpm: tempo, end, slope: (point.tempoRamp.bpm - tempo) / (end - b) };
      }
    }
    keys.push(key);
    modes.push(mode);
    tempos.push(tempo);
    const slope = ramp?.slope ?? 0;
    slopes.push(slope);
    times.push(times[b] + elapsed(tempo, slope, 1));
    if (slope) {
      // AudioParam ramps interpolate in seconds. Subdivide especially steep musical-time changes.
      const steps = Math.max(4, Math.ceil((Math.abs(slope) * 8) / Math.min(tempo, tempo + slope)));
      for (let q = 1; q <= steps; q++) rampBreaks.push(b + q / steps);
    }
  }
  function secondsAt(bar) {
    const i = Math.min(bars - 1, Math.max(0, Math.floor(bar)));
    if (bar < 0) return (bar * 240) / tempos[0];
    const within = Math.min(1, bar - i);
    const extra = (Math.max(0, bar - bars) * 240) / (tempos[i] + slopes[i]);
    return times[i] + elapsed(tempos[i], slopes[i], within) + extra;
  }
  function barAt(seconds) {
    if (seconds >= times[bars]) return bars;
    let lo = 0,
      hi = bars;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= seconds) lo = mid;
      else hi = mid;
    }
    const time = Math.max(0, seconds - times[lo]);
    const slope = slopes[lo];
    const within = slope
      ? (tempos[lo] * Math.expm1((time * slope) / 240)) / slope
      : (time * tempos[lo]) / 240;
    return Math.min(bars, lo + within);
  }
  function* breaksBetween(start, end) {
    let lo = 0,
      hi = rampBreaks.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (rampBreaks[mid] <= start) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < rampBreaks.length && rampBreaks[i] < end; i++) yield rampBreaks[i];
  }
  return { secondsAt, barAt, keys, modes, tempos, breaksBetween };
}

function elapsed(tempo, slope, span) {
  return slope ? (240 * Math.log1p((slope * span) / tempo)) / slope : (240 * span) / tempo;
}
