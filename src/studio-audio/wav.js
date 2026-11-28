const FRAMES_PER_CHUNK = 65_536;
const BYTES_PER_FRAME = 4;

function writeText(view, offset, text) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

function toPcm(value) {
  const sample = Math.max(-1, Math.min(1, value));
  return Math.round(sample * (sample < 0 ? 32768 : 32767));
}

export function encodeWav(buffer) {
  const { length, sampleRate } = buffer;
  const dataSize = length * BYTES_PER_FRAME;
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

  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const chunk = new DataView(new ArrayBuffer(FRAMES_PER_CHUNK * BYTES_PER_FRAME));
  const chunks = [header.buffer];
  for (let first = 0; first < length; first += FRAMES_PER_CHUNK) {
    const frames = Math.min(length - first, FRAMES_PER_CHUNK);
    for (let i = 0; i < frames; i++) {
      chunk.setInt16(i * BYTES_PER_FRAME, toPcm(left[first + i]), true);
      chunk.setInt16(i * BYTES_PER_FRAME + 2, toPcm(right[first + i]), true);
    }
    chunks.push(new Blob([new Uint8Array(chunk.buffer, 0, frames * BYTES_PER_FRAME)]));
  }
  return new Blob(chunks, { type: 'audio/wav' });
}
