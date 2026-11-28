import { node, button } from './arranger.js';
import { limits } from './project.js';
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
  const master = node('details', 'conductor-panel'),
    masterFields = node('div', 'field-row');
  master.append(node('summary', '', 'Song tempo & key'));
  const cue = {};
  for (const [key, label, min, max, initial] of [
    ['bar', 'At bar', 1, s.bars, 1],
    ['bpm', 'Tempo', 30, 300, s.bpm],
    ['transpose', 'Semitones', -48, 48, 0],
  ]) {
    const field = node('label', '', label),
      input = node('input');
    input.type = 'number';
    input.min = min;
    input.max = max;
    input.value = initial;
    cue[key] = input;
    field.append(input);
    masterFields.append(field);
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
  masterFields.append(
    button('Set change', () =>
      change('write tempo and key', (p) => {
        const point = {
          bar: cue.bar.valueAsNumber - 1,
          bpm: cue.bpm.valueAsNumber,
          transpose: cue.transpose.valueAsNumber,
        };
        p.master = [...(p.master ?? []).filter((x) => x.bar !== point.bar), point].sort(
          (a, b) => a.bar - b.bar,
        );
      }),
    ),
  );
  master.append(masterFields);
  for (const pt of s.master ?? [])
    master.append(
      button('Remove bar ' + (pt.bar + 1) + ' · ' + pt.bpm + ' BPM · ' + pt.transpose + ' st', () =>
        change('remove tempo change', (s) => (s.master = s.master.filter((p) => p.bar !== pt.bar))),
      ),
    );
  host.replaceChildren(bank, editor, master);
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
