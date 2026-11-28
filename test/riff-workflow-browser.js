import assert from 'node:assert/strict';
import { click } from './console-nav.js';

export async function checkRiffWorkflow(page) {
  const press = (name) => click(page, name);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const saved = () =>
    page.evaluate(async () => {
      await navigator.locks.request('pocket-studio.library.v1', () => {});
      const db = JSON.parse(localStorage.getItem('pocket-studio.library.v1'));
      return db.songs.find((s) => s.id === db.current);
    });
  await page.setViewportSize({ width: 1366, height: 820 });
  assert.equal((await saved()).name, 'Sick Beat');
  const firstChannel = button('Channel 1');
  await firstChannel.click();
  assert.equal(await page.locator('.channel-name.armed').count(), 0);
  await press('Arm for recording');
  assert.ok(await firstChannel.evaluate((key) => key.classList.contains('armed')));
  await firstChannel.click();
  await press('Disarm recording');
  await press('Start or stop playback');
  await page.waitForFunction(() => document.querySelector('.song-play').ariaPressed === 'true');
  const meter = '.channel-meter';
  await page.waitForFunction(
    (sel) => parseInt(document.querySelector(sel).style.getPropertyValue('--peak')) > 0,
    meter,
  );
  await press('Mute track 1');
  assert.equal((await saved()).lanes[0].mix.mute, true);
  await page.waitForFunction(
    (sel) => document.querySelector(sel).style.getPropertyValue('--peak') === '0%',
    meter,
  );
  await press('Mute track 1');
  await press('Solo track 1');
  assert.equal((await saved()).lanes[0].mix.solo, true);
  assert.equal(await button('Start or stop playback').getAttribute('aria-pressed'), 'true');
  await press('Solo track 1');
  await press('Riff library');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(800);
  assert.equal(await page.locator('.song-play').getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('Escape');
  await press('Start or stop playback');
  await press('Load and save');
  await page.keyboard.press('Control+k');
  const search = page.getByRole('textbox', { name: 'Search Options' });
  await search.fill('bounce');
  assert.equal(await page.locator('.search-match').getAttribute('aria-label'), 'Export stereo WAV');
  await search.fill('new song');
  assert.equal(await page.locator('.search-match').getAttribute('aria-label'), 'New project');
  await search.press('Enter');
  assert.equal(await page.locator('.song-console').getAttribute('data-screen'), 'Song');
  assert.equal((await saved()).riffs.length, 0);
  await press('Riff library');
  await page.getByRole('textbox').fill('House Beat');
  await page.keyboard.press('Escape');
  assert.equal((await saved()).riffs.length, 0);
  await press('Riff library');
  await page.keyboard.press('Enter');
  await press('Track 1, bar 1');
  const id = (await saved()).lanes[0].clips[0].riff;
  await button('Track 1, bar 2').dragTo(button('Track 1, bar 4'));
  assert.deepEqual(
    (await saved()).lanes[0].clips.map((c) => c.riff),
    [id, id, id, id],
  );
  await press('Variation');
  const clips = (await saved()).lanes[0].clips;
  assert.equal(clips.filter((c) => c.riff !== id).length, 1);
  await press('Undo song edit');
  assert.ok((await saved()).lanes[0].clips.every((c) => c.riff === id));
  await press('New riff');
  await press('Track 2, bar 1');
  await press('Next riff');
  assert.equal((await saved()).lanes[1].clips.length, 2);
  await press('Music jam');
  await press('Use keyboard set 2');
  await page.keyboard.press('q');
  await page.waitForFunction(
    () => document.querySelector('[data-bank="1"][data-pad="0"]').dataset.state === 'playing',
  );
  await press('Use keyboard set 1');
  await page.keyboard.press('q');
  await page.waitForFunction(
    () => document.querySelector('[data-bank="0"][data-pad="0"]').dataset.state === 'playing',
  );
  assert.equal(
    await page.locator('[data-bank="1"][data-pad="0"]').getAttribute('aria-pressed'),
    'true',
  );
  await press('Stop loops on the next beat');
  await page.waitForFunction(() => !document.querySelector('.loop-pad:not([data-state="off"])'));
}
