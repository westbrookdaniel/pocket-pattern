import { colors } from '../studio/project.js';
import { control, element } from './deck-controls.js';
export function jamLauncher(host, ui) {
  const pads = new Map(),
    rows = [];
  let lastSet = -1,
    previous = new Set();
  const matrix = element('div', 'loop-launcher');
  const clock = element('div', 'loop-clock');
  const mapping = element('span', '');
  clock.append(mapping);
  for (let i = 0; i < 4; i++) clock.append(element('i'));
  clock.append(element('time', '', ui.jam.elapsed()));
  control(clock, 'Stop loops', ui.jam.releaseLoops, 'Stop loops on the next beat');
  matrix.append(clock);
  ui.jam.sets().forEach((set, bank) => {
    const strip = element('div', 'loop-set');
    strip.dataset.set = bank;
    const select = control(
      strip,
      'Set ' + (bank + 1),
      () => {
        ui.jam.selectSet(bank);
        update();
      },
      'Use keyboard set ' + (bank + 1),
    );
    select.className = 'set-selector';
    rows.push(strip);
    for (const [pad, r] of set.entries()) {
      const name = ui.song.riffs.find((q) => q.id === ui.song.jamMelody?.[bank])?.name ?? r.name;
      const button = control(
        strip,
        '',
        () => ui.jam.trigger(bank, pad),
        'Launch ' + name + ' · Set ' + (bank + 1) + ' pad ' + (pad + 1),
      );
      button.className = 'loop-pad';
      button.dataset.state = 'off';
      button.ariaPressed = 'false';
      pads.set(bank + ':' + pad, button);
      button.style.setProperty('--loop-color', colors[r.color]);
      button.dataset.bank = bank;
      button.dataset.pad = pad;
      button.dataset.length = r.bars + (r.bars === 1 ? ' bar' : ' bars');
      button.append(
        element('kbd', '', 'QWER'[pad]),
        element('strong', '', name),
        element('small', '', r.bars + (r.bars === 1 ? ' bar' : ' bars')),
      );
    }
    matrix.append(strip);
  });
  host.append(matrix);
  const time = clock.querySelector('time'),
    lamps = [...clock.querySelectorAll('i')];
  function update() {
    const active = ui.jam.keyboardSet();
    if (lastSet !== active) {
      if (rows[lastSet]) {
        rows[lastSet].classList.remove('keyed');
        rows[lastSet].firstChild.ariaPressed = 'false';
      }
      rows[active].classList.add('keyed');
      rows[active].firstChild.ariaPressed = 'true';
      mapping.textContent = 'Q W E R · Set ' + (active + 1);
      if (lastSet !== -1) rows[active].scrollIntoView({ block: 'nearest' });
      lastSet = active;
    }
    const elapsed = ui.jam.elapsed(),
      beat = ui.jam.beat();
    if (time.textContent !== elapsed) time.textContent = elapsed;
    lamps.forEach((el, i) => el.classList.toggle('lit', beat === i));
    matrix.style.setProperty('--jam-phase', ui.jam.phase() * 100 + '%');
    const live = new Set(ui.jam.activePads());
    for (const key of new Set([...live, ...previous])) {
      const button = pads.get(key);
      if (!button) continue;
      const state = ui.jam.padState(+button.dataset.bank, +button.dataset.pad);
      if (state === button.dataset.state) continue;
      button.dataset.state = state;
      button.ariaPressed = String(state === 'queued' || state === 'playing');
      button.querySelector('small').textContent =
        state === 'off'
          ? button.dataset.length
          : { queued: 'Queued', playing: 'Playing', stopping: 'Stopping' }[state];
    }
    previous = live;
  }
  update();
  return update;
}
