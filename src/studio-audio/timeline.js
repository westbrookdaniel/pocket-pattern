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

export function compileSong(score, startBar = 0) {
  const { bpm, bars, lanes } = score;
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
  const lastStep = bars * BAR_STEPS;
  const events = [];
  for (const lane of lanes) {
    for (const event of lane.events) {
      const step = Math.max(firstStep, event.step);
      const end = Math.min(lastStep, event.step + event.length);
      if (step >= end || event.velocity <= 0) continue;
      if (step > event.step && (event.instrument === 'Drums' || event.instrument === 'Pluck'))
        continue;
      events.push({
        ...event,
        laneId: lane.id,
        pitch:
          event.instrument === 'Drums'
            ? event.pitch
            : clamp(event.pitch + map.keys[Math.floor(event.step / BAR_STEPS)], 0, 127),
        time: timeAtStep(step) - timeAtStep(firstStep),
        duration: timeAtStep(end) - timeAtStep(step),
        offset: timeAtStep(step) - timeAtStep(event.step),
        fullDuration: timeAtStep(event.step + event.length) - timeAtStep(event.step),
      });
    }
  }
  events.sort((a, b) => a.time - b.time);
  return {
    startBar: firstBar,
    bars,
    barDuration,
    map,
    duration: map.secondsAt(bars) - map.secondsAt(firstBar),
    events,
  };
}

export function songPosition(timeline, elapsed, loop) {
  const time = Math.max(0, elapsed);
  const withinSong = loop ? time % timeline.duration : Math.min(time, timeline.duration);
  return timeline.map.barAt(timeline.map.secondsAt(timeline.startBar) + withinSong);
}
