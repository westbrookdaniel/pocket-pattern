import assert from 'node:assert/strict';

export async function checkSongLayout(page, button) {
  await page.evaluate(() => {
    sessionStorage.setItem('pocket.display', 'workspace');
    sessionStorage.setItem('pocket-studio.view', 'Song');
  });
  await page.reload();
  assert.equal(await page.locator('.console-header,#song-view').count(), 0);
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
  await button('World view').focus();
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => document.querySelector('.song-play').getAttribute('aria-pressed') === 'true',
  );
  const playhead = page.locator('.song-playhead');
  await playhead.waitFor({ state: 'visible' });
  const start = await playhead.evaluate((el) => parseFloat(el.style.left));
  await page.waitForFunction(
    (x) => parseFloat(document.querySelector('.song-playhead').style.left) > x,
    start,
  );
  assert.equal(await button('World view').getAttribute('aria-pressed'), 'false');
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => document.querySelector('.song-play').getAttribute('aria-pressed') === 'false',
  );
  const target = button('Track 3, bar 3');
  const bounds = await target.boundingBox();
  await target.click({ button: 'right' });
  const menu = page.getByRole('dialog', { name: 'Channel 03 · Bar 003' });
  await menu.waitFor();
  const at = await menu.boundingBox();
  assert.ok(Math.abs(at.x - (bounds.x + bounds.width / 2)) < 10);
  const blank = await page.locator('.song-row button[data-lane="0"][data-bar="0"]').boundingBox();
  await page.mouse.click(blank.x + 4, blank.y + 4);
  await menu.waitFor({ state: 'hidden' });
  assert.equal(
    await page.locator('.song-row [aria-current]').getAttribute('aria-label'),
    'Track 3, bar 3',
  );
  const thumb = page.locator('.console-rail.horizontal .rail-track i');
  const rect = await thumb.boundingBox();
  await page.mouse.move(rect.x + 5, rect.y + 5);
  await page.mouse.down();
  await page.mouse.move(rect.x + 170, rect.y + 5);
  await page.mouse.up();
  assert.ok((await grid.evaluate((el) => el.scrollLeft)) > 1000);
  const rail = page.getByRole('scrollbar', { name: 'Scroll bars' });
  await rail.focus();
  await page.keyboard.press('Home');
  await button('Track 1, bar 1').waitFor();
  await button('Track 2, bar 2').dragTo(button('Track 7, bar 4'));
  assert.equal(await button('Track 6, bar 3').getAttribute('title'), 'Sync pulse');
  await page.keyboard.press('Control+z');
  assert.equal(await button('Track 1, bar 1').getAttribute('title'), 'Sync pulse');
  const phone = await dimensions(390, 844);
  const cdp = await page.context().newCDPSession(page);
  const nav = await button('Song track').boundingBox();
  assert.ok(nav.y > 700);
  const atGrid = await grid.boundingBox(),
    beforeWidth = await button('Track 2, bar 2').evaluate((b) => b.offsetWidth);
  const dispatch = (type, points) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], i) => ({ x, y, id: i + 1 })),
    });
  const y = atGrid.y + 60,
    x = atGrid.x + 100;
  await dispatch('touchStart', [
    [x - 20, y],
    [x + 20, y],
  ]);
  await dispatch('touchMove', [
    [x - 32, y],
    [x + 32, y],
  ]);
  await dispatch('touchEnd', []);
  assert.ok(
    await grid.evaluate(
      (el, old) => el.querySelector('.song-row button').offsetWidth > old,
      beforeWidth,
    ),
  );
  const cell = await button('Track 2, bar 2').boundingBox();
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: cell.x + 10, y: cell.y + 10 }],
  });
  await page.getByRole('dialog', { name: 'Channel 02 · Bar 002' }).waitFor();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(100);
  assert.ok(await page.getByRole('dialog').isVisible());
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 10, y: 18 }],
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await cdp.detach();
  assert.ok(desktop > phone * 2);
  assert.equal(await page.locator('.ps-pad').isVisible(), false);
  await button('Song track').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Video track');
  assert.ok(await button('Video track').evaluate((el) => el.matches(':focus-visible')));
  await button('Screen menu').click();
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Search Song track');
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
  await button('Riff library').click();
  const category = page.getByRole('button', { name: 'Next riff category' });
  await category.focus();
  await page.keyboard.press('Enter');
  assert.doesNotMatch(await page.locator('.ps-popup header').innerText(), /All riffs/);
  await page.keyboard.press('Escape');

  await button('Music jam').click();
  for (const [width, height] of [
    [1366, 820],
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    const pads = page.locator('.jam-pads').first();
    await pads.scrollIntoViewIfNeeded();
    const bounds = await pads.boundingBox();
    assert.ok(bounds.width >= 100 && Math.abs(bounds.width - bounds.height) < 1);
    const face = pads.locator('.jam-face').first();
    await face.scrollIntoViewIfNeeded();
    assert.ok(
      await face.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return (
          document
            .elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
            ?.closest('[data-pad]') === el.closest('[data-pad]')
        );
      }),
    );
  }
  await button('Load and save').click();
  const slot = await button('Select song slot 1').boundingBox();
  assert.ok(Math.abs(slot.width - slot.height) < 1);
}
