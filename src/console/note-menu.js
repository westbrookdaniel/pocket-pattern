export function noteMenu({
  s,
  riff,
  note,
  noteIndex,
  edit,
  say,
  menu,
  value,
  ensure,
  chooseChannel,
}) {
  function noteOptions() {
    if (!note()) return say('Select a note first.');
    const set = (field, v) => {
      const idx = noteIndex(riff()),
        id = riff().id;
      edit('note ' + field, (p) => (p.riffs.find((r) => r.id === id).notes[idx][field] = v));
    };
    menu('Note parameters', [
      ...['Length', 'Velocity', 'Bend', 'Vibrato', 'Vibrato rate', 'Pan', 'Repeat', 'Mute'].map(
        (k) => [k, () => param(k)],
      ),
      [
        'Note effect',
        () =>
          menu(
            'Note effect',
            ['none', 'echo', 'reverb'].map((v) => [v, () => set('effect', v)]),
          ),
      ],
      [
        'Repeat subdivisions',
        () =>
          value(
            'Repeat subdivisions',
            'Count',
            note().subdivisions?.length ?? note().repeat ?? 1,
            1,
            8,
            1,
            (n) => {
              const values = Array.from({ length: n }, (_, i) => note().subdivisions?.[i] ?? 'dry');
              set('subdivisions', values);
              const choices = () =>
                menu(
                  'Repeat subdivisions',
                  values.map((v, i) => [
                    i + 1 + ' · ' + v,
                    () =>
                      menu(
                        'Subdivision ' + (i + 1),
                        ['off', 'dry', 'reverb'].map((mode) => [
                          mode,
                          () => {
                            values[i] = mode;
                            set('subdivisions', [...values]);
                            choices();
                          },
                        ]),
                      ),
                  ]),
                );
              choices();
            },
          ),
      ],
    ]);
  }
  function amRouting() {
    const r = riff(),
      carrier = s.channel ?? 0;
    menu('AM channel', [
      [
        'Add modulator for channel ' + (carrier + 1),
        () => {
          const channel = r.channels ?? 1;
          if (
            edit('add AM channel', (p) => {
              if (channel >= 24 || r.amChannels?.[carrier] !== undefined)
                throw Error('Choose an audible channel with room for a modulator.');
              const target = p.riffs.find((q) => q.id === r.id);
              target.channels = channel + 1;
              (target.amChannels ??= {})[channel] = carrier;
              for (const l of p.lanes.slice())
                if (l.clips.some((c) => c.riff === r.id))
                  ensure(p, p.lanes.indexOf(l) + channel, p.bars);
            })
          )
            chooseChannel(channel);
        },
      ],
      ...Object.entries(r.amChannels ?? {}).map(([index, target]) => [
        'Remove route ' + (+index + 1) + ' → ' + (target + 1),
        () =>
          edit(
            'remove AM route',
            (p) => delete p.riffs.find((q) => q.id === r.id).amChannels[index],
          ),
      ]),
    ]);
  }
  return { noteOptions, amRouting };
}
