import assert from 'node:assert/strict';

export async function checkGridInteraction(page, button) {
  // Begin on a free-tempo example take. Changing the BPM field blurs it
  // during pointerdown on Use, before the browser has dispatched click.
  const half = button('½ tempo');
  await half.focus();
  await page.keyboard.press('Enter');
  assert.ok(await half.evaluate((b) => b === document.activeElement));
  await page.getByLabel('Take tempo in BPM').fill('103');
  await page.getByRole('button', { name: /Use .* BPM/ }).click();
  assert.equal(await page.locator('#title').textContent(), 'Tempo locked');
  assert.equal(await page.locator('#rate').textContent(), '103');

  await page.setViewportSize({ width: 375, height: 750 });
  const first = page.locator('#Drums .pad').first();
  assert.ok((await first.boundingBox()).width >= 34);
  for (let half = 1; half <= 3; half++) {
    await button('Next two beats').click();
    assert.equal(await first.getAttribute('data-step'), String(half * 8));
  }
  assert.ok(await button('Next two beats').isDisabled());
  await page.setViewportSize({ width: 850, height: 780 });
  await button('Bar 1').click();
  await page.getByRole('tab', { name: 'Lead' }).click();
  const cell = (s) => page.locator('#Lead [data-pitch="60"][data-step="' + s + '"]');
  const point = async (s, fraction = 0.5) => {
    await cell(s).scrollIntoViewIfNeeded();
    const rect = await cell(s).boundingBox();
    return [rect.x + rect.width * fraction, rect.y + rect.height / 2];
  };
  const drag = async (from, to, fraction = 0.5) => {
    await page.mouse.move(...(await point(from, fraction)));
    await page.mouse.down();
    await page.mouse.move(...(await point(to)), { steps: 7 });
  };
  await drag(6, 2);
  assert.equal(await page.locator('#Lead .landing').count(), 5);
  await page.mouse.up();
  assert.equal(await page.locator('#Lead [aria-pressed="true"]').count(), 5);
  await drag(6, 8, 0.86);
  await page.mouse.up();
  assert.equal(await page.locator('#Lead [aria-pressed="true"]').count(), 7);
  await drag(2, 4);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await page.locator('#Lead .landing').count(), 0);
  assert.equal(await cell(2).getAttribute('aria-pressed'), 'true');
  await page.setViewportSize({ width: 320, height: 720 });
  await page.evaluate(() => {
    // The session boundary accepts the complete drum grid at the maximum tempo.
    const Drums = Array.from({ length: 32 }, (_, step) =>
      [36, 38, 42].map((pitch) => ({ step, length: 1, pitch, velocity: 1 })),
    ).flat();
    localStorage.removeItem('pocket-pattern.library.v1');
    localStorage.setItem(
      'pocket-pattern.session.v1',
      JSON.stringify({ bpm: 300, tracks: { Drums, Lead: [], Bass: [] } }),
    );
  });
  await page.reload();
  assert.equal(await page.locator('#Drums [aria-pressed="true"]').count(), 24);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}
