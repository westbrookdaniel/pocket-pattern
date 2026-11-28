import { digits } from './paint.js';
import { instrument, maxBars, trackLayout } from './tracks.js';
import { masterLanes } from './master-controls.js';

const masterKeys = ['volume', 'reverb', 'bpm', 'mode'];

function masterText(points, lane, bar) {
  const key = masterKeys[lane - 24];
  const point = points?.findLast(
    (p) => p.bar <= bar && (p[key] !== undefined || (key === 'mode' && p.transpose !== undefined)),
  );
  if (!point) return null;
  if (point.bar === bar) return key === 'bpm' ? String(point.bpm) : '◆';
  return bar < (point[key]?.endBar ?? point.tempoRamp?.endBar ?? 0) ? '' : null;
}

export function songGrid(host, actions, image) {
  host.innerHTML = `<div class="song-corner">Channel</div><div class="song-ruler" aria-hidden="true"></div>
    <div class="song-labels"></div><div class="song-scroll" role="group" tabindex="0" aria-label="Song timeline">
    <div class="song-space"><div class="song-window"></div></div></div>`;
  const viewport = host.querySelector('.song-scroll'),
    space = host.querySelector('.song-space'),
    cells = host.querySelector('.song-window'),
    labels = host.querySelector('.song-labels'),
    ruler = host.querySelector('.song-ruler');
  let song,
    state,
    paintedSong,
    windowKey = '',
    lastLane,
    lastBar,
    lastWorld,
    width,
    height,
    count;
  let selected = null,
    anchorKey = '',
    laneTitles = [];
  const locate = (el) => [Number(el.dataset.lane), Number(el.dataset.bar)];
  function button(label) {
    const el = document.createElement('button');
    el.type = 'button';
    el.tabIndex = -1;
    el.ariaLabel = label;
    return el;
  }
  function setPosition(el, x, y) {
    el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
  }
  function render() {
    if (!song || !viewport.clientWidth || !viewport.clientHeight) return;
    const left = Math.floor(viewport.scrollLeft / width),
      top = Math.floor(viewport.scrollTop / height),
      right = Math.min(maxBars, Math.ceil((viewport.scrollLeft + viewport.clientWidth) / width)),
      bottom = Math.min(count, Math.ceil((viewport.scrollTop + viewport.clientHeight) / height));
    setPosition(cells, left * width, top * height);
    labels.style.setProperty('--offset', top * height - viewport.scrollTop + 'px');
    ruler.style.setProperty('--offset', left * width - viewport.scrollLeft + 'px');
    const key = [left, top, right, bottom, width, height].join(':');
    const anchor = state.anchor
      ? [state.anchor.lane, state.anchor.bar, state.lane, state.bar].join(':')
      : '';
    if (windowKey !== key || song !== paintedSong || anchorKey !== anchor) {
      const hadFocus = cells.contains(document.activeElement);
      const rows = document.createDocumentFragment(),
        heads = document.createDocumentFragment(),
        ticks = document.createDocumentFragment();
      const layout = trackLayout(song);
      if (song !== paintedSong) {
        laneTitles = Array.from({ length: 24 }, (_, lane) => {
          const name = song.lanes[lane]?.name;
          if (name && !/^Channel \d+$/i.test(name)) return name;
          const first = layout[lane]?.find(Boolean);
          return (
            first?.r.notes.find((n) => (n.channel ?? 0) === lane - first.owner)?.instrument ?? '—'
          );
        });
      }
      for (let b = left; b < right; b++) {
        const tick = document.createElement('span');
        tick.textContent = b % 4 === 0 ? digits(b + 1) : '';
        if (!state.world && b % 4 !== 0) tick.textContent = String(b + 1);
        tick.classList.toggle('measure', b % 4 === 0);
        ticks.append(tick);
      }
      for (let lane = top; lane < bottom; lane++) {
        const master = lane >= 24;
        const head = button('Channel ' + (lane + 1));
        head.dataset.lane = lane;
        const number = document.createElement('b'),
          title = document.createElement('span');
        number.textContent = master ? ['V', 'R', 'T', 'K'][lane - 24] : digits(lane + 1, 2);
        title.textContent = master ? masterLanes[lane - 24] : laneTitles[lane];
        head.append(number, title);
        heads.append(head);
        const row = document.createElement('div');
        row.className = 'song-row';
        for (let b = left; b < right; b++) {
          const cell = button(
            (master ? masterLanes[lane - 24] : 'Track ' + (lane + 1)) + ', bar ' + (b + 1),
          );
          cell.dataset.bar = b;
          cell.dataset.lane = lane;
          if (b % 4 === 0) cell.classList.add('measure');
          if (b >= song.bars) cell.classList.add('beyond');
          const item = layout[lane]?.[b];
          if (item) {
            const kind = instrument(item.r);
            cell.dataset.instrument = kind;
            cell.title = item.r.name;
            cell.setAttribute('aria-description', item.r.name);
            if (kind === 'Keys' && item.r.color === 5) cell.classList.add('accent');
            if (item.clip.bar === b && item.owner === lane) {
              const glyph = document.createElement('img');
              glyph.alt = '';
              glyph.src = image(kind, item.r.color);
              cell.append(glyph);
            }
          } else if (master) {
            const value = masterText(song.master, lane, b);
            if (value !== null) {
              cell.classList.add('automated');
              cell.textContent = value;
            }
          }
          if (
            state.anchor &&
            lane >= Math.min(state.lane, state.anchor.lane) &&
            lane <= Math.max(state.lane, state.anchor.lane) &&
            b >= Math.min(state.bar, state.anchor.bar) &&
            b <= Math.max(state.bar, state.anchor.bar)
          )
            cell.classList.add('in-area');
          row.append(cell);
        }
        rows.append(row);
      }
      cells.replaceChildren(rows);
      labels.replaceChildren(heads);
      ruler.replaceChildren(ticks);
      if (hadFocus) viewport.focus({ preventScroll: true });
      paintedSong = song;
      windowKey = key;
      anchorKey = anchor;
      selected = null;
    }
    const next = cells.children[state.lane - top]?.children[state.bar - left];
    if (selected !== next) {
      selected?.removeAttribute('aria-current');
      next?.setAttribute('aria-current', 'true');
      selected = next;
    }
    const previous = labels.querySelector('[aria-current]');
    const current = labels.children[state.lane - top];
    if (previous !== current) {
      previous?.removeAttribute('aria-current');
      current?.setAttribute('aria-current', 'true');
    }
    viewport.setAttribute(
      'aria-label',
      'Song timeline, channel ' + (state.lane + 1) + ', bar ' + (state.bar + 1),
    );
  }
  function size(follow) {
    if (!song || !viewport.clientWidth) return;
    const css = getComputedStyle(host);
    width = parseInt(css.getPropertyValue('--cell-w'), 10);
    height = parseInt(css.getPropertyValue('--row-h'), 10);
    count = state.world ? 24 : 28;
    space.style.width = maxBars * width + 'px';
    space.style.height = count * height + 'px';
    if (follow) {
      const x = state.bar * width,
        y = state.lane * height;
      viewport.scrollLeft = Math.max(
        x + width - viewport.clientWidth,
        Math.min(x, viewport.scrollLeft),
      );
      viewport.scrollTop = Math.max(
        y + height - viewport.clientHeight,
        Math.min(y, viewport.scrollTop),
      );
    }
    render();
  }
  viewport.addEventListener('scroll', render, { passive: true });
  new ResizeObserver(() => size(Boolean(selected?.isConnected))).observe(viewport);
  cells.onclick = (e) => {
    const cell = e.target.closest('button');
    if (cell) actions.track(...locate(cell), true);
  };
  cells.ondblclick = (e) => {
    if (e.target.closest('[data-instrument]')) actions.edit();
  };
  cells.oncontextmenu = (e) => {
    const cell = e.target.closest('button');
    if (!cell) return;
    e.preventDefault();
    e.stopPropagation();
    actions.track(...locate(cell), false);
    actions.menu();
  };
  labels.onclick = (e) => {
    const head = e.target.closest('button');
    if (head) actions.track(Number(head.dataset.lane), state.bar, false);
  };
  return {
    update(next, s) {
      const follow =
        song?.id !== next.id || lastBar !== s.bar || lastLane !== s.lane || lastWorld !== s.world;
      song = next;
      state = s;
      host.classList.toggle('world', s.world);
      size(follow);
      lastBar = s.bar;
      lastLane = s.lane;
      lastWorld = s.world;
    },
  };
}
