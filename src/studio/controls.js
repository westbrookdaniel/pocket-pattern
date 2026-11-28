export function node(tag, cls, value) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (value !== undefined) el.textContent = value;
  return el;
}
export function button(label, fn, cls = '') {
  const el = node('button', cls, label);
  el.type = 'button';
  el.onclick = fn;
  return el;
}
