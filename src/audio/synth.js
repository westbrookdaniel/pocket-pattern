export function makeSynth(ctx) {
  const output = ctx.createGain();
  output.gain.value = 0.55;
  output.connect(ctx.destination);
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.2), ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  function note(track, pitch, velocity, time, length) {
    const gain = ctx.createGain();
    gain.connect(output);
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
      gain.gain.setValueAtTime(level * 0.8, Math.max(time + 0.005, end - 0.02));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    source.start(time);
    source.stop(end + 0.002);
    source.onended = () => {
      source.disconnect();
      filter?.disconnect();
      gain.disconnect();
    };
  }
  return { note, output, dispose: () => output.disconnect() };
}
