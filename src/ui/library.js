import { $ } from './controls.js';
export function showLibrary(
  library,
  entry,
  busy,
  restore,
  recover,
  audition,
  useTake,
  playing,
  idle,
) {
  const select = $('patterns');
  if (
    [...select.options].map((o) => o.value).join(',') !== library.entries.map((e) => e.id).join(',')
  ) {
    select.replaceChildren(...library.entries.map((e) => new Option(e.name, String(e.id))));
  }
  select.value = String(entry.id);
  for (const id of ['patterns', 'new-pattern', 'delete-pattern', 'open-history'])
    $(id).disabled = busy;
  if (!$('history-dialog').open) return;
  const list = $('versions');
  list.replaceChildren();
  function row(label, action, callback) {
    const item = document.createElement('li'),
      name = document.createElement('span'),
      button = document.createElement('button');
    name.textContent = label;
    button.className = 'text-action';
    button.textContent = action;
    button.onclick = callback;
    item.append(name, button);
    list.append(item);
  }
  for (const t of [...(entry.takes ?? [])].reverse()) {
    const item = document.createElement('li'),
      caption = document.createElement('span');
    const wave = document.createElement('canvas');
    wave.width = 96;
    wave.height = 28;
    wave.ariaHidden = 'true';
    const ctx = wave.getContext('2d');
    ctx.fillStyle = '#44d6e4';
    t.peaks.forEach((v, i) => {
      const h = Math.max(1, (26 * v) / 255);
      ctx.fillRect((i * 96) / t.peaks.length, (28 - h) / 2, Math.ceil(96 / t.peaks.length), h);
    });
    caption.textContent =
      t.track +
      ' · bar ' +
      (1 + t.first / 16) +
      ' · ' +
      t.bpm +
      ' BPM · ' +
      new Date(t.time).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
      });
    const hear = document.createElement('button');
    hear.textContent = playing === t ? 'Stop preview' : 'Preview take';
    hear.onclick = () => audition(t);
    const use = document.createElement('button');
    use.textContent = 'Use take';
    use.onclick = () => useTake(t);
    use.disabled = !idle || t.first + t.count > (entry.pattern.bars ?? 2) * 16;
    item.className = 'history-take';
    item.append(wave, caption, hear, use);
    list.append(item);
  }
  for (const [i, h] of [...entry.history.entries()].reverse()) {
    const time = new Date(h.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    row(time + ' · Before ' + h.label, 'Restore', () => restore(i));
  }
  for (const item of library.deleted)
    row(item.name + ' · deleted', 'Recover', () => recover(item.id));
  $('history-title').textContent = entry.name + ' history';
  $('empty-history').hidden = !!list.children.length;
}
