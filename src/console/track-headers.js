import { digits } from './paint.js';
import { masterLanes } from './master-controls.js';

export function trackHeaders(host, actions) {
  const rows = [];
  let current;
  function create(lane) {
    const master = lane >= 24;
    const row = document.createElement('div');
    row.className = 'channel-strip';
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'channel-name';
    key.dataset.lane = lane;
    key.ariaLabel = master ? masterLanes[lane - 24] + ' automation' : 'Channel ' + (lane + 1);
    key.setAttribute('aria-haspopup', 'dialog');
    const number = document.createElement('b');
    number.textContent = master ? ['V', 'R', 'T', 'K'][lane - 24] : digits(lane + 1, 2);
    const name = document.createElement('span');
    key.append(number, name);
    key.onclick = () => {
      const box = key.getBoundingClientRect();
      actions.trackActions(lane, { x: box.right, y: box.top });
    };
    row.append(key);
    const toggles = [];
    let meter;
    if (!master) {
      for (const action of ['mute', 'solo']) {
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'channel-toggle';
        toggle.dataset.mix = action;
        toggle.textContent = action === 'mute' ? 'M' : 'S';
        toggle.ariaLabel = (action === 'mute' ? 'Mute' : 'Solo') + ' track ' + (lane + 1);
        toggle.title = toggle.ariaLabel;
        toggle.onclick = () => actions.trackMix(lane, action);
        row.append(toggle);
        toggles.push(toggle);
      }
      meter = document.createElement('i');
      meter.className = 'channel-meter';
      meter.ariaHidden = 'true';
      row.append(meter);
    }
    host.append(row);
    return { row, key, name, toggles, meter, percent: 0 };
  }
  function select(lane) {
    if (current === rows[lane]) return;
    if (current) {
      current.key.removeAttribute('aria-current');
      for (const b of [current.key, ...current.toggles]) b.tabIndex = -1;
    }
    current = rows[lane];
    if (current) {
      current.key.setAttribute('aria-current', 'true');
      for (const b of [current.key, ...current.toggles]) b.tabIndex = 0;
    }
  }
  return {
    select,
    render(song, names, count, state) {
      while (rows.length > count) rows.pop().row.remove();
      for (let lane = 0; lane < count; lane++) {
        const item = rows[lane] ?? (rows[lane] = create(lane));
        const track = song.lanes[lane];
        item.name.textContent = lane < 24 ? names[lane] : masterLanes[lane - 24];
        item.key.title = item.key.ariaLabel + ' · ' + item.name.textContent + ' · Open actions';
        item.key.classList.toggle('armed', state.armed === lane);
        item.key.ariaDescription =
          item.name.textContent + (state.armed === lane ? ' · Armed for recording' : '');
        for (const b of [item.key, ...item.toggles]) {
          b.disabled = Boolean(state.take);
          b.tabIndex = lane === state.lane ? 0 : -1;
        }
        for (const toggle of item.toggles)
          toggle.ariaPressed = String(Boolean(track?.mix[toggle.dataset.mix]));
      }
      select(state.lane);
    },
    levels(song) {
      for (let lane = 0; lane < Math.min(24, rows.length); lane++) {
        const item = rows[lane];
        const id = song?.lanes[lane]?.id;
        const peak = id ? actions.channelLevel(id) : 0;
        const percent =
          peak > 0
            ? Math.round(Math.max(0, Math.min(100, (1 + (20 * Math.log10(peak)) / 48) * 100)))
            : 0;
        if (percent !== item.percent) {
          item.percent = percent;
          item.meter.style.setProperty('--peak', percent + '%');
        }
      }
    },
  };
}
