import { compileSong } from './timeline.js';
import { createMixer } from './mixer.js';
import { loadSamples } from './load-samples.js';

// Every player schedules against the same musical clock, including after sample decoding.
export async function playJam(ctx, score, { grid, loadSample, loop, onEnd, cancelled }) {
  const { events } = compileSong(score);
  const buffers = await loadSamples(ctx, events, loadSample);
  if (cancelled()) return null;
  const gate = ctx.createGain();
  gate.connect(ctx.destination);
  const mixer = createMixer(ctx, score, false, gate);
  const launch = grid.next(),
    period = score.bars * 4;
  let cycle = 0,
    index = 0,
    endBeat = loop ? Infinity : launch + period;
  let stopped = false,
    timer;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    mixer.dispose();
    gate.disconnect();
  }
  function update() {
    const now = ctx.currentTime;
    if (ctx.state === 'closed') {
      stop();
      return;
    }
    if (grid.beatAt(now) >= endBeat) {
      stop();
      onEnd?.(endBeat);
      return;
    }
    const currentCycle = Math.floor((grid.beatAt(now) - launch) / period);
    if (currentCycle > cycle) {
      cycle = currentCycle;
      index = 0;
    }
    while (events.length) {
      const event = events[index];
      const beat = launch + cycle * period + event.step / 4;
      if (beat >= endBeat) return;
      const time = grid.timeAt(beat);
      if (time >= now + 0.075) return;
      const duration = grid.timeAt(beat + event.length / 4) - time;
      const late = Math.max(0, now - time);
      if (duration > late)
        mixer.note(
          { ...event, duration: duration - late, fullDuration: duration, offset: late },
          Math.max(now, time),
          buffers.get(event.sampleId),
        );
      if (++index === events.length) {
        index = 0;
        cycle++;
      }
    }
  }
  update();
  if (!stopped) timer = setInterval(update, 18);
  return {
    launch,
    stop,
    position: (atBeat = grid.beatAt(ctx.currentTime)) =>
      (Math.max(0, atBeat - launch) % period) / 4,
    setMix: (id, mix, beat) => {
      const time =
        beat === undefined ? ctx.currentTime : Math.max(ctx.currentTime, grid.timeAt(beat));
      const lane = mixer.setMix(id, mix, time);
      if (lane)
        for (const strip of lane.strips) strip.params.volume.setValueAtTime(lane.mix.volume, time);
    },
    resume() {
      endBeat = loop ? Infinity : launch + period;
      gate.gain.cancelScheduledValues(ctx.currentTime);
      gate.gain.setValueAtTime(1, ctx.currentTime);
    },
    finish(beat) {
      endBeat = Math.min(endBeat, beat);
      gate.gain.setValueAtTime(0, grid.timeAt(endBeat));
    },
  };
}
