import { EFFECTS } from '../samples/effects.js';
import { SAMPLE_RATES } from '../samples/model.js';
export function sampleControls({ s, api, menu, value, say, go, advanced }) {
  function removeSamples(purge) {
    const plan = api.sample.removalPlan(purge);
    if (!plan.ids.length) return say(plan.message);
    menu(plan.message, [
      ['Cancel', () => {}],
      ['Remove', () => api.sample.remove(plan)],
    ]);
  }
  function convertSample() {
    const current = api.sample.snapshot()?.current;
    const rates = SAMPLE_RATES.filter((rate) => rate < current?.rate);
    if (!rates.length) return say('No lower sample rate is available.');
    menu(
      'Convert sample rate',
      rates.map((rate) => [rate + ' Hz', () => api.sample.convert(rate)]),
    );
  }
  function samplesMenu() {
    menu('Loaded samples', [
      ['Purge unused samples', () => removeSamples(true)],
      ...api.samples().map((a) => [
        a.name,
        async () => {
          go('Samples');
          await api.sample.refresh(a.id);
        },
      ]),
    ]);
  }
  const ctl = (id) => api.sample.control(id);
  function sampleField(label) {
    if (['Cursor', 'Start', 'End', 'Loop point'].includes(label)) {
      s.marker = label;
      return say('Set ' + label.toLowerCase() + ' on waveform');
    }
    if (label === 'Pitch')
      return value('Sample pitch', 'Semitones', Number(ctl('pitch').value), -12, 12, 1, (v) => {
        ctl('pitch').value = v;
        ctl('pitch').dispatchEvent(new Event('change'));
      });
    samplesMenu();
  }
  function sampleMenu() {
    const edits = [
      ['Audition', 'audition'],
      ['Copy', 'copy'],
      ['Cut', 'cut'],
      ['Paste', 'paste'],
      ['Mix', 'mix'],
      ['Trim', 'trim'],
      ['Zoom into area', 'zoom'],
      ['Zoom out', 'unzoom'],
      ['Reverse', 'reverse'],
      ['Normalize', 'normalize'],
      ['Loop on / off', 'loop'],
      ['Undo sample edit', 'undo'],
    ];
    menu('Edit sample', [
      ['Sample palette', samplesMenu],
      ...edits
        .filter(([, id]) => !ctl(id).disabled)
        .map(([name, id]) => [name, () => ctl(id).click()]),
      ['Effects', effectsMenu],
      ['Convert sample rate', convertSample],
      ['Delete sample', () => removeSamples(false)],
      ...(ctl('keep').disabled || ctl('keep').hidden
        ? []
        : [['Keep with song', () => ctl('keep').click()]]),
      ['Import audio', () => ctl('import').click()],
      ['Record sample', () => ctl('record').click()],
      ['Envelope / ADSR', () => advanced('Samples')],
    ]);
  }
  function effectsMenu() {
    menu(
      'Effects',
      Object.entries(EFFECTS).map(([id, e]) => [
        e.label,
        () => {
          ctl('effect').value = id;
          ctl('effect').dispatchEvent(new Event('change'));
          value(e.label, e.parameter, e.value, e.min, e.max, 'any', (v) => {
            ctl('effect-value').value = v;
            ctl('apply-effect').click();
          });
        },
      ]),
    );
  }
  function cdMenu() {
    const cd = api.cd;
    menu('CD player', [
      ['Insert audio file', () => cd.file.click()],
      ['Play / pause', () => cd.toggle()],
      ['Stop source', () => cd.stop()],
      ['Rewind', () => cd.seek(-5)],
      ['Forward', () => cd.seek(5)],
      ['Mark sample start', () => cd.mark.click()],
      [
        'Sample length',
        () =>
          value(
            'Sample length',
            'Seconds',
            Number(cd.duration.value),
            0.01,
            30,
            0.01,
            (v) => (cd.duration.value = v),
          ),
      ],
      [
        'Sample quality',
        () =>
          menu(
            'Sample quality',
            SAMPLE_RATES.map((h) => [h + ' Hz', () => (cd.rate.value = h)]),
          ),
      ],
      ['Sample to memory', () => cd.capture.click()],
      [
        'Edit sample',
        () => {
          go('Samples');
          samplesMenu();
        },
      ],
    ]);
  }
  return { samplesMenu, sampleField, sampleMenu, cdMenu, ctl };
}
