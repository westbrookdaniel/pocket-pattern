import { consoleScrollbar } from './scrollbar.js';
import { lettering } from './lettering.js';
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
  let songRoot, restoreFocus, menuObserver;
  function songMode(active) {
    if (host.classList.contains('song-mode') === active) return;
    host.classList.toggle('song-mode', active);
    (active ? frame : pixels).append(popup);
    songRoot = active ? frame.querySelector('.song-console') : null;
  }
  let pendingPoint = null,
    point = null;
  function positionPopup() {
    if (popup.hidden) return;
    const rect = frame.getBoundingClientRect();
    if (point) {
      const parent = popup.parentElement.getBoundingClientRect();
      const scale = songRoot ? 1 : parent.width / 480;
      if (!scale) return;
      const gap = 5 * scale;
      if (songRoot) {
        const above = point.y - parent.top,
          below = parent.bottom - point.y;
        popup.style.maxHeight =
          Math.max(96, Math.min(520, Math.max(above, below) - gap * 2)) + 'px';
      }
      const bounds = popup.getBoundingClientRect();
      const axis = (at, size, base, length) =>
        Math.max(
          gap,
          Math.min(
            at + size + gap <= base + length ? at - base : at - base - size,
            length - size - gap,
          ),
        ) / scale;
      popup.style.left = axis(point.x, bounds.width, parent.left, parent.width) + 'px';
      const y = point.y + gap;
      popup.style.top =
        (y + bounds.height <= parent.bottom
          ? (y - parent.top) / scale
          : Math.max(
              gap,
              Math.min(
                point.y - parent.top - bounds.height - gap,
                parent.height - bounds.height - gap,
              ),
            ) / scale) + 'px';
      popup.style.right = 'auto';
      return;
    }
    if (!songRoot) return;
    const el = songRoot.querySelector('.song-tools');
    const y = el.getClientRects().length
      ? el.getBoundingClientRect().bottom - rect.top
      : songRoot.querySelector('.song-toolbar').getBoundingClientRect().bottom - rect.top;
    frame.style.setProperty('--menu-top', (rect.height - y < 220 ? 8 : Math.round(y)) + 'px');
  }
  const observe = new ResizeObserver(positionPopup);
  observe.observe(frame);
  observe.observe(popup);
  // Consume the complete outside gesture. Dismissing must never place a riff underneath.
  for (const name of ['pointerdown', 'pointerup', 'click', 'contextmenu']) {
    document.addEventListener(
      name,
      (e) => {
        if (menu && point?.touch) {
          if (name === 'pointerdown') point.touch = false;
          else {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (name === 'click') point.touch = false;
            return;
          }
        }
        if (!menu || popup.contains(e.target) || e.target.closest('dialog[open]')) return;
        if (!songRoot && e.target.closest('.ps-pad')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (name === 'click' || name === 'contextmenu')
          host.dispatchEvent(new Event('console-back'));
      },
      true,
    );
  }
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
    const anchor = pendingPoint;
    close();
    point = anchor;
    popup.classList.toggle('at-pointer', Boolean(point));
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
    menuObserver?.disconnect();
    menuObserver = null;
    menu = null;
    point = pendingPoint = null;
    popup.removeAttribute('style');
    popup.hidden = true;
    targets.inert = false;
    popup.replaceChildren();
    if (songRoot) songRoot.inert = false;
    if (restoreFocus?.isConnected) restoreFocus.focus({ preventScroll: true });
    restoreFocus = null;
  }
  function open(title, items, { index = 0, side, audition, back, dragRiff } = {}) {
    beginPopup();
    popup.ariaLabel = title;
    const h = document.createElement('header');
    if (songRoot) lettering(h, title);
    else h.textContent = title;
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
    if (songRoot && dragRiff)
      rows.forEach((b, i) => {
        const id = dragRiff(i);
        if (!id) return;
        b.draggable = true;
        b.ondragstart = (e) => {
          e.dataTransfer.setData('application/x-pocket-riff', id);
          songRoot.inert = false;
          requestAnimationFrame(() => {
            if (menu?.rows === rows) popup.style.pointerEvents = 'none';
          });
        };
        b.ondragend = () => {
          if (menu?.rows === rows) close();
        };
      });
    list.append(...rows);
    if (songRoot) {
      const body = document.createElement('div');
      body.className = 'console-menu-body';
      list.id = 'console-menu-list';
      body.append(list);
      popup.append(h, body);
      const sync = consoleScrollbar(
        body,
        list,
        true,
        () => list.firstElementChild?.offsetHeight || 36,
        true,
      );
      const rail = body.querySelector('.console-rail');
      const layout = () => {
        rail.hidden = list.scrollHeight <= list.clientHeight;
        sync();
      };
      list.addEventListener('scroll', sync, { passive: true });
      menuObserver = new ResizeObserver(layout);
      menuObserver.observe(list);
      layout();
    } else popup.append(h, list);
    dismissButton();
    menu = { rows, index, side, audition, back };
    positionPopup();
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
    if (songRoot) lettering(h, title);
    else h.textContent = title;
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
    positionPopup();
    inputs[0]?.focus();
    inputs[0]?.select();
  }
  return {
    host,
    frame,
    songMode,
    anchor(p) {
      pendingPoint = p ?? null;
    },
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
