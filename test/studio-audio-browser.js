import { navigate } from './console-nav.js';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export async function checkMasterMixer(page) {
  await navigate(page, 'Mixer');
  const panel = page.locator('.conductor-panel');
  await panel.getByText('Master automation', { exact: true }).click();
  await panel.getByLabel('Ramp to BPM', { exact: true }).fill('155');
  await panel.getByLabel('Tempo through bar', { exact: true }).fill('4');
  await panel.getByRole('button', { name: 'Set tempo', exact: true }).click();
  await panel.getByLabel('At bar', { exact: true }).fill('2');
  await panel.getByLabel('At bar', { exact: true }).press('Tab');
  await panel.getByLabel('Key mode', { exact: true }).selectOption('minor');
  await panel.getByRole('button', { name: 'Set key', exact: true }).click();
  await panel.getByLabel('Master parameter', { exact: true }).selectOption('reverb');
  assert.deepEqual(
    await panel.getByLabel('Room', { exact: true }).locator('option').allTextContents(),
    ['Room', 'Studio A', 'Studio B', 'Studio C', 'Hall', 'Space', 'Echo', 'Delay', 'Pipe'],
  );
  await panel.getByLabel('Room', { exact: true }).selectOption('hall');
  await panel.getByLabel('Through bar', { exact: true }).fill('4');
  await panel.getByLabel('Start level (%)', { exact: true }).fill('25');
  await panel.getByLabel('End level (%)', { exact: true }).fill('75');
  await panel.getByLabel('Start delay (ms)', { exact: true }).fill('30');
  await panel.getByLabel('End delay (ms)', { exact: true }).fill('280');
  await panel.getByLabel('Start feedback (%)', { exact: true }).fill('15');
  await panel.getByLabel('End feedback (%)', { exact: true }).fill('90');
  await panel.getByRole('button', { name: 'Set range', exact: true }).click();
  await panel
    .getByText('Bars 1–4 · reverb · 25% to 75% · hall · 30 to 280 ms · feedback 15% to 90%')
    .waitFor();
  const [point, keyAtBarTwo] = await page.evaluate(async () => {
    const key = 'pocket-studio.library.v1';
    await navigator.locks.request(key, () => {});
    const library = JSON.parse(localStorage.getItem(key));
    return library.songs.find((song) => song.id === library.current).master;
  });
  assert.deepEqual(keyAtBarTwo, { bar: 1, transpose: 0, mode: 'minor' });
  assert.deepEqual(point.tempoRamp, { endBar: 4, bpm: 155 });
  assert.deepEqual(point.reverb, {
    endBar: 4,
    from: 0.25,
    to: 0.75,
    room: 'hall',
    delay: { from: 30, to: 280 },
    feedback: { from: 0.15, to: 0.9 },
  });
}

export async function checkStudioAudio(page) {
  const { outputFiles } = await build({
    stdin: {
      contents:
        "export * from './studio-audio/index.js'; export {playJam} from './studio-audio/jam-player.js'; export {jamClock} from './studio/jam-clock.js';",
      resolveDir: fileURLToPath(new URL('../src/', import.meta.url)),
    },
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'pocketTestAudio',
  });
  await page.addScriptTag({ content: outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const { playSong, renderBar, renderWav } = pocketTestAudio;
    const frequency = 44100;
    const key = (fields = {}) => ({
      instrument: 'Keys',
      step: 0,
      length: 16,
      pitch: 60,
      velocity: 0.7,
      ...fields,
    });
    const score = (events, { bpm = 240, bars = 1, master = [] } = {}) => ({
      bpm,
      bars,
      master,
      lanes: [{ id: 'carrier', mix: {}, events }],
    });
    function reverb(room, delay, feedback) {
      return [{ bar: 0, reverb: { endBar: 1, from: 1, to: 1, room, delay, feedback } }];
    }
    async function window(wav, start, end) {
      const from = Math.floor(start * frequency);
      const to = Math.floor(end * frequency);
      return new DataView(await wav.slice(44 + from * 4, 44 + to * 4).arrayBuffer());
    }
    async function rms(wav, start, end, channel = 0) {
      const view = await window(wav, start, end);
      let sum = 0;
      for (let i = 0; i < view.byteLength / 4; i++) {
        const sample = view.getInt16(i * 4 + channel * 2, true) / 32768;
        sum += sample * sample;
      }
      return Math.sqrt(sum / (view.byteLength / 4));
    }
    const short = key({ length: 1 });
    const room = await renderWav(score([short], { master: reverb('room') }));
    const hall = await renderWav(score([short], { master: reverb('hall') }));
    const delay = { from: 250, to: 440 };
    const delayedScore = score([short], { master: reverb('hall', delay, { from: 0.2, to: 0.9 }) });
    const delayed = await renderWav(delayedScore);
    const withoutFeedback = await renderWav(score([short], { master: reverb('hall', delay) }));
    const fade = await renderWav(
      score([key()], {
        master: [{ bar: 0, volume: { endBar: 1, from: 1, to: 0 } }],
      }),
    );
    const region = await renderWav(
      score([key({ regionGain: { start: 0, end: 16, from: 0, to: 1 } })]),
    );
    const twoRamps = await renderWav(
      score([
        key({
          gainRamps: [
            [0, 1],
            [1, 0],
          ],
        }),
      ]),
    );
    const plain = await renderWav(score([key()]));
    const am = await renderWav(score([key(), key({ modulator: true, pitch: 24, velocity: 1 })]));
    const onlyAm = await renderWav(score([key({ modulator: true, pitch: 24 })]));
    const tremolo = await renderWav(score([key({ am: { rate: 4, depth: 1 } })]));
    const subdivisions = await renderWav(
      score([short, key({ step: 8, length: 1, subdivision: 'reverb' })]),
    );

    const seamScore = score([key({ step: 11 * 16, length: 4 * 16, effect: 'echo' })], {
      bpm: 120,
      bars: 15,
      master: [{ bar: 12, tempoRamp: { endBar: 15, bpm: 140 } }],
    });
    const [seam, oneBar] = await Promise.all([renderWav(seamScore), renderBar(seamScore, 12)]);
    const afterSeam = await window(seam, 24, 24.02);
    const straddle = await window(seam, 24 - 1 / frequency, 24 + 2 / frequency);
    let cropDifference = 0;
    const channel = oneBar.getChannelData(0);
    for (let i = 0; i < afterSeam.byteLength / 4; i++)
      cropDifference = Math.max(
        cropDifference,
        Math.abs(channel[i] - afterSeam.getInt16(i * 4, true) / 32768),
      );

    const late = score(
      [
        key({
          instrument: 'Sample',
          sampleId: 'tone',
          step: 250 * 16 - 2,
          length: 2,
          effect: 'reverb',
          loop: true,
          loopStart: 0.04,
          pan: -1,
          adsr: { attack: 0.003, decay: 0.03, sustain: 0.7, release: 0.25 },
        }),
      ],
      { bpm: 120, bars: 250 },
    );
    let sampleLoads = 0;
    const long = await renderWav(late, {
      loadSample(ctx) {
        sampleLoads++;
        const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.08), ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++)
          data[i] = Math.sin((i * 2 * Math.PI * 200) / ctx.sampleRate) * 0.5;
        return buffer;
      },
    });
    const header = new DataView(await long.slice(0, 44).arrayBuffer());

    const ctx = new AudioContext();
    const meter = ctx.createAnalyser();
    const createCompressor = ctx.createDynamicsCompressor.bind(ctx);
    ctx.createDynamicsCompressor = () => {
      const compressor = createCompressor();
      compressor.connect(meter);
      return compressor;
    };
    let liveTail = 0;
    const player = await playSong(ctx, delayedScore);
    const pcm = new Float32Array(meter.fftSize);
    const start = ctx.currentTime;
    while (ctx.currentTime - start < 0.8) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (ctx.currentTime - start < 0.45) continue;
      meter.getFloatTimeDomainData(pcm);
      for (const sample of pcm) liveTail = Math.max(liveTail, Math.abs(sample));
    }
    player.stop();
    // Two independently prepared pads must schedule their first source on the same audio sample.
    const jamStarts = [];
    const makeSource = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => {
      const source = makeSource(),
        start = source.start.bind(source);
      source.start = (at, ...args) => {
        jamStarts.push(at);
        return start(at, ...args);
      };
      return source;
    };
    const base = ctx.currentTime + 0.2;
    const grid = {
      beatAt: (t) => (t - base) * 2,
      timeAt: (b) => base + b / 2,
      next: () => Math.ceil((ctx.currentTime - base + 0.008) * 2),
    };
    const options = {
      grid,
      loop: true,
      cancelled: () => false,
      loadSample: async () => ctx.createBuffer(1, 4096, ctx.sampleRate),
    };
    const jamScore = score([key({ instrument: 'Sample', sampleId: 'kick', length: 1 })], {
      bpm: 120,
    });
    const a = await pocketTestAudio.playJam(ctx, jamScore, options);
    await new Promise((r) => setTimeout(r, 30));
    const b = await pocketTestAudio.playJam(ctx, jamScore, options);
    await new Promise((r) => setTimeout(r, 240));
    a.stop();
    b.stop();
    await ctx.close();

    return {
      jamStarts,
      base,
      roomLate: await rms(room, 0.72, 0.92),
      hallLate: await rms(hall, 0.72, 0.92),
      hallEarly: await rms(hall, 0.15, 0.25),
      delayedEarly: await rms(delayed, 0.15, 0.25),
      feedback: await rms(delayed, 1.1, 1.4),
      noFeedback: await rms(withoutFeedback, 1.1, 1.4),
      fadeEarly: await rms(fade, 0.15, 0.22),
      fadeLate: await rms(fade, 0.7, 0.77),
      regionEarly: await rms(region, 0.15, 0.22),
      regionLate: await rms(region, 0.7, 0.77),
      twoRampsStart: await rms(twoRamps, 0.05, 0.09),
      twoRampsMiddle: await rms(twoRamps, 0.45, 0.55),
      plain: await rms(plain, 0.2, 0.6),
      am: await rms(am, 0.2, 0.6),
      onlyAm: await rms(onlyAm, 0.2, 0.6),
      tremoloPeak: await rms(tremolo, 0.06, 0.08),
      tremoloTrough: await rms(tremolo, 0.18, 0.2),
      drySubdivision: await rms(subdivisions, 0.015, 0.045),
      offSubdivision: await rms(subdivisions, 0.25, 0.35),
      wetSubdivision: await rms(subdivisions, 0.7, 0.8),
      cropDifference,
      liveTail,
      seamDelta: Math.abs(straddle.getInt16(4, true) - straddle.getInt16(0, true)) / 32768,
      barLength: oneBar.length,
      longFrames: header.getUint32(40, true) / 4,
      longSilence: await rms(long, 399, 399.05),
      lateSampleLeft: await rms(long, 499.85, 499.9),
      lateSampleRight: await rms(long, 499.85, 499.9, 1),
      lateTail: await rms(long, 500.05, 500.2),
      sampleLoads,
    };
  });
  const report = JSON.stringify(result);
  assert.ok(result.hallLate > 0.0005 && result.roomLate < 0.0001, report);
  assert.ok(result.hallEarly > 0.004 && result.delayedEarly < 0.0001, report);
  assert.ok(result.feedback > 1.1 * result.noFeedback && result.liveTail > 0.004, report);
  assert.ok(
    result.fadeEarly > 2 * result.fadeLate && result.regionLate > 2 * result.regionEarly,
    report,
  );
  assert.ok(result.twoRampsMiddle > 2 * result.twoRampsStart, report);
  assert.ok(result.am < 0.8 * result.plain && result.am > 0.01 && result.onlyAm === 0, report);
  assert.ok(result.tremoloPeak > 5 * result.tremoloTrough, report);
  assert.ok(
    result.drySubdivision > 0.02 && result.offSubdivision === 0 && result.wetSubdivision > 0.003,
    report,
  );
  assert.ok(
    result.barLength < 2 * 44100 && result.cropDifference < 0.0001 && result.seamDelta < 0.04,
    report,
  );
  assert.ok(result.longFrames > 500 * 44100 && result.longSilence === 0, report);
  assert.ok(
    result.lateSampleLeft > 0.05 && result.lateSampleLeft > result.lateSampleRight * 2,
    report,
  );
  assert.equal(result.jamStarts.length, 2);
  for (const onset of result.jamStarts) assert.ok(Math.abs(onset - result.base) < 1 / 44100);
  assert.ok(result.lateTail > 0.01 && result.sampleLoads === 1, report);
}
