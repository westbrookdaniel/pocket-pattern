import { chaseEditor } from './chases.js';
import { chasePlayer } from './chase-playback.js';
import { colors, shapes } from './project.js';
import { node, button } from './controls.js';
const lanes = [
  'Scene 1',
  'Scene 2',
  'Scene 3',
  'Scene 4',
  'Camera',
  'Color FX / DVE',
  'Kaleidoscope',
  'Video clip',
];
function activeCue(s, layer, bar) {
  return s.visuals
    .filter((c) => (c.layer ?? 0) === layer && c.bar <= bar)
    .sort((a, b) => b.bar - a.bar)[0];
}
export function visuals(host, s, bar, seek, change, state) {
  const layer = state.layer ?? 0,
    header = node('div', 'panel-title'),
    full = button('Full screen', () => monitor.requestFullscreen?.().catch(() => {}));
  header.append(node('h2', '', 'Video timeline'), full);
  const sequence = node('div', 'chase-timeline'),
    scroll = node('div', 'chase-scroll'),
    preview = node('canvas', 'chase-preview'),
    monitor = node('div', 'chase-monitor');
  preview.width = 720;
  preview.height = 360;
  sequence.style.setProperty('--bars', s.bars);
  sequence.append(node('small', 'track-head', 'Chases'));
  for (let b = 0; b < s.bars; b++)
    sequence.append(button(String(b + 1).padStart(3, '0'), () => seek(b), 'ruler'));
  for (const [i, label] of lanes.entries()) {
    sequence.append(node('b', 'chase-label', label));
    for (let b = 0; b < s.bars; b++) {
      const point = s.visuals.find((c) => (c.layer ?? 0) === i && c.bar === b);
      const cell = button(
        point ? (i === 4 ? 'Orbit' : i === 5 ? 'Tint' : i === 6 ? 'Mirror' : point.shape) : '·',
        () => {
          state.layer = i;
          seek(b);
        },
        'cue',
      );
      cell.style.setProperty(
        '--lane-hue',
        ['#521b27', '#591d27', '#442039', '#47253c', '#54275c', '#3c2b67'][i],
      );
      cell.dataset.layer = i;
      cell.ariaLabel = label + ' bar ' + (b + 1);
      cell.ariaPressed = String(i === layer && b === bar);
      if (point) cell.style.setProperty('--clip', colors[point.color]);
      sequence.append(cell);
    }
  }
  scroll.append(sequence);
  const cue = activeCue(s, layer, bar);
  const form = node('div', 'chase-controls'),
    kind = node('select'),
    color = node('select'),
    speed = node('input'),
    caption = node('input');
  for (const shape of shapes) kind.add(new Option(shape, shape));
  kind.value = cue?.shape ?? shapes[0];
  for (const [i, label] of ['Amber', 'Mint', 'Cyan', 'Violet', 'Coral', 'Lime'].entries())
    color.add(new Option(label, i));
  color.value = cue?.color ?? 0;
  speed.type = 'number';
  speed.min = 0.25;
  speed.max = 4;
  speed.step = 0.25;
  speed.value = cue?.speed ?? 1;
  caption.value = cue?.caption ?? s.name;
  caption.maxLength = 60;
  form.append(node('h3', '', lanes[layer] + ' · Bar ' + (bar + 1)));
  for (const [label, input] of [
    ['Shape', kind],
    ['Color', color],
    ['Rate', speed],
    ['Text', caption],
  ]) {
    const l = node('label', '', label);
    l.append(input);
    form.append(l);
    if (layer >= 4 && layer !== 7 && (input === kind || input === caption)) l.hidden = true;
  }
  form.append(
    button('Set cue', () =>
      change('set video cue', (p) => {
        p.bars = Math.max(p.bars, bar + 1);
        p.visuals = p.visuals.filter((c) => (c.layer ?? 0) !== layer || c.bar !== bar);
        p.visuals.push({
          layer,
          bar,
          shape: kind.value,
          color: Number(color.value),
          speed: speed.valueAsNumber,
          caption: caption.value,
        });
        p.visuals.sort((a, b) => a.bar - b.bar);
      }),
    ),
  );
  const clear = button('Clear cue', () =>
    change('clear video cue', (p) => {
      p.visuals = p.visuals.filter((c) => (c.layer ?? 0) !== layer || c.bar !== bar);
    }),
  );
  clear.disabled = !s.visuals.some((c) => (c.layer ?? 0) === layer && c.bar === bar);
  form.append(clear);
  form.append(
    button('Generate video', () =>
      change('generate video', (p) => {
        const result = [];
        for (let b = 0; b < p.bars; b += 2) {
          const hits = p.lanes.map((l) => l.clips.find((c) => c.bar === b)).filter(Boolean);
          result.push({
            bar: b,
            layer: 0,
            shape: shapes[(b / 2 + hits.length) % 5],
            color: (b + hits.length) % 6,
            speed: 1 + (hits.length % 3) * 0.25,
          });
        }
        p.visuals = result;
      }),
    ),
  );
  chaseEditor(form, s, layer, bar, state, change, () => seek(bar));
  const resolve = chasePlayer(s);
  const mirror = node('canvas');
  mirror.width = preview.width;
  mirror.height = preview.height;
  const lower = node('div', 'chase-lower');
  monitor.append(preview);
  lower.append(form, monitor);
  host.replaceChildren(header, scroll, lower);
  return (position) => {
    const ctx = preview.getContext('2d'),
      w = preview.width,
      h = preview.height;
    ctx.fillStyle = '#090c19';
    ctx.fillRect(0, 0, w, h);
    const cam = activeCue(s, 4, position),
      fx = activeCue(s, 5, position);
    const angle = cam ? Math.sin((position - cam.bar) * cam.speed) * 0.35 : 0;
    const scale = cam ? 1 + Math.sin(position * 0.4) * 0.15 : 1;
    for (const i of [0, 1, 2, 3, 7]) {
      const cue = activeCue(s, i, position);
      if (!cue) continue;
      for (const c of resolve(cue, position)) {
        const t = (position - c.bar) * c.speed,
          ink = colors[c.color];
        ctx.save();
        ctx.translate(w / 2, h / 2);
        if (c.pose) {
          const distance = 1 / (1 - c.pose.z * 0.8);
          ctx.translate(((c.pose.x * w) / 2) * distance, ((c.pose.y * h) / 2) * distance);
          ctx.scale(
            distance * Math.cos((c.pose.tiltY * Math.PI) / 180),
            distance * Math.cos((c.pose.tiltX * Math.PI) / 180),
          );
          ctx.rotate((c.pose.rotation * Math.PI) / 180);
          ctx.scale(c.pose.scale, c.pose.scale);
        }
        ctx.rotate(angle);
        ctx.scale(scale, scale);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.5;
        if (c.shape === 'Text') {
          ctx.font = '700 38px "Console Pixel", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = ink;
          ctx.fillText(c.caption || 'Music', 0, 12 + Math.sin(t * 2) * 16);
        }
        if (c.shape === 'Particles') {
          ctx.fillStyle = ink;
          for (let j = 1; j <= 110; j++) {
            const z = (j * 0.037 + t * 0.16) % 1,
              r = z * z * 240;
            ctx.fillRect(
              Math.cos(j * 2.399) * r * 1.6,
              Math.sin(j * 2.399) * r,
              1 + z * 3,
              1 + z * 3,
            );
          }
        }
        if (c.shape === 'Terrain') {
          const sky = ctx.createLinearGradient(0, -h / 2, 0, h / 8);
          sky.addColorStop(0, '#df4a09');
          sky.addColorStop(0.72, '#ffae19');
          sky.addColorStop(1, '#ba430c');
          ctx.fillStyle = sky;
          ctx.fillRect(-w, -h, w * 2, h * 2);
          const line = (x, d) => {
            const z = d + t * 0.9,
              ridge =
                Math.sin(x * 0.014 + z * 0.8) * 19 +
                Math.cos(x * 0.026 - z * 0.62) * 11 +
                Math.sin(x * 0.052 + z * 1.7) * 7 +
                Math.sin(x * 0.11 + z * 2.7) * 2.5;
            return -h * 0.13 + d * d * 0.45 - ridge * (0.33 + d * 0.06);
          };
          for (let d = 0; d < 28; d++)
            for (let x = -w; x < w; x += 8) {
              const y = line(x, d),
                right = line(x + 8, d),
                next = line(x, d + 1);
              const lit = Math.round(
                Math.max(0, Math.min(1, 0.6 + (right - y) * 0.028 + (next - y) * 0.009)) * 50,
              );
              ctx.fillStyle = 'hsl(' + (16 + d * 0.12) + ' 98% ' + (8 + lit * 0.9) + '%)';
              ctx.beginPath();
              ctx.moveTo(x, y);
              ctx.lineTo(x + 8.5, right);
              ctx.lineTo(x + 8.5, line(x + 8, d + 1) + 1);
              ctx.lineTo(x, next + 1);
              ctx.closePath();
              ctx.fill();
            }
          ctx.restore();
          continue;
        }
        for (let i = 0; i < 24; i++) {
          const p = (i / 24 + t * 0.12) % 1,
            z = p * p * 310 + 4;
          ctx.globalAlpha = 0.15 + 0.75 * p;
          ctx.beginPath();
          if (c.shape === 'Tunnel') {
            const a = t * 0.32 + p * 0.75;
            for (let k = 0; k <= 8; k++) {
              const q = a + (k * Math.PI) / 4;
              const x = z * Math.cos(q) * 1.65,
                y = z * Math.sin(q);
              k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
            }
          }
          if (c.shape === 'Wireframe') {
            const a = (i * Math.PI) / 12 + t;
            ctx.ellipse(
              Math.sin(a) * 36,
              0,
              Math.max(1, Math.abs(Math.cos(a)) * 146),
              118,
              Math.sin(t * 0.4) * 0.36,
              0,
              Math.PI * 2,
            );
          }
          if (c.shape === 'Orbit') {
            ctx.ellipse(
              0,
              0,
              160,
              Math.max(2, 26 + 16 * Math.sin(t + i)),
              i * 0.13 + t * 0.2,
              0,
              Math.PI * 2,
            );
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    const kaleido = activeCue(s, 6, position);
    if (kaleido) {
      const source = mirror.getContext('2d');
      source.drawImage(preview, 0, 0);
      const angle = (position - kaleido.bar) * kaleido.speed * 0.2;
      const radius = Math.hypot(w, h);
      for (let sector = 0; sector < 8; sector++) {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(angle + (sector * Math.PI) / 4);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(radius, 0);
        ctx.lineTo(radius, radius);
        ctx.closePath();
        ctx.clip();
        if (sector % 2) {
          ctx.rotate(Math.PI / 4);
          ctx.scale(1, -1);
        }
        ctx.drawImage(mirror, -w / 2, -h / 2);
        ctx.restore();
      }
    }
    if (fx) {
      ctx.fillStyle = colors[fx.color];
      ctx.globalAlpha = 0.1 + 0.07 * Math.sin(position * fx.speed * 6);
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  };
}
