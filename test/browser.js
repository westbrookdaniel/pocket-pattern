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
async function session(wav, run) {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL ?? 'chrome',
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + wav,
    ],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 840, height: 780 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    const button = (name) => page.getByRole('button', { name, exact: true });
    await run(page, button);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
try {
  await session(root + 'src/audio/example.wav', async (page, button) => {
    await button('● Record drums').click();
    await button('■ Finish take').waitFor();
    await page.waitForTimeout(4300);
    await button('■ Finish take').click();
    await page.getByRole('heading', { name: 'Check the pulse' }).waitFor();
    assert.ok((await page.locator('#Drums [aria-pressed="true"]').count()) > 2);
    const bpm = await page.getByLabel('Take tempo in BPM').inputValue();
    await button('▶ Hear pulse').click();
    await button('■ Stop take').click();
    await button('Use ' + bpm + ' BPM').click();
    const pad = page.locator('#Drums .pad').first(),
      before = await pad.getAttribute('aria-pressed');
    await pad.click();
    assert.notEqual(await pad.getAttribute('aria-pressed'), before);
    await button('Undo').click();
    assert.equal(await pad.getAttribute('aria-pressed'), before);
    await button('Bar 2').click();
    await button('▶ Play loop').click();
    await button('■ Stop').click();
    await page.reload();
    assert.equal(await page.locator('#rate').textContent(), bpm);
    await page.locator('summary').click();
    await button('Record kick').click();
    await button('■ Finish take').waitFor();
    await page.waitForTimeout(1750);
    await button('■ Finish take').click();
    await page.waitForFunction(() =>
      document.querySelector('#message').textContent.includes('examples learned'),
    );
    await page.setViewportSize({ width: 370, height: 720 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await button('New pattern').click();
    await button('Try example beat').click();
    await page.getByRole('heading', { name: 'Check the pulse' }).waitFor();
    assert.equal(await page.getByLabel('Take tempo in BPM').inputValue(), '108');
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
    await button('● Record drums').click();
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
    await page.locator('summary').click();
    await button('Set tempo').click();
    for (const track of ['Lead', 'Bass']) {
      await page.getByRole('tab', { name: track }).click();
      await button('● Record ' + track.toLowerCase()).click();
      await page
        .getByRole('heading', { name: 'Check your ' + track.toLowerCase() + ' take' })
        .waitFor({ timeout: 15000 });
      await button('Keep take').click();
      assert.ok((await page.locator('#' + track + ' [aria-pressed="true"]').count()) > 2);
    }
    const p = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('pocket-pattern.session.v1')),
    );
    assert.ok(p.tracks.Lead.some((n) => n.pitch === 57));
    assert.ok(p.tracks.Bass.some((n) => n.pitch === 45));
    assert.equal(p.bpm, 120);
  });
  console.log(
    'Verified fake microphone drums, pulse review, playback, edits, undo, calibration, refresh, sung overdubs and narrow layout.',
  );
} finally {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await rm(tmp, { recursive: true, force: true });
}
