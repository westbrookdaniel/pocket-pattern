import { chrome, modes } from './paint.js';

// Share the console's transport and navigation with DOM-based editors at the same logical resolution.
export function editorHeader(host, { openPage, play, tempo }) {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 91;
  canvas.ariaHidden = 'true';
  host.append(canvas);
  const actions = modes.map((label, i) => [
    i === 0 ? '◁ Song track' : label,
    18 + i * 32.5,
    32,
    () => openPage(i),
  ]);
  actions.push(['Set tempo', 223, 48, tempo], ['Start or stop playback', 278, 190, play]);
  for (const [label, x, w, action] of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.ariaLabel = b.title = label;
    b.style.left = (100 * x) / 480 + '%';
    b.style.width = (100 * w) / 480 + '%';
    b.onclick = action;
    host.append(b);
  }
  return (values) => chrome(canvas.getContext('2d'), values);
}
