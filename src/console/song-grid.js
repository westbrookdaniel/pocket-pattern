import { lettering } from './lettering.js';
import { consoleScrollbar } from './scrollbar.js';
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
  host.innerHTML = `<div class="song-scroll" id="song-scrollport" role="group" tabindex="0" aria-label="Song timeline">
    <div class="scroll-sheet"><div class="song-corner">Channel</div><div class="song-ruler"></div>
    <div class="song-labels"></div><div class="song-space"><div class="song-window"></div></div></div></div>`;
  const viewport = host.querySelector('.song-scroll'),
    space = host.querySelector('.song-space'),
    cells = host.querySelector('.song-window'),
    labels = host.querySelector('.song-labels'),
    ruler = host.querySelector('.song-ruler');
  let song,
    state,
    paintedSong,
    windowKey = '',
    selectedKey = null,
    lastLane,
    lastBar,
    lastWorld,
    width,
    height,
    count;
  let usage = new Map();
  let selected = null,
    previousArm,
    anchorKey = '',
    laneTitles = [];
  const head = document.createElement('i');
  head.className = 'song-playhead';
  space.append(head);
  const takeRegion = document.createElement('i');
  takeRegion.className = 'recorded-region';
  takeRegion.hidden = true;
  space.append(takeRegion);
  const overview = document.createElement('canvas');
  overview.className = 'song-overview';
  overview.setAttribute('aria-label', 'Song overview: click to move the cursor');
  host.append(overview);
  overview.onclick = (e) => {
    const box = overview.getBoundingClientRect();
    actions.track(
      Math.min(23, Math.floor((24 * (e.clientY - box.top)) / box.height)),
      Math.min(song.bars - 1, Math.floor((song.bars * (e.clientX - box.left)) / box.width)),
      false,
    );
  };
  let mapSong, mapLane, mapBar;
  function drawMap() {
    if (!state.world || !overview.clientWidth) return;
    if (
      mapSong === song &&
      mapLane === state.lane &&
      mapBar === state.bar &&
      overview.width === overview.clientWidth
    )
      return;
    overview.width = overview.clientWidth;
    overview.height = 48;
    const g = overview.getContext('2d'),
      dx = overview.width / song.bars;
    g.fillStyle = '#081330';
    g.fillRect(0, 0, overview.width, 48);
    const riffs = new Map(song.riffs.map((r) => [r.id, r]));
    song.lanes.forEach((l, i) =>
      l.clips.forEach((c) => {
        const r = riffs.get(c.riff);
        g.fillStyle = ['#27896b', '#b1ac32', '#4baf37', '#468778', '#7a9447', '#83aa39'][
          r.color % 6
        ];
        g.fillRect(c.bar * dx, i * 2, Math.max(1, r.bars * dx), 2 * (r.channels ?? 1));
      }),
    );
    g.fillStyle = '#baff6b';
    g.fillRect(Math.min(overview.width - 2, state.bar * dx), state.lane * 2, Math.max(2, dx), 2);
    mapSong = song;
    mapBar = state.bar;
    mapLane = state.lane;
  }
  const horizontal = consoleScrollbar(host, viewport, false, () => width);
  const vertical = consoleScrollbar(host, viewport, true, () => height);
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
    horizontal();
    vertical();
    drawMap();
    const block = 8;
    const left = Math.max(0, (Math.floor(viewport.scrollLeft / width / block) - 1) * block);
    const right = Math.min(
      maxBars,
      left + (Math.ceil(viewport.clientWidth / width / block) + 3) * block,
    );
    const top = 0,
      bottom = count;
    setPosition(cells, left * width, 0);
    head.hidden = state.playhead == null;
    if (!head.hidden) head.style.left = state.playhead * width + 'px';
    const take = state.take;
    takeRegion.hidden = !take;
    if (take)
      Object.assign(takeRegion.style, {
        left: take.first * width + 'px',
        top: take.lane * height + 'px',
        height: height + 'px',
        width: Math.max(3, take.progress * take.count * width) + 'px',
      });
    host.dataset.tool = state.tool;
    const key = [
      left,
      top,
      right,
      bottom,
      width,
      height,
      state.armed,
      state.cycle?.first,
      state.cycle?.end,
    ].join(':');
    const origin = state.anchor ?? state.keyboardAnchor;
    const anchor = origin ? [origin.lane, origin.bar, state.lane, state.bar].join(':') : '';
    if (windowKey !== key || song !== paintedSong || anchorKey !== anchor) {
      const refreshLabels =
        song !== paintedSong || labels.childElementCount !== count || previousArm !== state.armed;
      const hadFocus = cells.contains(document.activeElement);
      const rows = document.createDocumentFragment(),
        heads = document.createDocumentFragment(),
        ticks = document.createDocumentFragment();
      const layout = trackLayout(song);
      if (song !== paintedSong) {
        usage = new Map();
        for (const l of song.lanes)
          for (const c of l.clips) usage.set(c.riff, (usage.get(c.riff) ?? 0) + 1);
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
        tick.dataset.bar = b;
        tick.textContent = b % 4 === 0 ? digits(b + 1) : '';
        if (!state.world && b % 4 !== 0) tick.textContent = String(b + 1);
        tick.classList.toggle('measure', b % 4 === 0);
        if (tick.textContent && b % 4 === 0) lettering(tick, digits(b + 1), true);
        tick.classList.toggle(
          'cycled',
          Boolean(state.cycle && b >= state.cycle.first && b < state.cycle.end),
        );
        ticks.append(tick);
      }
      for (let lane = top; lane < bottom; lane++) {
        const master = lane >= 24;
        if (refreshLabels) {
          const head = button('Channel ' + (lane + 1));
          head.dataset.lane = lane;
          const number = document.createElement('b'),
            title = document.createElement('span');
          number.textContent = master ? ['V', 'R', 'T', 'K'][lane - 24] : digits(lane + 1, 2);
          title.textContent = master ? masterLanes[lane - 24] : laneTitles[lane];
          lettering(number, number.textContent, !master);
          head.append(number, title);
          head.title = (master ? 'Master ' : 'Channel ' + (lane + 1) + ' · ') + title.textContent;
          head.style.setProperty(
            '--channel-level',
            Math.round(100 * (song.lanes[lane]?.mix.volume ?? 0)) + '%',
          );
          if (!master) {
            head.setAttribute('aria-pressed', String(state.armed === lane));
            head.title += ' · Arm for recording';
            head.classList.toggle('armed', state.armed === lane);
          }
          heads.append(head);
        }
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
            cell.draggable = true;
            if (lane === item.owner) cell.classList.add('region-top');
            if (lane === item.owner + (item.r.channels ?? 1) - 1)
              cell.classList.add('region-bottom');
            cell.classList.toggle('region-first', b === item.clip.bar);
            cell.classList.toggle('region-last', b === item.clip.bar + item.r.bars - 1);
            cell.dataset.clip = item.clip.id;
            cell.setAttribute('aria-description', item.r.name);
            if (kind === 'Keys' && item.r.color === 5) cell.classList.add('accent');
            if (item.clip.bar === b && item.owner === lane) {
              const glyph = document.createElement('img');
              glyph.alt = '';
              glyph.src = image(kind, item.r.color);
              const label = document.createElement('small');
              label.textContent = item.r.name;
              cell.append(glyph, label);
              if (usage.get(item.r.id) > 1) {
                const uses = document.createElement('span');
                uses.className = 'linked-uses';
                uses.textContent = '×' + usage.get(item.r.id);
                cell.append(uses);
                cell.ariaDescription =
                  item.r.name + ' · ' + usage.get(item.r.id) + ' linked placements';
              }
            }
          } else if (
            !master &&
            b > 0 &&
            layout[lane]?.[b - 1]?.owner === lane &&
            b === layout[lane].length
          ) {
            cell.classList.add('repeat-bar');
            cell.title = 'Repeat linked riff';
            cell.ariaDescription = cell.title;
            cell.textContent = '+';
          } else if (master) {
            const value = masterText(song.master, lane, b);
            if (value !== null) {
              cell.classList.add('automated');
              cell.textContent = value;
            }
          }
          if (
            origin &&
            lane >= Math.min(state.lane, origin.lane) &&
            lane <= Math.max(state.lane, origin.lane) &&
            b >= Math.min(state.bar, origin.bar) &&
            b <= Math.max(state.bar, origin.bar)
          )
            cell.classList.add('in-area');
          row.append(cell);
        }
        rows.append(row);
      }
      cells.replaceChildren(rows);
      if (refreshLabels) labels.replaceChildren(heads);
      previousArm = state.armed;
      ruler.style.paddingLeft = left * width + 'px';
      ruler.replaceChildren(ticks);
      if (hadFocus) viewport.focus({ preventScroll: true });
      paintedSong = song;
      windowKey = key;
      anchorKey = anchor;
      selected = null;
      selectedKey = null;
    }
    const ids = [...state.selection].join(',');
    if (selectedKey !== ids) {
      for (const cell of cells.querySelectorAll('[data-clip]')) {
        const picked = state.selection.has(cell.dataset.clip);
        cell.classList.toggle('region-selected', picked);
        const grip = cell.querySelector('.region-grip');
        if (!picked) grip?.remove();
        else if (!grip && cell.matches('.region-first.region-top')) {
          const handle = document.createElement('span');
          handle.className = 'region-grip';
          handle.textContent = '⠿';
          handle.ariaHidden = 'true';
          cell.append(handle);
        }
      }
      selectedKey = ids;
    }
    const next = cells.children[state.lane - top]?.children[state.bar - left];
    if (selected !== next) {
      selected?.querySelector('.cursor-tool')?.remove();
      selected?.removeAttribute('aria-current');
      next?.setAttribute('aria-current', 'true');
      if (next && !state.world) {
        const glyph = document.createElement('i');
        glyph.className = 'cursor-tool';
        glyph.ariaHidden = 'true';
        next.append(glyph);
      }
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
  let gutter = 0;
  function size(follow, measure = true) {
    if (!song || !viewport.clientWidth) return;
    if (measure || !width) {
      const css = getComputedStyle(host);
      gutter = labels.offsetWidth;
      width = parseInt(css.getPropertyValue('--cell-w'), 10);
      height = parseInt(css.getPropertyValue('--row-h'), 10);
      count = state.world ? 24 : 28;
      space.style.width = maxBars * width + 'px';
      space.style.height = count * height + 'px';
    }
    if (follow) {
      const x = state.bar * width,
        y = state.lane * height;
      viewport.scrollLeft = Math.max(
        x + width + gutter - viewport.clientWidth,
        Math.min(x, viewport.scrollLeft),
      );
      viewport.scrollTop = Math.max(
        y + height + ruler.offsetHeight - viewport.clientHeight,
        Math.min(y, viewport.scrollTop),
      );
    }
    render();
  }
  function zoom(targetWidth, x, y, anchor) {
    if (!width || !height || state.world) return;
    const rect = viewport.getBoundingClientRect();
    const next = Math.round(
      Math.min(144, Math.max(matchMedia('(pointer:coarse)').matches ? 44 : 28, targetWidth)),
    );
    const col = anchor?.col ?? (viewport.scrollLeft + x - rect.left - gutter) / width;
    const lane = anchor?.lane ?? (viewport.scrollTop + y - rect.top - ruler.offsetHeight) / height;
    const rowHeight = Math.round((height * next) / width);
    host.style.setProperty('--cell-w', next + 'px');
    host.style.setProperty('--row-h', rowHeight + 'px');
    size(false);
    viewport.scrollLeft = col * next - (x - rect.left - gutter);
    viewport.scrollTop = lane * rowHeight - (y - rect.top - ruler.offsetHeight);
    render();
  }
  viewport.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey || state.world) return;
      e.preventDefault();
      zoom(width * Math.exp(-e.deltaY * 0.015), e.clientX, e.clientY);
    },
    { passive: false },
  );
  let pinch;
  function fingers(touches) {
    const [a, b] = touches;
    return {
      d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
    };
  }
  viewport.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 2 || state.world) return;
      e.preventDefault();
      releaseHold();
      marquee = null;
      touchMove = null;
      box.hidden = true;
      suppress = true;
      const { d, x, y } = fingers(e.touches),
        rect = viewport.getBoundingClientRect();
      pinch = {
        width,
        d: Math.max(1, d),
        col: (viewport.scrollLeft + x - rect.left - gutter) / width,
        lane: (viewport.scrollTop + y - rect.top - ruler.offsetHeight) / height,
      };
    },
    { passive: false },
  );
  viewport.addEventListener(
    'touchmove',
    (e) => {
      if (marquee && e.touches.length === 1) e.preventDefault();
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const { d, x, y } = fingers(e.touches);
      zoom((pinch.width * d) / pinch.d, x, y, pinch);
    },
    { passive: false },
  );
  for (const event of ['touchend', 'touchcancel'])
    viewport.addEventListener(event, () => {
      pinch = null;
    });
  viewport.addEventListener('scroll', render, { passive: true });
  new ResizeObserver(() => size(false)).observe(viewport);
  cells.onclick = (e) => {
    const cell = e.target.closest('button');
    if (suppress) {
      suppress = false;
      return;
    }
    if (e.altKey && cell?.dataset.clip) return actions.pickRegion(...locate(cell));
    if (cell?.classList.contains('repeat-bar') && state.tool === 'Pointer' && !e.metaKey)
      return actions.repeatBar(+cell.dataset.lane, +cell.dataset.bar - 1);
    if (cell) actions.track(...locate(cell), true, e.shiftKey, state.tool);
  };
  cells.ondblclick = (e) => {
    if (e.target.closest('[data-instrument]')) actions.edit();
  };
  let hold,
    marquee,
    suppress = false;
  const box = document.createElement('i');
  box.className = 'song-marquee';
  box.hidden = true;
  space.append(box);
  const under = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('.song-row button');
  cells.addEventListener('pointerdown', (e) => {
    suppress = false;
    const b = under(e);
    if (!b || e.button || (b.dataset.clip && state.tool !== 'Pencil') || +b.dataset.lane >= 24)
      return;
    const pencil = state.tool === 'Pencil';
    if (e.pointerType === 'touch' && !pencil) return;
    marquee = { cell: locate(b), add: e.shiftKey, pencil };
    b.setPointerCapture(e.pointerId);
  });
  cells.addEventListener('pointermove', (e) => {
    const b = under(e);
    if (!marquee || !b) return;
    const [l, x] = locate(b),
      [a, y] = marquee.cell;
    if (l === a && x === y && box.hidden) return;
    const slots = marquee.pencil ? actions.paintPreview(a, y, x) : [];
    box.replaceChildren(
      ...slots.map((slot) => {
        const block = document.createElement('i');
        block.className = slot.free ? 'paint-free' : 'paint-skipped';
        block.style.width = slot.bars * width + 'px';
        return block;
      }),
    );
    box.hidden = false;
    Object.assign(box.style, {
      left: Math.min(x, y) * width + 'px',
      top: (marquee.pencil ? a : Math.min(l, a)) * height + 'px',
      width: (slots.length ? slots.length * slots[0].bars : Math.abs(x - y) + 1) * width + 'px',
      height: (marquee.pencil ? (slots[0]?.channels ?? 1) : Math.abs(l - a) + 1) * height + 'px',
    });
  });
  cells.addEventListener('pointerup', (e) => {
    const b = under(e);
    if (marquee && b && !box.hidden) {
      suppress = true;
      if (marquee.pencil) actions.drawRiff(...marquee.cell, +b.dataset.bar);
      else actions.marquee(...marquee.cell, ...locate(b), marquee.add);
    }
    marquee = null;
    box.hidden = true;
    box.replaceChildren();
  });
  cells.addEventListener('pointercancel', () => {
    marquee = null;
    box.hidden = true;
  });

  let touchMove;
  cells.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.region-grip');
    if (!grip || e.pointerType !== 'touch') return;
    const b = grip.closest('button');
    touchMove = { id: b.dataset.clip, pointer: e.pointerId };
    grip.setPointerCapture(e.pointerId);
  });
  cells.addEventListener('pointermove', (e) => {
    if (!touchMove || e.pointerId !== touchMove.pointer) return;
    const b = under(e);
    if (!b) return;
    const [lane, bar] = locate(b);
    box.hidden = false;
    Object.assign(box.style, {
      left: bar * width + 'px',
      top: lane * height + 'px',
      width: width + 'px',
      height: height + 'px',
    });
  });
  cells.addEventListener('pointerup', (e) => {
    if (!touchMove || e.pointerId !== touchMove.pointer) return;
    const b = under(e),
      id = touchMove.id;
    touchMove = null;
    box.hidden = true;
    if (b) {
      suppress = true;
      actions.drop(id, ...locate(b), false);
    }
  });
  cells.addEventListener('pointercancel', () => {
    touchMove = null;
    box.hidden = true;
  });
  function releaseHold() {
    if (hold) clearTimeout(hold.timer);
    hold = null;
  }
  cells.addEventListener('pointerdown', (e) => {
    releaseHold();
    const cell = e.target.closest('button');
    if (e.pointerType !== 'touch' || !cell || touchMove || state.tool === 'Pencil') return;
    const x = e.clientX,
      y = e.clientY;
    hold = {
      x,
      y,
      timer: setTimeout(() => {
        if (!cell.dataset.clip && +cell.dataset.lane < 24) {
          marquee = { cell: locate(cell), add: false, pencil: false };
          cell.setPointerCapture(e.pointerId);
          box.hidden = false;
          Object.assign(box.style, {
            left: cell.dataset.bar * width + 'px',
            top: cell.dataset.lane * height + 'px',
            width: width + 'px',
            height: height + 'px',
          });
        } else {
          actions.track(...locate(cell), false);
          actions.menu({ x, y, touch: true });
        }
        releaseHold();
      }, 500),
    };
  });
  cells.addEventListener('pointermove', (e) => {
    if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) releaseHold();
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    cells.addEventListener(event, releaseHold);
  cells.oncontextmenu = (e) => {
    releaseHold();
    const cell = e.target.closest('button');
    if (!cell) return;
    e.preventDefault();
    e.stopPropagation();
    actions.track(...locate(cell), false);
    actions.menu({ x: e.clientX, y: e.clientY });
  };
  cells.ondragstart = (e) => {
    const cell = e.target.closest('[data-clip]');
    if (cell) {
      const [lane, b] = locate(cell),
        item = trackLayout(song)[lane][b];
      e.dataTransfer.setData(
        'application/x-pocket-clip',
        JSON.stringify([cell.dataset.clip, lane - item.owner, b - item.clip.bar]),
      );
    }
  };
  cells.ondragover = (e) => {
    if (
      e.dataTransfer.types.some((t) =>
        ['application/x-pocket-clip', 'application/x-pocket-riff'].includes(t),
      )
    )
      e.preventDefault();
  };
  cells.ondrop = (e) => {
    const cell = e.target.closest('button');
    if (!cell) return;
    const [lane, bar] = locate(cell),
      riff = e.dataTransfer.getData('application/x-pocket-riff');
    if (riff) {
      e.preventDefault();
      actions.dropRiff(riff, lane, bar);
      return;
    }
    const data = e.dataTransfer.getData('application/x-pocket-clip');
    if (!data) return;
    try {
      const [id, dy, dx] = JSON.parse(data);
      if (
        typeof id !== 'string' ||
        !Number.isInteger(dy) ||
        !Number.isInteger(dx) ||
        lane < dy ||
        bar < dx
      )
        return;
      e.preventDefault();
      actions.drop(id, lane - dy, bar - dx, e.altKey);
    } catch {
      return;
    }
  };
  let rulerStart;
  const rulerBar = (e) =>
    Math.max(
      0,
      Math.min(song.bars - 1, Math.floor((e.clientX - ruler.getBoundingClientRect().left) / width)),
    );
  ruler.title = 'Click to seek · drag to cycle bars';
  ruler.removeAttribute('aria-hidden');
  ruler.setAttribute('aria-label', 'Song ruler');
  ruler.onpointerdown = (e) => {
    if (e.button || state.take) return;
    rulerStart = rulerBar(e);
    ruler.setPointerCapture(e.pointerId);
  };
  ruler.onpointermove = (e) => {
    if (rulerStart == null) return;
    const bar = rulerBar(e),
      left = Math.floor(viewport.scrollLeft / width);
    Array.from(ruler.children).forEach((el, i) =>
      el.classList.toggle(
        'cycle-preview',
        +el.dataset.bar >= Math.min(bar, rulerStart) &&
          +el.dataset.bar <= Math.max(bar, rulerStart),
      ),
    );
  };
  ruler.onpointercancel = () => {
    rulerStart = null;
    ruler.querySelectorAll('.cycle-preview').forEach((el) => el.classList.remove('cycle-preview'));
  };
  ruler.onpointerup = (e) => {
    if (rulerStart == null) return;
    const first = rulerStart,
      last = rulerBar(e);
    ruler.onpointercancel();
    if (first === last && !e.shiftKey) actions.seekBar(last);
    else actions.setCycle(Math.min(first, last), Math.max(first, last) + 1);
  };
  labels.onclick = (e) => {
    const head = e.target.closest('button');
    if (head)
      +head.dataset.lane < 24
        ? actions.arm(+head.dataset.lane)
        : actions.track(+head.dataset.lane, state.bar, false);
  };
  return {
    updateHead(pos) {
      if (pos != null && width) head.style.left = pos * width + 'px';
    },
    update(next, s) {
      const follow =
        song?.id !== next.id || lastBar !== s.bar || lastLane !== s.lane || lastWorld !== s.world;
      song = next;
      state = s;
      if (lastWorld !== s.world) {
        host.style.removeProperty('--cell-w');
        host.style.removeProperty('--row-h');
      }
      host.classList.toggle('world', s.world);
      host.classList.toggle('pencil-tool', s.tool === 'Pencil');
      size(follow && (s.followCursor || lastWorld !== s.world), lastWorld !== s.world);
      lastBar = s.bar;
      lastLane = s.lane;
      lastWorld = s.world;
    },
  };
}
