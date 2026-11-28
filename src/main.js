import { startStudio } from './studio/index.js';
import './ui/tracks.js';
import { $, key, takeControls } from './ui/controls.js';
import { Grid } from './ui/grid.js';
import { drawWave } from './ui/wave.js';
import { Transport } from './audio/transport.js';
import { openCapture } from './audio/capture.js';
import { analyzeTake } from './analysis/take.js';
import { resample } from './analysis/signal.js';
import { drumOnsets, drumFeatures } from './analysis/drums.js';
import { TRACKS, BAR_STEPS, MAX_BARS, barsIn, stepsIn, quantize } from './sequencer/pattern.js';
import { loadPattern, loadVoice, saveVoice } from './sequencer/store.js';
import { duplicateLastBar, replaceRange } from './sequencer/bars.js';
import {
  currentEntry,
  newEntry,
  deleteEntry,
  recoverEntry,
  loadLibrary,
  saveLibrary,
  voiceLibraryUnsaved,
  remember,
} from './sequencer/library.js';
import { showLibrary } from './ui/library.js';
import demoURL from './audio/example.wav';

const transport = new Transport(),
  voice = loadVoice(),
  workspaces = new Map(),
  library = loadLibrary(loadPattern());
let entry = currentEntry(library),
  pattern = entry.pattern,
  drafts = {},
  captureRange = null,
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
const compact = matchMedia('(max-width:540px)');
let firstStep = 0,
  marked = -1,
  frameRequest = null,
  waveRevision = -1,
  recordingStart = 0;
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

function message(text = '', error = false) {
  $('message').dataset.kind = error ? 'error' : 'info';
  $('message').setAttribute('role', error ? 'alert' : 'status');
  $('message').textContent = text;
}
function persist() {
  saveLibrary(library, (text) => message(text, true));
}
function commit(next, label = 'editing ' + track.toLowerCase()) {
  remember(entry, next, label);
  pattern = next;
  persist();
}
function barStart() {
  return firstStep - (firstStep % BAR_STEPS);
}
function fullRange() {
  return { first: 0, count: stepsIn(pattern) };
}
function resumeDraft() {
  pending = drafts[track] ?? null;
  if (pending) {
    if (pattern.bpm) pending.bpm = pattern.bpm;
    firstStep = pending.range.first;
  }
  mode = pending ? 'review' : 'idle';
}
function changePattern(change) {
  generation++;
  stop();
  drafts[track] = pending;
  workspaces.set(entry.id, { drafts, latest, firstStep });
  change();
  entry = currentEntry(library);
  pattern = entry.pattern;
  ({ drafts = {}, latest = {}, firstStep = 0 } = workspaces.get(entry.id) ?? {});
  resumeDraft();
  for (const t of TRACKS) grids[t].fit(pattern.tracks[t]);
  message();
  persist();
  render();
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
  delete drafts[track];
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
    true,
  );
}
function takeNotes() {
  const { first, count } = pending.range;
  let events = pending.events,
    offset = pending.offset;
  if (pending.range.stepAt) {
    const stepAt = pending.range.stepAt,
      tick = 15 / pending.bpm;
    events = events.map((e) => {
      const start = stepAt(e.time - offset) * tick,
        end = stepAt(e.time + e.duration - offset) * tick;
      return { ...e, time: start, duration: end - start };
    });
    offset = 0;
  }
  return quantize(events, track, pending.bpm, offset, count).map((n) => ({
    ...n,
    step: first + n.step,
  }));
}
function previewPattern() {
  if (!pending) return pattern;
  const { first, count } = pending.range;
  return {
    ...pattern,
    bpm: pending.bpm,
    tracks: {
      ...pattern.tracks,
      [track]: replaceRange(pattern.tracks[track], first, count, takeNotes()),
    },
  };
}
function updateGrid() {
  const total = stepsIn(pattern),
    columns = compact.matches ? 8 : BAR_STEPS;
  firstStep = Math.min(total - 1, Math.max(0, firstStep));
  firstStep -= firstStep % columns;
  const start = barStart(),
    bar = start / BAR_STEPS,
    busy = mode !== 'idle';
  const notes = previewPattern().tracks[track];
  grids[track].show(notes, firstStep, columns, busy, total);
  $('section').textContent = 'Bar ' + (bar + 1) + ' · ' + (firstStep === start ? '1–2' : '3–4');
  $('earlier').disabled = firstStep === 0;
  $('later').disabled = firstStep >= total - columns;
  const list = $('bar-list');
  if (list.children.length !== barsIn(pattern)) {
    list.replaceChildren(
      ...Array.from({ length: barsIn(pattern) }, (_, i) => {
        const button = document.createElement('button');
        button.textContent = 'Bar ' + (i + 1);
        button.onclick = () => {
          firstStep = i * BAR_STEPS;
          updateGrid();
        };
        return button;
      }),
    );
  }
  [...list.children].forEach((b, i) => b.setAttribute('aria-pressed', i === bar));
  const active = list.children[bar];
  if (
    active.offsetLeft < list.scrollLeft ||
    active.offsetLeft + active.offsetWidth > list.scrollLeft + list.clientWidth
  )
    list.scrollLeft = active.offsetLeft;
  $('bar-target').textContent = track + ' · Bar ' + (bar + 1);
  $('record-bar').disabled = busy;
  $('clear-bar').disabled =
    busy || !notes.some((n) => n.step < start + BAR_STEPS && n.step + n.length > start);
  $('add-bar').disabled = busy || barsIn(pattern) >= MAX_BARS;
  $('format').textContent = barsIn(pattern) + ' bars · 4/4';
  marked = -1;
}
function render() {
  takeControls(
    { mode, pending, pattern, track, training, playing, captureRange, latest: latest[track] },
    actions,
  );
  // The take belongs to its original track until accepted or discarded.
  for (const tab of document.querySelectorAll('track-tab')) {
    const t = tab.getAttribute('value');
    tab.toggleAttribute('disabled', !['idle', 'review'].includes(mode) && t !== track);
    tab.toggleAttribute('data-draft', t !== track && !!drafts[t]);
  }
  const busy = mode !== 'idle';
  updateGrid();
  showLibrary(library, entry, busy && mode !== 'review', restoreVersion, recover);
  $('undo').disabled = !entry.history.length || busy;
  $('play').disabled = (!pattern.bpm && !pending) || (busy && mode !== 'review');
  $('play').dataset.symbol = playing === 'loop' ? 'stop' : 'play';
  $('play').textContent = playing === 'loop' ? 'Stop' : 'Play loop';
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
        : 'Drag to draw or move a note. Drag its right edge to change its length.';
  $('manual').value = pattern.bpm ?? 120;
  for (const el of document.querySelectorAll('#settings button,#settings input'))
    el.disabled = busy;
  const counts = voice
    .map((group, i) => ['Kick', 'Snare', 'Hat'][i] + ' ' + group.length)
    .join(' · ');
  $('trained').textContent = voice.every((g) => g.length >= 3)
    ? 'Your profile is active. ' + counts
    : voice.some((g) => g.length)
      ? counts + '. Record all three sounds to activate your profile.'
      : 'Using the built-in drum model.';
  $('source-label').setAttribute('aria-live', 'off');
  const view = pending ?? latest[track];
  drawWave($('scope'), view);
  $('listen-head').hidden = playing !== 'raw';
  $('machine').toggleAttribute('data-recording', mode === 'recording');
  $('send-voice').disabled = busy || !TRACKS.some((t) => pattern.tracks[t].length);
  requestDisplay();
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
  const review = pending ? previewPattern() : null;
  transport.play(() => review ?? pattern);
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
  if (!takeNotes().length) {
    message('The take falls outside the grid. Move beat one or try another take.');
    return;
  }
  stop();
  firstStep = pending.range.first;
  const target = pending.range.onKeep;
  const captured = target ? takeNotes() : null;
  latest[track] = pending;
  delete drafts[track];
  pending = null;
  mode = 'idle';
  commit(next, 'keeping ' + track.toLowerCase() + ' take');
  grids[track].fit(next.tracks[track]);
  message();
  render();
  target?.(captured);
}
function makePending(raw, offset, range) {
  const analysis = analyzeTake(raw, track, voice, pattern.bpm ? null : range.count);
  if (!analysis.events.length)
    throw Error(
      track === 'Drums'
        ? 'No drum hits found. Check the mic and try a louder take.'
        : 'No steady notes found. Try singing a clear “da” per note.',
    );
  const bpm = pattern.bpm ?? analysis.tempo?.bpm ?? 120;
  pending = {
    ...analysis,
    range,
    bpm,
    offset: offset ?? analysis.tempo?.offset ?? analysis.events[0].time,
    guessed: !!analysis.tempo,
  };
  mode = 'review';
  firstStep = range.first;
  grids[track].fit(previewPattern().tracks[track]);
  render();
}
async function record(label = null, singleBar = false, punch = null) {
  if (mode !== 'idle') return;
  message();
  stop();
  captureRange = singleBar ? { first: barStart(), count: BAR_STEPS } : fullRange();
  if (punch) Object.assign(captureRange, { onKeep: punch.onKeep, stepAt: punch.stepAt });
  training = label;
  mode = 'opening';
  guideStart = null;
  render();
  const id = ++generation;
  try {
    const ctx = await transport.ready();
    if (id !== generation) return;
    const buffer = await punch?.prepareAudio?.();
    if (id !== generation) return;
    const handle = await openCapture(ctx, (reason) => {
      if (id === generation) fail(Error(reason));
    });
    if (id !== generation) {
      handle.cancel();
      return;
    }
    recorder = handle;
    recordingStart = ctx.currentTime;
    waveRevision = -1;
    mode = 'recording';
    render();
    let seconds = label !== null ? 18 : Math.max(22, captureRange.count * 0.5 + 2);
    if (pattern.bpm && label === null) {
      const beat = 60 / pattern.bpm;
      guideStart = ctx.currentTime + 2 * beat + 0.12;
      const guide = buffer ? { ...pattern, tracks: {} } : pattern;
      transport.play(() => guide, {
        buffer,
        ...captureRange,
        start: guideStart,
        exclude: track,
        once: true,
        countIn: true,
      });
      seconds =
        guideStart - ctx.currentTime + (buffer?.duration ?? (captureRange.count / 4) * beat) + 0.12;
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
      makePending(raw, offset, captureRange);
    }
  } catch (e) {
    if (id === generation) fail(e);
  }
}
async function demo() {
  if (mode !== 'idle') return;
  document.querySelector('track-tab[value="Drums"] button').click();
  track = 'Drums';
  if (drafts.Drums) {
    resumeDraft();
    render();
    return;
  }
  stop();
  mode = 'analyzing';
  message();
  render();
  const id = ++generation;
  try {
    const ctx = await transport.ready(),
      res = await fetch(demoURL);
    const buf = await ctx.decodeAudioData(await res.arrayBuffer());
    if (id !== generation) return;
    makePending({ rate: buf.sampleRate, samples: buf.getChannelData(0), startTime: 0 }, null, {
      first: 0,
      count: 2 * BAR_STEPS,
    });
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
function loadVersion(next) {
  generation++;
  stop();
  latest = {};
  for (const [t, d] of Object.entries(drafts)) {
    if (d && d.range.first + d.range.count > stepsIn(next)) delete drafts[t];
  }
  delete drafts[track];
  pending = null;
  mode = 'idle';
  entry.pattern = pattern = next;
  for (const t of TRACKS) grids[t].fit(pattern.tracks[t]);
  message();
  persist();
  render();
}
function restoreVersion(i) {
  const next = entry.history[i].pattern;
  remember(entry, next, 'restoring a version');
  $('history-dialog').close();
  loadVersion(next);
}
function recover(id) {
  $('history-dialog').close();
  changePattern(() => recoverEntry(library, id));
}
$('undo').onclick = () => {
  if (entry.history.length) loadVersion(entry.history.pop().pattern);
};
$('patterns').onchange = () =>
  changePattern(() => {
    library.current = Number($('patterns').value);
  });
$('new-pattern').onclick = () => changePattern(() => newEntry(library));
$('delete-pattern').onclick = () => {
  changePattern(() => deleteEntry(library));
  message('Pattern deleted. Recover it from History.');
};
$('open-history').onclick = () => {
  $('history-dialog').showModal();
  render();
};
compact.addEventListener('change', updateGrid);
$('earlier').onclick = () => {
  firstStep -= 8;
  updateGrid();
};
$('later').onclick = () => {
  firstStep += 8;
  updateGrid();
};
$('record-bar').onclick = () => record(null, true);
$('clear-bar').onclick = () => {
  const start = barStart();
  stop();
  commit(
    {
      ...pattern,
      tracks: { ...pattern.tracks, [track]: replaceRange(pattern.tracks[track], start, BAR_STEPS) },
    },
    'clearing ' + track.toLowerCase() + ' bar ' + (start / BAR_STEPS + 1),
  );
  delete latest[track];
  render();
};
$('add-bar').onclick = () => {
  stop();
  firstStep = stepsIn(pattern);
  commit(duplicateLastBar(pattern), 'adding a bar');
  render();
};
$('set-tempo').onclick = () => {
  const bpm = $('manual').valueAsNumber;
  if (!Number.isInteger(bpm) || bpm < 30 || bpm > 300) {
    message('Choose a tempo from 30 to 300 BPM.');
    return;
  }
  stop();
  commit({ ...pattern, bpm }, 'changing tempo');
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
  if (selected && selected !== track && ['idle', 'review'].includes(mode)) {
    generation++;
    if (playing === 'raw' || mode === 'review' || drafts[selected]) stop();
    drafts[track] = pending;
    track = selected;
    resumeDraft();
    message();
    render();
  }
});
for (const tab of document.querySelectorAll('track-tab button'))
  observer.observe(tab, { attributes: true, attributeFilter: ['aria-selected'] });
new ResizeObserver(() => drawWave($('scope'), pending ?? latest[track])).observe($('scope'));

function requestDisplay() {
  if (frameRequest !== null || document.hidden) return;
  if (playing || mode === 'recording') frameRequest = requestAnimationFrame(animate);
}
function animate() {
  frameRequest = null;
  const step = transport.position(),
    grid = grids[track],
    count = compact.matches ? 8 : 16;
  if (step >= 0 && step !== marked && !grid.gesture) {
    const start = step - (step % count);
    if (start !== firstStep) {
      firstStep = start;
      updateGrid();
    }
    grid.mark(step);
    marked = step;
  }
  if (mode === 'recording' && recorder) {
    const now = transport.ctx.currentTime;
    const elapsed = Math.max(0, Math.floor(now - recordingStart));
    let status =
      'Recording · ' + Math.floor(elapsed / 60) + ':' + String(elapsed % 60).padStart(2, '0');
    if (guideStart !== null) {
      if (now < guideStart)
        status = 'Count in · ' + Math.min(2, Math.ceil(((guideStart - now) * pattern.bpm) / 60));
      else if (step >= 0)
        status =
          'Bar ' + (1 + Math.floor(step / 16)) + ' · beat ' + (1 + Math.floor((step % 16) / 4));
    }
    const text = (training === null ? track : 'Voice setup') + ' / ' + status;
    if ($('source-label').textContent !== text) $('source-label').textContent = text;
    if (recorder.revision !== waveRevision) {
      waveRevision = recorder.revision;
      drawWave($('scope'), { peaks: recorder.preview(), duration: 1, offset: 0, bpm: 0 });
    }
  }
  if (playing === 'raw') {
    const take = pending ?? latest[track];
    if (take) {
      const progress = Math.max(
        0,
        Math.min(1, (transport.ctx.currentTime - transport.auditionStart) / take.duration),
      );
      $('listen-head').style.transform = 'translateX(' + progress * 100 + '%)';
    }
  }
  requestDisplay();
}
document.addEventListener('visibilitychange', requestDisplay);
window.addEventListener('pagehide', () => {
  cancelAnimationFrame(frameRequest);
  frameRequest = null;
  cancel();
});
window.addEventListener('pageshow', requestDisplay);
window.addEventListener('beforeunload', (e) => {
  if (voiceLibraryUnsaved()) {
    e.preventDefault();
    e.returnValue = '';
  }
});
render();

startStudio({
  punch({ name, bpm, bars, instrument, bar, prepareAudio, stepAt, onKeep }) {
    changePattern(() => {
      newEntry(library);
      const e = currentEntry(library);
      e.name = name;
      e.pattern = { ...e.pattern, bpm, bars };
    });
    document.querySelector('track-tab[value="' + instrument + '"] button').click();
    track = instrument;
    firstStep = bar * BAR_STEPS;
    record(null, true, { prepareAudio, stepAt, onKeep });
  },
  busy: () => !['idle', 'review'].includes(mode),
  stop: () => {
    stop();
    render();
  },
  current: () => ({ pattern, name: entry.name }),
  message,
});
