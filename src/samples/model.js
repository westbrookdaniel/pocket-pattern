export const MAX_SECONDS = 30;
export const SAMPLE_RATES = [44100, 22050, 11025];
export const PITCH_LIMIT = 12;
export const DEFAULT_ADSR = { attack: 0, decay: 0, sustain: 1, release: 0 };
const MAX_NAME = 80;
const MAX_RATE = 96000;
const MIN_RATE = 8000;
const byteOrder = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

function validId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

export const MAX_OWNED_SAMPLES = 2048;
export function validOwnedSamples(ids) {
  return (
    ids === undefined ||
    (Array.isArray(ids) &&
      ids.length <= MAX_OWNED_SAMPLES &&
      new Set(ids).size === ids.length &&
      ids.every(validId))
  );
}

function validAudio(rate, frames, channels) {
  return (
    Number.isInteger(rate) &&
    rate >= MIN_RATE &&
    rate <= MAX_RATE &&
    Number.isInteger(frames) &&
    frames >= 1 &&
    frames <= MAX_SECONDS * rate &&
    Array.isArray(channels) &&
    channels.length >= 1 &&
    channels.length <= 2
  );
}

function validName(name) {
  return typeof name === 'string' && name.trim() !== '' && name.length <= MAX_NAME;
}

export function createSample(name, rate, channels, id = crypto.randomUUID()) {
  const frames = channels?.[0]?.length;
  if (!validId(id) || !validName(name)) throw Error('Enter a sample name up to 80 characters.');
  if (
    !validAudio(rate, frames, channels) ||
    channels.some((channel) => !(channel instanceof Float32Array) || channel.length !== frames)
  )
    throw Error('Choose a mono or stereo clip up to 30 seconds long.');
  if (channels.some((channel) => channel.some((value) => !Number.isFinite(value))))
    throw Error('The clip contains invalid audio.');
  return {
    id,
    name,
    rate,
    frames,
    channels,
    start: 0,
    end: frames,
    reverse: false,
    normalize: false,
    pitch: 0,
    loop: false,
  };
}

function validEdits(sample) {
  const { name, frames, start, end, reverse, normalize, pitch, loop, loopPoint, adsr } = sample;
  return (
    validName(name) &&
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    end <= frames &&
    start < end &&
    Number.isInteger(pitch) &&
    Math.abs(pitch) <= PITCH_LIMIT &&
    (loopPoint === undefined ||
      (Number.isInteger(loopPoint) && loopPoint >= 0 && loopPoint < frames)) &&
    (adsr === undefined ||
      (adsr &&
        Object.keys(DEFAULT_ADSR).every(
          (key) =>
            Number.isFinite(adsr[key]) &&
            adsr[key] >= 0 &&
            adsr[key] <= (key === 'sustain' ? 1 : 5),
        ))) &&
    typeof reverse === 'boolean' &&
    typeof normalize === 'boolean' &&
    typeof loop === 'boolean'
  );
}

export function changeSample(sample, edits) {
  const next = { ...sample, ...edits };
  if (!validEdits(next)) throw Error('Enter a valid name, trim range or pitch.');
  return next;
}

export function trimSample(sample, edge, frame) {
  const { frames, start, end } = sample;
  const bound =
    edge === 'start'
      ? Math.max(0, Math.min(Math.round(frame), end - 1))
      : Math.max(start + 1, Math.min(Math.round(frame), frames));
  return changeSample(sample, { [edge]: bound });
}

function outputFrames({ start, end, pitch }) {
  return Math.max(1, Math.round((end - start) / 2 ** (pitch / 12)));
}

export function sampleInfo(sample) {
  const { channels, ...info } = sample;
  const { start, end, loopPoint, reverse, rate, pitch } = sample;
  let loopStart = 0;
  if (loopPoint >= start && loopPoint < end) {
    const position = reverse ? end - 1 - loopPoint : loopPoint - start;
    loopStart = Math.min(outputFrames(sample) - 1, position / 2 ** (pitch / 12)) / rate;
  }
  return {
    ...info,
    channelCount: channels.length,
    duration: outputFrames(sample) / rate,
    loopStart,
  };
}

export async function convertSampleRate(sample, rate) {
  if (!SAMPLE_RATES.includes(rate) || rate >= sample.rate)
    throw Error('Choose a rate below the original sample rate.');
  const { rate: oldRate, channels } = sample;
  const scale = rate / oldRate;
  const length = Math.max(1, Math.round(sample.frames * scale));
  const context = new OfflineAudioContext(channels.length, length, rate);
  const input = context.createBuffer(channels.length, sample.frames, oldRate);
  channels.forEach((channel, index) => input.copyToChannel(channel, index));
  const source = context.createBufferSource();
  source.buffer = input;
  source.connect(context.destination);
  source.start();
  const rendered = await context.startRendering();
  const converted = createSample(
    sample.name,
    rate,
    channels.map((_, index) => rendered.getChannelData(index)),
    sample.id,
  );
  const start = Math.min(length - 1, Math.round(sample.start * scale));
  return changeSample(
    { ...sample, ...converted },
    {
      start,
      end: Math.max(start + 1, Math.min(length, Math.round(sample.end * scale))),
      loopPoint:
        sample.loopPoint === undefined
          ? undefined
          : Math.min(length - 1, Math.round(sample.loopPoint * scale)),
      reverse: sample.reverse,
      normalize: sample.normalize,
      pitch: sample.pitch,
      loop: sample.loop,
    },
  );
}

export function copySelection(sample) {
  const { start, end, channels, rate } = sample;
  return { rate, channels: channels.map((channel) => channel.slice(start, end)) };
}

function replaceAudio(sample, channels, remap = (frame) => frame) {
  const { id, name, rate, reverse, normalize, pitch, loop, adsr, loopPoint } = sample;
  const edited = createSample(name, rate, channels, id);
  const point =
    loopPoint === undefined
      ? undefined
      : Math.max(0, Math.min(edited.frames - 1, remap(loopPoint)));
  return changeSample(edited, { reverse, normalize, pitch, loop, adsr, loopPoint: point });
}

export function trimSelection(sample) {
  return replaceAudio(sample, copySelection(sample).channels, (frame) => frame - sample.start);
}

export function cutSelection(sample) {
  const { start, end, frames, channels } = sample;
  const length = frames - (end - start);
  if (!length) throw Error('Leave at least one frame outside the selection to cut it.');
  return replaceAudio(
    sample,
    channels.map((channel) => {
      const next = new Float32Array(length);
      next.set(channel.subarray(0, start));
      next.set(channel.subarray(end), start);
      return next;
    }),
    (frame) => (frame < start ? frame : Math.max(start, frame - (end - start))),
  );
}

export function pasteSelection(sample, clipboard, cursor, mix = false) {
  const { channels, frames, rate } = sample;
  const ratio = clipboard.rate / rate;
  const sourceLength = clipboard.channels[0].length;
  const length = Math.max(1, Math.round(sourceLength / ratio));
  const position = Math.max(0, Math.min(Math.round(cursor), frames));
  const nextFrames = mix ? Math.max(frames, position + length) : frames + length;
  if (nextFrames > rate * MAX_SECONDS)
    throw Error('Pasting would exceed the 30-second sample limit.');
  const merged = channels.map((channel, index) => {
    const next = new Float32Array(nextFrames);
    next.set(mix ? channel : channel.subarray(0, position));
    const left = clipboard.channels[index] ?? clipboard.channels[0];
    const right = channels.length === 1 ? clipboard.channels[1] : undefined;
    for (let i = 0; i < length; i++) {
      const at = Math.min(i * ratio, sourceLength - 1);
      const before = Math.floor(at);
      const after = Math.min(before + 1, sourceLength - 1);
      const fraction = at - before;
      let value = left[before] * (1 - fraction) + left[after] * fraction;
      if (right) value = (value + right[before] * (1 - fraction) + right[after] * fraction) / 2;
      next[position + i] = mix ? Math.max(-1, Math.min(1, next[position + i] + value)) : value;
    }
    if (!mix) next.set(channel.subarray(position), position + length);
    return next;
  });
  const edited = replaceAudio(sample, merged, (frame) =>
    frame >= position ? frame + length : frame,
  );
  return changeSample(edited, { start: position, end: position + length });
}

function encodeChannel(channel) {
  let bytes = new Uint8Array(channel.buffer, channel.byteOffset, channel.byteLength);
  if (!byteOrder) {
    bytes = new Uint8Array(channel.byteLength);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < channel.length; i++) view.setFloat32(i * 4, channel[i], true);
  }
  if (bytes.toBase64) return bytes.toBase64();
  // Keep chunks aligned to Base64's three-byte groups.
  const parts = [];
  for (let i = 0; i < bytes.length; i += 24576)
    parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
  return parts.join('');
}

function decodeChannel(text, frames) {
  const length = frames * 4;
  const padding = ['', '==', '='][length % 3];
  if (
    typeof text !== 'string' ||
    text.length !== Math.ceil(length / 3) * 4 ||
    !text.endsWith(padding) ||
    /[^A-Za-z0-9+/]/.test(text.slice(0, text.length - padding.length))
  )
    throw Error('A project sample has invalid audio data.');
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(text, { lastChunkHandling: 'strict' })
    : Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  if (bytes.length !== length) throw Error('A project sample has invalid audio data.');
  if (byteOrder) return new Float32Array(bytes.buffer, bytes.byteOffset, frames);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Float32Array.from({ length: frames }, (_, i) => view.getFloat32(i * 4, true));
}

export function encodeSample(sample) {
  return { ...sample, channels: sample.channels.map(encodeChannel) };
}

export function decodeSample(asset) {
  if (!asset || typeof asset !== 'object') throw Error('A project sample is missing.');
  const {
    id,
    name,
    rate,
    frames,
    channels,
    start,
    end,
    reverse,
    normalize,
    pitch,
    loop,
    loopPoint,
    adsr,
  } = asset;
  if (
    !validId(id) ||
    !validAudio(rate, frames, channels) ||
    !validEdits({ name, frames, start, end, reverse, normalize, pitch, loop, loopPoint, adsr })
  )
    throw Error('A project sample has invalid settings.');
  const sample = createSample(
    name,
    rate,
    channels.map((channel) => decodeChannel(channel, frames)),
    id,
  );
  const envelope =
    adsr === undefined
      ? undefined
      : Object.fromEntries(Object.keys(DEFAULT_ADSR).map((key) => [key, adsr[key]]));
  return changeSample(sample, {
    start,
    end,
    reverse,
    normalize,
    pitch,
    loop,
    loopPoint,
    adsr: envelope,
  });
}

export function renderSample(ctx, sample) {
  const { rate, channels, start, end, reverse, normalize, pitch } = sample;
  const length = outputFrames(sample);
  const buffer = ctx.createBuffer(channels.length, length, rate);
  const stride = 2 ** (pitch / 12);
  for (const [index, input] of channels.entries()) {
    const output = buffer.getChannelData(index);
    const source = (position) => input[reverse ? end - 1 - position : start + position];
    const last = end - start - 1;
    if (stride === 1 && !reverse) {
      output.set(input.subarray(start, end));
      continue;
    }
    for (let i = 0; i < length; i++) {
      const position = Math.min(i * stride, last);
      const left = Math.floor(position);
      const a = source(left);
      const b = source(Math.min(left + 1, last));
      output[i] = a + (position - left) * (b - a);
    }
  }
  if (normalize) {
    let peak = 0;
    for (let index = 0; index < channels.length; index++)
      for (const value of buffer.getChannelData(index)) peak = Math.max(peak, Math.abs(value));
    if (peak > 0)
      for (let index = 0; index < channels.length; index++) {
        const output = buffer.getChannelData(index);
        for (let i = 0; i < output.length; i++) output[i] *= 0.98 / peak;
      }
  }
  return buffer;
}
