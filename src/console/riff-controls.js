import { curves } from '../audio/expression.js';
import { defaultPoints } from './envelopes.js';
import { instruments } from '../studio/project.js';
import { clamp } from './paint.js';
export function riffControls({ s, api, riff, edit, menu, value, say, draw }) {
  const noteIndex = (r) =>
    r?.notes.findIndex(
      (n) =>
        n.instrument === s.inst &&
        (n.channel ?? 0) === (s.channel ?? 0) &&
        (s.inst !== 'Sample' || n.sampleId === s.sampleId) &&
        n.pitch === s.pitch &&
        n.step <= s.riffBar * 16 + s.step &&
        n.step + n.length > s.riffBar * 16 + s.step,
    ) ?? -1;
  const note = () => riff()?.notes[noteIndex(riff())];
  function instrumentsMenu() {
    const items = instruments.filter((i) => i !== 'Sample').map((i) => [i, () => voice(i)]);
    for (const a of api.samples())
      items.push([
        a.name,
        () => {
          s.sampleId = a.id;
          voice('Sample');
        },
      ]);
    menu('Sample library', items);
  }
  function voice(i) {
    s.inst = i;
    s.oct = i === 'Drums' || i === 'Bass' ? 3 : 5;
    s.pitch = s.oct * 12;
    s.step = 0;
  }
  const pitchNote = (p) => ({
    pitch: p,
    channel: s.channel ?? 0,
    instrument: s.inst,
    length: 1,
    velocity: 0.8,
    ...(s.inst === 'Sample' ? { sampleId: s.sampleId } : {}),
  });
  function noteClick(pitch, step) {
    s.pitch = pitch;
    s.step = step;
    const r = riff();
    if (!r) return;
    const n = note() ?? { ...pitchNote(pitch), step: s.riffBar * 16 + step };
    if (
      noteIndex(r) < 0 &&
      !edit('paste note', (p) => p.riffs.find((q) => q.id === r.id).notes.push(n))
    )
      return;
    api.audition(n);
    draw();
  }
  function param(name) {
    const r = riff(),
      idx = noteIndex(r);
    if (idx < 0) return say('Choose a note first');
    if (name === 'Mute')
      return edit('mute note', (p) => {
        const n = p.riffs.find((q) => q.id === r.id).notes[idx];
        n.muted = !n.muted;
      });
    if (name === 'Sample start' && r.notes[idx].instrument !== 'Sample')
      return say('Select a sampled instrument');
    const [key, min, max, inc, fallback] = {
      'Vibrato rate': ['vibratoRate', 0.1, 32, 0.1, 5.2],
      'Sample start': ['sampleStart', 0, 1, 0.01, 0],
      Velocity: ['velocity', 0.01, 1, 0.01, 0.8],
      Bend: ['bend', -12, 12, 1, 0],
      Vibrato: ['vibrato', 0, 1, 0.01, 0],
      Pan: ['pan', -1, 1, 0.01, 0],
      Repeat: ['repeat', 1, 8, 1, 1],
      Length: ['length', 1, r.bars * 16 - r.notes[idx].step, 1, 1],
    }[name];
    value(name, name, r.notes[idx][key] ?? fallback, min, max, inc, (v) =>
      edit('edit note ' + key, (p) => (p.riffs.find((q) => q.id === r.id).notes[idx][key] = v)),
    );
  }
  function envelope(key) {
    if (!note()) return say('Select a note first');
    s.curve = key;
    s.point = 0;
    s.page = 'Envelope';
    draw();
  }
  function setPoints(points) {
    const id = riff().id,
      index = noteIndex(riff());
    if (index >= 0)
      edit(
        curves[s.curve].title,
        (p) => (p.riffs.find((r) => r.id === id).notes[index][s.curve] = points),
      );
  }
  function plotPoint(x, y) {
    const f = curves[s.curve],
      points = structuredClone(note()?.[s.curve] ?? defaultPoints(s.curve));
    const v = Number((f.max - y * (f.max - f.min)).toFixed(3));
    let i = points.findIndex((p) => Math.abs(p[0] - x) < 0.035);
    if (i < 0) {
      if (points.length >= 32) return say('Envelope is full');
      i = points.findIndex((p) => p[0] > x);
      points.splice(i, 0, [x, v]);
    } else points[i] = [points[i][0], v];
    s.point = i;
    setPoints(points);
  }
  function curveAction(action) {
    if (action === 'Back') {
      s.page = 'Riff';
      return draw();
    }
    const f = curves[s.curve],
      points = structuredClone(note()?.[s.curve] ?? defaultPoints(s.curve));
    if (action === 'Add point') {
      if (points.length >= 32) return say('Envelope is full');
      const i = clamp(s.point, 0, points.length - 2);
      points.splice(i + 1, 0, [
        (points[i][0] + points[i + 1][0]) / 2,
        (points[i][1] + points[i + 1][1]) / 2,
      ]);
      s.point = i + 1;
      setPoints(points);
    } else if (action === 'Delete point') {
      if (s.point === 0 || s.point === points.length - 1) return say('The two endpoints are fixed');
      points.splice(s.point, 1);
      s.point--;
      setPoints(points);
    } else {
      s.point = 0;
      setPoints(
        {
          Flat: defaultPoints(s.curve),
          Attack: [
            [0, f.min],
            [1, f.max],
          ],
          Decay: [
            [0, f.max],
            [1, f.min],
          ],
          Triangle: [
            [0, f.min],
            [0.5, f.max],
            [1, f.min],
          ],
        }[action],
      );
    }
  }
  return {
    note,
    noteIndex,
    instrumentsMenu,
    voice,
    pitchNote,
    noteClick,
    param,
    envelope,
    plotPoint,
    curveAction,
    setPoints,
  };
}
