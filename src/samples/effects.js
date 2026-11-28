export const EFFECTS = {
  lowpass: { label: 'Low-pass filter', parameter: 'Cutoff (Hz)', min: 20, max: 16000, value: 1600 },
  highpass: {
    label: 'High-pass filter',
    parameter: 'Cutoff (Hz)',
    min: 20,
    max: 16000,
    value: 240,
  },
  bandpass: {
    label: 'Band-pass filter',
    parameter: 'Center (Hz)',
    min: 20,
    max: 16000,
    value: 1000,
  },
  comb: { label: 'Comb filter', parameter: 'Delay (ms)', min: 1, max: 40, value: 5 },
  allpass: { label: 'All-pass filter', parameter: 'Delay (ms)', min: 1, max: 40, value: 7 },
  phase: { label: 'Phase filter', parameter: 'Center (Hz)', min: 20, max: 8000, value: 750 },
  reverb: { label: 'Reverb', parameter: 'Decay (ms)', min: 100, max: 1500, value: 600 },
  flange: { label: 'Flanger', parameter: 'Rate (Hz)', min: 0.1, max: 8, value: 0.5 },
  chorus: { label: 'Chorus', parameter: 'Rate (Hz)', min: 0.1, max: 8, value: 0.8 },
};

function gain(ctx, level) {
  const node = ctx.createGain();
  node.gain.value = level;
  return node;
}

function filter(ctx, type, frequency) {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = Math.min(frequency, ctx.sampleRate * 0.49);
  node.Q.value = type === 'bandpass' ? 1.2 : 0.707;
  return node;
}

function delay(ctx, seconds) {
  const node = ctx.createDelay(0.08);
  node.delayTime.value = seconds;
  return node;
}

function effectOutput(ctx, source, effect, value) {
  const wet = gain(ctx, 1);
  if (['highpass', 'lowpass', 'bandpass'].includes(effect)) {
    source.connect(filter(ctx, effect, value)).connect(wet);
  } else if (effect === 'comb' || effect === 'allpass') {
    const delayed = delay(ctx, value / 1000);
    source.connect(delayed);
    if (effect === 'comb') {
      source.connect(gain(ctx, 0.7)).connect(wet);
      delayed.connect(gain(ctx, -0.7)).connect(wet);
    } else {
      source.connect(gain(ctx, -0.65)).connect(wet);
      delayed.connect(wet);
      delayed.connect(gain(ctx, 0.65)).connect(delayed);
    }
  } else if (effect === 'phase') {
    const first = filter(ctx, 'allpass', value * 0.6);
    const second = filter(ctx, 'allpass', value * 1.7);
    source.connect(first).connect(second).connect(gain(ctx, 0.5)).connect(wet);
    source.connect(gain(ctx, 0.5)).connect(wet);
  } else if (effect === 'reverb') {
    const convolver = ctx.createConvolver();
    const impulse = ctx.createBuffer(
      2,
      Math.round((value * ctx.sampleRate) / 1000),
      ctx.sampleRate,
    );
    let seed = 107489;
    for (let c = 0; c < impulse.numberOfChannels; c++) {
      const samples = impulse.getChannelData(c);
      for (let i = 0; i < samples.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        samples[i] = (seed / 2147483648 - 1) * (1 - i / samples.length) ** 3;
      }
    }
    convolver.buffer = impulse;
    source.connect(convolver).connect(gain(ctx, 0.55)).connect(wet);
    source.connect(gain(ctx, 0.8)).connect(wet);
  } else {
    const flange = effect === 'flange';
    const delayed = delay(ctx, flange ? 0.003 : 0.019);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = value;
    lfo.connect(gain(ctx, flange ? 0.0025 : 0.005)).connect(delayed.delayTime);
    source
      .connect(delayed)
      .connect(gain(ctx, flange ? 0.5 : 0.4))
      .connect(wet);
    source.connect(gain(ctx, 0.65)).connect(wet);
    lfo.start();
  }
  return wet;
}

export async function processEffect(sample, effect, value) {
  const config = EFFECTS[effect];
  if (
    !Object.hasOwn(EFFECTS, effect) ||
    !Number.isFinite(value) ||
    value < config.min ||
    value > config.max
  )
    throw Error('Enter a value in range for this effect.');
  const { start, end, rate, channels } = sample;
  const length = end - start;
  const ctx = new OfflineAudioContext(channels.length, length, rate);
  const input = ctx.createBuffer(channels.length, length, rate);
  channels.forEach((channel, index) => input.copyToChannel(channel.subarray(start, end), index));
  const source = ctx.createBufferSource();
  source.buffer = input;
  effectOutput(ctx, source, effect, value).connect(ctx.destination);
  source.start();
  const rendered = await ctx.startRendering();
  const blend = Math.max(1, Math.round(rate * 0.004));
  const edited = channels.map((channel, index) => {
    const output = channel.slice();
    const processed = rendered.getChannelData(index);
    for (let i = 0; i < length; i++) {
      const fadeIn = start ? i / blend : 1;
      const fadeOut = end < sample.frames ? (length - 1 - i) / blend : 1;
      const mix = Math.min(1, fadeIn, fadeOut);
      output[start + i] += mix * (processed[i] - output[start + i]);
      if (!Number.isFinite(output[start + i]))
        throw Error('This effect would produce invalid audio.');
    }
    return output;
  });
  return { ...sample, channels: edited };
}

export function applyEnvelope(param, adsr, start, duration = Infinity) {
  if (!adsr) return;
  const { attack, decay, sustain, release } = adsr;
  const sustainAt = attack + decay;
  const releaseAt = Math.max(0, duration - release);
  if (attack) {
    param.setValueAtTime(0, start);
    param.linearRampToValueAtTime(
      Math.min(1, releaseAt / attack),
      start + Math.min(attack, releaseAt),
    );
  } else param.setValueAtTime(1, start);
  if (decay && releaseAt > attack) {
    const at = Math.min(sustainAt, releaseAt);
    const level = 1 - (1 - sustain) * ((at - attack) / decay);
    param.linearRampToValueAtTime(level, start + at);
  } else if (!decay && releaseAt >= attack) param.setValueAtTime(sustain, start + attack);
  if (Number.isFinite(duration) && release) {
    const level =
      attack > releaseAt
        ? releaseAt / attack
        : decay && sustainAt > releaseAt
          ? 1 - (1 - sustain) * ((releaseAt - attack) / decay)
          : sustain;
    param.setValueAtTime(level, start + releaseAt);
    param.linearRampToValueAtTime(0, start + duration);
  }
}
