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
  ctx.strokeStyle = '#acded1';
  ctx.lineWidth = Math.max(1, (width / peaks.length) * 0.7);
  for (let i = 0; i < peaks.length; i++) {
    const x = (i / peaks.length) * width,
      dy = peaks[i] * height * 0.46;
    line(x, height / 2 - dy, x, height / 2 + dy);
  }
}
