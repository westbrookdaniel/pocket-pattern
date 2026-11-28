import { createMixer, mixTail } from './mixer.js';
import { compileSong, songPosition } from './timeline.js';
import { encodeWav } from './wav.js';

const SCHEDULE_AHEAD = 0.25;
const EXPORT_SAMPLE_RATE = 44100;
const EXPORT_MAX_SECONDS = 8 * 60;
const EXPORT_CHUNK_SECONDS = 8;

async function loadSamples(ctx, events, loadSample) {
  const ids = new Set(
    events.filter((event) => event.instrument === 'Sample').map((event) => event.sampleId),
  );
  const buffers = new Map();
  for (const id of ids) {
    const buffer = id && (await loadSample?.(ctx, id));
    if (!buffer)
      throw new Error(id ? `Could not load sample ${id}.` : 'A sample note is missing its sample.');
    buffers.set(id, buffer);
  }
  return buffers;
}

export async function playSong(
  ctx,
  score,
  { loadSample, onEnd, metering = false, startBar = 0, loop = false } = {},
) {
  const timeline = compileSong(score, startBar);
  if (ctx.state === 'closed') throw new Error('The audio player is closed.');
  if (ctx.state !== 'running') await ctx.resume();
  const buffers = await loadSamples(ctx, timeline.events, loadSample);
  const mixer = createMixer(ctx, score, metering);
  const start = ctx.currentTime + 0.06;
  const end = start + timeline.duration;
  let eventCycle = 0;
  let eventIndex = 0;
  let automationCycle = -1;
  let timer;
  let tailEnd;
  let stoppedAt;

  const position = () => stoppedAt ?? songPosition(timeline, ctx.currentTime - start, loop);
  function stop() {
    if (stoppedAt !== undefined) return;
    stoppedAt = position();
    clearInterval(timer);
    mixer.dispose();
  }

  function automate(cycle, now, lanes) {
    const time = start + cycle * timeline.duration;
    const from = Math.max(time, now);
    const bar = timeline.map.barAt(timeline.map.secondsAt(timeline.startBar) + from - time);
    mixer.automate(bar, from, timeline.map, lanes);
  }

  function update() {
    const now = ctx.currentTime;
    if (ctx.state === 'closed') {
      stop();
      return;
    }
    if (!loop && now >= end) {
      if (tailEnd === undefined) {
        tailEnd = end + mixer.tail(timeline);
        onEnd?.();
      }
      if (now >= tailEnd) stop();
      return;
    }
    const horizon = now + SCHEDULE_AHEAD;
    const currentCycle = loop ? Math.max(0, Math.floor((now - start) / timeline.duration)) : 0;
    automationCycle = Math.max(automationCycle, currentCycle - 1);
    while (
      (loop || automationCycle < 0) &&
      start + (automationCycle + 1) * timeline.duration < horizon
    )
      automate(++automationCycle, now);

    if (timeline.events.length === 0) return;
    if (eventCycle < currentCycle) {
      eventCycle = currentCycle;
      eventIndex = 0;
    }
    while (loop || eventCycle === 0) {
      const note = timeline.events[eventIndex];
      const time = start + eventCycle * timeline.duration + note.time;
      if (time >= horizon) break;
      const late = Math.max(0, now - time);
      if (late < note.duration) {
        const audibleNote =
          late > 0 ? { ...note, duration: note.duration - late, offset: note.offset + late } : note;
        mixer.note(audibleNote, Math.max(time, now), buffers.get(note.sampleId));
      }
      if (++eventIndex === timeline.events.length) {
        eventCycle++;
        eventIndex = 0;
      }
    }
  }

  try {
    update();
    timer = setInterval(update, 25);
  } catch (error) {
    stop();
    throw error;
  }
  return {
    stop,
    position,
    levels: mixer.levels,
    setMix(id, mix) {
      if (stoppedAt !== undefined || tailEnd !== undefined) return;
      const now = ctx.currentTime;
      const lane = mixer.setMix(id, mix, now);
      if (!lane) return;
      const currentCycle = loop ? Math.max(0, Math.floor((now - start) / timeline.duration)) : 0;
      for (let cycle = currentCycle; cycle <= automationCycle; cycle++)
        automate(cycle, now, [lane]);
    },
  };
}

function mixOffline(ctx, timeline, mixer, buffers) {
  let index = 0;
  function scheduleUntil(time) {
    while (index < timeline.events.length && timeline.events[index].time < time) {
      const note = timeline.events[index++];
      mixer.note(note, note.time, buffers.get(note.sampleId));
    }
  }
  if (timeline.events.length <= 1024 || timeline.duration <= EXPORT_CHUNK_SECONDS || !ctx.suspend) {
    scheduleUntil(Infinity);
    return ctx.startRendering();
  }

  // Queue ahead of each offline suspension so an audio render quantum can straddle the boundary.
  let pauseAt = EXPORT_CHUNK_SECONDS;
  scheduleUntil(pauseAt + SCHEDULE_AHEAD);
  let paused = ctx.suspend(pauseAt);
  const rendering = ctx.startRendering();
  const remaining = async () => {
    while (paused) {
      await paused;
      pauseAt += EXPORT_CHUNK_SECONDS;
      const needsPause = pauseAt < timeline.duration && index < timeline.events.length;
      scheduleUntil(needsPause ? pauseAt + SCHEDULE_AHEAD : Infinity);
      paused = needsPause ? ctx.suspend(pauseAt) : null;
      await ctx.resume();
    }
  };
  return Promise.all([rendering, remaining()]).then(([buffer]) => buffer);
}

export async function renderWav(score, { loadSample } = {}) {
  const timeline = compileSong(score);
  if (timeline.duration > EXPORT_MAX_SECONDS)
    throw new Error(
      'WAV export supports up to eight minutes. Shorten the song or raise the tempo.',
    );
  const tail = mixTail(
    score.bpm,
    score.lanes.map((lane) => lane.mix),
    timeline,
  );
  const frames = Math.ceil((timeline.duration + tail) * EXPORT_SAMPLE_RATE);
  const ctx = new OfflineAudioContext(2, frames, EXPORT_SAMPLE_RATE);
  const buffers = await loadSamples(ctx, timeline.events, loadSample);
  const mixer = createMixer(ctx, score);
  try {
    mixer.automate(0, 0, timeline.map);
    return encodeWav(await mixOffline(ctx, timeline, mixer, buffers));
  } finally {
    mixer.dispose();
  }
}
