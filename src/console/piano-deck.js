import { control, element, group, row } from './deck-controls.js';
import { curves } from '../audio/expression.js';
import { parameterIcon, envelopeTrace } from './instrument-display.js';
const pitches = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export function pianoDeck(host, ui) {
  const s = ui.s,
    riff = ui.riff();
  if (!riff) return control(row(host), 'Create riff', ui.createRiff);
  const part = group(host, riff.name, 'piano-module'),
    channels = row(part);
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
  const shell = element('div', 'keyboard-shell');
  const octaves = element('div', 'octave-rail');
  octaves.ariaLabel = 'Octave bank';
  for (let i = 10; i >= 0; i--) {
    const key = control(octaves, String(i), () => ui.octave(i), 'Show octave ' + i, i === s.oct);
    key.style.setProperty('--oct-hue', String(95 + i * 15));
  }
  const scroll = element('div', 'work-grid-scroll'),
    grid = element('div', 'work-roll');
  shell.append(channelBank, octaves, scroll);
  part.append(shell, nav, channels);
  scroll.append(grid);
  grid.append(element('b', '', 'Pitch'));
  for (let i = 0; i < 16; i++) grid.append(element('b', '', i % 4 === 0 ? String(i / 4 + 1) : '·'));
  const cell = (x, y) => document.elementFromPoint(x, y)?.closest('.work-roll [data-step]');
  let gesture,
    suppress = false;
  for (let pitch = Math.min(127, s.oct * 12 + 11); pitch >= s.oct * 12; pitch--) {
    const k = control(
      grid,
      pitch % 12 === 0 ? 'C' + (s.oct - 1) : '',
      () => ui.notePreview(pitch),
      'Audition pitch ' + pitch,
    );
    k.className = pitches[pitch % 12].length === 2 ? 'piano-black' : 'piano-white';
    for (let i = 0; i < 16; i++) {
      const at = s.riffBar * 16 + i;
      const index = riff.notes.findIndex(
        (n) =>
          n.pitch === pitch &&
          n.instrument === s.inst &&
          (n.channel ?? 0) === (s.channel ?? 0) &&
          (s.inst !== 'Sample' || n.sampleId === s.sampleId) &&
          n.step <= at &&
          n.step + n.length > at,
      );
      const n = riff.notes[index];
      const b = control(
        grid,
        n?.step === at ? String((n.channel ?? 0) + 1).padStart(2, '0') : '',
        (e) => {
          if (suppress && e.detail) {
            suppress = false;
            return;
          }
          if (e.shiftKey) return ui.selectNotes(s.pitch, s.step, pitch, i, true);
          ui.editNote(pitch, i, index, 0, 0, false, false);
        },
        'Note ' + pitch + ' step ' + (at + 1),
        s.pitch === pitch && s.step === i,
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
      b.tabIndex = s.pitch === pitch && s.step === i ? 0 : -1;
      b.dataset.step = i;
      b.dataset.pitch = pitch;
      b.dataset.index = index;
      if (n) b.className = 'piano-note' + (n.step + n.length - 1 === at ? ' note-end' : '');
      if (n) {
        b.style.setProperty('--velocity', String(n.velocity ?? 0.8));
        if (b.textContent) {
          const index = element('span', 'note-index', b.textContent);
          b.replaceChildren(index);
        }
      }
    }
  }
  grid.onpointerdown = (e) => {
    const b = e.target.closest('[data-step]');
    if (!b || e.button !== 0) return;
    const rect = b.getBoundingClientRect();
    gesture = {
      index: +b.dataset.index,
      pitch: +b.dataset.pitch,
      step: +b.dataset.step,
      resize: b.classList.contains('note-end') && e.clientX > rect.right - rect.width * 0.32,
      copy: e.altKey,
      x: e.clientX,
      y: e.clientY,
    };
    suppress = false;
    b.setPointerCapture(e.pointerId);
  };
  grid.onpointermove = (e) => {
    if (!gesture) return;
    const dest = cell(e.clientX, e.clientY);
    for (const el of grid.querySelectorAll('.drop-note')) el.classList.remove('drop-note');
    dest?.classList.add('drop-note');
  };
  grid.onpointercancel = () => {
    gesture = null;
    grid.querySelector('.drop-note')?.classList.remove('drop-note');
  };
  grid.onpointerup = (e) => {
    const g = gesture;
    gesture = null;
    grid.querySelector('.drop-note')?.classList.remove('drop-note');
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
