import { applyJamTemplate, playerTemplate } from '../studio/jam-templates.js';
export function jamMenu({ api, s, edit, menu, model, value, form, run }) {
  function assignments(bank) {
    api.jam.menuBank(bank);
    s.jamMenuBank = bank;
    const mode = (id) => {
      edit('jam melody mode', (p) => {
        p.jamMelody ??= Array(4).fill(null);
        p.jamMelody[bank] = id;
      });
      api.jam.render();
    };
    menu(
      'Player ' + (bank + 1) + ' buttons',
      [
        ...Array.from({ length: 4 }, (_, pad) => [
          'Button ' + (pad + 1),
          () =>
            menu(
              'Change button sound',
              model().riffs.map((r) => [r.name, () => api.assign(bank, pad, r.id)]),
            ),
        ]),
        [
          'Melody mode',
          () =>
            menu(
              'Melody instrument',
              model()
                .riffs.filter((r) => r.notes.length)
                .map((r) => [r.name, () => mode(r.id)]),
            ),
        ],
        ['Riff mode', () => mode(null)],
        ...Array.from({ length: 4 }, (_, i) => [
          'Shoulder ' + (i + 1),
          () =>
            menu(
              'Choose break',
              model().riffs.map((r) => [
                r.name,
                () =>
                  edit('assign break', (p) => {
                    p.jamBreaks ??= Array.from({ length: 4 }, () => Array(4).fill(null));
                    p.jamBreaks[bank][i] = r.id;
                  }),
              ]),
            ),
        ]),
        [
          'Player volume',
          () =>
            value(
              'Player volume',
              'Volume %',
              Math.round(100 * (model().jamMix?.[bank]?.volume ?? 1)),
              0,
              100,
              1,
              (v) => api.jam.setPlayerMix(bank, { volume: v / 100 }),
            ),
        ],
        [
          'Player octave',
          () =>
            value('Player octave', 'Octave', model().jamMix?.[bank]?.octave ?? 0, -3, 3, 1, (v) =>
              api.jam.setPlayerMix(bank, { octave: v }),
            ),
        ],
        [
          'Save player template',
          () =>
            form(
              'Save player template',
              [
                {
                  label: 'Template name',
                  type: 'text',
                  value: 'Player ' + (bank + 1),
                  maxLength: 100,
                },
              ],
              run(([name]) =>
                edit('save player template', (p) =>
                  (p.jamTemplates ??= []).push(playerTemplate(p, bank, name)),
                ),
              ),
            ),
        ],
        ...(model().jamTemplates?.length
          ? [
              [
                'Load player template',
                () =>
                  menu(
                    'Player templates',
                    model().jamTemplates.map((t) => [
                      t.name,
                      () => {
                        if (edit('load player template', (p) => applyJamTemplate(p, t, bank))) {
                          api.jam.setPlayerMix(bank, { volume: t.volume, octave: t.octave });
                          api.jam.render();
                        }
                      },
                    ]),
                  ),
              ],
            ]
          : []),
        ['Exchange template', () => api.exchange()],
      ],
      { layout: 'controller' },
    );
  }
  return assignments;
}
