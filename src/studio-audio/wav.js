export const WAV_CHUNK_FRAMES = 65_536;
const BYTES_PER_FRAME = 4;

function writeText(view, offset, text) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

function toPcm(value) {
  const sample = Math.max(-1, Math.min(1, value));
  return Math.round(sample * (sample < 0 ? 32768 : 32767));
}

export function wavHeader(length, sampleRate) {
  const dataSize = length * BYTES_PER_FRAME;
  if (dataSize + 36 > 0xffffffff)
    throw new Error('This song exceeds the stereo WAV file size limit.');
  const header = new DataView(new ArrayBuffer(44));
  writeText(header, 0, 'RIFF');
  header.setUint32(4, dataSize + 36, true);
  writeText(header, 8, 'WAVE');
  writeText(header, 12, 'fmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 2, true);
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * BYTES_PER_FRAME, true);
  header.setUint16(32, BYTES_PER_FRAME, true);
  header.setUint16(34, 16, true);
  writeText(header, 36, 'data');
  header.setUint32(40, dataSize, true);
  return new Uint8Array(header.buffer);
}

export function* wavChunks(buffer, offset = 0, length = buffer.length - offset) {
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const chunk = new DataView(new ArrayBuffer(WAV_CHUNK_FRAMES * BYTES_PER_FRAME));
  for (let first = 0; first < length; first += WAV_CHUNK_FRAMES) {
    const frames = Math.min(length - first, WAV_CHUNK_FRAMES);
    for (let i = 0; i < frames; i++) {
      const sample = offset + first + i;
      chunk.setInt16(i * BYTES_PER_FRAME, toPcm(left[sample]), true);
      chunk.setInt16(i * BYTES_PER_FRAME + 2, toPcm(right[sample]), true);
    }
    yield new Uint8Array(chunk.buffer, 0, frames * BYTES_PER_FRAME);
  }
}

export function encodeWav(buffer) {
  const chunks = [wavHeader(buffer.length, buffer.sampleRate)];
  for (const chunk of wavChunks(buffer)) chunks.push(new Blob([chunk]));
  return new Blob(chunks, { type: 'audio/wav' });
}
