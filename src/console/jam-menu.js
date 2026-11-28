import { libraryRows, importPicked } from '../studio/riff-catalog.js';
import { applyJamTemplate, playerTemplate } from '../studio/jam-templates.js';
export function jamMenu({ api, s, edit, menu, model, value, form, run }) {
  function assignments(bank) {
    s.jamMenuBank = bank;
    const mode = (id) => {
      edit('jam melody mode', (p) => {
        p.jamMelody ??= Array(4).fill(null);
        p.jamMelody[bank] = id ? importPicked(p, id).id : null;
      });
      api.jam.render();
    };
    menu(
      'Set ' + (bank + 1) + ' assignments',
      [
        ...Array.from({ length: 4 }, (_, pad) => [
          'Button ' + (pad + 1),
          () =>
            menu(
              'Change button sound',
              libraryRows(model(), true).map((r) => [r.name, () => api.assign(bank, pad, r)]),
            ),
        ]),
        [
          'Melody mode',
          () =>
            menu(
              'Melody instrument',
              libraryRows(model(), true)
                .filter((r) => r.notes.length)
                .map((r) => [r.name, () => mode(r)]),
            ),
        ],
        ['Riff mode', () => mode(null)],
        ...Array.from({ length: 4 }, (_, i) => [
          'Shoulder ' + (i + 1),
          () =>
            menu(
              'Choose break',
              libraryRows(model(), true).map((r) => [
                r.name,
                () =>
                  edit('assign break', (p) => {
                    p.jamBreaks ??= Array.from({ length: 4 }, () => Array(4).fill(null));
                    p.jamBreaks[bank][i] = importPicked(p, r).id;
                  }),
              ]),
            ),
        ]),
        [
          'Set volume',
          () =>
            value(
              'Set volume',
              'Volume %',
              Math.round(100 * (model().jamMix?.[bank]?.volume ?? 1)),
              0,
              100,
              1,
              (v) => api.jam.setPlayerMix(bank, { volume: v / 100 }),
            ),
        ],
        [
          'Set octave',
          () =>
            value('Set octave', 'Octave', model().jamMix?.[bank]?.octave ?? 0, -3, 3, 1, (v) =>
              api.jam.setPlayerMix(bank, { octave: v }),
            ),
        ],
        [
          'Save set template',
          () =>
            form(
              'Save set template',
              [
                {
                  label: 'Template name',
                  type: 'text',
                  value: 'Set ' + (bank + 1),
                  maxLength: 100,
                },
              ],
              run(([name]) =>
                edit('save set template', (p) =>
                  (p.jamTemplates ??= []).push(playerTemplate(p, bank, name)),
                ),
              ),
            ),
        ],
        ...(model().jamTemplates?.length
          ? [
              [
                'Load set template',
                () =>
                  menu(
                    'Set templates',
                    model().jamTemplates.map((t) => [
                      t.name,
                      () => {
                        if (edit('load set template', (p) => applyJamTemplate(p, t, bank))) {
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
      {},
    );
  }
  return assignments;
}
