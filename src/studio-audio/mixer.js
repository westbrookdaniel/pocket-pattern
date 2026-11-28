import { AUTOMATED_PARAMS, automationCurve, curveValue, normalizeMix } from './timeline.js';
import { createVoices, sampleRelease } from './voices.js';

const REVERB_DURATION = 1.35;
const DELAY_FEEDBACK = 0.34;
const delayTime = (bpm) => 45 / bpm;

export function mixTail(bpm, mixes, timeline) {
  const delayTail = mixes.some((mix) => mix?.delay > 0) ? delayTime(bpm) * 6 : 0;
  const reverbTail = mixes.some((mix) => mix?.reverb > 0) ? REVERB_DURATION : 0;
  let release = 0.2;
  for (const note of timeline.events) {
    if (note.instrument === 'Sample' && note.adsr)
      release = Math.max(
        release,
        note.time + note.duration + sampleRelease(note.adsr) - timeline.duration + 0.02,
      );
  }
  return Math.max(delayTail, reverbTail) + release;
}

function impulseResponse(ctx) {
  const length = Math.ceil(ctx.sampleRate * REVERB_DURATION);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  let seed = 40961;
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 2147483648 - 1) * (1 - i / length) ** 3;
    }
  }
  return impulse;
}

export function createMixer(ctx, score, metering = false) {
  const master = ctx.createGain();
  master.gain.value = 0.85;
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -10;
  compressor.knee.value = 9;
  compressor.ratio.value = 10;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.16;
  master.connect(compressor).connect(ctx.destination);

  const meters = metering ? [ctx.createAnalyser(), ctx.createAnalyser()] : [];
  const splitter = metering ? ctx.createChannelSplitter(2) : null;
  const samples = new Float32Array(256);
  if (splitter) {
    compressor.connect(splitter);
    meters.forEach((meter, i) => {
      meter.fftSize = samples.length;
      splitter.connect(meter, i);
    });
  }
  const echo = ctx.createDelay(Math.max(2, delayTime(score.bpm)));
  echo.delayTime.value = delayTime(score.bpm);
  const echoFilter = ctx.createBiquadFilter();
  echoFilter.type = 'lowpass';
  echoFilter.frequency.value = 3900;
  const feedback = ctx.createGain();
  feedback.gain.value = DELAY_FEEDBACK;
  const echoReturn = ctx.createGain();
  echoReturn.gain.value = 0.58;
  echo.connect(echoFilter).connect(feedback).connect(echo);
  echoFilter.connect(echoReturn).connect(master);

  const space = ctx.createConvolver();
  space.buffer = impulseResponse(ctx);
  const spaceReturn = ctx.createGain();
  spaceReturn.gain.value = 0.55;
  space.connect(spaceReturn).connect(master);

  const lanes = new Map();
  for (const spec of score.lanes) {
    const mix = normalizeMix(spec.mix);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = mix.cutoff;
    filter.Q.value = 0;
    const stereo = ctx.createStereoPanner();
    stereo.pan.value = mix.pan;
    const fader = ctx.createGain();
    fader.gain.value = mix.volume;
    const enabled = ctx.createGain();
    filter.connect(stereo).connect(fader).connect(enabled).connect(master);
    const delay = ctx.createGain();
    delay.gain.value = mix.delay;
    enabled.connect(delay).connect(echo);
    const reverb = ctx.createGain();
    reverb.gain.value = mix.reverb;
    enabled.connect(reverb).connect(space);
    const params = { volume: fader.gain, pan: stereo.pan, cutoff: filter.frequency };
    lanes.set(spec.id, {
      mix,
      automation: spec.automation ?? [],
      params,
      enabled: enabled.gain,
      delay: delay.gain,
      reverb: reverb.gain,
      voices: createVoices(ctx, filter),
      nodes: [filter, stereo, fader, enabled, delay, reverb],
    });
  }

  function updateEnabled(time) {
    const solo = [...lanes.values()].some((lane) => lane.mix.solo);
    for (const lane of lanes.values()) {
      const enabled = Number(!lane.mix.mute && (!solo || lane.mix.solo));
      if (time === undefined) lane.enabled.value = enabled;
      else lane.enabled.setTargetAtTime(enabled, time, 0.008);
    }
  }

  updateEnabled();

  return {
    levels() {
      return meters.map((m) => {
        m.getFloatTimeDomainData(samples);
        let peak = 0;
        for (const v of samples) peak = Math.max(peak, Math.abs(v));
        return peak;
      });
    },
    note(note, time, sample) {
      lanes.get(note.laneId).voices.note(note, time, sample);
    },
    automate(atBar, time, map, lanesToAutomate = lanes.values()) {
      for (const lane of lanesToAutomate) {
        for (const key of AUTOMATED_PARAMS) {
          const points = automationCurve(lane.automation, key, lane.mix[key], score.bars);
          const param = lane.params[key];
          param.setValueAtTime(curveValue(points, atBar), time);
          const boundaries = new Set([
            ...points.map(([bar]) => bar),
            ...(score.master ?? []).map((p) => p.bar),
          ]);
          for (const bar of [...boundaries].sort((a, b) => a - b)) {
            const value = curveValue(points, bar);
            if (bar > atBar)
              param.linearRampToValueAtTime(
                value,
                time + map.secondsAt(bar) - map.secondsAt(atBar),
              );
          }
        }
      }
    },
    setMix(id, mix, time) {
      const lane = lanes.get(id);
      if (!lane) return;
      lane.mix = normalizeMix({ ...lane.mix, ...mix });
      lane.delay.setTargetAtTime(lane.mix.delay, time, 0.008);
      lane.reverb.setTargetAtTime(lane.mix.reverb, time, 0.008);
      updateEnabled(time);
      for (const param of Object.values(lane.params)) param.cancelScheduledValues(time);
      return lane;
    },
    dispose() {
      splitter?.disconnect();
      for (const meter of meters) meter.disconnect();
      for (const lane of lanes.values()) {
        lane.voices.dispose();
        for (const node of lane.nodes) node.disconnect();
      }
      for (const node of [
        master,
        compressor,
        echo,
        echoFilter,
        feedback,
        echoReturn,
        space,
        spaceReturn,
      ])
        node.disconnect();
    },
    tail(timeline) {
      return mixTail(
        score.bpm,
        [...lanes.values()].map((lane) => lane.mix),
        timeline,
      );
    },
  };
}
