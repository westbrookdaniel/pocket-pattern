// Sample edits replace the channel buffers. Marker moves can reuse their measured peaks.
const envelopes = new WeakMap();
function envelope(channels, first, last, width) {
  const cached = envelopes.get(channels);
  if (cached && cached.first === first && cached.last === last && cached.width === width)
    return cached;
  const peaks = new Float32Array(width * 2);
  let amplitude = 0;
  for (let x = 0; x < width; x++) {
    const a = first + Math.floor((x * (last - first)) / width);
    const b = Math.min(
      last,
      Math.max(a + 1, first + Math.floor(((x + 1) * (last - first)) / width)),
    );
    for (const channel of channels) {
      for (let i = a; i < b; i++) {
        const v = channel[i];
        if (v < peaks[x * 2]) peaks[x * 2] = v;
        if (v > peaks[x * 2 + 1]) peaks[x * 2 + 1] = v;
      }
    }
    amplitude = Math.max(amplitude, -peaks[x * 2], peaks[x * 2 + 1]);
  }
  const result = { first, last, width, amplitude, peaks };
  envelopes.set(channels, result);
  return result;
}
// The overview and sample editor use the same peak envelope. Gain affects the display only.
export function paintWave(canvas, channels, first, last, selection) {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#050b21';
  ctx.fillRect(0, 0, width, height);
  if (last <= first || !channels.length) return;
  const position = (frame) => ((frame - first) * width) / (last - first);
  if (selection) {
    ctx.fillStyle = '#081641';
    ctx.fillRect(
      position(selection.start),
      0,
      position(selection.end) - position(selection.start),
      height,
    );
  }
  const { peaks, amplitude } = envelope(channels, first, last, width);
  const mid = height / 2,
    gain = (height * 0.45) / (amplitude || 1);
  ctx.fillStyle = '#32cbd7';
  for (let x = 0; x < width; x++)
    ctx.fillRect(
      x,
      mid - peaks[x * 2 + 1] * gain,
      1,
      Math.max(1, (peaks[x * 2 + 1] - peaks[x * 2]) * gain),
    );
  ctx.fillStyle = '#6af8e9';
  ctx.fillRect(0, Math.floor(mid), width, 1);
  for (let tick = 0; tick <= 16; tick++)
    ctx.fillRect(0, Math.round(((height - 1) * tick) / 16), tick % 4 ? 4 : 10, 1);
}
export function drawSample(canvas, channels, first, last) {
  const width = Math.round(canvas.clientWidth * devicePixelRatio);
  const height = Math.round(canvas.clientHeight * devicePixelRatio);
  if (!width || !height) return;
  canvas.width = width;
  canvas.height = height;
  paintWave(canvas, channels, first, last);
}
