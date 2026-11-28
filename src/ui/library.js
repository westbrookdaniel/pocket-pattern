import { $ } from './controls.js';
export function showLibrary(library, entry, busy, restore, recover) {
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
  for (const [i, h] of [...entry.history.entries()].reverse()) {
    const time = new Date(h.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    row(time + ' · Before ' + h.label, 'Restore', () => restore(i));
  }
  for (const item of library.deleted)
    row(item.name + ' · deleted', 'Recover', () => recover(item.id));
  $('history-title').textContent = entry.name + ' history';
  $('empty-history').hidden = !!list.children.length;
}
