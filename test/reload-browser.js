import { click as command } from './console-nav.js';
import assert from 'node:assert/strict';

// Force the write to remain queued while navigating, rather than racing the browser's lock scheduler.
export async function checkReload(page) {
  const blocker = await page.context().newPage();
  await blocker.goto(page.url());
  const click = (name) => command(page, name);
  const lock = async (key) => {
    await blocker.evaluate((key) => {
      delete window.releaseWrite;
      navigator.locks.request(key, () => new Promise((resolve) => (window.releaseWrite = resolve)));
    }, key);
    await blocker.waitForFunction(() => typeof window.releaseWrite === 'function');
  };
  const unlock = () => blocker.evaluate(() => window.releaseWrite());
  const accept = (dialog) => dialog.accept();
  page.on('dialog', accept);
  try {
    await click('Options');
    await click('Voice recorder');
    await click('New pattern');
    await page.evaluate(() => navigator.locks.request('pocket-pattern.library.v1', () => {}));
    await lock('pocket-pattern.library.v1');
    await click('Delete pattern');
    await page.reload();
    await unlock();
    await click('History');
    await click('Recover');
    await click('Song track');
    await lock('pocket-studio.library.v1');
    await click('Set tempo');
    await page.getByRole('spinbutton').fill('193');
    await click('Accept');
    await page.reload();
    await unlock();
    await page.evaluate(() => navigator.locks.request('pocket-studio.library.v1', () => {}));
    assert.equal(await page.locator('#song-bpm').inputValue(), '193');
  } finally {
    page.off('dialog', accept);
    await blocker.close();
  }
}
