export function drawWave(canvas, view) {
  const width = Math.round(canvas.clientWidth * devicePixelRatio),
    height = Math.round(canvas.clientHeight * devicePixelRatio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  const line = (x1, y1, x2, y2) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  ctx.strokeStyle = '#516269';
  ctx.lineWidth = devicePixelRatio;
  line(0, height / 2, width, height / 2);
  if (!view) return;
  const { peaks, duration, bpm, offset } = view;
  if (bpm)
    for (let i = 0; offset + (i * 60) / bpm < duration; i++) {
      const x = ((offset + (i * 60) / bpm) / duration) * width;
      ctx.strokeStyle = i % 4 === 0 ? '#91a5a5' : '#53676b';
      line(x, 0, x, height);
    }
  ctx.strokeStyle = '#33c6df';
  ctx.lineWidth = Math.max(1, (width / peaks.length) * 0.7);
  for (let i = 0; i < peaks.length; i++) {
    const x = (i / peaks.length) * width,
      dy = peaks[i] * height * 0.46;
    line(x, height / 2 - dy, x, height / 2 + dy);
  }
  if (!view.events?.length) return;
  const x = (t) => (t * width) / duration;
  const pitches = view.events.map((e) => e.pitch);
  const low = Math.min(...pitches) - 1,
    high = Math.max(...pitches) + 1;
  const y = (pitch) => height * 0.8 - ((pitch - low) / (high - low)) * height * 0.63;
  ctx.lineWidth = 2 * devicePixelRatio;
  for (const e of view.events) {
    ctx.strokeStyle = e.uncertain ? '#ffbd50' : '#c7ff86';
    if (e.duration) line(x(e.time), y(e.pitch), x(e.time + e.duration), y(e.pitch));
    else line(x(e.time), y(e.pitch), x(e.time), height * 0.96);
  }
  let previous;
  for (const point of view.contour ?? []) {
    ctx.strokeStyle = '#fbe7ac';
    ctx.lineWidth = devicePixelRatio;
    if (previous && point.time - previous.time < 0.04)
      line(x(previous.time), y(previous.pitch), x(point.time), y(point.pitch));
    previous = point;
  }
}
