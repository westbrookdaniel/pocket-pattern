import { node, button } from './controls.js';
import { instruments, colors, uid } from './project.js';
const pitchName = (m) =>
  ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][m % 12] +
  (Math.floor(m / 12) - 1);
export const blankRiff = () => ({ id: uid(), name: 'New riff', color: 2, bars: 1, notes: [] });
export function riffEditor(
  host,
  s,
  view,
  { change, choose, newRiff, samples, audition, punch, occurrence },
) {
  const r = s.riffs.find((x) => x.id === view.riffId),
    head = node('div', 'panel-title'),
    chooseRiff = node('select');
  s.riffs.forEach((x) => chooseRiff.add(new Option(x.name, x.id)));
  chooseRiff.value = r?.id ?? '';
  chooseRiff.ariaLabel = 'Riff to edit';
  chooseRiff.onchange = () => choose(chooseRiff.value);
  head.append(node('h2', '', 'Riff editor'), chooseRiff, button('+ New riff', newRiff));
  host.replaceChildren(head);
  if (!r) return;
  function edit(label, fn) {
    change(label, (s) => fn(s.riffs.find((x) => x.id === r.id)));
  }
  function label(text, el) {
    const l = node('label', '', text);
    l.append(el);
    return l;
  }
  const fields = node('div', 'field-row'),
    title = node('input'),
    bars = node('input'),
    voice = node('select'),
    sample = node('select');
  title.value = r.name;
  title.maxLength = 100;
  title.onchange = () => edit('rename riff', (r) => (r.name = title.value.trim()));
  bars.type = 'number';
  bars.min = 1;
  bars.max = 16;
  bars.value = r.bars;
  bars.onchange = () => edit('riff length', (r) => (r.bars = bars.valueAsNumber));
  for (const i of instruments) voice.add(new Option(i, i));
  voice.value = view.instrument;
  voice.onchange = () => {
    view.instrument = voice.value;
    view.note = null;
    view.low = voice.value === 'Drums' ? 36 : voice.value === 'Bass' ? 36 : 60;
    view.redraw();
  };
  if ((r.channels ?? 1) > 1) {
    const channel = node('select');
    for (let i = 0; i < r.channels; i++) channel.add(new Option(String(i + 1), i));
    channel.value = view.channel ?? 0;
    channel.onchange = () => {
      view.channel = Number(channel.value);
      const n = r.notes.find((n) => (n.channel ?? 0) === view.channel);
      if (n) {
        view.instrument = n.instrument;
        view.sampleId = n.sampleId;
        view.low = Math.floor(n.pitch / 12) * 12;
      }
      view.note = null;
      view.redraw();
    };
    fields.append(label('Riff channel', channel));
  }
  fields.append(label('Name', title), label('Bars', bars), label('Instrument', voice));
  if (view.instrument === 'Sample') {
    samples.forEach((s) => sample.add(new Option(s.name, s.id)));
    sample.value = view.sampleId ?? samples[0]?.id ?? '';
    view.sampleId = sample.value;
    sample.onchange = () => {
      view.sampleId = sample.value;
      view.redraw();
    };
    fields.append(label('Sample', sample));
  }
  host.append(fields);
  const page = Math.min(view.riffBar, r.bars - 1);
  const ticks = node('div', 'roll-wrap'),
    roll = node('div', 'note-roll');
  const keyCell = node('small', 'key-label', 'Pitch');
  roll.append(keyCell);
  for (let i = 0; i < 16; i++)
    roll.append(node('small', 'beat-label', i % 4 ? '·' : String(i / 4 + 1)));
  const pitches =
    view.instrument === 'Drums'
      ? [42, 38, 36]
      : Array.from({ length: 13 }, (_, i) => view.low + 12 - i);
  const belongs = (n) =>
    (n.channel ?? 0) === (view.channel ?? 0) &&
    n.instrument === view.instrument &&
    (view.instrument !== 'Sample' || n.sampleId === view.sampleId);
  for (const pitch of pitches) {
    const key = button(
      view.instrument === 'Drums'
        ? { 36: 'Kick', 38: 'Snare', 42: 'Hat' }[pitch]
        : pitchName(pitch),
      () =>
        audition({
          instrument: view.instrument,
          pitch,
          sampleId: view.sampleId,
          length: 2,
          velocity: 0.8,
        }),
      'piano-key',
    );
    if (view.instrument !== 'Drums')
      key.classList.add(pitchName(pitch).includes('♯') ? 'ebony' : 'ivory');
    roll.append(key);
    for (let i = 0; i < 16; i++) {
      const step = page * 16 + i,
        index = r.notes.findIndex(
          (n) => belongs(n) && n.pitch === pitch && n.step <= step && step < n.step + n.length,
        ),
        n = r.notes[index];
      const pad = button(
        '',
        () => {
          if (index >= 0) {
            view.note = index;
            view.redraw();
            host.querySelector('.note-cell.picked')?.focus({ preventScroll: true });
            audition(n);
            return;
          }
          if (view.instrument === 'Sample' && !view.sampleId) {
            view.warn('Import a sound in Samples first.');
            return;
          }
          view.note = r.notes.length;
          const note = {
            step,
            channel: view.channel ?? 0,
            length: 1,
            pitch,
            velocity: 0.8,
            instrument: view.instrument,
          };
          if (note.instrument === 'Sample') note.sampleId = view.sampleId;
          edit('draw note', (r) => r.notes.push(note));
          audition(note);
        },
        'note-cell',
      );
      pad.ariaLabel = pitchName(pitch) + ', step ' + (step + 1);
      pad.ariaPressed = String(!!n);
      if (i % 4 === 0) pad.dataset.beat = '';
      pad.style.setProperty('--clip', colors[r.color]);
      if (n) {
        pad.style.setProperty('--velocity', String(n.velocity ?? .8));
        pad.textContent =
          n.step === step ? String(Math.round(n.velocity * 99)).padStart(2, '0') : '';
        pad.classList.add(n.step === step ? 'attack' : 'sustain');
        if (view.note === index) pad.classList.add('picked');
      }
      pad.draggable = !!n;
      if (n)
        pad.ondragstart = (e) => e.dataTransfer.setData('application/x-pocket-note', String(index));
      pad.ondragover = (e) => e.preventDefault();
      pad.ondrop = (e) => {
        e.preventDefault();
        const raw = e.dataTransfer.getData('application/x-pocket-note');
        if (!raw) return;
        const i = Number(raw);
        if (!r.notes[i]) return;
        view.note = i;
        edit('move note', (r) => {
          const held = r.notes[i];
          held.step = step;
          held.pitch = pitch;
          held.channel = view.channel ?? 0;
          held.length = Math.min(held.length, r.bars * 16 - step);
        });
      };
      roll.append(pad);
    }
  }
  ticks.append(roll);
  const bench = node('div', 'riff-bench');
  bench.append(ticks);
  host.append(bench);
  const tools = node('div', 'field-row');
  const back = button('‹ Bar', () => {
      view.riffBar = page - 1;
      view.redraw();
    }),
    next = button('Bar ›', () => {
      view.riffBar = page + 1;
      view.redraw();
    });
  back.disabled = page === 0;
  next.disabled = page + 1 === r.bars;
  tools.append(back, node('output', '', 'Bar ' + (page + 1) + ' / ' + r.bars), next);
  if (view.instrument !== 'Drums')
    for (const delta of [-12, 12])
      tools.append(
        button(delta < 0 ? 'Octave −' : 'Octave +', () => {
          view.low = Math.min(115, Math.max(0, view.low + delta));
          view.redraw();
        }),
      );
  if (view.instrument !== 'Sample')
    tools.append(button('Re-record this bar', () => punch(r, view.instrument, page)));
  if (view.instrument !== 'Sample' && occurrence)
    tools.append(
      button('Re-record this occurrence', () => punch(r, view.instrument, page, occurrence)),
    );
  host.append(tools);
  const n = r.notes[view.note];
  if (!n || !belongs(n)) return;
  const detail = node('div', 'inspector');
  detail.append(node('b', '', pitchName(n.pitch) + ' · Step ' + (n.step + 1)));
  for (const [k, text, min, max, inc, fallback] of [
    ['length', 'Length', 1, r.bars * 16 - n.step, 1, 1],
    ['repeat', 'Repeat', 1, 8, 1, 1],
    ['velocity', 'Velocity', 0.01, 1, 0.01, 0.8],
    ['pan', 'Pan', -1, 1, 0.01, 0],
    ['bend', 'Bend', -12, 12, 1, 0],
    ['vibrato', 'Vibrato', 0, 1, 0.01, 0],
  ]) {
    const input = node('input');
    input.type = 'number';
    input.min = min;
    input.max = max;
    input.step = inc;
    input.value = n[k] ?? fallback;
    input.onchange = () => {
      if (input.reportValidity())
        edit('note ' + text, (r) => (r.notes[view.note][k] = input.valueAsNumber));
    };
    detail.append(label(text, input));
  }
  const mute = button(n.muted ? 'Unmute note' : 'Mute note', () =>
    edit('mute note', (r) => (r.notes[view.note].muted = !n.muted)),
  );
  detail.append(mute);
  const deleteNote = button('Delete note', () => {
    const i = view.note;
    view.note = null;
    edit('delete note', (r) => r.notes.splice(i, 1));
  });
  detail.append(deleteNote);
  bench.onkeydown = (e) => {
    if (['Delete', 'Backspace'].includes(e.key) && !e.target.closest('input,textarea,select')) {
      e.preventDefault();
      deleteNote.click();
    }
  };
  bench.append(detail);
}
