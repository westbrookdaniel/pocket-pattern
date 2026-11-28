import { conductor, reverbRooms, reverbRoomLabel } from '../sequencer/conductor.js';

export const masterLanes = ['Volume', 'Reverb', 'BPM', 'Key'];
export function masterControls({ s, model, edit, menu, form }) {
  return function openMaster() {
    const kind = masterLanes[s.lane - 24],
      bar = s.bar,
      song = model(),
      clock = conductor(song);
    const fields = (labels, values, min, max) =>
      labels.map((label, i) => ({ label, value: values[i], min: min[i], max: max[i] }));
    const point = song.master?.find((p) => p.bar === bar) ?? {};
    function write(fn) {
      edit('master ' + kind.toLowerCase(), (p) => {
        p.bars = Math.max(p.bars, bar + 1);
        p.master ??= [];
        const next = p.master.find((q) => q.bar === bar) ?? { bar };
        fn(next);
        p.master = p.master.filter((q) => q.bar !== bar);
        if (Object.keys(next).length > 1) p.master.push(next);
        p.master.sort((a, b) => a.bar - b.bar);
      });
    }
    if (kind === 'Key')
      return menu(
        'Song key',
        ['chromatic', 'major', 'minor'].map((mode) => [
          mode,
          () =>
            form(
              'Transpose',
              [
                {
                  label: 'Semitones',
                  value: point.transpose ?? clock.keys[bar] ?? 0,
                  min: -48,
                  max: 48,
                },
              ],
              ([v]) => write((p) => Object.assign(p, { mode, transpose: v })),
            ),
        ]),
      );
    if (kind === 'BPM') {
      const bpm = point.bpm ?? Math.round(clock.tempos[Math.min(bar, song.bars - 1)]);
      return form(
        'Tempo range',
        fields(
          ['Start BPM', 'End BPM', 'Through bar'],
          [bpm, point.tempoRamp?.bpm ?? bpm, point.tempoRamp?.endBar ?? bar + 1],
          [30, 30, bar + 1],
          [300, 300, Math.max(song.bars, bar + 1)],
        ),
        ([from, to, endBar]) =>
          write((p) => {
            p.bpm = from;
            if (from === to) delete p.tempoRamp;
            else p.tempoRamp = { bpm: to, endBar };
          }),
      );
    }
    const key = kind.toLowerCase(),
      existing = point[key],
      initial = kind === 'Volume' ? 1 : 0;
    const range = fields(
      ['Start %', 'End %', 'Through bar'],
      [
        Math.round((existing?.from ?? initial) * 100),
        Math.round((existing?.to ?? initial) * 100),
        existing?.endBar ?? bar + 1,
      ],
      [0, 0, bar + 1],
      [100, 100, Math.max(song.bars, bar + 1)],
    );
    const show = (room) =>
      form(kind + ' range', range, ([from, to, endBar]) =>
        write(
          (p) =>
            (p[key] = {
              ...existing,
              from: from / 100,
              to: to / 100,
              endBar,
              ...(room ? { room } : {}),
            }),
        ),
      );
    if (kind === 'Reverb')
      return menu(
        'Reverb room',
        reverbRooms.map((room) => [reverbRoomLabel(room), () => show(room)]),
      );
    show();
  };
}
