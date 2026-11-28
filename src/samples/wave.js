export function drawSample(canvas, channels, first, last) {
  const width = Math.round(canvas.clientWidth * devicePixelRatio);
  const height = Math.round(canvas.clientHeight * devicePixelRatio);
  if (!width || !height) return;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  const middle = height / 2;
  const scale = height * 0.43;
  ctx.strokeStyle = '#384b70';
  ctx.beginPath();
  ctx.moveTo(0, middle);
  ctx.lineTo(width, middle);
  ctx.stroke();

  const frames = last - first;
  ctx.strokeStyle = '#67d9f0';
  ctx.beginPath();
  for (let x = 0; x < width; x++) {
    const start = first + Math.floor((x * frames) / width);
    const end = Math.max(start + 1, first + Math.floor(((x + 1) * frames) / width));
    let min = 0;
    let max = 0;
    for (const channel of channels)
      for (let i = start; i < end; i++) {
        min = Math.min(min, channel[i]);
        max = Math.max(max, channel[i]);
      }
    ctx.moveTo(x + 0.5, middle - Math.max(0.5, Math.min(max, 1) * scale));
    ctx.lineTo(x + 0.5, middle + Math.max(0.5, Math.min(-min, 1) * scale));
  }
  ctx.stroke();
}
