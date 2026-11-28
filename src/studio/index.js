import { consolePlayer } from '../console/index.js';
import { songTake } from './song-takes.js';
import { preparePunch } from './punch.js';
import { sourcePlayer } from './source-player.js';
import { mountExchange } from './exchange.js';
import { defaultJamMix } from './jam-settings.js';
import { writePerformance } from './performance.js';
import { projectFile, readProject, referencedSampleIds } from './project-file.js';
import { conductor } from '../sequencer/conductor.js';
import shell from './shell.html' with { type: 'text' };

import { session } from './session.js';
import {
  MAX_SONG_BARS,
  spanFree,
  riffSong,
  compileSong,
  emptySong,
  makeLane,
  captureRiff,
} from './project.js';
import { catalogRiff, importPicked } from './riff-catalog.js';
import { button } from './controls.js';
import { riffEditor, blankRiff } from './riff.js';
import { mixer } from './mixer.js';
import { visuals } from './visuals.js';
import { jam } from './jam.js';
import { mountSamples, listSamples, loadSample } from '../samples/index.js';
import { playSong, renderWav, renderBar } from '../studio-audio/index.js';

const $ = (id) => document.getElementById(id);
const views = ['Song', 'Riff', 'Samples', 'Mixer', 'Video', 'Jam', 'Voice'];
function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function editorStorage() {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
export function startStudio(voice) {
  document.body.insertAdjacentHTML('afterbegin', shell);
  let consoleView, previewId;
  const alert = (text) => {
    $('studio-status').textContent = text;
    if (text) consoleView?.notify(text);
  };
  const state = session(editorStorage(), alert);
  let page = 'Song',
    selection = {},
    player = null,
    generation = 0,
    starting = false,
    ctx,
    sampleList = [],
    samplePanel,
    drawVideo = null,
    raf,
    loop = false,
    cycle = null,
    preview = null,
    pendingPreview = 0;
  let exporting = false,
    inlineTake = null;
  function recordInSong(lane, first, count, instrument) {
    if (inlineTake || !fileActionAllowed()) return;
    const plan = songTake(state.song, lane, first, count, instrument);
    stop();
    const capture = { lane, first, count };
    inlineTake = capture;
    voice.punch({
      name: instrument + ' · Bar ' + (first + 1),
      bpm: plan.free ? null : plan.bpm,
      bars: plan.bars,
      count,
      bar: plan.bar,
      instrument: ['Drums', 'Bass'].includes(instrument) ? instrument : 'Lead',
      stepAt: plan.free ? undefined : plan.stepAt,
      prepareAudio: plan.free
        ? undefined
        : async () => renderBar(await score(plan.backing), first, { loadSample, count }),
      onDiscard(reason) {
        inlineTake = null;
        if (typeof reason === 'string') fail(reason);
      },
      onKeep(notes, bpm) {
        const advance = capture.advance;
        inlineTake = null;
        let placement;
        if (
          change('record song take', (song) => {
            placement = plan.apply(song, notes, bpm);
          })
        ) {
          selection.riffId = placement.riff;
          cycle = { first, end: first + count };
          loop = true;
          $('song-loop').ariaPressed = 'true';
          selection.bar = first;
          if (advance) {
            let next = first + count;
            while (next + count <= MAX_SONG_BARS && !spanFree(state.song, lane, next, count))
              next++;
            if (next + count > MAX_SONG_BARS)
              return alert('Take kept. No free bars left on this channel.');
            consoleView.moveRecording(lane, next);
            return recordInSong(lane, next, count, instrument);
          }
          start();
        }
      },
    });
  }
  const videoState = { layer: 0 };
  const view = { low: 60, instrument: 'Lead', riffBar: 0, note: null, redraw: render, warn: alert };
  function reset() {
    cycle = null;
    const s = state.song,
      c = s.lanes[0].clips[0];
    selection = {
      bar: 0,
      laneId: s.lanes[0].id,
      clipId: c?.id ?? null,
      riffId: c?.riff ?? s.riffs[0]?.id ?? null,
    };
    selectRiff(selection.riffId, false);
  }
  function selectRiff(id, draw = true) {
    const riff = state.song.riffs.find((r) => r.id === id);
    selection.riffId = riff?.id ?? null;
    view.riffId = selection.riffId;
    view.riffBar = 0;
    view.channel = 0;
    view.note = riff?.notes.length ? 0 : null;
    const n = riff?.notes[0];
    view.instrument = n?.instrument ?? 'Lead';
    view.sampleId = n?.sampleId;
    view.low = Math.max(0, Math.min(115, Math.floor((n?.pitch ?? 60) / 12) * 12));
    if (draw) render();
  }
  async function audio() {
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') await ctx.resume();
    return ctx;
  }
  async function refreshSamples() {
    sampleList = await listSamples();
    if (page === 'Riff') render();
    consoleView?.sync();
  }
  function fail(e) {
    alert(e?.message ?? String(e));
  }
  function stop() {
    generation++;
    starting = false;
    player?.stop();
    player = null;
    pendingPreview++;
    previewId = null;
    preview?.stop();
    preview = null;
    cancelAnimationFrame(raf);
    $('song-play').textContent = '▶ Play song';
    position(selection.bar);
  }
  let timedSong, clockMap;
  function position(pos) {
    const levels = player?.levels() ?? [0, 0];
    for (let i = 0; i < 2; i++)
      $('output-meter').children[i].style.setProperty(
        '--level',
        Math.max(0, Math.min(100, ((48 + 20 * Math.log10(levels[i] || 0.0001)) / 48) * 100)) + '%',
      );
    const bar = Math.max(0, Math.floor(pos)),
      beat = Math.floor((pos % 1) * 4);
    const positionText = String(bar + 1).padStart(3, '0') + '.' + (beat + 1);
    if ($('song-pos').textContent !== positionText) $('song-pos').textContent = positionText;
    if (timedSong !== state.song) {
      timedSong = state.song;
      clockMap = conductor(timedSong);
    }
    const secs = Math.floor(clockMap.secondsAt(pos));
    const timeText =
      String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
    if ($('song-time').textContent !== timeText) $('song-time').textContent = timeText;
    if (page === 'Video') drawVideo?.(pos);
  }
  function tick() {
    if (!player) return;
    position(player.position());
    raf = requestAnimationFrame(tick);
  }
  async function score(song = state.song) {
    const compiled = compileSong(song);
    if (!compiled.lanes.some((l) => l.events.some((n) => n.instrument === 'Sample')))
      return compiled;
    const assets = new Map((await listSamples()).map((a) => [a.id, a]));
    for (const l of compiled.lanes)
      for (const n of l.events)
        if (!n.modulator && n.instrument === 'Sample') {
          const a = assets.get(n.sampleId);
          if (!a)
            throw Error(
              'Missing sample in ' + state.song.name + '. Import the project with its audio.',
            );
          n.loop = a.loop;
          n.loopStart = a.loopStart;
          n.adsr = a.adsr;
        }
    return compiled;
  }
  let queue = [],
    refreshVersion = 0;
  async function start(sequence = false) {
    if (!sequence) queue = [];
    if (page === 'Voice' && voice.busy())
      return alert('Finish or cancel the microphone take first.');
    stop();
    voice.stop();
    const id = generation;
    starting = true;
    try {
      const context = await audio(),
        sourceSong = state.song,
        music = await score(sourceSong);
      if (id !== generation) return;
      const p = await playSong(context, music, {
        loadSample,
        metering: true,
        startAt: page === 'Jam' ? () => jamPage.nextBeatTime(context) : undefined,
        startBar:
          !sequence && loop && cycle ? Math.min(cycle.first, state.song.bars - 1) : selection.bar,
        endBar: !sequence && loop ? cycle?.end : undefined,
        resumePosition:
          !sequence &&
          loop &&
          cycle &&
          selection.bar >= cycle.first &&
          selection.bar < cycle.end &&
          page !== 'Jam'
            ? () => selection.bar
            : undefined,
        loop: sequence ? false : loop,
        onEnd: () => {
          if (id !== generation) return;
          player = null;
          cancelAnimationFrame(raf);
          $('song-play').textContent = '▶ Play song';
          position(selection.bar);
          if (sequence && queue.length) playNext();
        },
      });
      if (id !== generation) {
        p.stop();
        return;
      }
      player = p;
      if (state.song !== sourceSong) applyLiveMix();
      $('song-play').textContent = '■ Stop song';
      tick();
    } catch (e) {
      if (id === generation) fail(e);
    } finally {
      if (id === generation) starting = false;
    }
  }
  function playNext() {
    while (queue.length) {
      const id = queue.shift();
      if (!state.songs.some((song) => song.id === id)) continue;
      changeActive(() => state.activate(id));
      selection.bar = 0;
      start(true);
      return;
    }
    stop();
  }
  async function refreshPlayback() {
    if (!player) {
      if (starting) start();
      return;
    }
    const old = player,
      version = ++refreshVersion,
      id = generation;
    let next;
    try {
      const sourceSong = state.song;
      const music = await score(sourceSong);
      if (version !== refreshVersion || id !== generation || player !== old) return;
      next = await playSong(ctx, music, {
        loadSample,
        metering: true,
        loop,
        startBar: loop ? Math.min(cycle?.first ?? selection.bar, state.song.bars - 1) : 0,
        endBar: loop ? cycle?.end : undefined,
        resumePosition: () => old.position(),
        onEnd: () => {
          if (!next || player !== next) return;
          player = null;
          cancelAnimationFrame(raf);
          position(selection.bar);
          $('song-play').textContent = '▶ Play song';
          if (queue.length) playNext();
        },
      });
      if (version !== refreshVersion || id !== generation || player !== old) {
        next.stop();
        return;
      }
      player = next;
      if (state.song !== sourceSong) applyLiveMix();
      old.stop();
    } catch (e) {
      if (version === refreshVersion && id === generation) fail(e);
    }
  }
  function applyLiveMix() {
    if (player) for (const lane of state.song.lanes) player.setMix(lane.id, lane.mix);
  }
  function change(label, edit, live = false) {
    try {
      alert('');
      state.change(label, edit);
      if (live) applyLiveMix();
      else refreshPlayback();
      render();
      return true;
    } catch (e) {
      fail(e);
      render();
      return false;
    }
  }
  function nav(next) {
    if (!views.includes(next)) next = 'Song';
    if (next === 'Song' && consoleView?.inPanel()) return consoleView.returnSong(selection.riffId);
    if (consoleView?.inPanel()) {
      try {
        sessionStorage.setItem('pocket.console-panel', next);
      } catch {}
    }
    if (page === 'Voice' && next !== 'Voice' && voice.busy()) {
      alert('Finish or cancel the microphone take before leaving Voice.');
      return;
    }
    if (page === 'Jam' && next !== 'Jam') {
      if (jamPage.isRecording() && !keepingJam)
        return alert('Keep or discard the Jam recording first.');
      jamPage.stop();
    }
    if (page === 'Samples' && next !== 'Samples') {
      samplePanel?.stop();
      sourceDeck.cancel();
    }
    if (next === 'Voice') stop();
    if (page === 'Voice' && next !== 'Voice') voice.stop();
    page = next;
    alert('');
    $('machine').hidden = page !== 'Voice';
    $('studio-pages').classList.toggle('in-voice', page === 'Voice');
    for (const p of document.querySelectorAll('.studio-page'))
      p.hidden = p.id !== page.toLowerCase() + '-view';
    if (page === 'Samples') samplePanel?.refresh();
    if (page === 'Jam') jamPage.render();
    render();
  }
  function seek(b) {
    const was = !!player;
    stop();
    if (loop && cycle && (b < cycle.first || b >= cycle.end)) {
      loop = false;
      $('song-loop').ariaPressed = 'false';
    }
    selection.bar = b;
    render();
    if (was) start();
  }
  function addRiff() {
    const r = blankRiff();
    if (change('new riff', (s) => s.riffs.push(r))) {
      selectRiff(r.id, false);
      nav('Riff');
    }
  }
  function importJamHits(song, hits) {
    return hits.map((h) => {
      const r = catalogRiff(h.riff);
      return r ? { ...h, riff: importPicked(song, r).id } : h;
    });
  }
  let keepingJam = false;
  const jamPage = jam({
    transport: () => player?.beats,
    song: () => state.song,
    score,
    context: audio,
    loadSample,
    onError: fail,
    changeMix: (bank, values) =>
      change(
        'jam player mix',
        (s) => {
          s.jamMix ??= defaultJamMix();
          Object.assign(s.jamMix[bank], values);
        },
        true,
      ),
    commitJam: (hits, asNew) => {
      if (asNew) {
        const next = structuredClone(state.song);
        next.id = crypto.randomUUID();
        next.name = next.name.slice(0, 85) + ' performance';
        next.lanes = [];
        next.visuals = [];
        next.master = [];
        next.bars = 1;
        delete next.memorySlot;
        writePerformance(next, importJamHits(next, hits));
        state.replace('keep new performance', next);
        reset();
      } else if (!change('record jam', (s) => writePerformance(s, importJamHits(s, hits))))
        return false;
      keepingJam = true;
      try {
        nav('Song');
      } finally {
        keepingJam = false;
      }
      return true;
    },
  });
  function editRiff(id) {
    selectRiff(id, false);
    nav('Riff');
  }
  function render() {
    const s = state.song,
      l = s.lanes.find((l) => l.id === selection.laneId) ?? s.lanes[0];
    selection.laneId = l.id;
    selection.bar = Math.min(selection.bar, page === 'Video' ? MAX_SONG_BARS - 1 : s.bars - 1);
    const c = l.clips.find((c) => c.id === selection.clipId);
    if (!s.riffs.some((r) => r.id === selection.riffId)) selectRiff(s.riffs[0]?.id, false);
    $('song-name').value = s.name;
    $('song-bpm').value = s.bpm;
    $('project-undo').disabled = !state.past.length;
    $('project-redo').disabled = !state.future.length;
    $('song-play').disabled = page === 'Voice' && voice.busy();
    if (page === 'Riff') {
      riffEditor($('riff-view'), s, view, {
        change,
        choose: selectRiff,
        newRiff: addRiff,
        samples: sampleList,
        audition,
        punch: (r, instrument, bar, occurrence) =>
          punch(r, instrument, bar, occurrence).catch(fail),
        occurrence: c?.riff === selection.riffId ? { lane: l.id, id: c.id } : null,
      });
    } else if (page === 'Mixer') {
      mixer(
        $('mixer-view'),
        s,
        l.id,
        change,
        (id) => {
          selection.laneId = id;
          render();
        },
        (id, m) => player?.setMix(id, m),
      );
    } else if (page === 'Video') {
      drawVideo = visuals($('video-view'), s, selection.bar, seek, change, videoState);
    }
    position(player ? player.position() : selection.bar);
    consoleView?.sync();
  }
  async function punch(r, instrument, bar, occurrence) {
    const s = state.song,
      channel = view.channel ?? 0;
    const plan = preparePunch(s, r, bar, instrument, channel, occurrence);
    const prepareAudio = async () =>
      renderBar(await score(plan.backing), plan.songBar, { loadSample });
    nav('Voice');
    voice.punch({
      name: r.name + ' · Bar ' + (bar + 1),
      bpm: plan.bpm,
      bars: r.bars,
      instrument: ['Drums', 'Bass'].includes(instrument) ? instrument : 'Lead',
      bar,
      prepareAudio,
      stepAt: plan.stepAt,
      onKeep: (notes) => {
        if (state.song.id !== s.id)
          return voice.message('The song changed. Your take is saved as a voice pattern.');
        let id;
        if (
          change('record riff bar', (song) => {
            id = plan.apply(song, notes);
          })
        ) {
          editRiff(id);
          view.instrument = instrument;
          view.channel = channel;
          view.riffBar = bar;
          render();
        } else voice.message($('studio-status').textContent);
      },
    });
  }
  async function audition(note) {
    const id = ++pendingPreview;
    preview?.stop();
    preview = null;
    try {
      const ctx = await audio(),
        l = makeLane('Audition');
      if (id !== pendingPreview) return;
      const meta = sampleList.find((a) => a.id === note.sampleId);
      const single = {
        bpm: state.song.bpm,
        bars: 1,
        lanes: [
          {
            ...l,
            events: [
              { ...note, step: 0, loop: meta?.loop, loopStart: meta?.loopStart, adsr: meta?.adsr },
            ],
          },
        ],
      };
      const p = await playSong(ctx, single, { loadSample });
      if (id !== pendingPreview) p.stop();
      else preview = p;
    } catch (e) {
      fail(e);
    }
  }
  function fileActionAllowed() {
    if (inlineTake && voice.snapshot().mode !== 'idle') {
      alert('Keep or discard your song take first.');
      return false;
    }
    if (page === 'Samples' && (samplePanel?.capturing() || sourceDeck.recording())) {
      alert('Finish sampling before leaving the source.');
      return false;
    }
    if (page === 'Jam' && jamPage.isRecording()) {
      alert('Keep or discard the Jam recording first.');
      return false;
    }
    if (page === 'Voice' && voice.busy()) {
      alert('Finish or cancel your microphone take first.');
      return false;
    }
    return true;
  }
  $('song-play').onclick = () => (player ? stop() : start());
  $('rewind').onclick = () => seek(0);
  $('song-loop').onclick = () => {
    loop = !loop;
    $('song-loop').ariaPressed = String(loop);
    refreshPlayback();
  };
  for (const operation of ['undo', 'redo'])
    $('project-' + operation).onclick = () => {
      if (!fileActionAllowed()) return;
      state[operation]();
      refreshPlayback();
      render();
    };
  function changeActive(action) {
    stop();
    action();
    reset();
    nav('Song');
  }
  const history = $('song-history-dialog');
  $('song-history').onclick = () => {
    if (!fileActionAllowed()) return;
    const list = $('song-versions');
    list.replaceChildren();
    $('song-history-title').textContent = state.song.name + ' history';
    for (const [i, v] of [...state.past.entries()].reverse())
      list.append(
        button('Restore before ' + v.label, () => {
          history.close();
          changeActive(() => state.restore(i));
        }),
      );
    for (const s of state.deleted)
      list.append(
        button('Recover ' + s.name, () => {
          history.close();
          changeActive(() => state.recover(s.id));
        }),
      );
    if (!list.children.length)
      list.textContent = 'Edits from this visit and deleted songs appear here.';
    history.showModal();
  };
  $('song-delete').onclick = () => {
    history.close();
    changeActive(() => state.remove());
    alert('Song deleted. Recover it from History.');
  };
  $('project-new').onclick = () => {
    if (!fileActionAllowed()) return;
    const next = emptySong();

    stop();
    state.replace('new song', next);
    reset();
    nav('Song');
  };
  $('project-open').onclick = () => {
    if (fileActionAllowed()) $('open-file').click();
  };
  $('open-file').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const song = await readProject(f);
      stop();
      state.replace('open project', song);
      await refreshSamples();
      reset();
      nav('Song');
    } catch (e) {
      fail(e);
    }
  };
  $('project-save').onclick = async () => {
    try {
      const song = state.song;
      download(await projectFile(song), song.name + '.pocket');
    } catch (e) {
      fail(e);
    }
  };
  async function exportWav(stream = false) {
    if (exporting) return;
    exporting = true;
    const b = $('bounce');
    b.disabled = true;
    b.textContent = 'Rendering…';
    try {
      const snapshot = state.song,
        name = snapshot.name;
      const handle =
        stream && typeof showSaveFilePicker === 'function'
          ? await showSaveFilePicker({
              suggestedName: name + '.wav',
              types: [{ description: 'Stereo PCM', accept: { 'audio/wav': ['.wav'] } }],
            })
          : null;
      const compiled = await score(snapshot),
        writable = await handle?.createWritable();
      let percent = -1;
      const blob = await renderWav(compiled, {
        loadSample,
        writable,
        onProgress: (f) => {
          const next = Math.floor(f * 100);
          if (next !== percent) {
            percent = next;
            b.textContent = 'Rendering ' + next + '%';
            alert(b.textContent);
          }
        },
      });
      if (blob) download(blob, name + '.wav');
      alert('Stereo WAV exported.');
    } catch (e) {
      if (e.name !== 'AbortError') fail(e);
    } finally {
      exporting = false;
      b.disabled = false;
      b.textContent = 'Export WAV';
    }
  }
  $('bounce').onclick = () => exportWav();
  $('send-voice').onclick = () => {
    try {
      const { pattern, name } = voice.current();
      const r = captureRiff(pattern, name);
      if (
        change('add voice riff', (s) => {
          if (!s.lanes.some((l) => l.clips.length) && pattern.bpm) s.bpm = pattern.bpm;
          s.riffs.push(r);
        })
      ) {
        selectRiff(r.id, false);
        selection.clipId = null;
        nav('Song');
        consoleView?.selectLibrary(r.id);
        alert('Choose an empty bar to place ' + r.name + '.');
      }
    } catch (e) {
      voice.message(e.message);
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (page === 'Jam') {
      if (document.hidden) jamPage.pause();
      else jamPage.render();
    }
  });
  window.addEventListener('pagehide', () => {
    stop();
    samplePanel?.stop();
    jamPage.stop();
  });
  reset();
  const ownerId = () => state.song.id;
  const ownSample = (id, owner) => {
    if (owner !== state.song.id)
      throw Error('Song changed during import. The sample is in the local palette.');
    if (
      !change(
        'keep sample in project',
        (s) => (s.sampleIds = [...new Set([...(s.sampleIds ?? []), id])]),
      )
    )
      throw Error('Sample could not be added to this project.');
  };
  samplePanel = mountSamples($('samples-view'), {
    ownerId,
    ownedIds: () => state.song.sampleIds ?? [],
    onCreate: ownSample,
    onRemove: (ids, owner) =>
      owner === state.song.id &&
      change(
        'remove palette samples',
        (s) => (s.sampleIds = (s.sampleIds ?? []).filter((id) => !ids.includes(id))),
      ),
    protectedIds: () =>
      new Set(
        state
          .songVersions()
          .flatMap((s) => [
            ...referencedSampleIds(s.riffs),
            ...(s.id === state.song.id ? [] : (s.sampleIds ?? [])),
          ]),
      ),
    onChange: () => refreshSamples().catch(fail),
  });
  const sourceDeck = sourcePlayer(
    $('samples-view'),
    async (id, owner) => {
      ownSample(id, owner);
      await samplePanel.refresh(id);
      await refreshSamples();
    },
    { ownerId },
  );
  const exchange = mountExchange(document.body, {
    song: () => state.song,
    change,
    download,
    report: alert,
    onImport: refreshSamples,
  });
  $('exchange-components').onclick = () => exchange.show();
  nav('Song');
  function stopPreview() {
    pendingPreview++;
    preview?.stop();
    preview = null;
    previewId = null;
  }
  async function previewRiff(id, discRiff = null, loop = false) {
    const same = id === previewId;
    stopPreview();
    if (same && !loop) return;
    const song = state.song,
      r = discRiff ?? song.riffs.find((r) => r.id === id);
    if (!r) return;
    previewId = id;
    const token = pendingPreview;
    try {
      const ctx = await audio(),
        compiled = await score(riffSong(discRiff ? { ...song, riffs: [r] } : song, r));
      if (token !== pendingPreview) return;
      if (player)
        compiled.bpm =
          conductor(song).tempos[Math.min(song.bars - 1, Math.floor(player.position()))] ??
          song.bpm;
      const next = await playSong(ctx, compiled, {
        loop,
        startAt: () =>
          player
            ? player.beats.timeAt(Math.ceil(player.beats.beatAt(ctx.currentTime + 0.025)))
            : ctx.currentTime + 0.03,
        loadSample,
        onEnd() {
          if (token === pendingPreview) {
            preview = null;
            previewId = null;
          }
        },
      });
      if (token !== pendingPreview) next.stop();
      else preview = next;
    } catch (error) {
      if (token === pendingPreview) {
        stopPreview();
        throw error;
      }
    }
  }
  consoleView = consolePlayer({
    state,
    change,
    nav,
    audition,
    stopPreview,
    previewRiff,
    jam: jamPage,
    sample: samplePanel,
    cd: sourceDeck,
    samples: () => sampleList,
    page: () => page,
    playQueue: (ids) => {
      queue = [...ids];
      playNext();
    },
    exchange: exchange.show,
    exportToDisk: () => exportWav(true),
    loopRiff: async (id) => {
      const s = state.song,
        r = s.riffs.find((r) => r.id === id),
        clock = await audio();
      return {
        player: await playSong(clock, await score(riffSong(s, r)), { loadSample, loop: true }),
        clock,
        bpm: s.bpm,
      };
    },
    monitorNote: audition,
    canLeave: fileActionAllowed,
    status: () => $('studio-status').textContent,
    stop,
    position: () => player?.position() ?? null,
    channelLevel: (id) => player?.channelLevel(id) ?? 0,
    play: (bar) => {
      if (player || starting) stop();
      else {
        selection.bar = bar;
        start();
      }
    },
    button: (id) => $(id).click(),
    activate: (id) => changeActive(() => state.activate(id)),
    assign: (bank, pad, riff) => {
      change('assign jam pad', (s) => {
        s.jam ??= Array.from({ length: 4 }, () => Array(4).fill(null));
        s.jam[bank][pad] = importPicked(s, riff).id;
      });
      jamPage.render();
    },
    jamRecord: (asNew) => jamPage.record(asNew),
    looping: () => loop,
    cycleRange: () =>
      loop && cycle && cycle.first < state.song.bars
        ? { first: cycle.first, end: Math.min(cycle.end, state.song.bars) }
        : null,
    setCycle(first, end) {
      cycle = { first, end };
      loop = true;
      $('song-loop').ariaPressed = 'true';
      seek(first);
    },
    seek,
    selectedRiff: () => selection.riffId,
    recordInSong,
    voiceState: voice.snapshot,
    inlineRecording() {
      if (!inlineTake) return null;
      const snapshot = voice.snapshot();
      if (snapshot.mode === 'idle') {
        inlineTake = null;
        if (snapshot.error) alert(snapshot.error);
        return null;
      }
      return { ...inlineTake, ...snapshot };
    },
    takeAction(action, arg) {
      if (!inlineTake) return;
      if (action === 'acceptNext') {
        const capture = inlineTake;
        capture.advance = true;
        try {
          return voice.takeActions.accept();
        } finally {
          capture.advance = false;
        }
      }
      return voice.takeActions[action]?.(arg);
    },
    punchSelected: () =>
      punch(
        state.song.riffs.find((r) => r.id === selection.riffId),
        view.instrument,
        view.riffBar,
        null,
      ).catch(fail),
    selectLane: (lane) => {
      selection.laneId = state.song.lanes[lane]?.id ?? state.song.lanes[0].id;
    },
    selectRiff: (id, channel, bar) => {
      selectRiff(id, false);
      view.channel = channel ?? 0;
      view.riffBar = bar ?? 0;
    },
    selectVideo: (bar, layer) => {
      selection.bar = bar;
      videoState.layer = layer;
    },
    videoFrame: (pos) => drawVideo?.(pos),
    generateVideo: () =>
      [...$('video-view').querySelectorAll('button')]
        .find((b) => b.textContent === 'Generate video')
        ?.click(),
    punch: (id, bar, instrument, channel, occurrence) => {
      selectRiff(id, false);
      view.channel = channel ?? 0;
      return punch(
        state.song.riffs.find((r) => r.id === id),
        instrument,
        bar,
        occurrence,
      ).catch(fail);
    },
  });
  window.addEventListener('beforeunload', (e) => {
    if (state.saving() || jamPage.isRecording()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  refreshSamples().catch(fail);
}
