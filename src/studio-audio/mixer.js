import { bendVoice } from '../audio/synth.js';
import {
  createMasterReverb,
  impulseResponse,
  LANE_REVERB_DURATION,
  masterReverbTail,
} from './master-reverb.js';
import {
  AUTOMATED_PARAMS,
  automationCurve,
  curveValue,
  masterRanges,
  normalizeMix,
  scheduleMaster,
} from './timeline.js';
import { createVoices, sampleRelease } from './voices.js';

const DELAY_FEEDBACK = 0.34;
const delayTime = (bpm) => 45 / bpm;

export function mixTail(bpm, mixes, timeline, master = []) {
  const echo =
    mixes.some((mix) => mix?.delay > 0) || timeline.events.some((note) => note.effect === 'echo');
  const reverb =
    mixes.some((mix) => mix?.reverb > 0) ||
    timeline.events.some((note) => note.effect === 'reverb' || note.subdivision === 'reverb');
  let release = 0.2;
  for (const note of timeline.events) {
    if (!note.modulator && note.instrument === 'Sample' && note.adsr)
      release = Math.max(
        release,
        note.time + note.duration + sampleRelease(note.adsr) - timeline.duration + 0.02,
      );
  }
  return (
    Math.max(
      echo ? delayTime(bpm) * 6 : 0,
      reverb ? LANE_REVERB_DURATION : 0,
      masterReverbTail(master),
    ) + release
  );
}

export function mixHistory(bpm, score, timeline) {
  const echo =
    score.lanes.some((lane) => lane.mix?.delay) ||
    timeline.events.some((note) => note.effect === 'echo');
  return Math.max(2, echo ? delayTime(bpm) * 12 : 0, masterReverbTail(score.master, 0.00001) + 0.5);
}

function routeFor(note) {
  if (note.subdivision === 'reverb') return note.effect === 'echo' ? 'echo reverb' : 'reverb';
  if (note.effect === 'echo') return 'dry echo';
  if (note.effect === 'reverb') return 'dry reverb';
  return 'dry';
}

function amplitudeControl(ctx) {
  const shaper = ctx.createWaveShaper();
  // Contributions only attenuate. Clamp overlapping modulators to zero instead of inverting the carrier.
  shaper.curve = Float32Array.from([-1, 0, 1], (sample) => Math.max(0, sample));
  const bias = ctx.createConstantSource();
  bias.offset.value = 1;
  bias.connect(shaper);
  bias.start();
  const active = new Set();
  return {
    connect(param) {
      param.value = 0;
      shaper.connect(param);
    },
    note(note, at) {
      const oscillator = ctx.createOscillator();
      oscillator.frequency.value = 440 * 2 ** ((note.pitch - 69) / 12);
      const floor = ctx.createConstantSource();
      floor.offset.value = -1;
      const depth = ctx.createGain();
      const fade = Math.min(0.003, note.duration / 3);
      const end = at + note.duration;
      depth.gain.setValueAtTime(0, at);
      depth.gain.linearRampToValueAtTime(note.velocity / 2, at + fade);
      depth.gain.setValueAtTime(note.velocity / 2, end - fade);
      depth.gain.linearRampToValueAtTime(0, end);
      oscillator.connect(depth);
      floor.connect(depth);
      depth.connect(shaper);
      const motion = bendVoice(ctx, [oscillator], at, note.duration, note);
      function finish() {
        oscillator.onended = null;
        for (const node of [oscillator, floor, depth, motion?.oscillator, motion?.depth])
          node?.disconnect();
        active.delete(stop);
      }
      function stop() {
        oscillator.stop();
        floor.stop();
        motion?.oscillator.stop();
        finish();
      }
      active.add(stop);
      oscillator.onended = finish;
      oscillator.start(at);
      floor.start(at);
      oscillator.stop(end);
      floor.stop(end);
      motion?.oscillator.stop(end);
    },
    dispose() {
      for (const stop of active) stop();
      bias.stop();
      bias.disconnect();
      shaper.disconnect();
    },
  };
}

function strip(ctx, mix, modulation, output) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = mix.cutoff;
  filter.Q.value = 0;
  const stereo = ctx.createStereoPanner();
  stereo.pan.value = mix.pan;
  const fader = ctx.createGain();
  fader.gain.value = mix.volume;
  const enabled = ctx.createGain();
  filter.connect(stereo).connect(fader);
  const nodes = [filter, stereo, fader, enabled];
  if (modulation) {
    const amplitude = ctx.createGain();
    modulation.connect(amplitude.gain);
    fader.connect(amplitude).connect(enabled);
    nodes.push(amplitude);
  } else fader.connect(enabled);
  enabled.connect(output);
  return {
    filter,
    enabled,
    nodes,
    params: { volume: fader.gain, pan: stereo.pan, cutoff: filter.frequency },
  };
}

function laneGraph(ctx, spec, outputs) {
  const mix = normalizeMix(spec.mix);
  const events = spec.events ?? [];
  const modulation = events.some((note) => note.modulator) ? amplitudeControl(ctx) : null;
  const routeKeys = new Set(['dry', ...events.filter((note) => !note.modulator).map(routeFor)]);
  const needsEcho = [...routeKeys].some((key) => key.includes('echo'));
  const needsReverb = [...routeKeys].some((key) => key.includes('reverb'));
  const dry = strip(ctx, mix, modulation, outputs.dry);
  const strips = [dry];
  const nodes = [];
  const delay = ctx.createGain();
  delay.gain.value = mix.delay;
  dry.enabled.connect(delay).connect(outputs.echo);
  const reverb = ctx.createGain();
  reverb.gain.value = mix.reverb;
  dry.enabled.connect(reverb).connect(outputs.reverb);
  nodes.push(delay, reverb);
  const inputs = { dry: dry.filter };
  for (const [needed, key, amount] of [
    [needsEcho, 'echo', 0.82],
    [needsReverb, 'reverb', 0.9],
  ]) {
    if (!needed) continue;
    const send = ctx.createGain();
    send.gain.value = amount;
    send.connect(outputs[key]);
    nodes.push(send);
    const wet = strip(ctx, mix, modulation, send);
    strips.push(wet);
    inputs[key] = wet.filter;
  }
  const voices = new Map();
  for (const key of routeKeys) {
    const parts = key.split(' ');
    let destination = inputs[parts[0]];
    if (parts.length > 1) {
      destination = ctx.createGain();
      for (const part of parts) destination.connect(inputs[part]);
      nodes.push(destination);
    }
    voices.set(key, createVoices(ctx, destination));
  }
  return {
    mix,
    automation: spec.automation ?? [],
    strips,
    nodes,
    voices,
    modulation,
    delay,
    reverb,
  };
}

function scheduleLane(param, points, from, until, map, toTime) {
  param.setValueAtTime(curveValue(points, from), toTime(from));
  const end = points.at(-1)[0];
  if (end <= from) return;
  const last = Math.min(end, until);
  const breaks = new Set([last, ...points.map(([bar]) => bar), ...map.breaksBetween(from, last)]);
  for (const bar of [...breaks].sort((a, b) => a - b))
    if (bar > from && bar <= last)
      param.linearRampToValueAtTime(curveValue(points, bar), toTime(bar));
}

export function createMixer(ctx, score, metering = false, output = ctx.destination) {
  const master = ctx.createGain();
  master.gain.value = 0.85;
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -10;
  compressor.knee.value = 9;
  compressor.ratio.value = 10;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.16;
  master.connect(compressor).connect(output);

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
  const dry = ctx.createGain();
  dry.connect(master);

  const automation = score.master ?? [];
  const volumeRanges = masterRanges(automation, 'volume');
  const masterReverb = createMasterReverb(ctx, automation, dry, master);
  const lanes = new Map(
    score.lanes.map((spec) => [spec.id, laneGraph(ctx, spec, { dry, echo, reverb: space })]),
  );

  const channelMeters = new Map();
  const channelSamples = new Float32Array(2048);
  if (metering) {
    for (const [id, lane] of lanes) {
      const taps = lane.strips.map((strip) => {
        const meter = ctx.createAnalyser();
        meter.fftSize = channelSamples.length;
        strip.enabled.connect(meter);
        lane.nodes.push(meter);
        return meter;
      });
      channelMeters.set(id, taps);
    }
  }
  function peak(meter, buffer) {
    meter.getFloatTimeDomainData(buffer);
    let level = 0;
    for (const sample of buffer) level = Math.max(level, Math.abs(sample));
    return level;
  }
  function updateEnabled(time) {
    const solo = [...lanes.values()].some((lane) => lane.mix.solo);
    for (const lane of lanes.values()) {
      const enabled = Number(!lane.mix.mute && (!solo || lane.mix.solo));
      for (const strip of lane.strips) {
        if (time === undefined) strip.enabled.gain.value = enabled;
        else strip.enabled.gain.setTargetAtTime(enabled, time, 0.008);
      }
    }
  }
  updateEnabled();

  return {
    levels() {
      return meters.map((meter) => peak(meter, samples));
    },
    channelLevel(id) {
      let level = 0;
      for (const tap of channelMeters.get(id) ?? [])
        level = Math.max(level, peak(tap, channelSamples));
      return level;
    },
    note(note, time, sample) {
      const lane = lanes.get(note.laneId);
      if (note.modulator) lane.modulation.note(note, time);
      else lane.voices.get(routeFor(note)).note(note, time, sample);
    },
    automate(atBar, time, map, subset, until = score.bars, origin = map.secondsAt(atBar)) {
      const toTime = (bar) => Math.max(time, time + map.secondsAt(bar) - origin);
      if (!subset) {
        scheduleMaster(master.gain, volumeRanges, 1, 0.85, atBar, until, map, toTime);
        masterReverb?.automate(atBar, until, map, toTime);
      }
      for (const lane of subset ?? lanes.values()) {
        for (const key of AUTOMATED_PARAMS) {
          const points = automationCurve(lane.automation, key, lane.mix[key], score.bars);
          for (const strip of lane.strips)
            scheduleLane(strip.params[key], points, atBar, until, map, toTime);
        }
      }
    },
    setMix(id, mix, time) {
      const lane = lanes.get(id);
      if (!lane) return;
      lane.mix = normalizeMix({ ...lane.mix, ...mix });
      lane.delay.gain.setTargetAtTime(lane.mix.delay, time, 0.008);
      lane.reverb.gain.setTargetAtTime(lane.mix.reverb, time, 0.008);
      updateEnabled(time);
      for (const strip of lane.strips)
        for (const param of Object.values(strip.params)) param.cancelScheduledValues(time);
      return lane;
    },
    dispose() {
      splitter?.disconnect();
      for (const meter of meters) meter.disconnect();
      for (const lane of lanes.values()) {
        for (const voices of lane.voices.values()) voices.dispose();
        lane.modulation?.dispose();
        for (const strip of lane.strips) for (const node of strip.nodes) node.disconnect();
        for (const node of lane.nodes) node.disconnect();
      }
      masterReverb?.dispose();
      for (const node of [
        dry,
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
        automation,
      );
    },
  };
}
