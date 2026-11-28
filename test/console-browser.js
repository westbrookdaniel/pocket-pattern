import { click as command } from './console-nav.js';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
export async function checkConsole(page) {
  const click = (n) => command(page, n),
    press = (k) => page.keyboard.press(k);
  const song = () =>
    page.evaluate(async () => {
      await navigator.locks.request('pocket-studio.library.v1', () => {});
      const l = JSON.parse(localStorage.getItem('pocket-studio.library.v1'));
      return l.songs.find((q) => q.id === l.current);
    });
  await page.locator('.ps-frame').waitFor();
  await press('l');
  await page.getByRole('dialog', { name: /Riff library/ }).waitFor();
  await press('Space');
  await click('Sub circuit');
  await click('Track 8, bar 1');
  assert.equal((await song()).lanes[7].clips[0].bar, 0);
  await press('Delete');
  assert.ok(!(await song()).lanes[7].clips.some((c) => c.bar === 0));
  await click('Screen menu');
  await click('Undo');
  assert.ok((await song()).lanes[7].clips.some((c) => c.bar === 0));
  await click('Track 2, bar 2');
  await press('r');
  await click('Riff channel 2');
  await click('Note 36 step 1');
  await click('Volume envelope');
  await click('Decay');
  assert.deepEqual(
    (await song()).riffs[0].notes.find((n) => n.channel === 1 && n.pitch === 36 && n.step === 0)
      .levelCurve,
    [
      [0, 1],
      [1, 0],
    ],
  );
  await click('Back');
  await press('Escape');
  await click('Video track');
  await click('Cue 3, bar 1');
  await click('Particles');
  assert.ok(
    (await song()).visuals.some((c) => c.layer === 2 && c.shape === 'Particles' && c.bar === 0),
  );
  await click('Options');
  await click('Edit sample');
  await click('Pulse Lead');
  await click('Set Start marker');
  await click('Move sample marker');
  await page.waitForFunction(
    () => Number(document.querySelector('[data-sample=trim-start]').value) > 0,
  );
  await click('CD player');
  await page
    .locator('input[aria-label="Source audio file"]')
    .setInputFiles(fileURLToPath(new URL('../src/audio/example.wav', import.meta.url)));
  const ownBefore = (await song()).sampleIds?.length ?? 0;
  await click('Sample source');
  await page.waitForFunction(
    () => document.querySelector('.source-player audio').currentTime > 0.08,
  );
  await click('Stop source');
  await page.getByText('Selection copied to the sample bank.').waitFor({ state: 'attached' });
  const sampled = (await song()).sampleIds;
  assert.equal(sampled.length, ownBefore + 1);
  await click('Options');
  await click('Edit sample');
  await click(await page.locator('[data-sample=name]').inputValue());
  await click('Screen menu');
  await click('Convert sample rate');
  await click('22050 Hz');
  await page.waitForFunction(
    () => document.querySelector('[data-sample=rate]').options[0].value === '22050',
  );
  assert.equal(await page.locator('[data-sample=list]').inputValue(), sampled.at(-1));
  await click('Music jam');
  // Emulate the standard mapping so holds and latches are testable without hardware.
  await page.evaluate(() => {
    window.padButtons = Array.from({ length: 17 }, () => ({ pressed: false }));
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [{ buttons: window.padButtons }, null, null, null],
    });
  });
  const setButtons = async (values) => {
    await page.evaluate(
      (values) => window.padButtons.forEach((button, i) => (button.pressed = values.includes(i))),
      values,
    );
    await page.waitForTimeout(130);
  };
  const lit = () => page.locator('.loop-pad').first().getAttribute('aria-pressed');
  await setButtons([0]);
  assert.equal(await lit(), 'true');
  await setButtons([]);
  assert.equal(await lit(), 'false');
  await setButtons([9, 0]);
  await setButtons([]);
  assert.equal(await lit(), 'true');
  await setButtons([0]);
  await setButtons([]);
  assert.equal(await lit(), 'false');
  await click('Jam menu');
  await click('Set 1 assignments');
  await click('Melody mode');
  await click('Sub circuit');
  await click('Jam menu');
  await click('Record jam');
  await page.locator('.loop-pad[data-bank="0"][data-pad="0"]').click();
  await page.waitForTimeout(480);
  await page.locator('.loop-pad[data-bank="0"][data-pad="0"]').click();
  await click('Jam menu');
  await click('Keep performance');
  await page.locator('.song-timeline').waitFor();
  const performance = await song();
  const recorded = performance.lanes.find((l) => l.name === 'Jam 1');
  const melody = performance.riffs.find((r) => r.id === recorded.clips[0].riff);
  assert.ok(melody.notes.every((n) => n.pitch === 47));
  assert.equal(melody.notes[0].step % 4, 0);
  await click('Load and save');
  await click('Select song slot 1');
  await click('Load song slot');
  assert.equal((await song()).name, 'Night Transit');
  await click('Load and save');
  await click('Demo disc');
  await click('Select song slot 2');
  await click('Load song slot');
  assert.equal((await song()).name, 'Ion Drive');
  const fixture = await song();
  fixture.id = 'envelope-export';
  fixture.name = 'Envelope export';
  fixture.bars = 2;
  fixture.bpm = 120;
  fixture.lanes = fixture.lanes.slice(0, 1);
  fixture.lanes[0].automation = [];
  fixture.visuals = [];
  delete fixture.jam;
  delete fixture.jamMelody;
  delete fixture.sampleIds;
  const n = {
    step: 0,
    length: 8,
    instrument: 'Keys',
    pitch: 60,
    velocity: 0.8,
    panCurve: [
      [0, -1],
      [1, -1],
    ],
  };
  fixture.riffs = [
    {
      id: 'a',
      name: 'Envelope test',
      bars: 2,
      color: 0,
      notes: [
        n,
        {
          ...n,
          step: 16,
          levelCurve: [
            [0, 0],
            [1, 0],
          ],
        },
      ],
    },
  ];
  fixture.lanes[0].clips = [{ id: 'clip', bar: 0, riff: 'a', gain: 1, transpose: 0 }];
  await page.locator('#open-file').setInputFiles({
    name: 'check.pocket',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'pocket-studio/1', song: fixture, samples: [] })),
  });
  await page.waitForFunction(
    () => document.querySelector('#song-name').value === 'Envelope export',
  );
  await click('Load and save');
  await click('Screen menu');
  const download = page.waitForEvent('download');
  await click('Export stereo WAV');
  const stream = await (await download).createReadStream(),
    chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  const peak = (at, channel) => {
    let max = 0;
    for (let i = 0; i < 4410; i++)
      max = Math.max(max, Math.abs(bytes.readInt16LE(44 + 4 * (at + i) + channel * 2)));
    return max;
  };
  assert.ok(peak(5000, 0) > 100);
  assert.ok(peak(5000, 1) < 5);
  assert.ok(
    peak(93200, 0) < 5 && peak(93200, 1) < 5,
    'zero volume envelope silences the second note in the WAV',
  );
  await page.reload();
  assert.ok(await page.locator('.ps-frame').isVisible());
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}
