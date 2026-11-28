import { click as command } from './console-nav.js';
import assert from 'node:assert/strict';

export async function checkEditing(page) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const at = (track, bar) => button('Track ' + track + ', bar ' + bar);
  const cmd = (key) => page.keyboard.press('Control+' + key);
  const data = () =>
    page.evaluate(async () => {
      await navigator.locks.request('pocket-studio.library.v1', () => {});
      const memory = JSON.parse(localStorage.getItem('pocket-studio.library.v1'));
      return memory.songs.find((s) => s.id === memory.current);
    });
  await page.setViewportSize({ width: 1366, height: 900 });
  await at(1, 1).click();
  const before = await data(),
    original = before.lanes[0].clips[0];
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Backspace');
  assert.ok(!(await data()).lanes[0].clips.some((c) => c.id === original.id));
  assert.ok((await data()).lanes[0].clips.length < before.lanes[0].clips.length - 1);
  await cmd('z');
  assert.deepEqual((await data()).lanes, before.lanes);
  await cmd('k');
  await page.keyboard.type('chnl mx');
  await page.keyboard.press('Enter');
  await page.locator('#mixer-view').waitFor({ state: 'visible' });
  const param = page.locator('#mixer-view .automation select').first();
  await param.click();
  await page.keyboard.type('pan');
  await page.keyboard.press('Enter');
  assert.equal(await param.inputValue(), 'pan');
  await command(page, 'Song track');
  await button('Return to start').hover();
  await page.getByRole('tooltip').waitFor();
  assert.match(await page.getByRole('tooltip').innerText(), /bar one/);
  await button('Riff library').click();
  await page.keyboard.type('xxzzxx');
  await page.getByText('No matching commands').waitFor();
  await page.keyboard.press('Backspace');
  assert.equal(await page.locator('.command-search').inputValue(), 'xxzzx');
  await page.keyboard.press('Escape');
  await at(1, 1).click();
  await cmd('c');
  await at(8, 1).click();
  assert.deepEqual((await data()).lanes, before.lanes);
  await cmd('v');
  let song = await data();
  const copy = song.lanes[7].clips.find((c) => c.bar === 0);
  assert.equal(copy.riff, original.riff);
  assert.deepEqual(
    song.riffs.find((r) => r.id === copy.riff).notes,
    before.riffs.find((r) => r.id === original.riff).notes,
  );
  await cmd('z');
  assert.deepEqual((await data()).lanes, before.lanes);
  await button('Pencil').click();
  await at(8, 1).dragTo(at(8, 3));
  song = await data();
  const drawn = song.lanes[7].clips.find((c) => c.bar === 0);
  assert.equal(drawn.riff, original.riff);
  assert.ok(song.lanes[7].clips.some((c) => c.bar === 2 && c.riff === drawn.riff));
  await button('Pointer').click();
  await at(8, 3).click();
  await cmd('d');
  assert.ok((await data()).lanes[7].clips.some((c) => c.bar === 4));
  await at(8, 3).click({ modifiers: ['Shift'] });
  await at(8, 1).click({ modifiers: ['Shift'] });
  await cmd('x');
  assert.equal((await data()).lanes[7].clips.length, before.lanes[7]?.clips.length ?? 0);
  await cmd('z');
  await at(1, 1).click();
  await button('Start or stop playback').click();
  await page.waitForFunction(() => document.querySelector('.song-play').ariaPressed === 'true');
  await at(8, 2).click();
  await page.waitForTimeout(300);
  assert.equal(await at(8, 2).getAttribute('aria-current'), 'true');
  await cmd('c');
  await cmd('v');
  assert.equal(await button('Start or stop playback').getAttribute('aria-pressed'), 'true');
  await cmd('d');
  assert.equal(await button('Start or stop playback').getAttribute('aria-pressed'), 'true');
  await button('Return to start').click();
  await page.waitForFunction(
    () => document.querySelector('.song-lcd b').dataset.lettering === '001',
  );
  await button('Start or stop playback').click();
  await button('Cycle playback').click();
  assert.equal(await button('Cycle playback').getAttribute('aria-pressed'), 'true');
  await at(1, 1).dblclick();
  await page.getByRole('button', { name: 'Pencil', exact: true }).click();
  const empty = page.locator('.work-roll [data-index="-1"][data-step="3"]').first();
  const pitch = +(await empty.getAttribute('data-pitch'));
  const note = (step) => button('Note ' + pitch + ' step ' + step);
  await empty.dragTo(note(6));
  song = await data();
  assert.ok(
    song.riffs
      .find((r) => r.id === original.riff)
      .notes.some((n) => n.pitch === pitch && n.step === 3 && n.length === 3),
  );
  await button('Pointer').click();
  const tail = await note(6).boundingBox(),
    end = await note(8).boundingBox();
  await page.mouse.move(tail.x + tail.width - 2, tail.y + tail.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 4 });
  await page.mouse.up();
  assert.ok(
    (await data()).riffs
      .find((r) => r.id === original.riff)
      .notes.some((n) => n.pitch === pitch && n.step === 3 && n.length === 5),
  );
  await cmd('c');
  await note(10).click();
  await cmd('v');
  assert.ok(
    (await data()).riffs
      .find((r) => r.id === original.riff)
      .notes.some((n) => n.pitch === pitch && n.step === 9 && n.length === 5),
  );
  await note(4).click();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
  await cmd('x');
  assert.ok(
    !(await data()).riffs
      .find((r) => r.id === original.riff)
      .notes.some((n) => n.pitch === pitch && [3, 9].includes(n.step)),
  );
  // Paste both notes into the following bar with their spacing and lengths intact.
  await note(17).click();
  await cmd('v');
  const pasted = (await data()).riffs.find((r) => r.id === original.riff).notes;
  assert.ok(
    [16, 22].every((step) =>
      pasted.some((n) => n.pitch === pitch && n.step === step && n.length === 5),
    ),
  );
  await cmd('z');
  await cmd('z');
  await note(4).click();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Backspace');
  const cleared = (await data()).riffs.find((r) => r.id === original.riff).notes;
  assert.ok(!cleared.some((n) => n.pitch === pitch && [3, 9].includes(n.step)));
  await cmd('z');
  await cmd('z');
  await cmd('z');
  await command(page, 'Song track');
  await page.reload();
  assert.ok((await data()).lanes[7].clips.some((c) => c.bar === 0));
}
