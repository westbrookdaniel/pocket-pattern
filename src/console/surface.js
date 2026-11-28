// A low-resolution CRT surface with keyboard- and pointer-accessible hit targets.
export function surface() {
  const host = document.createElement('section');
  host.id = 'ps-console';
  host.setAttribute('aria-label', 'Music console');
  host.innerHTML =
    '<div class="ps-frame"><div class="ps-pixels"><canvas width="480" height="360" aria-hidden="true"></canvas><div class="ps-hotspots"></div><section class="ps-popup" role="dialog" hidden></section></div></div><nav class="ps-pad" aria-label="Console controls"></nav><output class="ps-reader" aria-live="polite"></output>';
  document.body.prepend(host);
  const frame = host.querySelector('.ps-frame'),
    pixels = host.querySelector('.ps-pixels'),
    targets = host.querySelector('.ps-hotspots'),
    popup = host.querySelector('.ps-popup'),
    reader = host.querySelector('output'),
    g = host.querySelector('canvas').getContext('2d');
  new ResizeObserver(
    () => (pixels.style.transform = 'scale(' + frame.clientWidth / 480 + ')'),
  ).observe(frame);
  const pad = host.querySelector('.ps-pad');
  function control(symbol, title, name, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = name;
    b.ariaLabel = name;
    const i = document.createElement('i');
    i.textContent = symbol;
    const span = document.createElement('span');
    span.textContent = title;
    b.append(i, span);
    b.onclick = fn;
    pad.append(b);
    return b;
  }
  let zones = [],
    signature = '',
    buttons = [],
    menu = null;
  function hit(x, y, w, h, label, fn) {
    zones.push({ x, y, w, h, label, fn });
  }
  function flush() {
    const id = zones.map((z) => [z.x, z.y, z.w, z.h, z.label].join(',')).join('|');
    if (id === signature) return;
    signature = id;
    const found = document.activeElement?.dataset.zone;
    buttons = zones.map((z, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = z.y < 66 ? 0 : -1;
      b.title = z.label;
      b.ariaLabel = z.label;
      b.dataset.zone = z.label;
      Object.assign(b.style, {
        left: z.x + 'px',
        top: z.y + 'px',
        width: z.w + 'px',
        height: z.h + 'px',
      });
      b.onclick = (e) => {
        const r = pixels.getBoundingClientRect();
        zones[i]?.fn(
          e,
          e.detail
            ? {
                x: ((e.clientX - r.left) * 480) / r.width,
                y: ((e.clientY - r.top) * 360) / r.height,
              }
            : { x: z.x + z.w / 2, y: z.y + z.h / 2 },
        );
      };
      return b;
    });
    targets.replaceChildren(...buttons);
    if (found) buttons.find((b) => b.dataset.zone === found)?.focus({ preventScroll: true });
  }
  let songRoot, restoreFocus;
  function songMode(active) {
    if (host.classList.contains('song-mode') === active) return;
    host.classList.toggle('song-mode', active);
    (active ? frame : pixels).append(popup);
    songRoot = active ? frame.querySelector('.song-console') : null;
  }
  function positionPopup() {
    if (!songRoot || popup.hidden) return;
    const edge = songRoot.querySelector('.song-tools').getBoundingClientRect().bottom;
    const y = Math.round(edge - frame.getBoundingClientRect().top);
    frame.style.setProperty('--menu-top', (frame.clientHeight - y < 220 ? 8 : y) + 'px');
  }
  new ResizeObserver(positionPopup).observe(frame);
  popup.addEventListener('keydown', (e) => {
    if (!songRoot || e.key !== 'Tab') return;
    const controls = popup.querySelectorAll('button:not(:disabled),input:not(:disabled)');
    const start = controls[0],
      end = controls[controls.length - 1];
    if (e.shiftKey && document.activeElement === start) {
      e.preventDefault();
      end.focus();
    } else if (!e.shiftKey && document.activeElement === end) {
      e.preventDefault();
      start.focus();
    }
  });
  function beginPopup() {
    const opener = restoreFocus || document.activeElement;
    close();
    restoreFocus = opener;
    targets.inert = true;
    if (songRoot) songRoot.inert = true;
    popup.hidden = false;
    positionPopup();
  }
  function dismissButton() {
    if (!songRoot) return;
    const btn = document.createElement('button');
    btn.className = 'song-close';
    btn.type = 'button';
    btn.ariaLabel = 'Close menu';
    btn.textContent = '×';
    btn.onclick = () => host.dispatchEvent(new Event('console-back'));
    popup.append(btn);
  }
  function close() {
    menu = null;
    popup.hidden = true;
    targets.inert = false;
    popup.replaceChildren();
    if (songRoot) songRoot.inert = false;
    if (restoreFocus?.isConnected) restoreFocus.focus({ preventScroll: true });
    restoreFocus = null;
  }
  function open(title, items, { index = 0, side, audition, back } = {}) {
    beginPopup();
    popup.ariaLabel = title;
    const h = document.createElement('header');
    h.textContent = title;
    const list = document.createElement('div');
    list.className = 'ps-list';
    const rows = items.map(([name, action], i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = name;
      b.onclick = () => {
        close();
        action();
      };
      b.onfocus = () => {
        if (menu) menu.index = i;
      };
      return b;
    });
    list.append(...rows);
    popup.append(h, list);
    dismissButton();
    menu = { rows, index, side, audition, back };
    focus(index);
  }
  function focus(index) {
    if (!menu?.rows.length) return;
    menu.index = (index + menu.rows.length) % menu.rows.length;
    menu.rows[menu.index].focus({ preventScroll: true });
    menu.rows[menu.index].scrollIntoView({ block: 'nearest' });
  }
  function form(title, fields, apply) {
    beginPopup();
    popup.ariaLabel = title;
    const h = document.createElement('header');
    h.textContent = title;
    const f = document.createElement('form'),
      inputs = [];
    for (const field of fields) {
      const l = document.createElement('label'),
        input = document.createElement('input');
      l.textContent = field.label;
      input.type = field.type ?? 'number';
      input.value = field.value;
      input.required = true;
      for (const key of ['min', 'max', 'step', 'maxLength'])
        if (field[key] != null) input[key] = field[key];
      l.append(input);
      f.append(l);
      inputs.push(input);
    }
    const ok = document.createElement('button');
    ok.textContent = 'Accept';
    ok.type = 'submit';
    f.append(ok);
    f.onsubmit = (e) => {
      e.preventDefault();
      const values = inputs.map((i) => (i.type === 'number' ? i.valueAsNumber : i.value.trim()));
      close();
      apply(values);
    };
    popup.append(h, f);
    dismissButton();
    let character = 0;
    const alphabet = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    menu = {
      form: true,
      confirm() {
        const i = inputs.indexOf(document.activeElement);
        if (i >= 0 && i < inputs.length - 1) inputs[i + 1].focus();
        else f.requestSubmit();
      },
      move(dx, dy) {
        const i = inputs.indexOf(document.activeElement);
        if (dy) {
          [...inputs, ok][
            Math.max(0, Math.min(inputs.length, (i < 0 ? inputs.length : i) + dy))
          ].focus();
          character = 0;
          return;
        }
        if (i < 0) return;
        const el = inputs[i];
        if (el.type === 'number') {
          if (dx > 0) el.stepUp();
          else el.stepDown();
        } else {
          character = Math.min(el.selectionStart ?? 0, el.maxLength - 1);
          const index = alphabet.indexOf(el.value[character] ?? ' ');
          el.setRangeText(
            alphabet[(index + dx + alphabet.length) % alphabet.length],
            character,
            Math.min(character + 1, el.value.length),
            'select',
          );
        }
      },
      cursor(delta) {
        const el = document.activeElement;
        if (el?.type === 'text') {
          const at = Math.max(0, Math.min(el.value.length, (el.selectionStart ?? 0) + delta));
          el.setSelectionRange(at, at);
        }
      },
    };
    inputs[0]?.focus();
    inputs[0]?.select();
  }
  return {
    host,
    frame,
    songMode,
    g,
    hit,
    control,
    open,
    form,
    close,
    focus,
    get menu() {
      return menu;
    },
    start() {
      zones = [];
    },
    finish: flush,
    say(v) {
      reader.textContent = v;
    },
    visible: () => !host.hidden,
  };
}
