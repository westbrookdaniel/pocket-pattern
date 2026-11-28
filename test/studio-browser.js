import { click as command } from './console-nav.js';
import { navigate, fileCommand, switchSong } from './console-nav.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { emptySong } from '../src/studio/project.js';

const sourceAudio = fileURLToPath(new URL('../src/audio/example.wav', import.meta.url));

async function checkFreshProject(page, path, payload, sampleId) {
  const context = await page.context().browser().newContext();
  try {
    const fresh = await context.newPage();
    const button = (name) => fresh.getByRole('button', { name, exact: true });
    await fresh.goto(page.url());
    await fresh.locator('#open-file').setInputFiles(path);
    await fresh.waitForFunction(
      (name) => document.querySelector('#song-name').value === name,
      payload.song.name,
    );
    await navigate(fresh, 'Samples');
    await fresh.getByLabel('Sample', { exact: true }).selectOption(sampleId);
    await fresh.waitForFunction(
      () => document.querySelector('[data-sample=rate]').options[0]?.value === '22050',
    );
    const ids = await fresh
      .locator('[data-sample=list] option')
      .evaluateAll((options) => options.map((option) => option.value));
    assert.ok(payload.song.sampleIds.every((id) => ids.includes(id)));
    await button('Audition').click();
    await button('Stop audition').click();
  } finally {
    await context.close();
  }
}

async function checkComponentExchange(page, tmp, payload, saved) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const before = await saved();
  const sample = { ...payload.samples[0], name: 'Portable collision' };
  const donor = emptySong();
  donor.riffs = [
    {
      id: 'portable-riff',
      name: 'Portable riff',
      bars: 1,
      color: 0,
      notes: [
        {
          instrument: 'Sample',
          sampleId: sample.id,
          pitch: 60,
          length: 4,
          step: 0,
          velocity: 1,
        },
      ],
    },
    { id: 'unselected-riff', name: 'Unselected riff', bars: 1, color: 1, notes: [] },
  ];
  donor.jamTemplates = [
    {
      id: 'portable-template',
      name: 'Portable template',
      pads: ['portable-riff', null, null, null],
      breaks: [null, 'portable-riff', null, null],
      melody: 'portable-riff',
      volume: 0.6,
      octave: -1,
    },
  ];
  donor.chases = [
    {
      id: 'portable-chase',
      name: 'Portable chase',
      bars: 1,
      trigger: 'Channel',
      channel: 3,
      direction: 'Forward',
      interpolation: 'Linear',
      threshold: 0,
      objects: [
        { shape: 'Orbit', color: 0, frames: [{ step: 0, x: 0, y: 0, scale: 1, rotation: 0 }] },
      ],
    },
  ];
  await fileCommand(page, 'Exchange components');
  const dialog = page.getByRole('dialog', { name: 'Exchange song components' });
  const file = dialog.getByLabel('Choose component or project file');
  const open = (samples) =>
    file.setInputFiles({
      name: 'component-donor.pocket',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'pocket-studio/1', song: donor, samples })),
    });
  await open([]);
  await dialog.getByText('The sample list is incomplete or contains duplicates.').waitFor();
  await open([sample]);
  await dialog.getByRole('checkbox', { name: 'Portable template' }).check();
  await dialog.getByRole('checkbox', { name: 'Portable chase' }).check();
  await dialog.getByLabel('Trigger channel for Portable chase').selectOption('0');
  await dialog.getByRole('button', { name: 'Import selected' }).click();
  await dialog.waitFor({ state: 'hidden' });
  const after = await saved();
  assert.equal(after.id, before.id);
  assert.deepEqual(after.lanes, before.lanes);
  assert.deepEqual(after.jam, before.jam);
  assert.deepEqual(after.jamBreaks, before.jamBreaks);
  assert.deepEqual(after.jamMix, before.jamMix);
  assert.equal(after.riffs.length, before.riffs.length + 1);
  const riff = after.riffs.at(-1);
  assert.equal(riff.name, 'Portable riff');
  assert.notEqual(riff.id, donor.riffs[0].id);
  assert.notEqual(riff.notes[0].sampleId, sample.id);
  assert.equal(after.chases.at(-1).channel, 0);
  assert.equal(after.jamTemplates.at(-1).pads[0], riff.id);
  assert.equal(after.jamTemplates.at(-1).breaks[1], riff.id);
  assert.equal(after.jamTemplates.at(-1).melody, riff.id);

  await fileCommand(page, 'Exchange components');
  await dialog.getByRole('checkbox', { name: 'Portable template' }).check();
  await dialog.getByRole('checkbox', { name: 'Portable chase' }).check();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export selected' }).click();
  const path = tmp + '/selected.pocket-components';
  await (await download).saveAs(path);
  const exported = JSON.parse(await readFile(path));
  assert.equal(exported.format, 'pocket-components/1');
  assert.deepEqual(exported.explicit, []);
  assert.deepEqual(
    exported.riffs.map(({ id }) => id),
    [riff.id],
  );
  assert.equal(exported.samples.length, 1);
  assert.equal(exported.samples[0].name, sample.name);
  assert.equal(exported.samples[0].channels[0], sample.channels[0]);

  await fileCommand(page, 'Exchange components');
  await file.setInputFiles(path);
  await dialog.getByRole('checkbox', { name: 'Portable template' }).check();
  await dialog.getByRole('button', { name: 'Import selected' }).click();
  await dialog.waitFor({ state: 'hidden' });
  const repeated = await saved();
  assert.notEqual(repeated.riffs.at(-1).id, riff.id);
  assert.equal(repeated.riffs.at(-1).notes[0].sampleId, riff.notes[0].sampleId);
}

export async function checkStudio(page, tmp) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const nav = (v) => navigate(page, v);
  const saved = () =>
    page.evaluate(async () => {
      await navigator.locks.request('pocket-studio.library.v1', () => {});
      const l = JSON.parse(localStorage.getItem('pocket-studio.library.v1'));
      return l.songs.find((s) => s.id === l.current);
    });
  const l = page.locator('.song-deck');
  await nav('Song');
  await button('Start or stop playback').click();
  await page.waitForFunction(() => document.querySelector('#song-pos').textContent !== '001.1');
  await button('Start or stop playback').click();
  await command(page, 'Screen menu');
  await button('Go to song start').click();
  await button('Pencil').click();
  await l.getByRole('button', { name: 'Track 7, bar 1', exact: true }).click();
  const placed = await saved();
  assert.equal(placed.lanes[6].clips.length, 1);
  await command(page, 'Screen menu');
  await button('Duplicate region').click();
  assert.equal((await saved()).lanes[6].clips.length, 2);
  await command(page, 'Screen menu');
  await button('Make variation').click();
  await nav('Riff');
  await page.locator('#riff-view').getByLabel('Name', { exact: true }).fill('Night drums');
  await page.keyboard.press('Tab');
  await nav('Mixer');
  await page.locator('#mixer-view .strip').first().getByText('Solo', { exact: true }).click();
  assert.equal((await saved()).lanes[0].mix.solo, true);
  await page.getByRole('button', { name: 'Write point' }).click();
  assert.equal((await saved()).lanes[6].automation.length, 1);
  await nav('Video');
  await button('Scene 2 bar 2').click();
  await button('Set cue').click();
  assert.ok((await saved()).visuals.some((c) => c.layer === 1 && c.bar === 1));
  await nav('Jam');
  await command(page, 'Jam menu');
  await button('Record jam').click();
  await page.locator('.loop-pad[data-bank="0"][data-pad="0"]').click();
  await page.waitForTimeout(480);
  await page.locator('.loop-pad[data-bank="0"][data-pad="0"]').click();
  await command(page, 'Jam menu');
  await button('Keep performance').click();
  await l.waitFor();
  assert.ok((await saved()).lanes.some((x) => x.name === 'Jam 1' && x.clips.length));
  await nav('Samples');
  await page.getByText('Circuit Kick', { exact: true }).first().waitFor({ state: 'attached' });
  await page.locator('.source-player summary').click();
  await page.getByLabel('Source audio file').setInputFiles(sourceAudio);
  await page.getByRole('button', { name: 'Copy to samples' }).click();
  await page.getByText('Selection copied to the sample bank.').waitFor();
  const first = (await saved()).sampleIds[0];
  const picker = page.getByLabel('Sample', { exact: true });
  const ratePicker = page.getByLabel('Sample rate', { exact: true });
  await ratePicker.selectOption('22050');
  await button('Convert').click();
  await page.waitForFunction(
    () => document.querySelector('[data-sample=rate]').options[0].value === '22050',
  );
  assert.equal(await picker.inputValue(), first);

  const capture = async (finish, count) => {
    const time = await page.locator('.source-player audio').evaluate((audio) => audio.currentTime);
    await button('Start sampling').click();
    await page.waitForFunction(
      (at) => document.querySelector('.source-player audio').currentTime > at + 0.08,
      time,
    );
    await button(finish).click();
    await page.getByText('Selection copied to the sample bank.').waitFor();
    assert.equal((await saved()).sampleIds.length, count);
  };
  await capture('Stop source', 2);
  await capture('Finish sampling', 3);
  await button('Stop source').click();
  await nav('Riff');
  await button('+ New riff').click();
  const r = page.locator('#riff-view');
  await r.getByRole('combobox', { name: 'Instrument', exact: true }).selectOption('Sample');
  await r.getByRole('button', { name: 'C4, step 1', exact: true }).click();
  await nav('Song');
  await button('Pencil').click();
  await l.getByRole('button', { name: 'Track 8, bar 2', exact: true }).click();
  const preSave = await saved();
  const dl = page.waitForEvent('download');
  await fileCommand(page, 'Save song file');
  const project = await dl;
  const pfile = tmp + '/roundtrip.pocket';
  await project.saveAs(pfile);
  const payload = JSON.parse(await readFile(pfile));
  const referenced = new Set(
    payload.song.riffs.flatMap((riff) =>
      riff.notes.filter((note) => note.instrument === 'Sample').map((note) => note.sampleId),
    ),
  );
  assert.ok(payload.song.sampleIds.some((id) => !referenced.has(id)));
  assert.deepEqual(
    new Set(payload.samples.map(({ id }) => id)),
    new Set([...referenced, ...payload.song.sampleIds]),
  );
  assert.equal(payload.samples.find(({ id }) => id === first).rate, 22050);
  await checkFreshProject(page, pfile, payload, first);
  await fileCommand(page, 'New song');
  assert.equal((await saved()).name, 'Untitled song');
  const other = (await saved()).id;
  await nav('Samples');
  await picker.selectOption(first);
  await button('Delete sample').click();
  await page
    .getByText('This factory sample or sample used by a saved song cannot be removed.')
    .waitFor();
  await nav('Song');
  await switchSong(page, preSave.name);
  assert.equal((await saved()).name, preSave.name);
  await switchSong(page, 'Untitled song');
  await fileCommand(page, 'Song history');
  await button('Delete this song').click();
  await fileCommand(page, 'Song history');
  await button('Recover Untitled song').click();
  assert.equal((await saved()).id, other);

  await page.locator('#open-file').setInputFiles(pfile);
  await page.waitForFunction((n) => document.querySelector('#song-name').value === n, preSave.name);
  assert.deepEqual(await saved(), preSave);
  const wav = page.waitForEvent('download');
  await fileCommand(page, 'Export stereo WAV');
  await (await wav).saveAs(tmp + '/bounce.wav');
  const bytes = await readFile(tmp + '/bounce.wav');
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.readUInt16LE(22), 2);
  assert.ok(bytes.subarray(44).some((n) => n !== 0));
  await page.reload();
  await l.waitFor();
  assert.equal(await page.locator('#song-name').inputValue(), preSave.name);
  await nav('Voice');
  await button('Try example beat').click();
  await button('Use 108 BPM').click();
  await button('Add to riff library').click();
  assert.ok((await saved()).riffs.at(-1).notes.length);
  await page.locator('.song-row button[title="Sub circuit"]').first().dblclick();
  await command(page, 'Screen menu');
  await button('Record this bar').click();
  await button('Keep take').waitFor({ timeout: 12000 });
  await button('Keep take').click();
  await page.locator('#riff-view').waitFor();
  const punched = await saved();
  assert.ok(punched.riffs.find((r) => r.name === 'Sub circuit').notes.some((n) => n.pitch === 45));
  await checkComponentExchange(page, tmp, payload, saved);

  await nav('Samples');
  const used = [...referenced][0];
  await picker.selectOption(used);
  await button('Delete sample').click();
  await page
    .getByText('This factory sample or sample used by a saved song cannot be removed.')
    .waitFor();
  const unused = payload.song.sampleIds.find((id) => !referenced.has(id));
  await picker.selectOption(unused);
  const confirmation = page.getByRole('dialog', { name: 'Remove samples' });
  await button('Delete sample').click();
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await picker.inputValue(), unused);
  await button('Delete sample').click();
  await confirmation.getByRole('button', { name: 'Remove' }).click();
  await picker.locator('option[value="' + unused + '"]').waitFor({ state: 'detached' });
  assert.ok(!(await saved()).sampleIds.includes(unused));
  const purgeTarget = payload.song.sampleIds.find((id) => id !== unused && !referenced.has(id));
  await button('Purge unused samples').click();
  await confirmation.getByRole('button', { name: 'Remove' }).click();
  await picker.locator('option[value="' + purgeTarget + '"]').waitFor({ state: 'detached' });
  const available = await picker
    .locator('option')
    .evaluateAll((options) => options.map((option) => option.value));
  assert.ok(available.includes(used));
  assert.ok(available.includes('factory-kick'));
  await page.setViewportSize({ width: 375, height: 750 });
  for (const v of ['Song', 'Riff', 'Voice', 'Jam', 'Mixer', 'Samples', 'Video']) {
    await nav(v);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      v + ' overflows on phone',
    );
  }
}
