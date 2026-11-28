import { recordingLatency, snapPitch, alignOffset, thumbnail } from './analysis/take-review.js';
import { inputMonitor } from './ui/input-monitor.js';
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
const stopMonitoring = inputMonitor(
  $('check-mic'),
  $('input-level'),
  () => transport.ready(),
  message,
);
['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'].forEach((n, i) =>
  $('tonic').add(new Option(n, i)),
);
for (const id of ['tonic', 'scale'])
  $(id).onchange = () => {
    if (!pending) return;
    stop();
    pending.root = +$('tonic').value;
    pending.scale = $('scale').value;
    grids[track].fit(previewPattern().tracks[track]);
    render();
  };
let guidedStep = null;
let cancelPunch;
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
  stopMonitoring();
  guidedStep = null;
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
function cancel(reason) {
  generation++;
  clearTimeout(timeout);
  recorder?.cancel();
  recorder = null;
  stop();
  mode = 'idle';
  training = null;
  guidedStep = null;
  pending = null;
  delete drafts[track];
  guideStart = null;
  if (cancelPunch) {
    const restore = cancelPunch;
    cancelPunch = null;
    restore(reason);
  }
  render();
}
function fail(error) {
  const text =
    error?.name === 'NotAllowedError'
      ? 'Microphone access was denied. Allow it in the browser or try the example beat.'
      : (error?.message ?? String(error));
  cancel(text);
  message(text, true);
}
function takeNotes() {
  const { first, count } = pending.range;
  let events =
      track === 'Drums' || !pending.scale
        ? pending.events
        : pending.events.map((e) => ({
            ...e,
            pitch: snapPitch(e.pitch, pending.root, pending.scale),
          })),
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
  if (pending?.events.some((e) => e.uncertain)) {
    const range = pending.range;
    for (const e of pending.events.filter((e) => e.uncertain)) {
      const time = e.time - pending.offset;
      const step =
        range.first + Math.round(range.stepAt ? range.stepAt(time) : (time * pending.bpm) / 15);
      const pitch = snapPitch(e.pitch, pending.root, pending.scale) - (track === 'Bass' ? 12 : 0);
      grids[track].host
        .querySelector('[data-step="' + step + '"][data-pitch="' + pitch + '"][aria-pressed=true]')
        ?.classList.add('uncertain-hit');
    }
  }
  if (pending?.contour?.length) grids[track].trace(pending, firstStep);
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
  showLibrary(
    library,
    entry,
    busy && mode !== 'review',
    restoreVersion,
    recover,
    auditionSaved,
    restoreSaved,
    playing,
    mode === 'idle',
  );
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
  $('check-mic').hidden = mode !== 'idle';
  $('countdown').hidden =
    mode !== 'recording' || guideStart === null || transport.ctx.currentTime >= guideStart;
  $('take-analysis').hidden = mode !== 'review';
  if (pending) {
    const doubtful = pending.events.filter((e) => e.uncertain).length;
    const count = pending.events.length;
    $('detection-summary').textContent =
      count +
      (track === 'Drums' ? ' hits' : ' notes') +
      ' · ' +
      doubtful +
      ' uncertain' +
      (doubtful ? ' (amber)' : '') +
      (pending.latency
        ? ' · estimated device latency ' + Math.round(pending.latency * 1000) + ' ms'
        : '');
    $('pitch-choice').hidden = track === 'Drums';
    $('scale').value = pending.scale;
    $('tonic').value = pending.root;
    $('tonic').disabled = !pending.scale;
  }
  for (const [i, b] of Array.from($('training').querySelectorAll('[data-class]')).entries()) {
    b.ariaLabel = b.textContent;
    b.dataset.ready = String(voice[i].length >= 3);
    b.ariaDescription = voice[i].length + ' examples saved';
  }
  $('guide-voice').textContent =
    guidedStep !== null
      ? 'Next: record ' + ['kick', 'snare', 'hat'][guidedStep] + ' ×3'
      : 'Start guided setup';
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
  cancelPunch = null;
  stop();
  firstStep = pending.range.first;
  const target = pending.range.onKeep;
  const captured = target ? takeNotes() : null;
  const take = {
    time: Date.now(),
    track,
    bpm: pending.bpm,
    first: pending.range.first,
    count: pending.range.count,
    notes: takeNotes(),
    peaks: thumbnail(pending.peaks),
  };
  entry.takes = [...(entry.takes ?? []), take].slice(-16);
  latest[track] = pending;
  delete drafts[track];
  pending = null;
  mode = 'idle';
  commit(next, 'keeping ' + track.toLowerCase() + ' take');
  grids[track].fit(next.tracks[track]);
  message();
  render();
  target?.(captured, next.bpm);
}
function makePending(raw, offset, range, latency = 0) {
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
    latency,
    root: 0,
    scale: '',
  };
  mode = 'review';
  firstStep = range.first;
  grids[track].fit(previewPattern().tracks[track]);
  render();
}
async function record(label = null, singleBar = false, punch = null) {
  if (mode !== 'idle') return;
  stopMonitoring();
  message();
  stop();
  captureRange = singleBar ? { first: barStart(), count: BAR_STEPS } : fullRange();
  if (punch)
    Object.assign(captureRange, {
      onKeep: punch.onKeep,
      stepAt: punch.stepAt,
      count: (punch.count ?? 1) * BAR_STEPS,
    });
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
      guideStart = ctx.currentTime + 4 * beat + 0.12;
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
        guideStart -
        ctx.currentTime +
        (buffer?.duration ?? (captureRange.count / 4) * beat) +
        recordingLatency(ctx, handle.settings) +
        0.12;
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
      if (guidedStep === training) guidedStep = training < 2 ? training + 1 : null;
      training = null;
      mode = 'idle';
      render();
      message(count + ' examples learned.' + (saved ? '' : ' This visit only.'));
    } else {
      const offset = guideStart === null ? null : guideStart - raw.startTime;
      const latency = offset === null ? 0 : recordingLatency(transport.ctx, handle.settings);
      makePending(raw, offset === null ? null : offset + latency, captureRange, latency);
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
  earlier: () => {
    stop();
    pending.offset += 0.01;
    render();
  },
  align: () => {
    stop();
    pending.offset = alignOffset(pending.events, pending.offset, pending.bpm, pending.range.stepAt);
    render();
  },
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
async function auditionSaved(take) {
  const same = playing === take;
  stop();
  const id = ++generation;
  if (same) {
    render();
    return;
  }
  try {
    await transport.ready();
    if (id !== generation || !$('history-dialog').open) return;
    playing = take;
    transport.play(() => ({ bpm: take.bpm, tracks: { [take.track]: take.notes } }), {
      first: take.first,
      count: take.count,
      once: true,
      onEnd: () => {
        playing = null;
        render();
      },
    });
    render();
  } catch (e) {
    message(e.message, true);
  }
}
function restoreSaved(take) {
  if (mode !== 'idle' || take.first + take.count > stepsIn(pattern)) return;
  stop();
  generation++;
  commit(
    {
      ...pattern,
      bpm: pattern.bpm ?? take.bpm,
      tracks: {
        ...pattern.tracks,
        [take.track]: replaceRange(pattern.tracks[take.track], take.first, take.count, take.notes),
      },
    },
    'restoring ' + take.track + ' take',
  );
  delete latest[take.track];
  delete drafts[take.track];
  $('history-dialog').close();
  document.querySelector('track-tab[value="' + take.track + '"] button').click();
  firstStep = take.first;
  grids[take.track].fit(pattern.tracks[take.track]);
  render();
}
$('history-dialog').addEventListener('close', () => {
  if (playing && typeof playing === 'object') {
    stop();
    render();
  }
});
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
const guide = key('Start guided setup', () => {
  guidedStep ??= 0;
  record(guidedStep);
});
guide.id = 'guide-voice';
$('training').append(guide);
for (const [i, name] of ['Kick', 'Snare', 'Hat'].entries()) {
  const b = key('Record ' + name.toLowerCase(), () => record(i));
  b.dataset.class = i;
  $('training').append(b);
}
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
for (const name of ['Lead', 'Bass']) {
  const grid = grids[name];
  new ResizeObserver(() => {
    if (track === name && pending?.contour?.length) grid.trace(pending, firstStep);
  }).observe(grid.host);
}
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
      $('countdown').hidden = now >= guideStart;
      if (now < guideStart) {
        const count = Math.min(4, Math.ceil(((guideStart - now) * pattern.bpm) / 60));
        $('countdown').textContent = count;
        status = 'Count in · ' + count;
      } else if (step >= 0)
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

let reviewedTake,
  pastAdjustments = [],
  futureAdjustments = [];
function updateReview(action, arg) {
  if (!pending || mode !== 'review') return;
  if (reviewedTake !== pending) {
    reviewedTake = pending;
    pastAdjustments = [];
    futureAdjustments = [];
  }
  const before = { bpm: pending.bpm, offset: pending.offset };
  if (action === 'undo' || action === 'redo') {
    const from = action === 'undo' ? pastAdjustments : futureAdjustments;
    if (!from.length) return;
    (action === 'undo' ? futureAdjustments : pastAdjustments).push(before);
    stop();
    Object.assign(pending, from.pop());
    render();
  } else {
    actions[action](arg);
    if (before.bpm !== pending.bpm || before.offset !== pending.offset) {
      pastAdjustments.push(before);
      futureAdjustments = [];
    }
  }
}
startStudio({
  punch({ name, bpm, bars, instrument, bar, count, prepareAudio, stepAt, onKeep, onDiscard }) {
    reviewedTake = null;
    pastAdjustments = [];
    futureAdjustments = [];
    const previous = library.current;
    const previousTrack = track;
    changePattern(() => {
      newEntry(library);
      const e = currentEntry(library);
      e.name = name;
      e.pattern = { ...e.pattern, bpm, bars };
    });
    document.querySelector('track-tab[value="' + instrument + '"] button').click();
    track = instrument;
    if (onDiscard) {
      const draftId = entry.id;
      cancelPunch = (reason) => {
        onDiscard(reason);
        track = previousTrack;
        changePattern(() => {
          library.entries = library.entries.filter((e) => e.id !== draftId);
          library.current = previous;
        });
        workspaces.delete(draftId);
        document.querySelector('track-tab[value="' + previousTrack + '"] button').click();
      };
    }
    firstStep = bar * BAR_STEPS;
    record(null, true, { count, prepareAudio, stepAt, onKeep });
  },
  snapshot() {
    const now = transport.ctx?.currentTime ?? 0;
    return {
      mode,
      bpm: pending?.bpm ?? pattern.bpm,
      guessing: !pattern.bpm,
      canUndo: mode === 'review' && reviewedTake === pending && pastAdjustments.length > 0,
      canRedo: mode === 'review' && reviewedTake === pending && futureAdjustments.length > 0,
      raw: playing === 'raw',
      countdown:
        mode === 'recording' && guideStart !== null && now < guideStart
          ? Math.min(4, Math.ceil(((guideStart - now) * pattern.bpm) / 60))
          : 0,
      progress:
        mode === 'review'
          ? 1
          : mode === 'recording'
            ? Math.min(
                1,
                Math.max(
                  0,
                  ((now - (guideStart ?? recordingStart)) * (pattern.bpm ?? 120)) /
                    (15 * captureRange.count),
                ),
              )
            : 0,
      error: $('message').textContent,
    };
  },
  takeActions: {
    ...actions,
    ...Object.fromEntries(
      ['bpm', 'nudge', 'earlier', 'undo', 'redo'].map((k) => [k, (arg) => updateReview(k, arg)]),
    ),
    hear: () => hear().catch(fail),
  },
  busy: () => !['idle', 'review'].includes(mode),
  stop: () => {
    stop();
    render();
  },
  current: () => ({ pattern, name: entry.name }),
  message,
});
