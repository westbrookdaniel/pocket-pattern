import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
export async function checkStudio(page, tmp) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const nav = (v) => page.locator('.modes button').getByText(v, { exact: true }).click();
  const saved = () =>
    page.evaluate(() => {
      const l = JSON.parse(localStorage.getItem('pocket-studio.library.v1'));
      return l.songs.find((s) => s.id === l.current);
    });
  const l = page.locator('#song-view');
  await nav('Song');
  await button('▶ Play song').click();
  await page.waitForFunction(() => document.querySelector('#song-pos').textContent !== '001.1');
  await button('■ Stop song').click();
  await button('Return to start').click();
  await l
    .getByRole('button', { name: 'Channel 07, bar 1, place selected riff', exact: true })
    .click();
  const placed = await saved();
  assert.equal(placed.lanes[6].clips.length, 1);
  await l.getByText('Duplicate', { exact: true }).click();
  assert.equal((await saved()).lanes[6].clips.length, 2);
  await l.getByLabel('Region actions').selectOption('clone');
  await button('Edit riff').click();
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
  await button('Record jam').click();
  await button('Trigger 1').click();
  await page.waitForTimeout(480);
  await button('Trigger 1').click();
  await button('Keep performance').click();
  await l.waitFor();
  assert.ok((await saved()).lanes.some((x) => x.name === 'Jam 1' && x.clips.length));
  await nav('Samples');
  await page.getByText('Circuit Kick', { exact: true }).first().waitFor({ state: 'attached' });
  await page.locator('.source-player summary').click();
  await page
    .getByLabel('Source audio file')
    .setInputFiles(fileURLToPath(new URL('../src/audio/example.wav', import.meta.url)));
  await page.getByRole('button', { name: 'Copy to samples' }).click();
  await page.getByText('Selection copied to the sample bank.').waitFor();
  await nav('Riff');
  await button('+ New riff').click();
  const r = page.locator('#riff-view');
  await r.getByRole('combobox', { name: 'Instrument', exact: true }).selectOption('Sample');
  await r.getByRole('button', { name: 'C4, step 1', exact: true }).click();
  await nav('Song');
  await l
    .getByRole('button', { name: 'Channel 08, bar 2, place selected riff', exact: true })
    .click();
  const preSave = await saved();
  const dl = page.waitForEvent('download');
  await button('Save project').click();
  const project = await dl;
  const pfile = tmp + '/roundtrip.pocket';
  await project.saveAs(pfile);
  const payload = JSON.parse(await readFile(pfile));
  assert.equal(payload.samples.length, 1);
  await button('New song').click();
  assert.equal((await saved()).name, 'Untitled song');
  const other = (await saved()).id;
  await page.getByLabel('Switch song').selectOption(preSave.id);
  assert.equal((await saved()).name, preSave.name);
  await page.getByLabel('Switch song').selectOption(other);
  await button('Song history').click();
  await button('Delete this song').click();
  await button('Song history').click();
  await button('Recover Untitled song').click();
  assert.equal((await saved()).id, other);

  await page.locator('#open-file').setInputFiles(pfile);
  await page.waitForFunction((n) => document.querySelector('#song-name').value === n, preSave.name);
  assert.deepEqual(await saved(), preSave);
  const wav = page.waitForEvent('download');
  await button('Export WAV').click();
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
  await page.locator('.region').filter({ hasText: 'Sub circuit' }).first().dblclick();
  await button('Re-record this bar').click();
  await button('Keep take').waitFor({ timeout: 12000 });
  await button('Keep take').click();
  await page.locator('#riff-view').waitFor();
  const punched = await saved();
  assert.ok(punched.riffs.find((r) => r.name === 'Sub circuit').notes.some((n) => n.pitch === 45));
  await page.setViewportSize({ width: 375, height: 750 });
  for (const v of ['Song', 'Riff', 'Voice', 'Jam', 'Mixer', 'Samples', 'Video']) {
    await nav(v);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      v + ' overflows on phone',
    );
  }
}
