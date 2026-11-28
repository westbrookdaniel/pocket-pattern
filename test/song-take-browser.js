import { click as command } from './console-nav.js';
import assert from 'node:assert/strict';
export async function checkSongTake(page, button, capture = async () => {}) {
  const click = (name) => command(page, name);
  const saved = () =>
    page.evaluate(async () => {
      await navigator.locks.request('pocket-studio.library.v1', () => {});
      const db = JSON.parse(localStorage.getItem('pocket-studio.library.v1'));
      return db.songs.find((s) => s.id === db.current);
    });
  await page.setViewportSize({ width: 1366, height: 820 });
  await click('Load and save');
  await click('File actions');
  await click('New song');
  const patterns = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem('pocket-pattern.library.v1'))?.entries.length ?? 1,
    );
  const initialPatterns = await patterns();
  await click('Record');
  await button('Finish take').waitFor();
  await click('Discard');
  await page.evaluate(() => navigator.locks.request('pocket-pattern.library.v1', () => {}));
  assert.equal(await patterns(), initialPatterns);
  await click('Record');
  await button('Finish take').waitFor();
  await page.waitForTimeout(2250);
  await click('Finish take');
  const keep = page.getByRole('button', { name: /^Use \d+ BPM$/ });
  await keep.waitFor();
  const tempo = +(await keep.textContent()).match(/\d+/)[0];
  await capture('song-first-take');
  await keep.click();
  await page.waitForFunction(() => document.querySelector('.song-play').ariaPressed === 'true');
  await click('Start or stop playback');
  for (let bar = 2; bar <= 4; bar++) await click('Track 1, bar ' + bar);
  const before = await saved();
  assert.equal(before.bpm, tempo);
  assert.deepEqual(
    before.lanes[0].clips.map((c) => c.bar),
    [0, 1, 2, 3],
  );
  await click('Track 1, bar 3');
  await click('Record');
  await page.waitForFunction(
    () => document.querySelector('.song-lcd .counting')?.textContent === '3',
  );
  await capture('song-count-in');
  await button('Keep take').waitFor({ timeout: 15000 });
  assert.equal(await page.locator('.song-console').getAttribute('data-screen'), 'Song');
  await capture('song-bar-review');
  await click('Keep take');
  const after = await saved();
  const clips = after.lanes[0].clips;
  for (const i of [0, 1, 3]) assert.deepEqual(clips[i], before.lanes[0].clips[i]);
  assert.notEqual(clips[2].riff, before.lanes[0].clips[2].riff);
  await click('Takes');
  await capture('song-take-folder');
  await page.getByRole('button', { name: /Take 1 ·/ }).click();
  assert.deepEqual(
    (await saved()).riffs.at(-1).notes,
    before.riffs.find((r) => r.id === before.lanes[0].clips[2].riff).notes,
  );
  const ruler = page.locator('.song-ruler span');
  const a = await ruler.nth(1).boundingBox(),
    b = await ruler.nth(3).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
  assert.equal(await page.locator('.song-ruler .cycled').count(), 3);
  await capture('song-cycle');
  if ((await button('Start or stop playback').getAttribute('aria-pressed')) === 'true')
    await click('Start or stop playback');
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type, box) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: box ? [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }] : [],
    });
  const [empty, filled] = await (
    await page.waitForFunction(() => {
      const rects = ['Track 2, bar 3', 'Track 1, bar 2'].map((name) =>
        document
          .querySelector('.song-row [aria-label="' + name + '"]')
          ?.getBoundingClientRect()
          .toJSON(),
      );
      return rects.every((r) => r?.width > 0 && r.right <= innerWidth) && rects;
    })
  ).jsonValue();
  await touch('touchStart', empty);
  await page.locator('.song-marquee').waitFor({ state: 'visible' });
  await touch('touchMove', filled);
  await touch('touchEnd');
  await cdp.detach();
  await click('Clear');
  assert.deepEqual(
    (await saved()).lanes[0].clips.map((c) => c.bar),
    [0, 3],
  );
  await page.keyboard.press('Control+z');
  assert.equal((await saved()).lanes[0].clips.length, 4);
  await click('Track 1, bar 5');
  await click('Record');
  await button('Keep take').waitFor({ timeout: 15000 });
  await click('Shift earlier');
  await click('Undo song edit');
  await click('Keep & record next');
  await button('Finish take').waitFor();
  await click('Discard');
  assert.ok((await saved()).lanes[0].clips.some((c) => c.bar === 4));
  assert.ok(!(await saved()).lanes[0].clips.some((c) => c.bar === 5));
  await click('Music jam');
  await click('Use keyboard set 3');
  const pad = page.locator('.loop-pad[data-bank="2"][data-pad="0"]');
  await page.keyboard.press('q');
  await page.waitForFunction(
    () =>
      document.querySelector('.loop-pad[data-bank="2"][data-pad="0"]').dataset.state === 'playing',
  );
  await click('Use keyboard set 1');
  assert.equal(await pad.getAttribute('aria-pressed'), 'true');
  await click('Start or stop playback');
  await page.waitForFunction(() => document.querySelector('.song-play').ariaPressed === 'false');
}
