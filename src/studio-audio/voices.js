import { sampleOffset } from '../audio/expression.js';
import { bendVoice, makeSynth, routeVoice } from '../audio/synth.js';

const PATCHES = {
  Pad: {
    oscillators: [
      ['sawtooth', 1, -7, 0.5],
      ['sawtooth', 1, 7, 0.5],
    ],
    filter: 1300,
    level: 0.22,
    attack: 0.16,
    release: 0.18,
  },
  Keys: {
    oscillators: [
      ['triangle', 1, 0, 0.78],
      ['sine', 2, 0, 0.22],
    ],
    filter: 4200,
    level: 0.33,
    attack: 0.007,
    release: 0.075,
  },
  Pluck: {
    oscillators: [
      ['triangle', 1, 0, 0.7],
      ['square', 2, 0, 0.3],
    ],
    filter: 3000,
    level: 0.28,
    attack: 0.004,
    release: 0.14,
    decay: 0.28,
  },
};

function seconds(value, fallback) {
  return Number.isFinite(value) ? Math.max(0, Math.min(5, value)) : fallback;
}

export function sampleRelease(adsr) {
  return Math.max(0.001, seconds(adsr?.release, 0.008));
}

function sampleEnvelope(note, param, time) {
  const attack = seconds(note.adsr?.attack, 0.003);
  const sustain = Math.max(0, Math.min(1, note.adsr?.sustain ?? 1));
  const decay = sustain === 1 ? 0 : Math.max(0.001, seconds(note.adsr?.decay, 0));
  const release = sampleRelease(note.adsr);
  const gate = note.offset + note.duration;
  const amplitude = note.velocity * 0.7;
  function at(age) {
    if (age < attack) return (amplitude * age) / attack;
    if (age < attack + decay) return amplitude * (1 + ((sustain - 1) * (age - attack)) / decay);
    return amplitude * sustain;
  }
  param.setValueAtTime(at(note.offset), time);
  if (attack > note.offset && attack < gate)
    param.linearRampToValueAtTime(amplitude, time + attack - note.offset);
  if (decay && attack + decay > note.offset && attack + decay < gate)
    param.linearRampToValueAtTime(amplitude * sustain, time + attack + decay - note.offset);
  param.linearRampToValueAtTime(at(gate), time + note.duration);
  param.linearRampToValueAtTime(0, time + note.duration + release);
  return note.duration + release;
}

export function createVoices(ctx, destination) {
  let classic;
  const active = new Set();

  function track(sources, nodes, end) {
    const first = sources[0];
    function finish() {
      first.onended = null;
      for (let i = 1; i < sources.length; i++) sources[i].stop();
      for (const node of sources) node.disconnect();
      for (const node of nodes) {
        node.stop?.();
        node.disconnect();
      }
      active.delete(stop);
    }
    function stop() {
      first.stop();
      finish();
    }
    active.add(stop);
    first.onended = finish;
    for (const source of sources) source.stop(end);
  }

  function sample(note, time, buffer) {
    const rate = 2 ** ((note.pitch - 60) / 12);
    let offset =
      rate * sampleOffset(note) +
      (note.sampleStart ?? 0) * Math.max(0, buffer.duration - 1 / buffer.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    if (note.loop) {
      source.loop = true;
      source.loopStart = Math.max(
        0,
        Math.min(buffer.duration - 1 / buffer.sampleRate, note.loopStart ?? 0),
      );
      source.loopEnd = buffer.duration;
      if (offset >= buffer.duration)
        offset =
          source.loopStart + ((offset - source.loopStart) % (buffer.duration - source.loopStart));
    } else if (offset >= buffer.duration) return;
    const gain = ctx.createGain();
    const duration = sampleEnvelope(note, gain.gain, time);
    source.connect(gain);
    const routing = routeVoice(ctx, gain, destination, note, time, note.duration);
    const motion = bendVoice(ctx, [source], time, note.duration, note);
    const sources = motion ? [source, motion.oscillator] : [source];
    const nodes = [gain, ...routing, motion?.depth].filter(Boolean);
    source.start(time, offset);
    track(sources, nodes, time + duration);
  }

  function patch(note, time, sound) {
    const duration = Math.min(note.duration, sound.decay ?? note.duration);
    const end = time + duration;
    const attack = Math.min(sound.attack, duration / 3);
    const release = Math.min(sound.release, duration / 2);
    const level = note.velocity * sound.level;
    const freq = 440 * 2 ** ((note.pitch - 69) / 12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(Math.max(0.0001, level), time + attack);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, level * 0.74), end - release);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(sound.filter, time);
    if (sound.decay) filter.frequency.exponentialRampToValueAtTime(380, end);
    filter.connect(gain);
    const routing = routeVoice(ctx, gain, destination, note, time, note.duration);
    const levels = [];
    const sources = sound.oscillators.map(([type, ratio, detune, amount]) => {
      const source = ctx.createOscillator();
      source.type = type;
      source.frequency.value = freq * ratio;
      source.detune.value = detune;
      const partial = ctx.createGain();
      partial.gain.value = amount;
      source.connect(partial).connect(filter);
      levels.push(partial);
      source.start(time);
      return source;
    });
    const motion = bendVoice(ctx, sources, time, duration, note);
    if (motion) sources.push(motion.oscillator);
    track(
      sources,
      [filter, gain, ...routing, motion?.depth, ...levels].filter(Boolean),
      end + 0.001,
    );
  }

  return {
    note(note, time, buffer) {
      if (note.instrument === 'Sample') sample(note, time, buffer);
      else if (PATCHES[note.instrument]) patch(note, time, PATCHES[note.instrument]);
      else {
        classic ??= makeSynth(ctx, destination);
        classic.note(note.instrument, note.pitch, note.velocity, time, note.duration, note);
      }
    },
    dispose() {
      for (const stop of active) stop();
      classic?.dispose();
    },
  };
}
