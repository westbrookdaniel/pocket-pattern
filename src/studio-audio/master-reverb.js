import { masterRanges, scheduleMaster } from './timeline.js';

export const LANE_REVERB_DURATION = 1.35;
const FEEDBACK_SCALE = 0.8;
const taps = (count, delay, gain, offset = delay) =>
  Array.from({ length: count }, (_, i) => [offset + i * delay, gain ** i]);
const ROOMS = {
  room: { duration: 0.62, shape: 4.4, build: 0.004, tone: 0.56 },
  'studio-a': { duration: 0.43, shape: 2.7, build: 0.003, tone: 0.83 },
  'studio-b': { duration: 0.86, shape: 2.9, build: 0.009, tone: 0.37 },
  'studio-c': { duration: 1.48, shape: 3.4, build: 0.017, tone: 0.88 },
  hall: { duration: 2.6, shape: 2.5, build: 0.042, tone: 0.48 },
  space: { duration: 3.4, shape: 1.9, build: 0.115, tone: 0.76 },
  echo: {
    duration: 1.54,
    shape: 3,
    build: 0.05,
    tone: 0.65,
    diffuse: 0.045,
    reflections: [
      [0.14, 1],
      [0.31, 0.63],
      [0.59, 0.39],
      [1.03, 0.25],
      [1.4, 0.15],
    ],
  },
  delay: {
    duration: 1.26,
    shape: 3,
    build: 0.02,
    tone: 0.85,
    diffuse: 0.012,
    reflections: taps(6, 0.185, 0.69),
  },
  pipe: {
    duration: 0.5,
    shape: 3.5,
    build: 0.007,
    tone: 0.25,
    diffuse: 0.026,
    reflections: taps(19, 0.019, -0.87, 0.004),
  },
  chamber: { duration: 1.18, shape: 3.1, build: 0.012, tone: 0.72 },
  plate: { duration: 1.85, shape: 2.8, build: 0.006, tone: 0.92 },
};

export function impulseResponse(ctx, room) {
  const {
    duration,
    shape,
    build,
    tone,
    diffuse = 1,
    reflections = [],
  } = ROOMS[room] ?? {
    duration: LANE_REVERB_DURATION,
    shape: 3,
    build: 0,
    tone: 1,
  };
  const length = Math.ceil(ctx.sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  const rise = Math.max(1, ctx.sampleRate * build);
  let seed = 40961;
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let coloured = 0;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      coloured += (seed / 2147483648 - 1 - coloured) * tone;
      const attack = Math.min(1, (i + 1) / rise);
      data[i] = coloured * attack * (1 - i / length) ** shape * diffuse;
    }
    for (const [time, gain] of reflections) {
      const start = Math.round((time + channel * 0.002) * ctx.sampleRate);
      data[start] += gain;
      data[start + 1] += gain * 0.35;
    }
  }
  return impulse;
}

export function masterReverbTail(master = [], floor = 0.001) {
  const ranges = master.filter((point) => point.reverb).map((point) => point.reverb);
  if (!ranges.some((range) => range.from || range.to)) return 0;
  let room = ROOMS.room.duration,
    delay = 0,
    feedback = 0;
  for (const range of ranges) {
    room = Math.max(room, ROOMS[range.room]?.duration ?? 0);
    delay = Math.max(delay, range.delay?.from ?? 0, range.delay?.to ?? 0);
    feedback = Math.max(feedback, range.feedback?.from ?? 0, range.feedback?.to ?? 0);
  }
  const taps =
    feedback > 0 ? 1 + Math.ceil(Math.log(floor) / Math.log(feedback * FEEDBACK_SCALE)) : 1;
  return room + (taps * delay) / 1000;
}

function parameterRanges(master, name) {
  if (name === 'reverb') return masterRanges(master, name);
  const points = master
    .filter((point) => point.reverb?.[name])
    .map(({ bar, reverb }) => ({
      bar,
      [name]: { ...reverb[name], endBar: reverb.endBar },
    }));
  return masterRanges(points, name);
}

export function createMasterReverb(ctx, master, dry, output) {
  const depthRanges = parameterRanges(master, 'reverb');
  if (!depthRanges.length) return null;

  const depth = ctx.createGain();
  depth.gain.value = 0;
  const delay = ctx.createDelay(0.5);
  const feedback = ctx.createGain();
  feedback.gain.value = 0;
  const damping = ctx.createBiquadFilter();
  damping.type = 'lowpass';
  damping.frequency.value = 4400;
  const wet = ctx.createGain();
  wet.gain.value = 0.55;

  dry.connect(depth).connect(delay);
  delay.connect(damping).connect(feedback).connect(delay);
  wet.connect(output);

  const roomPoints = master.filter((point) => point.reverb?.room);
  const presets = new Set(['room', ...roomPoints.map((point) => point.reverb.room)]);
  const rooms = new Map();
  for (const preset of presets) {
    const input = ctx.createGain();
    input.gain.value = Number(preset === 'room');
    const convolution = ctx.createConvolver();
    convolution.buffer = impulseResponse(ctx, preset);
    delay.connect(input).connect(convolution).connect(wet);
    rooms.set(preset, { input, convolution });
  }

  const delayRanges = parameterRanges(master, 'delay');
  const feedbackRanges = parameterRanges(master, 'feedback');
  return {
    automate(from, until, map, toTime) {
      scheduleMaster(depth.gain, depthRanges, 0, 1, from, until, map, toTime);
      scheduleMaster(delay.delayTime, delayRanges, 0, 0.001, from, until, map, toTime);
      scheduleMaster(feedback.gain, feedbackRanges, 0, FEEDBACK_SCALE, from, until, map, toTime);
      let current = roomPoints.findLast((point) => point.bar <= from)?.reverb.room ?? 'room';
      for (const [room, { input }] of rooms)
        input.gain.setValueAtTime(Number(room === current), toTime(from));
      for (const { bar, reverb } of roomPoints) {
        if (bar <= from || bar > until || reverb.room === current) continue;
        const previous = rooms.get(current).input.gain;
        const next = rooms.get(reverb.room).input.gain;
        const time = toTime(bar);
        previous.setValueAtTime(1, time);
        previous.linearRampToValueAtTime(0, time + 0.012);
        next.setValueAtTime(0, time);
        next.linearRampToValueAtTime(1, time + 0.012);
        current = reverb.room;
      }
    },
    dispose() {
      for (const node of [depth, delay, damping, feedback, wet]) node.disconnect();
      for (const { input, convolution } of rooms.values()) {
        input.disconnect();
        convolution.disconnect();
      }
    },
  };
}
