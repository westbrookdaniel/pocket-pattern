import { control, element, group, row } from './deck-controls.js';
import { curves } from '../audio/expression.js';
import { parameterIcon, envelopeTrace } from './instrument-display.js';
const pitches = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export function pianoDeck(host, ui) {
  const s = ui.s,
    riff = ui.riff();
  if (!riff) return control(row(host), 'Create riff', ui.createRiff);
  let part = host.querySelector('.piano-module');
  const existingShell = part?.querySelector('.keyboard-shell');
  if (part) {
    part.querySelector('h3').textContent = riff.name;
    for (const child of [...part.querySelectorAll(':scope > .work-row')]) child.remove();
    for (const rack of host.querySelectorAll('.parameter-rack,.envelope-rack')) rack.remove();
  } else part = group(host, riff.name, 'piano-module');
  const channels = row(part);
  const channelBank = element('div', 'riff-channel-bank');
  channelBank.ariaLabel = 'Riff channels';
  for (let i = 0; i < (riff.channels ?? 1); i++)
    control(
      channelBank,
      String(i + 1).padStart(2, '0'),
      () => ui.chooseChannel(i),
      'Riff channel ' + (i + 1),
      i === (s.channel ?? 0),
    );
  control(channels, s.inst, ui.instrumentsMenu, 'Choose instrument');
  control(channels, 'Audition riff', ui.auditionRiff);
  control(channels, 'Parameters', ui.riffPanel);
  const nav = row(part);
  for (let i = 0; i < riff.bars; i++)
    control(nav, 'Bar ' + (i + 1), () => ui.riffPage(i), 'Riff bar ' + (i + 1), i === s.riffBar);
  const shell = existingShell ?? element('div', 'keyboard-shell');
  const octaves = element('div', 'octave-rail');
  octaves.ariaLabel = 'Octave bank';
  for (let i = 10; i >= 0; i--) {
    const key = control(octaves, String(i), () => ui.octave(i), 'Show octave ' + i, i === s.oct);
    key.style.setProperty('--oct-hue', String(95 + i * 15));
  }
  const scroll = shell.querySelector('.work-grid-scroll') ?? element('div', 'work-grid-scroll'),
    grid = element('div', 'work-roll');
  if (existingShell) {
    for (const old of shell.querySelectorAll('.riff-channel-bank,.octave-rail')) old.remove();
    shell.prepend(channelBank, octaves);
  } else {
    shell.append(channelBank, octaves, scroll);
    part.append(shell);
  }
  part.append(nav, channels);
  scroll.replaceChildren(grid);
  const steps = riff.bars * 16;
  grid.style.setProperty('--steps', steps);
  if (s.noteWidth) grid.style.setProperty('--note-width', s.noteWidth + 'px');
  grid.append(element('b', '', 'Pitch'));
  for (let i = 0; i < steps; i++)
    grid.append(
      element(
        'b',
        i % 16 === 0 ? 'bar-start' : '',
        i % 16 === 0 ? i / 16 + 1 + '.1' : i % 4 === 0 ? String((i % 16) / 4 + 1) : '·',
      ),
    );
  const cell = (x, y) => document.elementFromPoint(x, y)?.closest('.work-roll [data-step]');
  let holdTimer,
    gesture,
    suppress = false;
  const noteAt = new Map();
  riff.notes.forEach((n, index) => {
    if (
      n.instrument !== s.inst ||
      (n.channel ?? 0) !== (s.channel ?? 0) ||
      (s.inst === 'Sample' && n.sampleId !== s.sampleId) ||
      Math.floor(n.pitch / 12) !== s.oct
    )
      return;
    for (let step = n.step; step < n.step + n.length; step++) {
      const k = n.pitch * steps + step;
      if (!noteAt.has(k)) noteAt.set(k, index);
    }
  });
  for (let pitch = Math.min(127, s.oct * 12 + 11); pitch >= s.oct * 12; pitch--) {
    const k = control(
      grid,
      pitch % 12 === 0 ? 'C' + (s.oct - 1) : '',
      () => ui.notePreview(pitch),
      'Audition pitch ' + pitch,
    );
    k.className = pitches[pitch % 12].length === 2 ? 'piano-black' : 'piano-white';
    for (let at = 0; at < steps; at++) {
      const index = noteAt.get(pitch * steps + at) ?? -1;
      const n = riff.notes[index];
      const b = control(
        grid,
        n?.step === at ? String(Math.round((n.velocity ?? 0.8) * 127)) : '',
        (e) => {
          if (suppress && e.detail) {
            suppress = false;
            return;
          }
          if (e.shiftKey) return ui.selectNotes(s.pitch, s.riffBar * 16 + s.step, pitch, at, true);
          ui.editNote(pitch, at, index, 0, 0, false, false);
        },
        'Note ' + pitch + ' step ' + (at + 1),
        s.pitch === pitch && s.riffBar * 16 + s.step === at,
      );
      if (s.noteAnchor) {
        const { pitch: anchor, at: first } = s.noteAnchor,
          last = s.riffBar * 16 + s.step;
        b.toggleAttribute(
          'data-range',
          pitch >= Math.min(anchor, s.pitch) &&
            pitch <= Math.max(anchor, s.pitch) &&
            at >= Math.min(first, last) &&
            at <= Math.max(first, last),
        );
      }
      b.tabIndex = s.pitch === pitch && s.riffBar * 16 + s.step === at ? 0 : -1;
      if (b.tabIndex === 0) {
        const badge = element('i', 'cursor-tool');
        badge.ariaHidden = 'true';
        b.append(badge);
      }
      b.dataset.step = at;
      b.classList.toggle('bar-start', at % 16 === 0);
      b.dataset.pitch = pitch;
      b.dataset.index = index;
      if (n) b.className += ' piano-note' + (n.step + n.length - 1 === at ? ' note-end' : '');
      if (n) {
        b.style.setProperty('--velocity', String(n.velocity ?? 0.8));
        if (b.textContent) {
          const index = element('span', 'note-index', b.textContent);
          b.replaceChildren(index, ...b.querySelectorAll('.cursor-tool'));
        }
      }
    }
  }
  grid.onpointerdown = (e) => {
    const b = e.target.closest('[data-step]');
    if (!b || e.button !== 0 || !e.isPrimary) return;
    const rect = b.getBoundingClientRect();
    gesture = {
      index: +b.dataset.index,
      pitch: +b.dataset.pitch,
      step: +b.dataset.step,
      resize: b.classList.contains('note-end') && e.clientX > rect.right - rect.width * 0.32,
      copy: e.altKey,
      pan: e.pointerType === 'touch' && +b.dataset.index < 0 && s.tool === 'Pointer',
      left: scroll.scrollLeft,
      top: scroll.scrollTop,
      x: e.clientX,
      y: e.clientY,
    };
    clearTimeout(holdTimer);
    if (gesture.pan)
      holdTimer = setTimeout(() => {
        if (gesture && !gesture.moved) gesture.pan = false;
      }, 380);
    suppress = false;
    b.setPointerCapture(e.pointerId);
  };
  grid.onpointermove = (e) => {
    if (!gesture) return;
    if (gesture.pan && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 4) {
      gesture.moved = true;
      clearTimeout(holdTimer);
      scroll.scrollLeft = gesture.left + gesture.x - e.clientX;
      scroll.scrollTop = gesture.top + gesture.y - e.clientY;
      return;
    }
    const dest = cell(e.clientX, e.clientY);
    for (const el of grid.querySelectorAll('.drop-note')) el.classList.remove('drop-note');
    dest?.classList.add('drop-note');
    if (
      dest &&
      gesture.index < 0 &&
      s.tool === 'Pointer' &&
      Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 4
    ) {
      for (const b of grid.querySelectorAll('[data-step]')) {
        b.classList.toggle(
          'marquee-note',
          +b.dataset.step >= Math.min(gesture.step, +dest.dataset.step) &&
            +b.dataset.step <= Math.max(gesture.step, +dest.dataset.step) &&
            +b.dataset.pitch >= Math.min(gesture.pitch, +dest.dataset.pitch) &&
            +b.dataset.pitch <= Math.max(gesture.pitch, +dest.dataset.pitch),
        );
      }
    }
  };
  grid.onpointercancel = () => {
    clearTimeout(holdTimer);
    gesture = null;
    grid
      .querySelectorAll('.drop-note,.marquee-note')
      .forEach((b) => b.classList.remove('drop-note', 'marquee-note'));
  };
  grid.onpointerup = (e) => {
    const g = gesture;
    clearTimeout(holdTimer);
    gesture = null;
    if (g?.pan && g.moved) {
      suppress = true;
      return;
    }
    grid
      .querySelectorAll('.drop-note,.marquee-note')
      .forEach((b) => b.classList.remove('drop-note', 'marquee-note'));
    if (!g || Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
    suppress = true;
    const dest = cell(e.clientX, e.clientY);
    if (dest && g.index < 0 && s.tool === 'Pointer')
      return ui.selectNotes(g.pitch, g.step, +dest.dataset.pitch, +dest.dataset.step, false);
    if (dest)
      ui.editNote(
        g.pitch,
        g.step,
        g.index,
        +dest.dataset.pitch - g.pitch,
        +dest.dataset.step - g.step,
        g.resize,
        g.copy,
      );
  };
  let pinch;
  const fingers = (touches) => {
    const [a, b] = touches;
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    };
  };
  const width = () => grid.querySelector('[data-step]').getBoundingClientRect().width;
  function magnify(w, x, anchor) {
    const at = x - scroll.getBoundingClientRect().left;
    const step = anchor ?? (scroll.scrollLeft + at - 44) / width();
    s.noteWidth = Math.round(Math.max(18, Math.min(100, w)));
    grid.style.setProperty('--note-width', s.noteWidth + 'px');
    scroll.scrollLeft = step * width() - at + 44;
  }
  grid.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      magnify(width() * Math.exp(-e.deltaY * 0.015), e.clientX);
    },
    { passive: false },
  );
  grid.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      grid.onpointercancel();
      suppress = true;
      const f = fingers(e.touches);
      pinch = {
        ...f,
        w: width(),
        top: scroll.scrollTop,
        anchor: (scroll.scrollLeft + f.x - scroll.getBoundingClientRect().left - 44) / width(),
      };
    },
    { passive: false },
  );
  grid.addEventListener(
    'touchmove',
    (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const f = fingers(e.touches);
      magnify((pinch.w * f.d) / Math.max(1, pinch.d), f.x, pinch.anchor);
      scroll.scrollTop = pinch.top + pinch.y - f.y;
    },
    { passive: false },
  );
  for (const event of ['touchend', 'touchcancel'])
    grid.addEventListener(event, () => {
      pinch = null;
    });
  const params = row(group(host, 'Note controls', 'parameter-rack'));
  const note = ui.note();
  const values = note && {
    Velocity: Math.round(100 * (note.velocity ?? 0.8)) + '%',
    Length: note.length,
    Pan: note.pan ?? 0,
    Mute: note.muted ? 'ON' : 'OFF',
    Repeat: note.repeat ?? 1,
    Bend: note.bend ?? 0,
    Vibrato: note.vibrato ?? 0,
    'Vibrato rate': (note.vibratoRate ?? 5.2) + ' Hz',
    'Sample start':
      note.instrument === 'Sample' ? Math.round(100 * (note.sampleStart ?? 0)) + '%' : '—',
  };
  for (const name of [
    'Velocity',
    'Length',
    'Pan',
    'Mute',
    'Repeat',
    'Bend',
    'Vibrato',
    'Vibrato rate',
    'Sample start',
  ]) {
    const button = control(params, '', () => ui.param(name), 'Change ' + name);
    const value = String(values?.[name] ?? '—');
    button.append(parameterIcon(name), element('span', '', name), element('output', '', value));
    button.ariaDescription = value;
  }
  const envelopes = row(group(host, 'Envelopes', 'envelope-rack'));
  for (const [key, f] of Object.entries(curves))
    control(envelopes, f.title, () => ui.envelope(key)).append(envelopeTrace(key, f, ui.note()));
}
