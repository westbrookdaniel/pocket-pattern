import { conductor } from '../sequencer/conductor.js';
import { BAR_STEPS } from '../sequencer/pattern.js';

export const AUTOMATED_PARAMS = ['volume', 'pan', 'cutoff'];
const LIMITS = {
  volume: [0, 1, 0.85],
  pan: [-1, 1, 0],
  cutoff: [20, 20000, 20000],
  delay: [0, 1, 0],
  reverb: [0, 1, 0],
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function mixValue(param, value) {
  const [min, max, defaultValue] = LIMITS[param];
  return Number.isFinite(value) ? clamp(value, min, max) : defaultValue;
}

export function normalizeMix(mix = {}) {
  return {
    volume: mixValue('volume', mix.volume),
    pan: mixValue('pan', mix.pan),
    cutoff: mixValue('cutoff', mix.cutoff),
    delay: mixValue('delay', mix.delay),
    reverb: mixValue('reverb', mix.reverb),
    mute: Boolean(mix.mute),
    solo: Boolean(mix.solo),
  };
}

export function automationCurve(automation, param, base, bars) {
  const points = new Map([[0, base]]);
  for (const point of automation) {
    if (
      point.param === param &&
      point.bar >= 0 &&
      point.bar <= bars &&
      Number.isFinite(point.value)
    )
      points.set(point.bar, mixValue(param, point.value));
  }
  return [...points].sort(([a], [b]) => a - b);
}

export function curveValue(points, bar) {
  let [fromBar, fromValue] = points[0];
  for (let i = 1; i < points.length; i++) {
    const [toBar, toValue] = points[i];
    if (bar <= toBar)
      return fromValue + (toValue - fromValue) * ((bar - fromBar) / (toBar - fromBar));
    fromBar = toBar;
    fromValue = toValue;
  }
  return fromValue;
}

export function masterRanges(points, parameter) {
  return points
    .filter((point) => point[parameter])
    .map((point, index, matching) => {
      const range = point[parameter];
      return {
        ...range,
        bar: point.bar,
        stop: Math.min(range.endBar, matching[index + 1]?.bar ?? Infinity),
      };
    });
}

export function rangeValue(range, bar) {
  const t = clamp((bar - range.bar) / (range.endBar - range.bar), 0, 1);
  return range.from + (range.to - range.from) * t;
}

export function masterValue(ranges, bar, fallback) {
  const range = ranges.findLast((entry) => entry.bar <= bar);
  return range ? rangeValue(range, bar) : fallback;
}

export function scheduleMaster(param, ranges, base, factor, from, until, map, toTime) {
  param.setValueAtTime(masterValue(ranges, from, base) * factor, toTime(from));
  for (const range of ranges) {
    if (range.stop <= from || range.bar > until) continue;
    const start = Math.max(from, range.bar);
    const end = Math.min(until, range.stop);
    if (range.bar > from) param.setValueAtTime(range.from * factor, toTime(range.bar));
    for (const bar of map.breaksBetween(start, end))
      param.linearRampToValueAtTime(rangeValue(range, bar) * factor, toTime(bar));
    if (end > start) param.linearRampToValueAtTime(rangeValue(range, end) * factor, toTime(end));
  }
}

function gainCurve(event, map, start, duration, gain) {
  const first = event.step / BAR_STEPS;
  const last = (event.step + event.length) / BAR_STEPS;
  const value = (bar) =>
    gain.from +
    (gain.to - gain.from) * clamp((bar * BAR_STEPS - gain.start) / (gain.end - gain.start), 0, 1);
  const points = [[0, value(first)]];
  for (const bar of map.breaksBetween(first, last))
    points.push([(map.secondsAt(bar) - start) / duration, value(bar)]);
  points.push([1, value(last)]);
  return points;
}

export function compileSong(score, startBar = 0, endBar = score.bars) {
  const { bpm, lanes } = score;
  const bars = Math.min(score.bars, endBar);
  if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300)
    throw new Error('The song tempo must be between 30 and 300 BPM.');
  if (!Number.isInteger(bars) || bars < 1) throw new Error('The song needs at least one bar.');
  const firstBar = Number.isFinite(startBar)
    ? clamp(startBar < bars ? startBar : bars - 1, 0, bars - 1 / BAR_STEPS)
    : 0;
  const sixteenth = 15 / bpm;
  const barDuration = sixteenth * BAR_STEPS;
  const map = conductor(score),
    timeAtStep = (step) => map.secondsAt(step / BAR_STEPS);
  const firstStep = firstBar * BAR_STEPS;
  const firstTime = timeAtStep(firstStep);
  const lastStep = bars * BAR_STEPS;
  const events = [];
  for (const lane of lanes) {
    for (const event of lane.events) {
      const step = Math.max(firstStep, event.step);
      const end = Math.min(lastStep, event.step + event.length);
      if (step >= end || event.velocity <= 0) continue;
      if (step > event.step && !event.modulator && ['Drums', 'Pluck'].includes(event.instrument))
        continue;
      const eventStart = timeAtStep(event.step);
      const fullDuration = timeAtStep(event.step + event.length) - eventStart;
      const start = timeAtStep(step);
      const key = Math.floor(event.step / BAR_STEPS);
      const degree = (event.originalPitch ?? event.pitch) % 12;
      const minor = map.modes[key] === 'minor' && [4, 9, 11].includes(degree);
      events.push({
        ...event,
        laneId: lane.id,
        pitch:
          event.instrument === 'Drums' && !event.modulator
            ? event.pitch
            : clamp(event.pitch + map.keys[key] - Number(minor), 0, 127),
        time: start - firstTime,
        duration: timeAtStep(end) - start,
        offset: start - eventStart,
        fullDuration,
        regionCurve:
          event.regionGain && gainCurve(event, map, eventStart, fullDuration, event.regionGain),
        gainCurves: event.gainRamps?.map(([from, to]) =>
          gainCurve(event, map, eventStart, fullDuration, {
            start: event.step,
            end: event.step + event.length,
            from,
            to,
          }),
        ),
      });
    }
  }
  events.sort((a, b) => a.time - b.time);
  return {
    startBar: firstBar,
    bars,
    barDuration,
    map,
    duration: map.secondsAt(bars) - firstTime,
    events,
  };
}

export function songPosition(timeline, elapsed, loop) {
  const time = Math.max(0, elapsed);
  const withinSong = loop ? time % timeline.duration : Math.min(time, timeline.duration);
  return timeline.map.barAt(timeline.map.secondsAt(timeline.startBar) + withinSong);
}
