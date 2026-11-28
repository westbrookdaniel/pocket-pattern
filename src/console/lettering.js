import { text, displayNumber } from './paint.js';

// Match the rasterized console lettering while retaining readable labels in the DOM.
const glyphs = new Map();
export function lettering(el, value, numeric = false) {
  if (el.dataset.lettering === value) return;
  el.dataset.lettering = value;
  const key = (numeric ? 'digits:' : 'text:') + value;
  let art = glyphs.get(key);
  if (!art) {
    const canvas = document.createElement('canvas'),
      g = canvas.getContext('2d');
    g.font = '600 12px Trebuchet MS, Arial, sans-serif';
    canvas.width = numeric
      ? value.length * 6 - 1
      : Math.ceil(g.measureText(value).width + value.length * 0.22 + 3);
    canvas.height = numeric ? 7 : 15;
    if (numeric) displayNumber(g, value, 0, 0, canvas.width, 7);
    else text(g, value, 0, 0, 12);
    art = canvas.toDataURL();
    if (glyphs.size >= 256) glyphs.delete(glyphs.keys().next().value);
    glyphs.set(key, art);
  }
  const img = document.createElement('img');
  img.className = 'console-lettering';
  img.alt = value;
  img.src = art;
  el.replaceChildren(img);
}
