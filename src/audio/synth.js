export function panVoice(ctx, source, destination, pan) {
  if (!pan) {
    source.connect(destination);
    return null;
  }
  const panner = ctx.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));
  source.connect(panner).connect(destination);
  return panner;
}

export function bendVoice(ctx, sources, time, duration, expression = {}) {
  const { bend = 0, vibrato = 0, offset = 0, fullDuration = duration } = expression;
  if (bend) {
    for (const { detune } of sources) {
      const tuning = detune.value;
      const end = Math.min(duration, fullDuration - offset);
      detune.setValueAtTime(tuning + 100 * bend * offset / fullDuration, time);
      if (end > 0)
        detune.linearRampToValueAtTime(tuning + 100 * bend * (offset + end) / fullDuration, time + end);
    }
  }
  if (!vibrato) return null;
  const oscillator = ctx.createOscillator();
  oscillator.frequency.value = 5.2;
  const depth = ctx.createGain();
  depth.gain.value = 55 * Math.max(0, Math.min(1, vibrato));
  oscillator.connect(depth);
  for (const source of sources) depth.connect(source.detune);
  oscillator.start(time);
  return { oscillator, depth };
}

export function makeSynth(ctx, destination = ctx.destination) {
  const output = ctx.createGain();
  output.gain.value = 0.55;
  output.connect(destination);
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.2), ctx.sampleRate);
  const data = noise.getChannelData(0);
  let seed = 7143;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed / 2147483648 - 1;
  }
  const active = new Set();
  function note(track, pitch, velocity, time, length, expression) {
    const gain = ctx.createGain();
    const panner = panVoice(ctx, gain, output, expression?.pan);
    let source, end, filter;
    if (track === 'Drums' && pitch !== 36) {
      source = ctx.createBufferSource();
      source.buffer = noise;
      filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = pitch === 42 ? 6200 : 1100;
      source.connect(filter);
      filter.connect(gain);
      end = time + (pitch === 42 ? 0.055 : 0.14);
    } else {
      source = ctx.createOscillator();
      source.type = track === 'Lead' ? 'square' : track === 'Bass' ? 'triangle' : 'sine';
      let freq = 440 * 2 ** ((pitch - 69) / 12);
      if (track === 'Drums') freq = 135;
      if (track === 'Click') freq = pitch === 1 ? 1200 : 800;
      source.frequency.setValueAtTime(freq, time);
      if (track === 'Drums') source.frequency.exponentialRampToValueAtTime(43, time + 0.16);
      end =
        time +
        (track === 'Drums' ? 0.17 : track === 'Click' ? 0.04 : Math.max(0.04, length * 0.94));
      source.connect(gain);
    }
    const level = velocity * (track === 'Lead' ? 0.19 : track === 'Click' ? 0.24 : 0.48);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, level), time + 0.004);
    if (track === 'Lead' || track === 'Bass')
      gain.gain.setValueAtTime(Math.max(0.0001, level * 0.8), Math.max(time + 0.005, end - 0.02));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    const vibrato = bendVoice(ctx, [source], time, end - time, expression);
    source.start(time);
    source.stop(end + 0.002);
    vibrato?.oscillator.stop(end + 0.002);
    function cleanUp() {
      source.disconnect();
      filter?.disconnect();
      gain.disconnect();
      panner?.disconnect();
      vibrato?.oscillator.disconnect();
      vibrato?.depth.disconnect();
      active.delete(stop);
    }
    function stop() {
      source.onended = null;
      source.stop();
      vibrato?.oscillator.stop();
      cleanUp();
    }
    active.add(stop);
    source.onended = cleanUp;
  }
  return {
    note,
    output,
    dispose() {
      for (const stop of active) stop();
      output.disconnect();
    },
  };
}
