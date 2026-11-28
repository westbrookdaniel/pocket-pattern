import { click as command } from './console-nav.js';
import assert from 'node:assert/strict';
export async function checkAudit(page) {
  const button = (name, p = page) => p.getByRole('button', { name, exact: true });
  const click = (name, p) => command(p ?? page, name);
  const doc = async (p = page) =>
    p.evaluate(async () => {
      await navigator.locks.request('pocket-studio.library.v1', () => {});
      return JSON.parse(localStorage.getItem('pocket-studio.library.v1'));
    });
  const song = async (p = page) => {
    const d = await doc(p);
    return d.songs.find((s) => s.id === d.current);
  };
  const second = await page.context().newPage();
  await second.goto(page.url());
  await click('Set tempo');
  await page.getByLabel('Tempo', { exact: true }).fill('137');
  await click('Accept');
  await click('Options', second);
  await click('Rename song', second);
  await second.getByRole('textbox').fill('Across tabs');
  await click('Accept', second);
  assert.equal((await song(second)).bpm, 137);
  await click('Set author', second);
  await second.getByRole('textbox', { name: 'Author' }).fill('Session musician');
  await click('Accept', second);
  assert.equal((await song(second)).author, 'Session musician');
  await second.close();
  await page.reload();
  const before = await song();
  await page.keyboard.press('l');
  await page.keyboard.press('Delete');
  assert.deepEqual((await song()).lanes, before.lanes);
  await page.keyboard.press('Escape');
  await click('Music jam');
  await click('Jam menu');
  await click('Record jam');
  await page.locator('.loop-pad[data-bank="0"][data-pad="0"]').click();
  await page.waitForTimeout(750);
  await click('Jam menu');
  await click('Set 2 assignments');
  await click('Button 1');
  await click('Sub circuit');
  await click('Jam menu');
  await click('Keep performance');
  assert.ok((await song()).lanes.some((l) => l.name === 'Jam 1' && l.clips.length));
  await click('Video track');
  await click('Cue 3, bar 7');
  await click('Video parameters');
  assert.equal(await page.locator('.chase-controls h3').textContent(), 'Scene 3 · Bar 7');
  await click('New chase');
  await click('Add object');
  await page.getByLabel('Keyframe step').fill('9');
  await page.getByLabel('Horizontal', { exact: true }).fill('0.5');
  await click('Set keyframe');
  await page.getByLabel('Trigger', { exact: true }).selectOption('Channel');
  await click('Apply chase settings');
  const first = (await song()).chases[0];
  assert.equal(first.objects[1].frames[1].x, 0.5);
  await click('Scene 3 bar 9');
  await click('Place chase');
  await click('Clone this chase');
  const video = await song();
  assert.notEqual(video.visuals.find((v) => v.bar === 8 && v.layer === 2).chase, first.id);
  await click('Song track');
  await click('Load and save');
  await click('Select song slot 5');
  await click('Save to selected slot');
  assert.equal((await song()).memorySlot, 4);
  await click('Song track');
  await click('Screen menu');
  await click('Create new riff');
  await page.getByRole('spinbutton', { name: 'Bars', exact: true }).fill('2');
  await click('Accept');
  await page.keyboard.down('x');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.up('x');
  assert.equal((await song()).riffs.at(-1).notes[0].length, 3);
  await click('Screen menu');
  await click('Real-time recording');
  await page.waitForTimeout(240);
  await page.keyboard.down('x');
  await page.waitForTimeout(300);
  await page.keyboard.up('x');
  await page.keyboard.press('Space');
  assert.ok((await song()).riffs.at(-1).notes.length >= 2);
  await click('Song track');
  await click('Set tempo');
  await page.evaluate(() => {
    window.testButtons = Array.from({ length: 17 }, () => ({ pressed: false }));
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [{ buttons: window.testButtons }],
    });
  });
  async function pad(index) {
    await page.evaluate((i) => (window.testButtons[i].pressed = true), index);
    await page.waitForTimeout(180);
    await page.evaluate((i) => (window.testButtons[i].pressed = false), index);
    await page.waitForTimeout(150);
  }
  await pad(15);
  await pad(0);
  assert.equal((await song()).bpm, 138);
  await page.keyboard.press('l');
  const lanes = (await song()).lanes;
  await pad(2);
  assert.deepEqual((await song()).lanes, lanes);
  await pad(3);
  await click('CD player');
  await page
    .getByLabel('Source audio file')
    .setInputFiles(new URL('../src/audio/example.wav', import.meta.url).pathname);
  await page.waitForFunction(() => document.querySelector('.source-player audio').readyState >= 1);
  const count = await page.locator('[data-sample=list] option').count();
  await click('Sample source');
  await page.waitForTimeout(320);
  await click('Stop source');
  await page.waitForFunction(
    (count) => document.querySelector('[data-sample=list]').options.length === count + 1,
    count,
  );
  await click('Song track');
  await click('Track 2, bar 2');
  const previous = await song(),
    target = previous.lanes[0].clips[0],
    original = previous.riffs.find((r) => r.id === target.riff);
  await click('Screen menu');
  await click('Re-record this occurrence');
  await click('Bass');
  await button('Keep take').waitFor({ timeout: 15000 });
  await click('Keep take');
  const punched = await song();
  assert.notEqual(punched.lanes[0].clips[0].riff, original.id);
  assert.deepEqual(
    punched.riffs.find((r) => r.id === original.id),
    original,
  );
  await click('Song track');
  await page.keyboard.press('Control+z');
  assert.deepEqual((await song()).lanes, previous.lanes);
  assert.deepEqual((await song()).riffs, previous.riffs);
  await page.keyboard.press('Control+Shift+z');
  assert.deepEqual((await song()).lanes, punched.lanes);
  await click('Load and save');
  await click('Screen menu');
  const downloading = page.waitForEvent('download');
  await click('Save song file');
  const savedFile = await (await downloading).path();
  await page.reload();
  await click('Load and save');
  await click('Screen menu');
  await click('New song');
  assert.notEqual((await song()).id, punched.id);
  await page.locator('#open-file').setInputFiles(savedFile);
  await page.waitForFunction((n) => document.querySelector('#song-name').value === n, punched.name);
  await page.waitForFunction(
    (id) => JSON.parse(localStorage.getItem('pocket-studio.library.v1')).current === id,
    punched.id,
  );
  assert.deepEqual((await song()).riffs, punched.riffs);
  assert.equal(await page.locator('.console-header,#song-view').count(), 0);
  await click('Song track');
  await click('Options');
  await click('Voice recorder');
  await page.evaluate(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (options) => {
      const stream = await original(options);
      window.auditMic = stream.getAudioTracks()[0];
      return stream;
    };
  });
  await page.getByRole('tab', { name: 'Bass' }).click();
  await click('Record bass');
  await page.waitForFunction(() => window.auditMic?.onended != null);
  await page.evaluate(() => window.auditMic.dispatchEvent(new Event('ended')));
  await page.waitForFunction(() =>
    document.getElementById('message').textContent.includes('disconnected'),
  );
  assert.equal(await page.evaluate(() => window.auditMic.readyState), 'ended');
  await click('Record bass');
  await page.waitForFunction(
    () => window.auditMic?.readyState === 'live' && window.auditMic.onended,
  );
  await page.evaluate(() => window.auditMic.dispatchEvent(new Event('ended')));
  await click('Song track');
  const full = structuredClone(before);
  full.id = 'audit-capacity';
  full.name = 'Full arrangement';
  full.bars = 1;
  full.bpm = 300;
  full.master = [];
  full.visuals = [];
  full.riffs = [
    {
      id: 'pulse',
      name: 'Pulse',
      bars: 1,
      color: 0,
      notes: [{ step: 0, length: 4, instrument: 'Bass', pitch: 48, velocity: 0.8 }],
    },
  ];
  full.lanes = Array.from({ length: 24 }, (_, i) => ({
    ...full.lanes[0],
    id: 'ch-' + i,
    automation: [],
    clips: [],
  }));
  full.lanes[0].clips = [{ id: 'first', riff: 'pulse', bar: 0, gain: 1, transpose: 0 }];
  const openFixture = async (fixture) => {
    await page.locator('#open-file').setInputFiles({
      name: 'fixture.pocket',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({ format: 'pocket-studio/1', song: fixture, samples: [] }),
      ),
    });
    await page.waitForFunction(
      (name) => document.getElementById('song-name').value === name,
      fixture.name,
    );
  };
  await openFixture(full);
  await click('Music jam');
  await click('Jam menu');
  await click('Record jam');
  await page.locator('.loop-pad[data-bank="0"][data-pad="0"]').click();
  await page.waitForTimeout(750);
  await click('Jam menu');
  await click('Keep performance');
  await click('Jam menu');
  await click('Keep as new song');
  assert.ok((await song()).lanes.some((l) => l.name === 'Jam 1'));
  assert.equal((await doc()).songs.find((s) => s.id === full.id).lanes.length, 24);

  const secondSong = { ...full, id: 'audit-queue', name: 'Queue end' };
  await openFixture(secondSong);
  await click('Load and save');
  await click('Screen menu');
  await click('Jukebox');
  for (const name of [full.name, secondSong.name]) {
    await click('Add song');
    await click(name);
  }
  await click('Play queue');
  await page.waitForFunction(
    () => document.getElementById('song-name').value === 'Full arrangement',
  );
  await page.waitForFunction(() => document.getElementById('song-name').value === 'Queue end');
  await page.waitForFunction(() =>
    document.getElementById('song-play').textContent.includes('Play song'),
  );

  await click('Screen menu');
  await click('Master channels');
  await page.keyboard.press('Enter');
  await page.getByLabel('Start %').fill('100');
  await page.getByLabel('End %').fill('10');
  await click('Accept');
  assert.equal((await song()).master[0].volume.to, 0.1);
}
