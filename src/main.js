import './ui/tracks.js';
import { $, key, takeControls } from './ui/controls.js';
import { Grid } from './ui/grid.js';
import { drawWave } from './ui/wave.js';
import { Transport } from './audio/transport.js';
import { openCapture } from './audio/capture.js';
import { analyzeTake } from './analysis/take.js';
import { resample } from './analysis/signal.js';
import { drumOnsets, drumFeatures } from './analysis/drums.js';
import { TRACKS, blankPattern, quantize } from './sequencer/pattern.js';
import { loadPattern, savePattern, loadVoice, saveVoice } from './sequencer/store.js';
import demoURL from './audio/example.wav';

const transport = new Transport(),
  voice = loadVoice(),
  history = [];
let pattern = loadPattern(),
  track = 'Drums',
  mode = 'idle',
  pending = null,
  training = null;
let latest = {},
  playing = null,
  recorder = null,
  timeout,
  generation = 0,
  guideStart = null;
let bar = 0,
  marked = -1,
  windowFocus = null;
const grids = Object.fromEntries(
  TRACKS.map((t) => [
    t,
    new Grid(t, (notes, added) => {
      if (mode !== 'idle') return;
      commit({ ...pattern, bpm: pattern.bpm ?? 120, tracks: { ...pattern.tracks, [t]: notes } });
      if (added && !playing)
        transport.previewNote(t, added, pattern.bpm).catch((e) => message(e.message));
      render();
    }),
  ]),
);
for (const t of TRACKS) grids[t].fit(pattern.tracks[t]);

function message(text = '') {
  $('message').textContent = text;
}
function commit(next) {
  history.push(pattern);
  if (history.length > 45) history.shift();
  pattern = next;
  if (!savePattern(pattern))
    message('Browser storage is unavailable. This pattern will last for this visit.');
}
function stop() {
  transport.stop();
  playing = null;
  marked = -1;
  grids[track].mark(-1);
}
function cancel() {
  generation++;
  clearTimeout(timeout);
  recorder?.cancel();
  recorder = null;
  stop();
  mode = 'idle';
  training = null;
  pending = null;
  guideStart = null;
  render();
}
function fail(error) {
  cancel();
  const denied = error?.name === 'NotAllowedError';
  message(
    denied
      ? 'Microphone access was denied. Allow it in the browser or try the example beat.'
      : (error?.message ?? String(error)),
  );
}
function previewPattern() {
  if (!pending) return pattern;
  const notes = quantize(pending.events, track, pending.bpm, pending.offset);
  return { ...pattern, bpm: pending.bpm, tracks: { ...pattern.tracks, [track]: notes } };
}
function updateGrid() {
  const notes = previewPattern().tracks[track];
  grids[track].show(notes, bar, mode !== 'idle');
  $('bar1').setAttribute('aria-pressed', bar === 0);
  $('bar2').setAttribute('aria-pressed', bar === 1);
  marked = -1;
}
function render() {
  takeControls(
    { mode, pending, pattern, track, training, playing, latest: latest[track] },
    actions,
  );
  // The take belongs to its original track until accepted or discarded.
  for (const tab of document.querySelectorAll('track-tab')) {
    tab.toggleAttribute('disabled', mode !== 'idle' && tab.getAttribute('value') !== track);
  }
  const busy = mode !== 'idle';
  updateGrid();
  $('undo').disabled = !history.length || busy;
  $('play').disabled = (!pattern.bpm && !pending) || (busy && mode !== 'review');
  $('play').textContent = playing === 'loop' ? '■ Stop' : '▶ Play loop';
  $('range').replaceChildren();
  if (track !== 'Drums') {
    for (const [label, delta] of [
      ['View −8ve', -12],
      ['View +8ve', 12],
    ]) {
      const b = key(
        label,
        () => {
          grids[track].low = Math.max(0, Math.min(115, grids[track].low + delta));
          updateGrid();
        },
        'oct',
      );
      $('range').append(b);
    }
  }
  $('edit-help').textContent =
    mode === 'review'
      ? 'Preview the grid with Play loop. Keep the take to edit its steps.'
      : track === 'Drums'
        ? 'Click a pad to toggle a hit. Drag a hit to move it.'
        : 'Click a note to toggle it. Drag to draw or move. Shift-drag a note to change its length.';
  $('manual').value = pattern.bpm ?? 120;
  for (const el of document.querySelectorAll('#settings button,#settings input'))
    el.disabled = busy;
  $('trained').textContent = voice.every((g) => g.length >= 3)
    ? 'Using your voice profile.'
    : 'Using the built-in drum model.';
  $('source-label').setAttribute('aria-live', 'off');
  const view = pending ?? latest[track];
  drawWave($('scope'), view);
}

async function playback() {
  if (playing === 'loop') {
    stop();
    render();
    return;
  }
  stop();
  const id = ++generation;
  await transport.ready();
  if (id !== generation) return;
  playing = 'loop';
  transport.play(previewPattern);
  render();
}
async function hear() {
  if (playing === 'raw') {
    stop();
    render();
    return;
  }
  const take = pending ?? latest[track];
  if (!take) return;
  stop();
  const id = ++generation;
  await transport.ready();
  if (id !== generation) return;
  playing = 'raw';
  transport.audition(take.raw, take.bpm, take.offset, !!pending, () => {
    playing = null;
    render();
  });
  render();
}
function accept() {
  const next = previewPattern();
  if (!next.tracks[track].length) {
    message('The take falls outside the grid. Move beat one or try another take.');
    return;
  }
  stop();
  latest[track] = pending;
  pending = null;
  mode = 'idle';
  bar = 0;
  commit(next);
  grids[track].fit(next.tracks[track]);
  message();
  render();
}
function makePending(raw, offset) {
  const analysis = analyzeTake(raw, track, voice);
  if (!analysis.events.length)
    throw Error(
      track === 'Drums'
        ? 'No drum hits found. Check the mic and try a louder take.'
        : 'No steady notes found. Try singing a clear “da” per note.',
    );
  const bpm = pattern.bpm ?? analysis.tempo?.bpm ?? 120;
  pending = {
    ...analysis,
    bpm,
    offset: offset ?? analysis.tempo?.offset ?? analysis.events[0].time,
    guessed: !!analysis.tempo,
  };
  mode = 'review';
  bar = 0;
  grids[track].fit(previewPattern().tracks[track]);
  render();
}
async function record(label = null) {
  if (mode !== 'idle') return;
  message();
  stop();
  training = label;
  mode = 'opening';
  guideStart = null;
  render();
  const id = ++generation;
  try {
    const ctx = await transport.ready();
    if (id !== generation) return;
    const handle = await openCapture(ctx, (reason) => {
      if (id === generation) fail(Error(reason));
    });
    if (id !== generation) {
      handle.cancel();
      return;
    }
    recorder = handle;
    mode = 'recording';
    render();
    let seconds = label !== null ? 18 : 22;
    if (pattern.bpm && label === null) {
      const beat = 60 / pattern.bpm;
      guideStart = ctx.currentTime + 2 * beat + 0.12;
      transport.play(() => pattern, {
        start: guideStart,
        exclude: track,
        once: true,
        countIn: true,
      });
      seconds = guideStart - ctx.currentTime + 8 * beat + 0.12;
    }
    timeout = setTimeout(() => finish(), seconds * 1000);
  } catch (e) {
    if (id === generation) fail(e);
  }
}
async function finish() {
  if (mode !== 'recording') return;
  const id = generation,
    handle = recorder;
  clearTimeout(timeout);
  mode = 'analyzing';
  stop();
  render();
  try {
    const raw = await handle.finish();
    if (id !== generation) return;
    recorder = null;
    if (training !== null) {
      const s = resample(raw.samples, raw.rate),
        hits = drumOnsets(s);
      if (hits.length < 3)
        throw Error('Heard fewer than three distinct hits. Leave a short gap between sounds.');
      voice[training] = hits.slice(0, 60).map((h) => drumFeatures(s, h.time));
      const saved = saveVoice(voice);
      const count = voice[training].length;
      training = null;
      mode = 'idle';
      render();
      message(count + ' examples learned.' + (saved ? '' : ' This visit only.'));
    } else {
      const offset = guideStart === null ? null : guideStart - raw.startTime;
      makePending(raw, offset);
    }
  } catch (e) {
    if (id === generation) fail(e);
  }
}
async function demo() {
  if (mode !== 'idle') return;
  document.querySelector('track-tab[value="Drums"] button').click();
  track = 'Drums';
  mode = 'analyzing';
  message();
  render();
  const id = ++generation;
  try {
    const ctx = await transport.ready(),
      res = await fetch(demoURL);
    const buf = await ctx.decodeAudioData(await res.arrayBuffer());
    if (id !== generation) return;
    makePending({ rate: buf.sampleRate, samples: buf.getChannelData(0), startTime: 0 }, null);
  } catch (e) {
    if (id === generation) fail(e);
  }
}
function adjustTempo(bpm) {
  if (!pending || !Number.isFinite(bpm) || bpm < 30 || bpm > 300) {
    render();
    return;
  }
  message();
  stop();
  pending.bpm = Math.round(bpm);
  render();
}
function nudge(dir) {
  stop();
  const step = 15 / pending.bpm;
  pending.offset = Math.max(
    -step * 16,
    Math.min(pending.duration - step, pending.offset + dir * step),
  );
  render();
}
const actions = {
  cancel,
  finish,
  accept,
  demo,
  bpm: adjustTempo,
  nudge,
  record: () => record(null),
  hear: () => hear().catch(fail),
};
$('play').onclick = () => playback().catch(fail);
$('undo').onclick = () => {
  if (!history.length) return;
  stop();
  pattern = history.pop();
  latest = {};
  savePattern(pattern);
  grids[track].fit(pattern.tracks[track]);
  message();
  render();
};
$('bar1').onclick = () => {
  bar = 0;
  updateGrid();
};
$('bar2').onclick = () => {
  bar = 1;
  updateGrid();
};
$('clear').onclick = () => {
  stop();
  commit(blankPattern());
  latest = {};
  bar = 0;
  message('New pattern. Undo restores the previous one.');
  render();
};
$('set-tempo').onclick = () => {
  const bpm = $('manual').valueAsNumber;
  if (!Number.isInteger(bpm) || bpm < 30 || bpm > 300) {
    message('Choose a tempo from 30 to 300 BPM.');
    return;
  }
  stop();
  commit({ ...pattern, bpm });
  message();
  render();
};
for (const [i, name] of ['Kick', 'Snare', 'Hat'].entries())
  $('training').append(key('Record ' + name.toLowerCase(), () => record(i)));
const observer = new MutationObserver(() => {
  const selected = document
    .querySelector('track-tab button[aria-selected="true"]')
    ?.closest('track-tab')
    ?.getAttribute('value');
  if (selected && selected !== track && mode === 'idle') {
    track = selected;
    message();
    render();
  }
});
for (const tab of document.querySelectorAll('track-tab button'))
  observer.observe(tab, { attributes: true, attributeFilter: ['aria-selected'] });
new ResizeObserver(() => drawWave($('scope'), pending ?? latest[track])).observe($('scope'));

function animate() {
  const step = transport.position();
  if (step >= 0 && step !== marked) {
    if (Math.floor(step / 16) !== bar) {
      bar = Math.floor(step / 16);
      updateGrid();
    }
    grids[track].mark(step);
    marked = step;
  }
  if (mode === 'recording' && recorder) {
    const peek = recorder.preview();
    if (peek) drawWave($('scope'), { peaks: peek, duration: 1, offset: 0, bpm: 0 });
  }
  windowFocus = requestAnimationFrame(animate);
}
window.addEventListener('pagehide', () => {
  cancelAnimationFrame(windowFocus);
  cancel();
});
window.addEventListener('pageshow', () => {
  cancelAnimationFrame(windowFocus);
  animate();
});
render();
animate();
