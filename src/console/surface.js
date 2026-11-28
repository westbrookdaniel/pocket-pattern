import { cursorHelp } from './tooltips.js';
import { consoleScrollbar } from './scrollbar.js';
import { lettering } from './lettering.js';
// Native popup layer shared by every editor.
export function surface() {
  cursorHelp();
  const host = document.createElement('section');
  host.id = 'ps-console';
  host.setAttribute('aria-label', 'Music console');
  host.className = 'song-mode';
  host.innerHTML =
    '<div class="ps-frame"><section class="ps-popup" role="dialog" aria-modal="true" hidden></section></div><output class="ps-reader" aria-live="polite"></output>';
  document.body.prepend(host);
  const frame = host.querySelector('.ps-frame'),
    popup = host.querySelector('.ps-popup'),
    reader = host.querySelector('output');
  let songRoot,
    restoreFocus,
    menuObserver,
    menu = null;
  let pendingPoint = null,
    point = null;
  function positionPopup() {
    if (popup.hidden) return;
    if (popup.parentElement.matches('dialog')) {
      const rect = popup.parentElement.getBoundingClientRect();
      popup.style.left =
        Math.max(
          4,
          Math.min((point?.x ?? rect.left) - rect.left, rect.width - popup.offsetWidth - 5),
        ) + 'px';
      popup.style.top =
        Math.max(
          4,
          Math.min((point?.y ?? rect.top) - rect.top, rect.height - popup.offsetHeight - 5),
        ) + 'px';
      return;
    }
    const rect = frame.getBoundingClientRect();
    if (point) {
      const parent = popup.parentElement.getBoundingClientRect();
      const gap = 5;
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
        );
      popup.style.left = axis(point.x, bounds.width, parent.left, parent.width) + 'px';
      const y = point.y + gap;
      popup.style.top =
        (y + bounds.height <= parent.bottom
          ? y - parent.top
          : Math.max(
              gap,
              Math.min(
                point.y - parent.top - bounds.height - gap,
                parent.height - bounds.height - gap,
              ),
            )) + 'px';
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
        if (
          !menu ||
          popup.contains(e.target) ||
          (e.target.closest('dialog[open]') && !popup.parentElement.matches('dialog'))
        )
          return;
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
    songRoot = frame.querySelector('.song-console');
    if (songRoot) {
      songRoot.inert = true;
      songRoot.setAttribute('aria-hidden', 'true');
    }
    const dialog = opener?.closest('dialog[open]');
    if (dialog) dialog.append(popup);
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
    menu?.onClose?.();
    menuObserver?.disconnect();
    menuObserver = null;
    menu = null;
    point = pendingPoint = null;
    delete popup.dataset.layout;
    popup.removeAttribute('data-filtered');
    popup.removeAttribute('style');
    popup.hidden = true;

    popup.replaceChildren();
    if (popup.parentElement !== frame) frame.append(popup);
    if (songRoot) {
      songRoot.inert = false;
      songRoot.removeAttribute('aria-hidden');
    }
    if (restoreFocus?.isConnected) restoreFocus.focus({ preventScroll: true });
    restoreFocus = null;
  }
  function open(
    title,
    items,
    {
      index = 0,
      side,
      audition,
      back,
      dragRiff,
      category,
      layout,
      headings,
      toolbar,
      onHighlight,
      onClose,
      query,
      onQuery,
    } = {},
  ) {
    beginPopup();
    if (layout) popup.dataset.layout = layout;
    popup.ariaLabel = category ? title + ' · ' + category : title;
    const h = document.createElement('header');
    if (songRoot) lettering(h, title);
    else h.textContent = title;
    if (toolbar) h.append(toolbar);
    if (category) {
      const caption = document.createElement('small');
      const arrow = (direction) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = direction < 0 ? '◀' : '▶';
        button.ariaLabel = direction < 0 ? 'Previous riff category' : 'Next riff category';
        button.onclick = () => side(direction);
        return button;
      };
      caption.append(arrow(-1), category, arrow(1));
      h.append(caption);
    }
    const list = document.createElement('div');
    list.className = 'ps-list';
    const rows = items.map(([name, action], i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = name;
      b.ariaLabel = name;
      function badge(text, className) {
        const span = document.createElement('span');
        span.className = className;
        span.ariaHidden = 'true';
        span.textContent = text;
        b.prepend(span);
      }
      if (headings?.[name]) badge(headings[name], 'menu-group-name');
      if (layout === 'controller') {
        const face = ['Button 1', 'Button 2', 'Button 3', 'Button 4'].indexOf(name);
        const shoulder = ['Shoulder 1', 'Shoulder 2', 'Shoulder 3', 'Shoulder 4'].indexOf(name);
        if (face >= 0 || shoulder >= 0) {
          b.dataset.socket = face >= 0 ? 'face' + face : 'shoulder' + shoulder;
          badge(
            face >= 0 ? ['△', '×', '○', '□'][face] : ['L1', 'R1', 'L2', 'R2'][shoulder],
            'socket-face',
          );
        }
      }
      b.onclick = () => {
        close();
        action();
      };
      b.onfocus = () => {
        if (menu) {
          menu.index = menu.rows.indexOf(b);
          onHighlight?.(i);
        }
      };
      return b;
    });
    let resizeList;
    if (songRoot && dragRiff)
      rows.forEach((b, i) => {
        const id = dragRiff(i);
        if (!id) return;
        b.draggable = true;
        b.ondragstart = (e) => {
          e.dataTransfer.setData('application/x-pocket-riff', id);
          songRoot.inert = false;
          requestAnimationFrame(() => {
            if (menu?.list === list) popup.style.pointerEvents = 'none';
          });
        };
        b.ondragend = () => {
          if (menu?.list === list) close();
        };
      });
    const search = document.createElement('input');
    search.type = 'text';
    search.autocomplete = 'off';
    search.spellcheck = false;
    search.className = 'command-search';
    search.placeholder = 'Type to search…';
    search.ariaLabel = 'Search ' + title;
    const empty = document.createElement('p');
    empty.className = 'search-empty';
    empty.textContent = 'No matching commands';
    empty.hidden = true;
    list.append(...rows, empty);
    if (songRoot) {
      const body = document.createElement('div');
      body.className = 'console-menu-body';
      list.id = 'console-menu-list';
      body.append(list);
      popup.append(h, search, body);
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
      resizeList = layout;
      menuObserver = new ResizeObserver(layout);
      menuObserver.observe(list);
      layout();
    } else popup.append(h, search, list);
    dismissButton();
    menu = {
      rows,
      list,
      index,
      side,
      back,
      search,
      onClose,
      audition:
        audition &&
        ((i) => {
          if (menu.rows[i]) audition(rows.indexOf(menu.rows[i]));
        }),
    };
    const fold = (v) => v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    search.oninput = () => {
      onQuery?.(search.value);
      const query = fold(search.value).trim();
      popup.toggleAttribute('data-filtered', !!query);
      const words = query.split(/\s+/);
      const matches = rows.map((b) => {
        const label = fold(b.ariaLabel);
        if (label.startsWith(query)) return [b, 0];
        if (words.every((word) => label.includes(word))) return [b, 1];
        let at = 0;
        for (const ch of query.replace(/\s/g, '')) {
          at = label.indexOf(ch, at);
          if (at < 0) return [b, Infinity];
          at++;
        }
        return [b, 2];
      });
      menu.rows = matches
        .filter(([, rank]) => rank < Infinity)
        .sort((a, b) => a[1] - b[1])
        .map(([b]) => b);
      list.replaceChildren(...menu.rows, empty);
      empty.hidden = menu.rows.length > 0;
      menu.index = 0;
      highlight();
      list.scrollTop = 0;
      resizeList?.();
      list.dispatchEvent(new Event('scroll'));
    };
    function highlight() {
      if (document.activeElement === search) onHighlight?.(rows.indexOf(menu.rows[menu.index]));
      for (const b of rows)
        b.classList.toggle(
          'search-match',
          search === document.activeElement && b === menu.rows[menu.index],
        );
    }
    search.onfocus = highlight;
    search.onblur = () => rows.forEach((b) => b.classList.remove('search-match'));
    menu.searchKey = (e) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return false;
      if (e.target === search) {
        if (e.key === 'Escape') return false;
        if (['ArrowDown', 'ArrowUp'].includes(e.key) && menu.rows.length) {
          menu.index =
            (menu.index + (e.key === 'ArrowDown' ? 1 : menu.rows.length - 1)) % menu.rows.length;
          highlight();
          menu.rows[menu.index].scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') menu.rows[menu.index]?.click();
        else return true;
      } else if (e.key.length === 1 && e.key !== ' ') {
        search.focus();
        search.value += e.key;
        search.oninput();
      } else return false;
      e.preventDefault();
      return true;
    };
    positionPopup();
    if (query) {
      search.value = query;
      search.oninput();
      search.focus();
    } else focus(index);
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
      input.required = field.required ?? true;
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
  function selectMenu(el) {
    const choices = Array.from(el.options).filter((o) => !o.disabled && !o.parentElement.disabled);
    if (!choices.length) return;
    el.focus({ preventScroll: true });
    const box = el.getBoundingClientRect();
    pendingPoint = { x: box.left, y: box.bottom };
    const name =
      el.ariaLabel || el.labels?.[0]?.childNodes[0]?.textContent?.trim() || 'Choose value';
    open(
      name,
      choices.map((o) => [
        o.label,
        () => {
          if (el.selectedOptions[0] === o) return;
          el.selectedIndex = o.index;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        },
      ]),
      { index: Math.max(0, choices.indexOf(el.selectedOptions[0])) },
    );
  }
  function isSelect(el) {
    return el instanceof HTMLSelectElement && !el.multiple && el.size <= 1 && !el.disabled;
  }
  document.addEventListener('pointerdown', (e) => {
    if (menu || e.button !== 0 || !isSelect(e.target)) return;
    e.preventDefault();
  });
  document.addEventListener('click', (e) => {
    if (!menu && isSelect(e.target)) {
      e.preventDefault();
      selectMenu(e.target);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (
      menu ||
      e.ctrlKey ||
      e.metaKey ||
      !isSelect(e.target) ||
      !['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)
    )
      return;
    e.preventDefault();
    selectMenu(e.target);
  });
  return {
    host,
    frame,

    anchor(p) {
      pendingPoint = p ?? null;
    },

    open,
    form,
    close,
    focus,
    get menu() {
      return menu;
    },
    say(v) {
      reader.textContent = v;
    },
    visible: () => !host.hidden,
  };
}
