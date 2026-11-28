import { node as element, button } from '../studio/controls.js';
function control(parent, text, fn, label = text, active) {
  const el = button(text, fn);
  el.ariaLabel = label;
  el.title = label;
  if (active !== undefined) el.ariaPressed = String(active);
  parent.append(el);
  return el;
}
function group(parent, name, cls = '') {
  const section = element('section', 'work-group ' + cls);
  if (name) section.append(element('h3', '', name));
  parent.append(section);
  return section;
}
function row(parent) {
  const r = element('div', 'work-row');
  parent.append(r);
  return r;
}
export { control, element, group, row };
