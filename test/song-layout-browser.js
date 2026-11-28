import { click as command } from './console-nav.js';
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
    await page.waitForFunction(() => document.querySelector('.song-row')?.children.length > 0);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    assert.equal(await page.locator('.ps-frame').evaluate((el) => el.clientWidth), width);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const keys = page.getByRole('group', { name: 'Riff tools' });
    const toolbar = await page.getByRole('toolbar', { name: 'Song controls' }).boundingBox();
    const first = await keys.getByRole('button', { name: 'New riff' }).boundingBox();
    assert.ok(first.x - toolbar.x < 14 && first.y - toolbar.y < 20);
    for (const name of [
      'New riff',
      'Riff library',
      'Pointer',
      'Pencil',
      'Repeat',
      'Variation',
      'Undo song edit',
      'Redo song edit',
    ]) {
      const key = keys.getByRole('button', { name, exact: true });
      assert.equal(await key.innerText(), '');
      assert.ok(await key.locator('img').evaluate((img) => img.naturalWidth === 20));
    }
    assert.equal(await page.getByRole('button', { name: 'Music jam', exact: true }).count(), 0);
    return count();
  };

  const desktop = await dimensions(1366, 820);
  const editCell = page.locator('.song-row button[aria-current]');
  const original = await editCell.getAttribute('aria-label');
  const hoverCell = button('Track 3, bar 3');
  await hoverCell.hover();
  const frame = (el) => getComputedStyle(el, '::before').content;
  assert.notEqual(await hoverCell.evaluate(frame), 'none');
  assert.match(await hoverCell.evaluate((el) => getComputedStyle(el).cursor), /6 3, default/);
  assert.equal(await editCell.getAttribute('aria-label'), original);
  assert.equal(
    await editCell.evaluate((el) => getComputedStyle(el, '::before').visibility),
    'hidden',
  );
  await page.keyboard.press('ArrowRight');
  assert.equal(await hoverCell.evaluate(frame), 'none');
  assert.equal(
    await editCell.evaluate((el) => getComputedStyle(el, '::before').visibility),
    'visible',
  );
  await page.keyboard.press('ArrowLeft');
  await button('Pencil').click();
  await hoverCell.hover();
  assert.match(await hoverCell.evaluate((el) => getComputedStyle(el).cursor), /3 21, crosshair/);
  assert.equal(await editCell.getAttribute('aria-label'), original);
  await button('Pointer').click();
  await button('Options').focus();
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => document.querySelector('.song-play').getAttribute('aria-pressed') === 'true',
  );
  const playhead = page.locator('.song-playhead');
  await playhead.waitFor({ state: 'visible' });
  const start = await playhead.evaluate((el) => el.getBoundingClientRect().x);
  await page.waitForFunction(
    (x) => document.querySelector('.song-playhead').getBoundingClientRect().x > x,
    start,
  );
  assert.equal(await page.locator('.song-timeline.world').count(), 0);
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
  const nav = await button('Options').boundingBox();
  assert.ok(nav.y < 120 && nav.x + nav.width <= 391);
  const newRiff = await button('New riff').boundingBox(),
    riffLibrary = await button('Riff library').boundingBox();
  assert.ok(newRiff.width >= 44 && newRiff.x + newRiff.width <= riffLibrary.x);
  assert.ok(await button('New riff').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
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
  assert.ok(desktop >= phone);
  assert.equal(await page.locator('.ps-pad').isVisible(), false);
  await button('Options').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Search Options');
  await page.keyboard.press('Escape');
  assert.ok(await button('Options').evaluate((el) => el === document.activeElement));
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
  assert.ok((await page.locator('.song-row button').count()) < 900);
  await button('Key, bar 999').click({ button: 'right' });
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 820, height: 720 });
  await command(page, 'World view');
  assert.ok(await button('Track 24, bar 999').getAttribute('aria-current'));
  await command(page, 'World view');
  await command(page, 'Screen menu');
  await button('Go to song start').click();
  assert.equal(
    await page.locator('.song-row [aria-current]').getAttribute('aria-label'),
    'Track 24, bar 1',
  );
  await command(page, 'Video track');
  await button('Cue 1, bar 1').waitFor();
  await command(page, 'Song track');
  await grid.waitFor();
  await button('Riff library').click();
  await button('All loops').click();
  await page.getByLabel('Filter by instrument').selectOption('Bass');
  assert.ok((await page.locator('.ps-list button').count()) > 1);
  await page.keyboard.press('Escape');
  await command(page, 'Music jam');
  for (const [width, height] of [
    [1366, 820],
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    const pad = page.locator('.loop-pad').first(),
      box = await pad.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44 && box.x + box.width <= width);
  }
  await command(page, 'Load and save');
  const slot = await button('Select song slot 1').boundingBox();
  assert.ok(Math.abs(slot.width - slot.height) < 1);
}
