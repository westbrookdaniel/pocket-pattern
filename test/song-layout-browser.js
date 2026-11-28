import assert from 'node:assert/strict';

export async function checkSongLayout(page, button) {
  const grid = page.locator('.song-scroll');
  const count = () => page.locator('.song-row').first().locator('button').count();
  const dimensions = async (width, height) => {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      () =>
        Math.abs(
          document.querySelector('.song-row').children.length -
            document.querySelector('.song-scroll').clientWidth /
              parseInt(
                getComputedStyle(document.querySelector('.song-timeline')).getPropertyValue(
                  '--cell-w',
                ),
              ),
        ) <= 1,
    );
    assert.equal(await page.locator('.ps-frame').evaluate((el) => el.clientWidth), width);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    return count();
  };

  const desktop = await dimensions(1366, 820);
  const phone = await dimensions(390, 844);
  assert.ok(desktop > phone * 2);
  assert.equal(await page.locator('.ps-pad').isVisible(), false);
  await button('Song track').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Video track');
  assert.ok(await button('Video track').evaluate((el) => el.matches(':focus-visible')));
  await button('Screen menu').click();
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Close menu');
  await page.keyboard.press('Enter');
  assert.ok(await button('Screen menu').evaluate((el) => el === document.activeElement));
  await button('Track 2, bar 2').click();
  await page.keyboard.press('ArrowRight');
  assert.equal(
    await page.locator('.song-row [aria-current]').getAttribute('aria-label'),
    'Track 2, bar 3',
  );
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Track 2, bar 3');
  await grid.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
    el.scrollTop = el.scrollHeight;
  });
  await button('Key, bar 999').waitFor();
  assert.ok((await page.locator('.song-row button').count()) < 300);
  await button('Key, bar 999').click({ button: 'right' });
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 820, height: 720 });
  await button('World view').click();
  assert.ok(await button('Track 24, bar 999').getAttribute('aria-current'));
  await button('World view').click();
  await button('Screen menu').click();
  await button('Go to song start').click();
  assert.equal(
    await page.locator('.song-row [aria-current]').getAttribute('aria-label'),
    'Track 24, bar 1',
  );
  await button('Video track').click();
  await button('Cue 1, bar 1').waitFor();
  await button('Song track').click();
  await grid.waitFor();
}
