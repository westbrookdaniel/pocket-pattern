import { consolePlayer } from '../console/index.js';
import { preparePunch } from './punch.js';
import { sourcePlayer } from './source-player.js';
import { mountExchange } from './exchange.js';
import { defaultJamMix } from './jam-settings.js';
import { writePerformance } from './performance.js';
import { cloneRegion, splitRegion, joinNext } from './regions.js';
import { projectFile, readProject, referencedSampleIds } from './project-file.js';
import { areaControls } from './area.js';
import { conductor } from '../sequencer/conductor.js';
import shell from './shell.html' with { type: 'text' };

import { session } from './session.js';
import {
  MAX_SONG_BARS,
  riffSong,
  compileSong,
  emptySong,
  makeLane,
  placeClip,
  captureRiff,
} from './project.js';
import { factoryRiffs } from './factory.js';
import { arrange, palette, button } from './arranger.js';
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
    ctx,
    sampleList = [],
    samplePanel,
    drawVideo = null,
    raf,
    loop = false,
    preview = null,
    pendingPreview = 0;
  let exporting = false;
  const videoState = { layer: 0 };
  const view = { low: 60, instrument: 'Lead', riffBar: 0, note: null, redraw: render, warn: alert };
  function reset() {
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
    $('song-pos').textContent = String(bar + 1).padStart(3, '0') + '.' + (beat + 1);
    if (timedSong !== state.song) {
      timedSong = state.song;
      clockMap = conductor(timedSong);
    }
    const secs = Math.floor(clockMap.secondsAt(pos));
    $('song-time').textContent =
      String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
    if (page === 'Video') drawVideo?.(pos);
    if (player && document.body.classList.contains('console-editor')) consoleView?.sync();
    if (page === 'Song' && !document.body.classList.contains('ps-mode'))
      for (const b of $('timeline').querySelectorAll('.ruler'))
        b.classList.toggle('cursor', Number(b.textContent) === bar + 1);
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
  let queue = [];
  async function start(sequence = false) {
    if (!sequence) queue = [];
    if (page === 'Voice' && voice.busy())
      return alert('Finish or cancel the microphone take first.');
    stop();
    voice.stop();
    const id = generation;
    try {
      const context = await audio(),
        music = await score();
      if (id !== generation) return;
      const p = await playSong(context, music, {
        loadSample,
        metering: true,
        startBar: selection.bar,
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
      $('song-play').textContent = '■ Stop song';
      tick();
    } catch (e) {
      if (id === generation) fail(e);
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
  function change(label, edit, live = false) {
    try {
      if (!live) stop();
      alert('');
      state.change(label, edit);
      if (live && player) for (const l of state.song.lanes) player.setMix(l.id, l.mix);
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
    if (next === 'Voice' || next === 'Jam') stop();
    if (page === 'Voice' && next !== 'Voice') voice.stop();
    page = next;
    alert('');
    try {
      sessionStorage.setItem('pocket-studio.view', next);
    } catch {}
    $('machine').hidden = page !== 'Voice';
    $('studio-pages').classList.toggle('in-voice', page === 'Voice');
    for (const tab of document.querySelectorAll('.modes button'))
      tab.setAttribute('aria-current', tab.textContent === next ? 'page' : 'false');
    for (const p of document.querySelectorAll('.studio-page'))
      p.hidden = p.id !== page.toLowerCase() + '-view';
    if (page === 'Samples') samplePanel?.refresh();
    if (page === 'Jam') jamPage.render();
    render();
  }
  function seek(b) {
    const was = !!player;
    stop();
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
  function place(l, r, b, movingId = null) {
    if (!r) return alert('Choose a riff in the library first.');
    let placed;
    if (
      change('place riff', (s) => {
        placed = placeClip(s, l, r, b, movingId);
      })
    ) {
      select(l, placed.id, b);
    }
  }
  function select(l, id, bar) {
    selection.laneId = l;
    selection.clipId = id;
    selection.bar = bar;
    const clip = state.song.lanes.find((x) => x.id === l)?.clips.find((x) => x.id === id);
    if (clip) selectRiff(clip.riff, false);
    render();
  }
  let keepingJam = false;
  const jamPage = jam($('jam-view'), {
    song: () => state.song,
    score,
    context: audio,
    loadSample,
    onError: fail,
    assign: (bank, pad, riff) =>
      change('assign jam pad', (s) => {
        s.jam ??= Array.from({ length: 4 }, () => Array(4).fill(null));
        s.jam[bank][pad] = riff;
      }),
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
        writePerformance(next, hits);
        state.replace('keep new performance', next);
        reset();
      } else if (!change('record jam', (s) => writePerformance(s, hits))) return false;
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
    const switcher = $('project-switch');
    const titles = state.songs;
    if (
      titles.length !== switcher.options.length ||
      titles.some(
        (p, i) => switcher.options[i]?.value !== p.id || switcher.options[i]?.text !== p.name,
      )
    )
      switcher.replaceChildren(...titles.map((p) => new Option(p.name, p.id)));
    switcher.value = s.id;
    $('song-name').value = s.name;
    $('song-bpm').value = s.bpm;
    $('project-undo').disabled = !state.past.length;
    $('project-redo').disabled = !state.future.length;
    $('song-play').disabled = page === 'Jam' || (page === 'Voice' && voice.busy());
    if (page === 'Song') {
      drawArea();
      if (!document.body.classList.contains('ps-mode'))
        arrange($('timeline'), s, selection, { select, seek, place, edit: editRiff });
      palette($('riff-palette'), s, selection.riffId, (id) => {
        selection.clipId = null;
        selectRiff(id);
      });
      $('channel-count').textContent = s.lanes.length + ' / 24 channels · ' + s.bars + ' bars';
      $('add-channel').disabled = s.lanes.length >= 24;
      $('extend-song').disabled = s.bars >= MAX_SONG_BARS;
      const r = s.riffs.find((r) => r.id === (c?.riff ?? selection.riffId));
      $('selection-name').textContent = c
        ? r.name + ' · ' + l.name + ' · Bar ' + (c.bar + 1)
        : (r?.name ?? l.name);
      for (const id of [
        'clip-transpose',
        'clip-gain',
        'clip-gain-end',
        'repeat-clip',
        'remove-clip',
        'region-action',
      ])
        $(id).disabled = !c;
      $('clip-transpose').value = c?.transpose ?? 0;
      $('clip-gain').value = Math.round((c?.gain ?? 1) * 100);
      $('clip-gain-end').value = Math.round((c?.gainEnd ?? c?.gain ?? 1) * 100);
      $('edit-riff').disabled = !r;
    } else if (page === 'Riff') {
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
  const currentClip = (s) =>
    s.lanes.find((x) => x.id === selection.laneId)?.clips.find((x) => x.id === selection.clipId);
  function fileActionAllowed() {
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
    if (player) start();
  };
  $('song-name').onchange = () => {
    const v = $('song-name').value.trim();
    change('rename song', (s) => (s.name = v));
  };
  $('song-bpm').onchange = () => {
    const v = $('song-bpm').valueAsNumber;
    change('song tempo', (s) => (s.bpm = v));
  };
  $('add-channel').onclick = () =>
    change('add channel', (s) =>
      s.lanes.push(makeLane('Channel ' + String(s.lanes.length + 1).padStart(2, '0'))),
    );
  $('extend-song').onclick = () =>
    change('extend song', (s) => (s.bars = Math.min(MAX_SONG_BARS, s.bars + 4)));
  $('edit-riff').onclick = () => editRiff(selection.riffId);
  $('new-riff').onclick = addRiff;
  $('remove-clip').onclick = () =>
    change('remove region', (s) => {
      const l = s.lanes.find((x) => x.id === selection.laneId);
      l.clips = l.clips.filter((x) => x.id !== selection.clipId);
    });
  $('repeat-clip').onclick = () => {
    const c = currentClip(state.song);
    if (!c) return;
    let copy;
    if (
      change('duplicate region', (s) => {
        copy = placeClip(
          s,
          selection.laneId,
          c.riff,
          c.bar + s.riffs.find((r) => r.id === c.riff).bars,
        );
        copy.transpose = c.transpose;
        copy.gain = c.gain;
        if (c.gainEnd !== undefined) copy.gainEnd = c.gainEnd;
      })
    )
      select(selection.laneId, copy.id, copy.bar);
  };
  $('region-action').onchange = (e) => {
    const op = e.target.value;
    e.target.value = '';
    change(op + ' region', (s) => {
      if (op === 'clone') cloneRegion(s, selection.laneId, selection.clipId);
      else if (op === 'split') splitRegion(s, selection.laneId, selection.clipId, 1);
      else if (op === 'join') joinNext(s, selection.laneId, selection.clipId);
    });
    const c = currentClip(state.song);
    if (c) selectRiff(c.riff);
  };
  $('clip-transpose').onchange = () => {
    const v = $('clip-transpose').valueAsNumber;
    change('transpose region', (s) => (currentClip(s).transpose = v));
  };
  $('clip-gain').onchange = () => {
    const v = $('clip-gain').valueAsNumber / 100;
    change('region gain', (s) => (currentClip(s).gain = v));
  };
  $('clip-gain-end').onchange = () =>
    change('region fade', (s) => (currentClip(s).gainEnd = $('clip-gain-end').valueAsNumber / 100));
  for (const operation of ['undo', 'redo'])
    $('project-' + operation).onclick = () => {
      stop();
      state[operation]();
      render();
    };
  function changeActive(action) {
    stop();
    action();
    reset();
    nav('Song');
  }
  $('project-switch').onchange = () => {
    if (!fileActionAllowed()) return render();
    const id = $('project-switch').value;
    changeActive(() => state.activate(id));
  };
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
    next.riffs = factoryRiffs();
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
        alert('Choose an empty bar to place ' + r.name + '.');
      }
    } catch (e) {
      voice.message(e.message);
    }
  };
  for (const v of views) document.querySelector('.modes').append(button(v, () => nav(v)));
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
  const drawArea = areaControls($('area-controls'), {
    current: () => state.song,
    selection: () => selection,
    change,
    select,
    report: alert,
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
  let previous;
  try {
    previous = sessionStorage.getItem('pocket-studio.view');
  } catch {}
  nav(previous ?? 'Song');
  function stopPreview() {
    pendingPreview++;
    preview?.stop();
    preview = null;
    previewId = null;
  }
  async function previewRiff(id, discRiff = null) {
    const same = id === previewId;
    stopPreview();
    if (same) return;
    const song = state.song,
      r = discRiff ?? song.riffs.find((r) => r.id === id);
    if (!r) return;
    stop();
    previewId = id;
    const token = pendingPreview;
    try {
      const ctx = await audio(),
        compiled = await score(riffSong(discRiff ? { ...song, riffs: [r] } : song, r));
      if (token !== pendingPreview) return;
      const next = await playSong(ctx, compiled, {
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
    position: () => player?.position() ?? null,
    play: (bar) => {
      if (player) stop();
      else {
        selection.bar = bar;
        start();
      }
    },
    button: (id) => $(id).click(),
    activate: (id) => changeActive(() => state.activate(id)),
    assign: (bank, pad, id) => {
      change('assign jam pad', (s) => {
        s.jam ??= Array.from({ length: 4 }, () => Array(4).fill(null));
        s.jam[bank][pad] = id;
      });
      jamPage.render();
    },
    jamRecord: (asNew) => jamPage.record(asNew),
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
