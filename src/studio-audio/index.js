import { loadSamples } from './load-samples.js';
import { createMixer, mixHistory, mixTail } from './mixer.js';
import { compileSong, songPosition } from './timeline.js';
import { sampleRelease } from './voices.js';
import { WAV_CHUNK_FRAMES, wavChunks, wavHeader } from './wav.js';

const SCHEDULE_AHEAD = 0.25;
const EXPORT_SAMPLE_RATE = 44100;
const EXPORT_BLOCK_FRAMES = 24 * EXPORT_SAMPLE_RATE;
const EXPORT_CHUNK_SECONDS = 8;
const SAMPLE_CACHE_LIMIT = 64 * 1024 * 1024;

export async function playSong(
  ctx,
  score,
  {
    loadSample,
    onEnd,
    metering = false,
    startBar = 0,
    endBar = score.bars,
    loop = false,
    startAt,
    resumePosition,
  } = {},
) {
  const timeline = compileSong(score, startBar, endBar);
  if (ctx.state === 'closed') throw new Error('The audio player is closed.');
  if (ctx.state !== 'running') await ctx.resume();
  const buffers = await loadSamples(ctx, timeline.events, loadSample);
  const mixer = createMixer(ctx, score, metering);
  // Align an edited score to the running clock after its samples have loaded.
  const resume = resumePosition?.();
  const elapsed =
    resume == null
      ? 0
      : Math.min(
          timeline.duration - 0.001,
          Math.max(0, timeline.map.secondsAt(resume) - timeline.map.secondsAt(timeline.startBar)),
        );
  const start =
    (resume == null ? (startAt?.() ?? ctx.currentTime + 0.06) : ctx.currentTime) - elapsed;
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
  const span = (timeline.bars - timeline.startBar) * 4;
  const firstTime = timeline.map.secondsAt(timeline.startBar);
  const firstBeatLength = timeline.map.secondsAt(timeline.startBar + 0.25) - firstTime;
  return {
    beats: {
      beatAt(time) {
        const elapsed = time - start;
        if (elapsed < 0) return elapsed / firstBeatLength;
        const cycle = Math.floor(elapsed / timeline.duration);
        return (
          cycle * span +
          4 *
            (timeline.map.barAt(firstTime + elapsed - cycle * timeline.duration) -
              timeline.startBar)
        );
      },
      timeAt(beat) {
        if (beat < 0) return start + beat * firstBeatLength;
        const cycle = Math.floor(beat / span);
        return (
          start +
          cycle * timeline.duration +
          timeline.map.secondsAt(timeline.startBar + (beat - cycle * span) / 4) -
          firstTime
        );
      },
    },
    stop,
    position,
    levels: mixer.levels,
    channelLevel: mixer.channelLevel,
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

function mixOffline(ctx, events, duration, mixer, buffers) {
  let index = 0;
  function scheduleUntil(time) {
    while (index < events.length && events[index].time < time) {
      const note = events[index++];
      mixer.note(note, note.time, buffers.get(note.sampleId));
    }
  }
  if (events.length <= 1024 || duration <= EXPORT_CHUNK_SECONDS || !ctx.suspend) {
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
      const needsPause = pauseAt < duration && index < events.length;
      scheduleUntil(needsPause ? pauseAt + SCHEDULE_AHEAD : Infinity);
      paused = needsPause ? ctx.suspend(pauseAt) : null;
      await ctx.resume();
    }
  };
  return Promise.all([rendering, remaining()]).then(([buffer]) => buffer);
}

function sampleCache(loader) {
  const entries = new Map();
  let bytes = 0;
  return async (ctx, id) => {
    const hit = entries.get(id);
    if (hit) {
      entries.delete(id);
      entries.set(id, hit);
      return hit.buffer;
    }
    const buffer = await loader?.(ctx, id);
    if (!buffer) return buffer;
    const size = buffer.numberOfChannels * buffer.length * 4;
    if (size > SAMPLE_CACHE_LIMIT) return buffer;
    while (bytes + size > SAMPLE_CACHE_LIMIT && entries.size) {
      const oldest = entries.keys().next().value;
      bytes -= entries.get(oldest).size;
      entries.delete(oldest);
    }
    entries.set(id, { buffer, size });
    bytes += size;
    return buffer;
  };
}

function eventSpan(note) {
  if (!note.modulator) {
    if (note.instrument === 'Drums') return 0.175;
    if (note.instrument === 'Pluck') return Math.min(note.duration, 0.28) + 0.002;
    if (note.instrument === 'Sample') return note.duration + sampleRelease(note.adsr);
  }
  return Math.max(note.duration, 0.04) + 0.005;
}

function startIndex(events, time) {
  let lo = 0,
    hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (events[mid].time < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function offlineRenderer(score, timeline, loadSample) {
  const history = mixHistory(score.bpm, score, timeline);
  const spans = timeline.events.map(eventSpan);
  const longest = spans.reduce((max, duration) => Math.max(max, duration), 0);
  const sampleRate = EXPORT_SAMPLE_RATE;
  const cached = sampleCache(loadSample);

  return async function renderBlock(first, length) {
    const endFrame = first + length;
    const start = Math.max(0, first / sampleRate - history);
    const end = endFrame / sampleRate;
    const events = [];
    for (let i = startIndex(timeline.events, start - longest); i < timeline.events.length; i++) {
      const note = timeline.events[i];
      if (note.time >= end) break;
      if (note.time + spans[i] > start) events.push(note);
    }
    if (!events.length) return null;

    // Start any held voice at its original onset and replay the effect history before the crop.
    const originFrame = Math.max(0, Math.floor(Math.min(start, events[0].time) * sampleRate));
    const origin = originFrame / sampleRate;
    const local = events.map((note) => ({ ...note, time: note.time - origin }));
    const byLane = new Map();
    for (const note of local) {
      if (!byLane.has(note.laneId)) byLane.set(note.laneId, []);
      byLane.get(note.laneId).push(note);
    }
    const lanes = score.lanes.map((lane) => ({ ...lane, events: byLane.get(lane.id) ?? [] }));
    const ctx = new OfflineAudioContext(2, endFrame - originFrame, sampleRate);
    const buffers = await loadSamples(ctx, local, cached);
    const mixer = createMixer(ctx, { ...score, lanes });
    try {
      const map = timeline.map;
      mixer.automate(map.barAt(origin), 0, map, undefined, map.barAt(end), origin);
      const buffer = await mixOffline(ctx, local, end - origin, mixer, buffers);
      return { buffer, offset: first - originFrame };
    } finally {
      mixer.dispose();
    }
  };
}

export async function renderBar(score, bar, { loadSample, count = 1 } = {}) {
  if (
    !Number.isInteger(bar) ||
    bar < 0 ||
    bar + count > score.bars ||
    !Number.isInteger(count) ||
    count < 1
  )
    throw new Error('Choose a bar inside the song.');
  const timeline = compileSong(score);
  const sampleRate = EXPORT_SAMPLE_RATE;
  const first = Math.round(timeline.map.secondsAt(bar) * sampleRate);
  const length = Math.round(timeline.map.secondsAt(bar + count) * sampleRate) - first;
  const block = await offlineRenderer(score, timeline, loadSample)(first, length);
  const output = new AudioBuffer({ numberOfChannels: 2, length, sampleRate });
  if (block)
    for (let channel = 0; channel < 2; channel++)
      output.copyToChannel(
        block.buffer.getChannelData(channel).subarray(block.offset, block.offset + length),
        channel,
      );
  return output;
}

export async function renderWav(score, { loadSample, onProgress, writable } = {}) {
  const timeline = compileSong(score);
  const tail = mixTail(
    score.bpm,
    score.lanes.map((lane) => lane.mix),
    timeline,
    score.master,
  );
  const frames = Math.ceil((timeline.duration + tail) * EXPORT_SAMPLE_RATE);
  const header = wavHeader(frames, EXPORT_SAMPLE_RATE);
  const renderBlock = offlineRenderer(score, timeline, loadSample);
  const writer = writable?.getWriter();
  const parts = writer ? null : [header];
  const silent = new Uint8Array(WAV_CHUNK_FRAMES * 4);
  const silentBlob = writer ? null : new Blob([silent]);
  try {
    onProgress?.(0);
    if (writer) await writer.write(header);
    for (let first = 0; first < frames; first += EXPORT_BLOCK_FRAMES) {
      const length = Math.min(EXPORT_BLOCK_FRAMES, frames - first);
      const block = await renderBlock(first, length);
      if (block) {
        for (const chunk of wavChunks(block.buffer, block.offset, length)) {
          if (writer) await writer.write(chunk.slice());
          else parts.push(new Blob([chunk]));
        }
      } else {
        for (let offset = 0; offset < length; offset += WAV_CHUNK_FRAMES) {
          const bytes = Math.min(WAV_CHUNK_FRAMES, length - offset) * 4;
          if (writer) await writer.write(silent.subarray(0, bytes));
          else parts.push(bytes === silent.length ? silentBlob : silentBlob.slice(0, bytes));
        }
      }
      onProgress?.((first + length) / frames);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (writer) await writer.close();
    else return new Blob(parts, { type: 'audio/wav' });
  } catch (error) {
    if (writer) await writer.abort(error).catch(() => {});
    throw error;
  } finally {
    writer?.releaseLock();
  }
}
