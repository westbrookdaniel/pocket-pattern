// The scrollport owns the position, including touch inertia and wheel input.
export function consoleScrollbar(host, port, vertical, step, menu = false) {
  const axis = vertical ? 'clientY' : 'clientX';
  const leading = vertical ? 'top' : 'left';
  const size = vertical ? 'clientHeight' : 'clientWidth';
  const extent = vertical ? 'scrollHeight' : 'scrollWidth';
  const pos = vertical ? 'scrollTop' : 'scrollLeft';
  const rail = document.createElement('div');
  rail.className = 'console-rail ' + (vertical ? 'vertical' : 'horizontal');
  const track = document.createElement('div'),
    thumb = document.createElement('i');
  track.className = 'rail-track';
  track.setAttribute('role', 'scrollbar');
  track.tabIndex = 0;
  track.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
  track.setAttribute('aria-controls', port.id);
  track.ariaLabel = menu ? 'Scroll menu' : vertical ? 'Scroll channels' : 'Scroll bars';
  track.append(thumb);
  function arrow(sign, symbol, label) {
    const b = document.createElement('button');
    b.type = 'button';
    b.ariaLabel = label;
    b.textContent = symbol;
    b.onclick = () => {
      port[pos] += sign * step();
    };
    return b;
  }
  rail.append(
    arrow(
      -1,
      vertical ? '▴' : '◂',
      menu ? 'Previous menu row' : vertical ? 'Previous channel' : 'Previous bar',
    ),
    track,
    arrow(1, vertical ? '▾' : '▸', menu ? 'Next menu row' : vertical ? 'Next channel' : 'Next bar'),
  );
  host.append(rail);
  let travel = 0,
    range = 0,
    origin = null;
  function sync() {
    const available = track[size];
    if (!available) return;
    range = Math.max(0, port[extent] - port[size]);
    const length = Math.min(
      available,
      Math.max(menu ? 26 : 42, Math.round((available * port[size]) / port[extent])),
    );
    travel = available - length;
    const offset = range ? Math.round((travel * port[pos]) / range) : 0;
    thumb.style[vertical ? 'height' : 'width'] = length + 'px';
    thumb.style.transform = (vertical ? 'translateY(' : 'translateX(') + offset + 'px)';
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(range));
    track.setAttribute('aria-valuenow', String(Math.round(port[pos])));
    track.setAttribute(
      'aria-valuetext',
      (menu ? 'Row ' : vertical ? 'Channel ' : 'Bar ') + (Math.floor(port[pos] / step()) + 1),
    );
  }
  track.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    track.focus({ preventScroll: true });
    if (e.target !== thumb) {
      port[pos] += (e[axis] < thumb.getBoundingClientRect()[leading] ? -1 : 1) * port[size];
      return;
    }
    origin = { pointer: e.pointerId, coord: e[axis], pos: port[pos] };
    track.setPointerCapture(e.pointerId);
  };
  track.onpointermove = (e) => {
    if (origin?.pointer === e.pointerId && travel)
      port[pos] = origin.pos + ((e[axis] - origin.coord) * range) / travel;
  };
  track.onlostpointercapture = () => {
    origin = null;
  };
  track.onkeydown = (e) => {
    const amount = {
      Home: -range,
      End: range,
      PageUp: -port[size],
      PageDown: port[size],
      [vertical ? 'ArrowUp' : 'ArrowLeft']: -step(),
      [vertical ? 'ArrowDown' : 'ArrowRight']: step(),
    }[e.key];
    if (amount === undefined) return;
    e.preventDefault();
    port[pos] += amount;
  };
  rail.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const delta =
        (vertical ? e.deltaY : e.deltaX || e.deltaY) *
        (e.deltaMode === 1 ? step() : e.deltaMode === 2 ? port[size] : 1);
      port[pos] += delta;
    },
    { passive: false },
  );
  return sync;
}
