import { libraryRows } from '../studio/riff-catalog.js';
import { instrument } from './tracks.js';
export function riffPicker({ song, menu, pick, preview, stop, newRiff, remove, removeUnused }) {
  let all = !song().riffs.length,
    query = '',
    category = '',
    highlight = null,
    timer;
  function open() {
    const choices = libraryRows(song(), all);
    const list = choices.filter((r) => !category || instrument(r) === category);
    const tools = document.createElement('div');
    tools.className = 'picker-controls';
    function key(text, fn, pressed) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.onclick = fn;
      if (pressed !== undefined) b.ariaPressed = String(pressed);
      tools.append(b);
      return b;
    }
    key(
      'This project',
      () => {
        all = false;
        category = '';
        open();
      },
      !all,
    );
    key(
      'All loops',
      () => {
        all = true;
        category = '';
        open();
      },
      all,
    );
    const filter = document.createElement('select');
    filter.ariaLabel = 'Filter by instrument';
    for (const i of ['', ...new Set(choices.map(instrument))])
      filter.add(new Option(i || 'All instruments', i));
    filter.value = category;
    filter.onchange = () => {
      category = filter.value;
      open();
    };
    tools.append(filter);
    const hear = key('Preview', () => {
      if (highlight) preview(highlight);
    });
    const del = key('Delete riff', () => {
      if (highlight) remove(highlight);
    });
    if (!all && choices.length) key('Remove unused', removeUnused);
    const rows = list.map((r) => [r.name, () => pick(r)]);
    rows.push(['New riff', newRiff]);
    if (!all && !choices.length)
      rows.unshift([
        'Browse all loops',
        () => {
          all = true;
          open();
        },
      ]);
    const at = (i) => (list.length ? list[i] : null);
    function focus(i) {
      clearTimeout(timer);
      highlight = at(i);
      hear.disabled = !highlight;
      del.disabled = !song().riffs.includes(highlight);
      if (!highlight) {
        stop();
        return;
      }
      const r = highlight;
      timer = setTimeout(() => preview(r), 200);
    }
    menu('Riff library', rows, {
      toolbar: tools,
      layout: 'riff-picker',
      query,
      onQuery: (v) => {
        query = v;
      },
      dragRiff: (i) => at(i)?.id,
      audition: (i) => {
        clearTimeout(timer);
        if (at(i)) preview(at(i));
      },
      onHighlight: focus,
      onClose: () => {
        clearTimeout(timer);
        stop();
      },
    });
  }
  return {
    open,
    reset() {
      all = !song().riffs.length;
      query = '';
      category = '';
    },
  };
}
