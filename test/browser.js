import { checkRiffWorkflow } from './riff-workflow-browser.js';
import { checkSongTake } from './song-take-browser.js';
import { checkEditing } from './editing-browser.js';
import { click, navigate, switchSong } from './console-nav.js';
import { checkSongLayout } from './song-layout-browser.js';
import { checkReload } from './reload-browser.js';
import { checkAudit } from './audit-browser.js';
import { checkConsole } from './console-browser.js';
import { checkStudio } from './studio-browser.js';
import { checkMasterMixer, checkStudioAudio } from './studio-audio-browser.js';
import { checkGridInteraction } from './grid-interaction.js';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { buildApp, root } from '../tools/build.js';
import { writeWav } from '../tools/wav.js';

await buildApp();
const html = await readFile(root + 'dist/index.html');
const server = createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(html);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + server.address().port;
const tmp = await mkdtemp(join(tmpdir(), 'pocket-audio-test-'));
async function session(wav, run, initialSong = 'Night Transit') {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL ?? 'chrome',
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + wav,
    ],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 840, height: 780 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    if (initialSong === 'Ion Drive') {
      await click(page, 'Load and save');
      await click(page, 'Demo disc');
      await click(page, 'Select song slot 2');
      await click(page, 'Load song slot');
    } else if (initialSong === 'Night Transit') {
      await switchSong(page, initialSong);
      await navigate(page, 'Voice');
    }
    const button = (name) => page.getByRole('button', { name, exact: true });
    await run(page, button);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
try {
  await session(root + 'src/audio/example.wav', async (page, button) => {
    await button('Check mic').click();
    await page.waitForFunction(() => document.querySelector('#input-level').value > 0);
    await button('Stop mic check').click();
    assert.ok(await page.locator('#input-level').isHidden());
    await button('Record drums').click();
    await button('Finish take').waitFor();
    await page.waitForTimeout(4300);
    await button('Finish take').click();
    await page.getByRole('heading', { name: 'Check the pulse' }).waitFor();
    assert.ok((await page.locator('#Drums [aria-pressed="true"]').count()) > 2);
    const bpm = await page.getByLabel('Take tempo in BPM').inputValue();
    await button('Re-quantize').click();
    await button('Shift earlier 10 ms').click();
    assert.match(await page.locator('#detection-summary').textContent(), /hits.*uncertain/);
    await button('Hear pulse').click();
    await button('Stop take').click();
    await button('Use ' + bpm + ' BPM').click();
    const pad = page.locator('#Drums .pad').first(),
      before = await pad.getAttribute('aria-pressed');
    await pad.click();
    assert.notEqual(await pad.getAttribute('aria-pressed'), before);
    await button('Undo').click();
    assert.equal(await pad.getAttribute('aria-pressed'), before);
    await button('Bar 2').click();
    await button('Play loop').click();
    await button('Stop').click();
    await page.reload();
    assert.equal(await page.locator('#rate').textContent(), bpm);
    await button('History').click();
    await button('Preview take').click();
    await button('Stop preview').click();
    await button('Use take').click();
    await page.locator('#settings summary').click();
    await button('Start guided setup').click();
    await button('Finish take').waitFor();
    await page.waitForTimeout(1750);
    await button('Finish take').click();
    await page.waitForFunction(() =>
      document.querySelector('#message').textContent.includes('examples learned'),
    );
    await button('Next: record snare ×3').waitFor();
    await page.setViewportSize({ width: 370, height: 720 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await button('New pattern').click();
    await button('Try example beat').click();
    await page.getByRole('heading', { name: 'Check the pulse' }).waitFor();
    assert.equal(await page.getByLabel('Take tempo in BPM').inputValue(), '108');
    for (const other of ['Lead', 'Bass']) {
      await page.getByRole('tab', { name: other }).click();
      await button('Record ' + other.toLowerCase()).waitFor();
    }
    await page.getByRole('tab', { name: 'Drums' }).click();
    await button('½ tempo').click();
    assert.equal(await page.getByLabel('Take tempo in BPM').inputValue(), '54');
    await button('2× tempo').click();
    await button('Beat 1 ←').click();
    await button('Discard take').click();
    assert.equal(await page.locator('#rate').textContent(), '—');
    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('Blocked', 'NotAllowedError');
      };
    });
    await button('Record drums').click();
    await page.waitForFunction(() =>
      document.querySelector('#message').textContent.includes('was denied'),
    );
    await page.getByRole('tab', { name: 'Lead' }).click();
    await button('Try example beat').click();
    await page.getByRole('heading', { name: 'Check the pulse' }).waitFor();
    assert.equal(
      await page.getByRole('tab', { name: 'Drums' }).getAttribute('aria-selected'),
      'true',
    );
    await checkGridInteraction(page, button);
  });

  const rate = 44100,
    samples = new Float32Array(rate * 6);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate,
      beat = Math.floor(t * 4);
    if (t % 0.25 < 0.18)
      samples[i] = 0.35 * Math.sin(2 * Math.PI * t * [220, 261.63, 329.63, 293.66][beat % 4]);
  }
  const wav = join(tmp, 'voice.wav');
  writeWav(wav, samples, rate);
  await session(wav, async (page, button) => {
    await page.locator('#settings summary').click();
    await button('Set tempo').click();
    for (const track of ['Lead', 'Bass']) {
      await page.getByRole('tab', { name: track }).click();
      await button('Record ' + track.toLowerCase()).click();
      await page
        .getByRole('heading', { name: 'Check your ' + track.toLowerCase() + ' take' })
        .waitFor({ timeout: 15000 });
      assert.ok(await page.locator('.pitch-trace').isVisible());
      await page.locator('#scale').selectOption('major');
      await page.getByLabel('Scale root').selectOption('0');
      await button('Keep take').click();
      assert.ok((await page.locator('#' + track + ' [aria-pressed="true"]').count()) > 2);
    }
    const saved = () =>
      page.evaluate(async () => {
        await navigator.locks.request('pocket-pattern.library.v1', () => {});
        const lib = JSON.parse(localStorage.getItem('pocket-pattern.library.v1'));
        return lib.entries.find((e) => e.id === lib.current).pattern;
      });
    const p = await saved();
    assert.ok(p.tracks.Lead.some((n) => n.pitch === 57));
    assert.ok(p.tracks.Bass.some((n) => n.pitch === 45));
    assert.equal(p.bpm, 120);
    await button('+ Add bar').click();
    const copied = await saved();
    assert.equal(copied.bars, 3);
    assert.ok(copied.tracks.Bass.some((n) => n.step >= 32));
    await button('Clear bar').click();
    const cleared = await saved();
    assert.deepEqual(cleared.tracks.Lead, copied.tracks.Lead);
    assert.deepEqual(cleared.tracks.Bass, p.tracks.Bass);
    await button('Undo').click();
    assert.deepEqual(await saved(), copied);
    await button('Re-record bar').click();
    await button('Keep take').waitFor({ timeout: 10000 });
    await button('Keep take').click();
    const revised = await saved();
    assert.deepEqual(revised.tracks.Lead, copied.tracks.Lead);
    assert.deepEqual(revised.tracks.Drums, copied.tracks.Drums);
    assert.deepEqual(
      revised.tracks.Bass.filter((n) => n.step < 32),
      p.tracks.Bass,
    );
    assert.ok(revised.tracks.Bass.some((n) => n.step >= 32));
    await button('New pattern').click();
    assert.equal((await saved()).bpm, null);
    await page.getByLabel('Switch pattern').selectOption('1');
    assert.deepEqual(await saved(), revised);
    await button('Delete pattern').click();
    await page.reload();
    await button('History').click();
    await button('Recover').click();
    assert.deepEqual(await saved(), revised);
    await button('History').click();
    await button('Restore').first().click();
    assert.deepEqual(await saved(), copied);
  });
  await session(root + 'src/audio/example.wav', checkSongTake, 'Sick Beat');
  await session(wav, checkRiffWorkflow, 'Sick Beat');
  await session(wav, checkSongLayout, 'Ion Drive');
  await session(wav, checkEditing, 'Ion Drive');
  await session(wav, checkConsole, 'Ion Drive');
  await session(wav, checkAudit, 'Ion Drive');
  await session(wav, checkReload, 'Sick Beat');
  await session(wav, (page) => checkStudio(page, tmp));
  await session(wav, async (page) => {
    await checkMasterMixer(page);
    await checkStudioAudio(page);
  });
  console.log(
    'Verified microphone transcription and punch-in, editing, history, song arrangement, automation, jam recording, sample capture, portable projects, stereo export and mobile views.',
  );
} finally {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await rm(tmp, { recursive: true, force: true });
}
