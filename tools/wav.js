import { readFileSync, writeFileSync } from 'node:fs';

export function readWav(path) {
  const buf = readFileSync(path);
  let format = null,
    channels = 0,
    rate = 0,
    bits = 0;
  for (let i = 12; i + 8 <= buf.length; ) {
    const tag = buf.toString('ascii', i, i + 4),
      size = buf.readUInt32LE(i + 4);
    const p = i + 8;
    if (tag === 'fmt ') {
      format = buf.readUInt16LE(p);
      channels = buf.readUInt16LE(p + 2);
      rate = buf.readUInt32LE(p + 4);
      bits = buf.readUInt16LE(p + 14);
    }
    if (tag === 'data') {
      if (format !== 1 || ![16, 24, 32].includes(bits) || channels !== 1)
        throw Error('Expected mono PCM in ' + path);
      const bytes = bits / 8,
        samples = new Float32Array(Math.floor(size / bytes));
      for (let j = 0; j < samples.length; j++)
        samples[j] = buf.readIntLE(p + j * bytes, bytes) / 2 ** (bits - 1);
      return { samples, rate };
    }
    i = p + size + (size % 2);
  }
  throw Error('Missing WAV data in ' + path);
}
export function writeWav(path, samples, rate) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF');
  buf.writeUInt32LE(buf.length - 8, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) =>
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2),
  );
  writeFileSync(path, buf);
}
