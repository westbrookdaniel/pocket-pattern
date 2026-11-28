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
  await cmd('c');
  await at(8, 1).click();
  assert.deepEqual((await data()).lanes, before.lanes);
  await cmd('v');
  let song = await data();
  const copy = song.lanes[7].clips.find((c) => c.bar === 0);
  assert.notEqual(copy.riff, original.riff);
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
  assert.equal(song.riffs.find((r) => r.id === drawn.riff).bars, 3);
  await button('Pointer').click();
  await at(8, 1).click();
  await cmd('d');
  assert.ok((await data()).lanes[7].clips.some((c) => c.bar === 3));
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
  await cmd('z');
  await cmd('z');
  await button('Song track').click();
  await page.reload();
  assert.ok((await data()).lanes[7].clips.some((c) => c.bar === 0));
}
