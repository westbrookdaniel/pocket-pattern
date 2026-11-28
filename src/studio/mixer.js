import { node, button } from './controls.js';
import { limits, modes } from './project.js';
import { conductor, reverbRoomLabel, reverbRooms } from '../sequencer/conductor.js';
const mixerSizes = new WeakMap();
export function mixer(host, s, laneId, change, select, live) {
  const bank = node('div', 'mix-bank'),
    editor = node('div', 'automation');
  for (const [i, l] of s.lanes.entries()) {
    const strip = node('section', 'strip'),
      head = button(l.name, () => select(l.id), 'strip-title');
    head.prepend(node('small', '', String(i + 1).padStart(2, '0')));
    strip.append(head);
    strip.classList.toggle('selected', l.id === laneId);
    for (const [k, label, min, max, step] of [
      ['volume', 'Level', 0, 1, 0.01],
      ['pan', 'Pan', -1, 1, 0.01],
      ['delay', 'Echo', 0, 1, 0.01],
      ['reverb', 'Reverb', 0, 1, 0.01],
      ['cutoff', 'Filter', 20, 20000, 10],
    ]) {
      const field = node('label', 'mix-field'),
        out = node('output', '', display(k, l.mix[k])),
        slider = node('input');
      slider.type = 'range';
      slider.min = min;
      slider.max = max;
      slider.step = step;
      slider.value = l.mix[k];
      slider.ariaLabel = l.name + ' ' + label;
      slider.oninput = () => {
        out.value = display(k, slider.valueAsNumber);
        live(l.id, { ...l.mix, [k]: slider.valueAsNumber });
      };
      slider.onchange = () =>
        change(
          label,
          (p) => (p.lanes.find((x) => x.id === l.id).mix[k] = slider.valueAsNumber),
          true,
        );
      field.append(node('span', '', label), out, slider);
      strip.append(field);
    }
    const switches = node('div', 'switches');
    for (const k of ['mute', 'solo']) {
      const b = button(k === 'mute' ? 'Mute' : 'Solo', () =>
        change(
          k,
          (p) => {
            const m = p.lanes.find((x) => x.id === l.id).mix;
            m[k] = !m[k];
          },
          true,
        ),
      );
      b.ariaPressed = String(l.mix[k]);
      switches.append(b);
    }
    strip.append(switches);
    bank.append(strip);
  }
  const lane = s.lanes.find((l) => l.id === laneId) ?? s.lanes[0];
  editor.append(node('h3', '', 'Automation · ' + lane.name));
  const param = node('select'),
    bar = node('input'),
    value = node('input'),
    fields = node('div', 'field-row');
  for (const k of Object.keys(limits)) param.add(new Option(k, k));
  bar.type = 'number';
  bar.min = 1;
  bar.max = s.bars;
  bar.value = 1;
  value.type = 'number';
  const curve = node('canvas', 'automation-curve');
  curve.width = 900;
  curve.height = 66;
  curve.ariaLabel = 'Automation curve for ' + lane.name;
  function draw() {
    const g = curve.getContext('2d'),
      w = curve.width,
      h = curve.height,
      [lo, hi] = limits[param.value];
    const x = (b) => 8 + (b / Math.max(1, s.bars - 1)) * (w - 16),
      y = (v) => h - 7 - ((v - lo) / (hi - lo)) * (h - 14);
    g.fillStyle = '#101a2d';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#293c55';
    for (let b = 0; b < s.bars; b++) {
      g.beginPath();
      g.moveTo(x(b), 0);
      g.lineTo(x(b), h);
      g.stroke();
    }
    const points = new Map([[0, lane.mix[param.value]]]);
    for (const p of lane.automation) if (p.param === param.value) points.set(p.bar, p.value);
    const ordered = [...points].sort((a, b) => a[0] - b[0]);
    g.strokeStyle = '#9ae2b4';
    g.lineWidth = 2;
    g.beginPath();
    ordered.forEach(([b, v], i) => (i ? g.lineTo(x(b), y(v)) : g.moveTo(x(b), y(v))));
    g.lineTo(w, y(ordered.at(-1)[1]));
    g.stroke();
    g.fillStyle = '#c7efa1';
    for (const [b, v] of ordered) g.fillRect(x(b) - 3, y(v) - 3, 6, 6);
  }
  function bounds() {
    [value.min, value.max] = limits[param.value];
    value.step = param.value === 'cutoff' ? 1 : 0.01;
    value.value = lane.mix[param.value];
    draw();
  }
  param.onchange = bounds;
  bounds();
  for (const [name, el] of [
    ['Parameter', param],
    ['Bar', bar],
    ['Value', value],
  ]) {
    const label = node('label', '', name);
    label.append(el);
    fields.append(label);
  }
  fields.append(
    button('Write point', () =>
      change('write automation', (p) => {
        const l = p.lanes.find((x) => x.id === lane.id),
          pt = { param: param.value, bar: bar.valueAsNumber - 1, value: value.valueAsNumber };
        l.automation = l.automation.filter((x) => x.param !== pt.param || x.bar !== pt.bar);
        l.automation.push(pt);
        l.automation.sort((a, b) => a.bar - b.bar);
      }),
    ),
  );
  curve.onclick = (e) => {
    const rect = curve.getBoundingClientRect(),
      [lo, hi] = limits[param.value];
    bar.value =
      1 + Math.round(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * (s.bars - 1));
    value.value = Number(
      (hi - (hi - lo) * Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))).toFixed(
        param.value === 'cutoff' ? 0 : 2,
      ),
    );
  };
  editor.append(curve, fields);
  for (const pt of lane.automation) {
    const row = node('div', 'auto-point');
    row.append(
      node(
        'span',
        '',
        'Bar ' + (pt.bar + 1) + ' · ' + pt.param + ' · ' + display(pt.param, pt.value),
      ),
      button('Remove', () =>
        change('remove point', (p) => {
          const l = p.lanes.find((x) => x.id === lane.id);
          l.automation = l.automation.filter((x) => x.param !== pt.param || x.bar !== pt.bar);
        }),
      ),
    );
    editor.append(row);
  }
  const channelName = node('input'),
    channelLabel = node('label', '', 'Channel name');
  channelName.value = lane.name;
  channelName.maxLength = 100;
  channelLabel.append(channelName);
  channelName.onchange = () =>
    change(
      'rename channel',
      (p) => (p.lanes.find((l) => l.id === lane.id).name = channelName.value.trim()),
    );
  const remove = button('Delete channel', () =>
    change('delete channel', (p) => {
      p.lanes = p.lanes.filter((l) => l.id !== lane.id);
    }),
  );
  remove.disabled = s.lanes.length === 1;
  const channelTools = node('div', 'field-row');
  channelTools.append(channelLabel, remove);
  editor.append(channelTools);
  const master = masterPanel(s, change, host.querySelector('.conductor-panel')?.open);
  const previous = host.querySelector('.mix-bank')?.scrollLeft ?? 0;
  const nav = node('div', 'mixer-pages');
  for (const [label, dir] of [
    ['Previous channels', -1],
    ['Next channels', 1],
  ]) {
    const b = button(label, () =>
      bank.scrollBy({ left: dir * Math.max(150, bank.clientWidth - 80), behavior: 'instant' }),
    );
    nav.append(b);
  }
  const sync = () => {
    nav.hidden = bank.scrollWidth <= bank.clientWidth + 1;
    nav.children[0].disabled = bank.scrollLeft < 1;
    nav.children[1].disabled = bank.scrollLeft + bank.clientWidth >= bank.scrollWidth - 1;
  };
  bank.onscroll = sync;
  host.replaceChildren(nav, bank, editor, master);
  bank.scrollLeft = previous;
  mixerSizes.get(host)?.disconnect();
  const sizes = new ResizeObserver(sync);
  sizes.observe(bank);
  mixerSizes.set(host, sizes);
}

function field(row, label, input) {
  const wrapper = node('label', '', label);
  input.ariaLabel = label;
  wrapper.append(input);
  row.append(wrapper);
  return input;
}

function numberField(row, label, min, max, value, step = 1) {
  const input = node('input');
  input.type = 'number';
  input.min = min;
  input.max = max;
  input.step = step;
  input.value = value;
  return field(row, label, input);
}

function masterPanel(song, change, open) {
  const panel = node('details', 'conductor-panel'),
    tempoFields = node('div', 'field-row'),
    rangeFields = node('div', 'field-row');
  panel.open = Boolean(open);
  panel.append(
    node('summary', '', 'Master automation'),
    node('h3', '', 'Tempo and key'),
    tempoFields,
  );
  const at = numberField(tempoFields, 'At bar', 1, song.bars, 1);
  const bpm = numberField(tempoFields, 'Tempo', 30, 300, song.bpm);
  const tempoEnd = numberField(tempoFields, 'Ramp to BPM', 30, 300, '');
  tempoEnd.placeholder = 'Optional';
  const through = numberField(tempoFields, 'Tempo through bar', 1, song.bars, song.bars);
  const transpose = numberField(tempoFields, 'Semitones', -48, 48, 0);
  const mode = field(tempoFields, 'Key mode', node('select'));
  for (const key of modes) mode.add(new Option(key[0].toUpperCase() + key.slice(1), key));

  const points = song.master ?? [];
  const clock = conductor(song);
  function showTempo() {
    const index = at.valueAsNumber - 1;
    const point = points.find((p) => p.bar === index);
    bpm.value = Math.round(clock.tempos[index] ?? song.bpm);
    tempoEnd.value = point?.tempoRamp?.bpm ?? '';
    through.min = at.valueAsNumber;
    through.value = point?.tempoRamp?.endBar ?? song.bars;
    through.disabled = !tempoEnd.value;
    transpose.value = clock.keys[index] ?? 0;
    mode.value = clock.modes[index] ?? 'chromatic';
  }
  at.onchange = showTempo;
  tempoEnd.oninput = () => (through.disabled = !tempoEnd.value);
  showTempo();

  function edit(label, bar, update) {
    change(label, (project) => {
      const all = project.master ?? [];
      const point = { ...(all.find((p) => p.bar === bar) ?? {}), bar };
      update(point);
      project.master = all.filter((p) => p.bar !== bar);
      if (Object.keys(point).length > 1) project.master.push(point);
      project.master.sort((a, b) => a.bar - b.bar);
    });
  }

  tempoFields.append(
    button('Set tempo', () =>
      edit('write tempo', at.valueAsNumber - 1, (point) => {
        point.bpm = bpm.valueAsNumber;
        if (tempoEnd.value)
          point.tempoRamp = { endBar: through.valueAsNumber, bpm: tempoEnd.valueAsNumber };
        else delete point.tempoRamp;
      }),
    ),
  );
  tempoFields.append(
    button('Set key', () =>
      edit('write key', at.valueAsNumber - 1, (point) => {
        point.transpose = transpose.valueAsNumber;
        point.mode = mode.value;
      }),
    ),
  );

  panel.append(node('h3', '', 'Master volume and reverb'), rangeFields);
  const kind = field(rangeFields, 'Master parameter', node('select'));
  kind.add(new Option('Volume', 'volume'));
  kind.add(new Option('Reverb', 'reverb'));
  const rangeStart = numberField(rangeFields, 'From bar', 1, song.bars, 1);
  const rangeEnd = numberField(rangeFields, 'Through bar', 1, song.bars, song.bars);
  const from = numberField(rangeFields, 'Start level (%)', 0, 100, 100);
  const to = numberField(rangeFields, 'End level (%)', 0, 100, 0);
  const room = field(rangeFields, 'Room', node('select'));
  const availableRooms = new Set(reverbRooms);
  for (const point of points) if (point.reverb?.room) availableRooms.add(point.reverb.room);
  for (const preset of availableRooms) room.add(new Option(reverbRoomLabel(preset), preset));
  const delayFrom = numberField(rangeFields, 'Start delay (ms)', 0, 500, 0);
  const delayTo = numberField(rangeFields, 'End delay (ms)', 0, 500, 0);
  const feedbackFrom = numberField(rangeFields, 'Start feedback (%)', 0, 100, 0);
  const feedbackTo = numberField(rangeFields, 'End feedback (%)', 0, 100, 0);
  function showRange() {
    const point = points.find((p) => p.bar === rangeStart.valueAsNumber - 1)?.[kind.value];
    rangeEnd.min = rangeStart.valueAsNumber;
    rangeEnd.value = point?.endBar ?? song.bars;
    from.value = Math.round((point?.from ?? (kind.value === 'volume' ? 1 : 0)) * 100);
    to.value = Math.round((point?.to ?? (kind.value === 'volume' ? 0 : 1)) * 100);
    for (const input of [room, delayFrom, delayTo, feedbackFrom, feedbackTo])
      input.parentElement.hidden = kind.value !== 'reverb';
    room.value = point?.room ?? 'room';
    delayFrom.value = point?.delay?.from ?? 0;
    delayTo.value = point?.delay?.to ?? 0;
    feedbackFrom.value = Math.round((point?.feedback?.from ?? 0) * 100);
    feedbackTo.value = Math.round((point?.feedback?.to ?? 0) * 100);
  }
  kind.onchange = showRange;
  rangeStart.onchange = showRange;
  showRange();
  rangeFields.append(
    button('Set range', () =>
      edit('write master range', rangeStart.valueAsNumber - 1, (point) => {
        const range = {
          endBar: rangeEnd.valueAsNumber,
          from: from.valueAsNumber / 100,
          to: to.valueAsNumber / 100,
        };
        if (kind.value === 'reverb') {
          range.room = room.value;
          range.delay = { from: delayFrom.valueAsNumber, to: delayTo.valueAsNumber };
          range.feedback = {
            from: feedbackFrom.valueAsNumber / 100,
            to: feedbackTo.valueAsNumber / 100,
          };
        }
        point[kind.value] = range;
      }),
    ),
  );

  function row(text, key, bar, remove) {
    const line = node('div', 'auto-point');
    const removeButton = button('Remove', () => edit('remove ' + key, bar, remove));
    removeButton.ariaLabel = 'Remove ' + key + ' at bar ' + (bar + 1);
    line.append(node('span', '', text), removeButton);
    panel.append(line);
  }
  for (const point of points) {
    const bar = point.bar + 1;
    if (point.bpm !== undefined || point.tempoRamp) {
      const tempo = (point.bpm ?? Math.round(clock.tempos[point.bar])) + ' BPM';
      const ramp = point.tempoRamp
        ? ' to ' + point.tempoRamp.bpm + ' BPM through bar ' + point.tempoRamp.endBar
        : '';
      row('Bar ' + bar + ' · ' + tempo + ramp, 'tempo', point.bar, (entry) => {
        delete entry.bpm;
        delete entry.tempoRamp;
      });
    }
    if (point.transpose !== undefined || point.mode) {
      const key = (point.transpose ?? clock.keys[point.bar]) + ' st · ' + clock.modes[point.bar];
      row('Bar ' + bar + ' · ' + key, 'key', point.bar, (entry) => {
        delete entry.transpose;
        delete entry.mode;
      });
    }
    for (const kind of ['volume', 'reverb']) {
      const range = point[kind];
      if (!range) continue;
      const room = range.room ? ' · ' + range.room : '';
      const delay = range.delay ? ' · ' + range.delay.from + ' to ' + range.delay.to + ' ms' : '';
      const feedback = range.feedback
        ? ' · feedback ' +
          display(kind, range.feedback.from) +
          ' to ' +
          display(kind, range.feedback.to)
        : '';
      row(
        'Bars ' +
          bar +
          '–' +
          range.endBar +
          ' · ' +
          kind +
          ' · ' +
          display(kind, range.from) +
          ' to ' +
          display(kind, range.to) +
          room +
          delay +
          feedback,
        kind,
        point.bar,
        (entry) => delete entry[kind],
      );
    }
  }
  return panel;
}
function display(k, v) {
  return k === 'cutoff'
    ? Math.round(v) + ' Hz'
    : k === 'pan'
      ? v === 0
        ? 'C'
        : Math.round(Math.abs(v) * 100) + (v < 0 ? ' L' : ' R')
      : Math.round(v * 100) + '%';
}
