import { commandAliases } from './command-search.js';
import { arrangementEdits, paintSlots } from './arrangement-edits.js';
import { workDeck } from './work-decks.js';
import { videoClipboard } from './video-clipboard.js';
import { riffPicker } from './riff-picker.js';
import {
  catalogRiff,
  projectSource,
  unusedRiffs,
  removeProjectRiffs,
} from '../studio/riff-catalog.js';
import { masterControls } from './master-controls.js';
import { editorController } from './editor-controller.js';

import { fileActions, memorySlots } from './library-actions.js';
import { riffRecorder } from './record-riff.js';
import { jamMenu } from './jam-menu.js';
import { noteMenu } from './note-menu.js';
import { rotatePlayers } from '../studio/jam-settings.js';
import { joinArea } from '../studio/area-join.js';
import { curves } from '../audio/expression.js';
import { defaultPoints } from './envelopes.js';
import { songView } from './song-view.js';
import { surface } from './surface.js';
import { clamp, digits, modes } from './paint.js';
import { clipAt, ownerAt, instrument, laneCount, maxBars } from './tracks.js';
import { conductor } from '../sequencer/conductor.js';
import { makeLane, placeClip, shapes, spanFree } from '../studio/project.js';
import { collectArea, pasteArea } from '../studio/area.js';
import { cloneRegion, splitRegion, joinNext } from '../studio/regions.js';
import { clearCells, duplicateBar, restoreRegionTake } from '../studio/song-takes.js';
import { blankRiff } from '../studio/riff.js';
import { demoDisc } from '../studio/factory.js';
import { riffControls } from './riff-controls.js';
import { sampleControls } from './sample-controls.js';

export function consolePlayer(api) {
  const surfaceUI = surface(),
    model = () => api.state.song;
  const s = {
    page: 'Song',
    tool: 'Pointer',
    armed: null,
    captureInstrument: 'Drums',

    selection: new Set(),
    tab: 0,
    lane: 0,
    videoLane: 0,
    bar: 0,
    firstLane: 0,
    firstBar: 0,
    world: false,
    riffId: null,
    step: 0,
    oct: 4,
    pitch: 48,
    inst: 'Keys',
    riffBar: 0,
    marker: 'Cursor',
    sampleId: null,
  };
  let lastSong,
    clock,
    clipBuffer,
    message = '',
    messageUntil = 0,
    hover = '',
    frame = 0,
    raf,
    held = new Set(),
    repeatAt = 0;
  const actions = [
    'Paste riff',
    'Paste clip',
    'Music jam',
    'Load and save',
    'CD player',
    'Options',
  ];
  const riff = () => model().riffs.find((r) => r.id === s.riffId) ?? model().riffs[0];
  const selected = () => clipAt(model(), s.lane, s.bar);
  const atRiff = () => model().riffs.find((r) => r.id === selected()?.riff);
  const say = (value) => {
    message = value;
    messageUntil = performance.now() + 3000;
    surfaceUI.say(value);
    draw();
  };
  const {
    note,
    noteIndex,
    instrumentsMenu,
    voice,
    pitchNote,
    noteClick,
    param,
    envelope,
    plotPoint,
    curveAction,
    setPoints,
  } = riffControls({ s, api, riff, edit, menu, value, say, draw });
  const { samplesMenu, sampleField, sampleMenu, cdMenu, ctl } = sampleControls({
    s,
    api,
    menu,
    value,
    say,
    go,
    advanced,
  });
  const recorder = riffRecorder({ api, riff, note: () => pitchNote(s.pitch), edit, say });
  const masterMenu = masterControls({
    s,
    model,
    edit,
    menu,
    form: (name, fields, fn) => surfaceUI.form(name, fields, run(fn)),
  });
  const fileOps = fileActions({ api, s, go, menu, say, fileList });
  let heldNote;
  const { videoArea, pasteVideo, hasVideo } = videoClipboard({ s, model, edit, say, menu });
  const assignments = jamMenu({ api, s, edit, menu, model, value, form: surfaceUI.form, run });
  const { noteOptions, amRouting } = noteMenu({
    s,
    riff,
    note,
    noteIndex,
    edit,
    say,
    menu,
    value,
    ensure,
    chooseChannel: (i) => ui.chooseChannel(i),
  });
  function pressNote() {
    if (recorder.active()) return recorder.press();
    if (s.page !== 'Riff' || surfaceUI.menu) return confirm();
    noteClick(s.pitch, s.step);
    heldNote = note() ? { id: riff().id, idx: noteIndex(riff()), step: note().step } : null;
  }
  function releaseNote() {
    recorder.release();
    if (heldNote && heldNote.length) {
      const { id, idx, length } = heldNote;
      edit('extend note', (p) => (p.riffs.find((r) => r.id === id).notes[idx].length = length));
    }
    heldNote = null;
  }
  function run(fn) {
    return (...args) => {
      try {
        const p = fn(...args);
        if (p?.then) p.then(draw).catch((e) => say(e.message));
        else draw();
      } catch (e) {
        say(e.message);
      }
    };
  }
  function menu(title, items, opts = {}) {
    hover = '';
    surfaceUI.open(
      title,
      items.map(([label, f]) => [label, run(f)]),
      opts,
    );
    draw();
  }
  function value(title, field, val, min, max, step, apply) {
    surfaceUI.form(
      title,
      [{ label: field, value: val, min, max, step }],
      run(([v]) => apply(v)),
    );
    draw();
  }
  function edit(label, fn, live = false) {
    if (api.inlineRecording()) {
      say('Keep or discard the take first');
      return false;
    }
    const ok = api.change(label, fn, live);
    if (!ok) say(api.status() || 'Unable to make edit');
    return ok;
  }
  function ensure(song, lane, end) {
    if (end > maxBars) throw Error('End of song track');
    song.bars = Math.max(song.bars, end);
    while (song.lanes.length <= lane)
      song.lanes.push(makeLane('Channel ' + digits(song.lanes.length + 1, 2)));
  }
  function moveTo(lane, bar, follow = true) {
    s.followCursor = follow;
    if (s.page === 'Video') s.videoLane = clamp(lane, 0, 7);
    else s.lane = clamp(lane, 0, s.page === 'Song' && !s.world ? 27 : laneCount - 1);
    s.bar = clamp(bar, 0, maxBars - 1);
    hover = '';
    draw();
  }
  const regions = arrangementEdits({ s, model, ensure, edit, moveTo, say });
  let panel = false;
  function setPanel(active) {
    panel = active;
    document.body.classList.toggle('console-editor', active);
    try {
      if (!active) sessionStorage.removeItem('pocket.console-panel');
    } catch {}
  }
  function go(mode) {
    if (!api.canLeave()) return;
    if (panel && api.page() === 'Riff' && api.selectedRiff()) useRiff(api.selectedRiff());
    setPanel(false);
    if (s.page === 'Jam' && mode !== 'Jam' && api.jam.isRecording())
      return say('Keep or discard the Jam recording first.');
    if (recorder.active()) recorder.finish();
    else recorder.cancel();
    surfaceUI.close();
    api.stopPreview();
    s.keyboardAnchor = s.noteAnchor = null;
    s.page = mode;

    s.pasteArea = null;
    s.anchor = null;
    message = '';
    hover = '';
    s.tab =
      { Song: 0, Riff: 0, Samples: 0, Video: 1, Jam: 2, Files: 3, CD: 4, Options: 5 }[mode] ?? 0;
    api.nav({ CD: 'Samples', Files: 'Song', Options: 'Song' }[mode] ?? mode);
    if (mode === 'Riff' && riff()) useRiff(riff().id);
    if (mode === 'Files') {
      s.slot = Math.max(
        0,
        memorySlots(api.state.songs).findIndex((q) => q?.id === model().id),
      );
      s.bank = Math.floor(s.slot / 15);
      s.fileDisc = false;
    }

    draw();
    if (mode === 'Riff')
      songScreen.root
        .querySelector('.work-roll [data-step][tabindex="0"]')
        ?.focus({ preventScroll: true });
    if (mode === 'Song')
      songScreen.root.querySelector('.song-row [aria-current]')?.focus({ preventScroll: true });
  }
  function useRiff(id) {
    s.noteAnchor = null;
    const r = model().riffs.find((r) => r.id === id);
    if (!r) return;
    s.riffId = id;
    s.channel = 0;
    s.riffBar = 0;
    s.step = 0;
    s.inst = r.notes.length ? instrument(r) : (r.instrument ?? 'Keys');
    s.pitch = r.notes[0]?.pitch ?? 60;
    s.oct = Math.floor(s.pitch / 12);
    s.step = (r.notes[0]?.step ?? 0) % 16;
    s.riffBar = Math.floor((r.notes[0]?.step ?? 0) / 16);
    s.sampleId = r.notes[0]?.sampleId;
  }
  function editRiff() {
    const origin = s.page === 'Song' ? selected() : null;
    const channel = origin ? s.lane - owner() : 0,
      bar = origin ? s.bar - origin.bar : 0;
    const r = atRiff() ?? riff();
    if (!r) return createRiff();
    s.riffId = r.id;
    go('Riff');
    if (origin && s.page === 'Riff') {
      ui.chooseChannel(channel, bar);
      ui.riffPage(bar);
    }
  }
  function createRiff() {
    surfaceUI.form(
      'Create riff',
      [
        { label: 'Bars', value: 1, min: 1, max: 8 },
        { label: 'Channels', value: 1, min: 1, max: 24 },
      ],
      run(([bars, channels]) => {
        const r = blankRiff();
        r.bars = bars;
        r.channels = channels;
        r.name = 'User riff ' + digits(model().riffs.length + 1);
        if (edit('new riff', (p) => p.riffs.push(r))) {
          s.riffId = r.id;
          go('Riff');
        }
      }),
    );
  }
  let pickedId = null,
    newBrush = false;
  const brush = () => model().riffs.find((r) => r.id === pickedId) ?? catalogRiff(pickedId);
  function pick(r) {
    if (panel || s.page !== 'Song') go('Song');
    if (panel || s.page !== 'Song') return;
    pickedId = r.id;
    newBrush = false;
    s.tool = 'Pencil';
    say('Draw · ' + r.name);
  }
  function startNew() {
    if (panel || s.page !== 'Song') go('Song');
    if (panel || s.page !== 'Song') return;
    newBrush = true;
    s.tool = 'Pencil';
    say('New riff · click or drag empty bars');
  }
  const picker = riffPicker({
    song: model,
    menu,
    pick,
    preview: (r) => api.previewRiff(r.id, r, true).catch((e) => say(e.message)),
    stop: api.stopPreview,
    newRiff: startNew,
    remove: (r) => confirmRemoval([r], useCount(r.id)),
    removeUnused: () => confirmRemoval(unusedRiffs(model()), 0),
  });
  function confirmRemoval(riffs, uses) {
    if (!riffs.length) return say('Every riff is in use.');
    const ids = new Set(riffs.map((r) => r.id));
    menu(
      riffs.length === 1
        ? 'Delete ' + riffs[0].name + '?'
        : 'Remove ' + riffs.length + ' unused riffs?',
      [
        [
          uses ? 'Remove riff and ' + uses + ' placements' : 'Remove unused',
          () => edit('remove project riffs', (p) => removeProjectRiffs(p, ids)),
        ],
        ['Cancel', library],
      ],
    );
  }
  function library() {
    if (api.inlineRecording()) return;
    s.pasteArea = null;
    picker.open();
  }
  const useCount = (id) =>
    model().lanes.reduce((n, l) => n + l.clips.filter((c) => c.riff === id).length, 0);
  function drawPicked(lane, first, last) {
    if (newBrush)
      return makeOriginal(
        lane,
        Math.min(first, last),
        Math.abs(last - first) + 1,
        s.captureInstrument,
      );
    if (!brush()) return library();
    regions.drawRiff(lane, first, last, brush());
    const local = projectSource(model(), brush());
    if (local) pickedId = local.id;
  }
  function makeOriginal(lane, bar, bars, inst) {
    if (bars > 16 || !spanFree(model(), lane, bar, bars)) return say('Choose up to 16 empty bars.');
    const r = { ...blankRiff(), bars, instrument: inst };
    let i = 1;
    while (model().riffs.some((q) => q.name === inst + ' ' + i)) i++;
    r.name = inst + ' ' + i;
    let c;
    if (
      !edit('write new riff', (p) => {
        ensure(p, lane, bar + bars);
        p.riffs.push(r);
        c = placeClip(p, p.lanes[lane].id, r.id, bar);
      })
    )
      return;
    s.riffId = pickedId = r.id;
    newBrush = false;
    moveTo(lane, bar);
    s.selection = new Set([c.id]);
    go('Riff');
    s.inst = inst;
    s.tool = 'Pencil';
    draw();
  }
  function nextFree(lane, bar, bars) {
    for (let b = bar; b + bars <= maxBars; b++) if (spanFree(model(), lane, b, bars)) return b;
    return null;
  }
  function nextOriginal() {
    const r = riff();
    if (!r) return startNew();
    const lane = owner(),
      b = nextFree(lane, (selected()?.bar ?? s.bar) + r.bars, r.bars);
    if (b === null) return say('No room for another riff.');
    makeOriginal(lane, b, r.bars, s.inst);
  }
  function variation() {
    const c = selected();
    if (!c || (s.page === 'Riff' && c.riff !== s.riffId)) return say('Select a placed riff first.');
    const lane = owner();
    let id;
    if (
      edit('make variation', (p) => {
        const original = p.riffs.find((r) => r.id === c.riff),
          base = original.name.slice(0, 86);
        let i = 2;
        while (p.riffs.some((r) => r.name === base + ' ' + i)) i++;
        id = cloneRegion(p, p.lanes[lane].id, c.id);
        p.riffs.find((r) => r.id === id).name = base + ' ' + i;
      })
    ) {
      s.riffId = pickedId = id;
      say('Variation · ' + riff().name);
    }
  }
  function repeatRegion(lane = s.lane, bar = s.bar) {
    const c = clipAt(model(), lane, bar);
    if (!c) return say('Select a region to repeat.');
    const r = model().riffs.find((r) => r.id === c.riff),
      row = ownerAt(model(), lane, bar),
      at = c.bar + r.bars;
    let newId;
    if (
      edit('repeat linked riff', (p) => {
        ensure(p, row + (r.channels ?? 1) - 1, at + r.bars);
        const copy = placeClip(p, p.lanes[row].id, r.id, at);
        newId = copy.id;
        Object.assign(copy, structuredClone(c), { id: newId, bar: at });
      })
    ) {
      s.selection = new Set([newId]);
      moveTo(row, at);
    }
  }
  const owner = () => ownerAt(model(), s.lane, s.bar);
  function paste() {
    if (selected()) return say('Choose an empty bar.');
    drawPicked(s.lane, s.bar, s.bar);
  }
  function notesInRange(r, a, at) {
    return r.notes.filter(
      (n) =>
        n.instrument === s.inst &&
        (n.channel ?? 0) === (s.channel ?? 0) &&
        (s.inst !== 'Sample' || n.sampleId === s.sampleId) &&
        n.pitch >= Math.min(a.pitch, s.pitch) &&
        n.pitch <= Math.max(a.pitch, s.pitch) &&
        n.step <= Math.max(a.at, at) &&
        n.step + n.length > Math.min(a.at, at),
    );
  }
  function remove() {
    if (s.page === 'Riff') {
      if (s.noteAnchor) {
        const r = riff(),
          at = s.riffBar * 16 + s.step,
          a = s.noteAnchor;
        const selected = notesInRange(r, a, at);
        const indices = new Set(selected.map((n) => r.notes.indexOf(n)));
        if (indices.size)
          edit('delete selected notes', (p) => {
            const dest = p.riffs.find((q) => q.id === r.id);
            dest.notes = dest.notes.filter((_, i) => !indices.has(i));
          });
        s.noteAnchor = null;
        return;
      }
      const idx = noteIndex(riff());
      if (idx < 0) return;
      return edit('delete note', (p) =>
        p.riffs.find((r) => r.id === riff().id).notes.splice(idx, 1),
      );
    }
    if (s.page === 'Video') {
      const a = s.keyboardAnchor ?? { bar: s.bar, lane: s.videoLane };
      const hit = (c) =>
        c.bar >= Math.min(a.bar, s.bar) &&
        c.bar <= Math.max(a.bar, s.bar) &&
        (c.layer ?? 0) >= Math.min(a.lane, s.videoLane) &&
        (c.layer ?? 0) <= Math.max(a.lane, s.videoLane);
      if (model().visuals.some(hit))
        edit('delete video cues', (p) => {
          p.visuals = p.visuals.filter((c) => !hit(c));
        });
      s.keyboardAnchor = null;
      return;
    }
    if (s.page !== 'Song') return;
    const start = s.keyboardAnchor ?? { lane: s.lane, bar: s.bar };
    if (Math.max(start.lane, s.lane) >= 24) {
      const fields = [['volume'], ['reverb'], ['bpm', 'tempoRamp'], ['mode', 'transpose']]
        .slice(Math.max(0, Math.min(start.lane, s.lane) - 24), Math.max(start.lane, s.lane) - 23)
        .flat();
      const inRange = (p) =>
        p.bar >= Math.min(start.bar, s.bar) && p.bar <= Math.max(start.bar, s.bar);
      if (
        s.selection.size ||
        model().master?.some((p) => inRange(p) && fields.some((k) => k in p))
      ) {
        edit('clear selected cells', (song) => {
          for (const p of song.master ?? [])
            if (inRange(p)) for (const key of fields) delete p[key];
          song.master = (song.master ?? []).filter((p) => Object.keys(p).length > 1);
          for (const lane of song.lanes)
            lane.clips = lane.clips.filter((c) => !s.selection.has(c.id));
        });
      }
      s.selection.clear();
      s.keyboardAnchor = null;
      return;
    }
    const c = selected();
    if (c)
      edit(
        'delete riff',
        (p) => (p.lanes[owner()].clips = p.lanes[owner()].clips.filter((q) => q.id !== c.id)),
      );
  }
  function area() {
    if (s.page === 'Video') return videoArea();
    if (!s.anchor) {
      s.anchor = { bar: s.bar, lane: s.lane };
      return say('Select the opposite corner');
    }
    const a = s.anchor,
      lo = Math.min(a.lane, s.lane),
      hi = Math.max(a.lane, s.lane);
    const start = Math.min(a.bar, s.bar),
      end = Math.max(a.bar, s.bar) + 1;
    const collect = (cut) => {
      const items = collectArea(model(), lo, hi, start, end);
      if (
        cut &&
        !edit('cut area', (p) => {
          const ids = new Set(items.map((c) => c.id));
          p.lanes.forEach((l) => (l.clips = l.clips.filter((c) => !ids.has(c.id))));
        })
      )
        return;
      clipBuffer = { song: model().id, items, lanes: hi - lo + 1, bars: end - start };
      s.anchor = null;
      s.pasteArea = 'Song';
      say('Paste area at cursor');
    };
    menu('Area selection', [
      [
        'Join riffs',
        () => {
          if (edit('join area', (p) => joinArea(p, lo, hi, start, end))) s.anchor = null;
        },
      ],
      ['Copy area', () => collect(false)],
      ['Cut area', () => collect(true)],
      ['Cancel selection', () => (s.anchor = null)],
    ]);
  }
  function pasteBuffer() {
    if (!clipBuffer || clipBuffer.song !== model().id) return;
    if (s.lane + clipBuffer.lanes > laneCount) return say('Area exceeds channel 24');
    if (
      edit('paste area', (p) => {
        ensure(p, s.lane + clipBuffer.lanes - 1, s.bar + clipBuffer.bars);
        pasteArea(p, clipBuffer.items, s.lane, s.bar);
      })
    )
      s.pasteArea = null;
  }
  function cueMenu() {
    menu('Video clip', [
      ...shapes.map((shape, i) => [
        shape,
        () =>
          edit('paste clip', (p) => {
            ensure(p, 0, s.bar + 1);
            p.visuals = p.visuals.filter((c) => c.bar !== s.bar || (c.layer ?? 0) !== s.videoLane);
            p.visuals.push({ bar: s.bar, layer: s.videoLane, shape, color: i, speed: 1 });
          }),
      ]),
      ['Delete clip', remove],
      [
        'Video parameters',
        () => {
          api.selectVideo(s.bar, s.videoLane);
          advanced('Video');
        },
      ],
      ['Select video area', videoArea],
      ...(hasVideo() ? [['Paste video area', pasteVideo]] : []),
      ['Generate video', () => api.generateVideo()],
    ]);
  }
  function fileList() {
    return s.fileDisc ? demoDisc : memorySlots(api.state.songs);
  }
  function loadSlot() {
    const q = fileList()[s.slot];
    if (!q) return files();
    if (!api.state.songs.some((a) => a.id === q.id)) {
      api.state.replace('load demo', q.load());
    }
    api.activate(q.id);
    reset();
    go('Song');
  }
  function projectFiles() {
    return [
      [
        'New song',
        () => {
          const previous = model().id;
          api.button('project-new');
          if (model().id === previous) return;
          reset();
          go('Song');
        },
      ],
      ['Open song file', () => api.button('project-open')],
      ['Save song file', () => api.button('project-save')],
      [
        'Song memory',
        () =>
          menu(
            'Song memory',
            api.state.songs.map((q) => [
              q.name,
              () => {
                if (!api.canLeave()) return;
                api.activate(q.id);
                reset();
                go('Song');
              },
            ]),
          ),
      ],
      ['Song history', () => api.button('song-history')],
      ['Export stereo WAV', () => api.button('bounce')],
      ...(typeof showSaveFilePicker === 'function'
        ? [['Stream WAV to disk', api.exportToDisk]]
        : []),
      ['Exchange components', () => api.exchange()],
      [
        'Project usage',
        () => {
          const p = model();
          menu(
            'Project usage',
            [
              [api.samples().length + ' samples', () => go('Samples')],
              [p.riffs.length + ' riffs', () => library()],
              [p.visuals.length + ' video cues', () => go('Video')],
              [p.bars + ' bars · ' + p.lanes.length + ' channels', () => go('Song')],
            ],
            { back: files },
          );
        },
      ],
    ];
  }
  function files() {
    menu('Load and save', [
      ['Load selected song', loadSlot],
      ['Save to selected slot', fileOps.save],
      ['Jukebox', fileOps.jukebox],
      ...projectFiles(),
    ]);
  }
  function optionActions() {
    return [
      ['Song track', () => go('Song')],
      ['Set BPM', tempo],
      [
        'Edit sample',
        () => {
          go('Samples');
          samplesMenu();
        },
      ],
      ['Voice recorder', () => advanced('Voice')],
      [
        'Channel mixer',
        () => {
          api.selectLane(s.lane);
          advanced('Mixer');
        },
      ],
      ['Sample parameters', () => advanced('Samples')],
      ['Riff parameters', riffPanel],
      ['Video parameters', () => advanced('Video')],
      ['Controller help', help],
      [
        'Set author',
        () =>
          surfaceUI.form(
            'Song author',
            [
              {
                label: 'Author',
                type: 'text',
                value: model().author ?? '',
                maxLength: 100,
                required: false,
              },
            ],
            run(([author]) =>
              edit('set song author', (song) => {
                if (author) song.author = author;
                else delete song.author;
              }),
            ),
          ),
      ],
      [
        'Rename song',
        () => {
          surfaceUI.form(
            'Song name',
            [{ label: 'Name', type: 'text', value: model().name, maxLength: 100 }],
            run(([v]) => edit('rename song', (p) => (p.name = v))),
          );
        },
      ],
    ];
  }
  // Remember where an Options detour started, including the visible part of a long riff.
  let returnPoint;
  function rememberEditor() {
    const scroll = songScreen.root.querySelector(
      s.page === 'Riff' ? '.work-grid-scroll' : '.song-scroll',
    );
    return {
      id: model().id,
      page: s.page,
      panel: panel ? api.page() : null,
      bar: s.bar,
      lane: s.lane,
      riffId: s.riffId,
      inst: s.inst,
      channel: s.channel,
      step: s.step,
      pitch: s.pitch,
      oct: s.oct,
      riffBar: s.riffBar,
      left: scroll?.scrollLeft ?? 0,
      top: scroll?.scrollTop ?? 0,
    };
  }
  function returnEditor() {
    if (!api.canLeave()) return;
    const point = returnPoint;
    returnPoint = null;
    if (!point || point.id !== model().id) return panel ? go('Song') : back();
    const { page, panel: device, id, left, top, ...cursor } = point;
    go(page);
    Object.assign(s, cursor);
    if (device) advanced(device);
    draw();
    const scroll = songScreen.root.querySelector(
      page === 'Riff' ? '.work-grid-scroll' : '.song-scroll',
    );
    scroll?.scrollTo(left, top);
  }
  function options() {
    if (api.inlineRecording()) return;
    const point = returnPoint ?? rememberEditor();
    const projectNames = {
      'New song': 'New project',
      'Open song file': 'Open project file',
      'Save song file': 'Save project file',
      'Song memory': 'Switch project',
    };
    const project = projectFiles().map(([name, fn]) => [projectNames[name] ?? name, fn]);
    const settings = new Map(optionActions());
    const writing = !panel && ['Song', 'Riff'].includes(s.page);
    const groups = [
      ['Project', [...project, ['Rename song', settings.get('Rename song')]]],
      [
        'Edit',
        [
          ['New riff', startNew],
          ...(!panel && s.page === 'Song' && s.lane < laneCount
            ? [
                ['Track actions', () => trackActions(s.lane)],
                [
                  model().lanes[s.lane]?.mix.mute ? 'Unmute track' : 'Mute track',
                  () => toggleTrackMix(s.lane, 'mute'),
                ],
                [
                  model().lanes[s.lane]?.mix.solo ? 'Unsolo track' : 'Solo track',
                  () => toggleTrackMix(s.lane, 'solo'),
                ],
              ]
            : []),
          ['Riff library', library],
          ...(writing
            ? [
                [
                  'Pointer tool',
                  () => {
                    s.tool = 'Pointer';
                  },
                ],
                [
                  'Pencil tool',
                  () => {
                    s.tool = 'Pencil';
                  },
                ],
                ...(s.hasRegion
                  ? [
                      ['Repeat region', () => repeatRegion()],
                      ['Make variation', variation],
                    ]
                  : []),
                ...(s.page === 'Riff' ? [['Next riff', nextOriginal]] : []),
                ...[
                  ['Cut', 'x'],
                  ['Copy', 'c'],
                  ['Paste', 'v'],
                ].map(([verb, key]) => [
                  verb + (s.page === 'Song' ? ' regions' : ' notes'),
                  () => (s.page === 'Song' ? regions.command(key) : noteCommand(key)),
                ]),
              ]
            : []),
          ...(!document.getElementById('project-undo').disabled
            ? [['Undo song edit', () => historyAction()]]
            : []),
          ...(!document.getElementById('project-redo').disabled
            ? [['Redo song edit', () => historyAction(true)]]
            : []),
          ...arrangementSizeActions(),
          [
            'Import audio sample',
            () => {
              go('Samples');
              if (!panel && s.page === 'Samples') ctl('import').click();
            },
          ],
        ],
      ],
      [
        'Transport',
        [
          ['Play or stop', panelPlay],
          ['Record', record],
          ['Return to start', returnToStart],
          ['Cycle playback', () => api.button('song-loop')],
          ['Set BPM', tempo],
        ],
      ],
      [
        'Editors',
        [
          ['Song track', settings.get('Song track')],
          ['Riff editor', editRiff],
          ['Voice recorder', settings.get('Voice recorder')],
          ['Channel mixer', settings.get('Channel mixer')],
          ['Sample editor', () => go('Samples')],
          ['Video track', () => go('Video')],
          ['Music jam', () => go('Jam')],
          ['Load and save', () => go('Files')],
          ['CD player', () => go('CD')],
          [
            'World view',
            () => {
              go('Song');
              if (!panel && s.page === 'Song') toggleWorld();
            },
          ],
        ],
      ],
      [
        'More',
        [
          ...[
            'Edit sample',
            'Sample parameters',
            'Riff parameters',
            'Video parameters',
            'Set author',
            'Controller help',
          ].map((name) => [name, settings.get(name)]),
          ['File actions', files],
          [s.page === 'Jam' ? 'Jam menu' : 'Screen menu', () => context()],
          ['Keyboard shortcuts', shortcutList],
        ],
      ],
    ];
    const headings = Object.fromEntries(groups.map(([name, items]) => [items[0][0], name]));
    menu(
      'Options',
      groups.flatMap(([, items]) =>
        items.map(([label, fn]) => [
          label,
          () => {
            const from = s.page,
              device = panel ? api.page() : null;
            const result = fn();
            if (model().id !== point.id || label === 'Song track') returnPoint = null;
            else if (s.page !== from || device !== (panel ? api.page() : null)) returnPoint = point;
            return result;
          },
        ]),
      ),
      { headings, aliases: commandAliases, layout: 'commands', placeholder: 'Search commands…' },
    );
    surfaceUI.menu.search.focus();
  }
  function shortcutList() {
    menu('Keyboard shortcuts', [
      ['L · Riff library', library],
      ['N · New or next riff', () => (s.page === 'Riff' ? nextOriginal() : startNew())],
      [
        '1 · Pointer',
        () => {
          s.tool = 'Pointer';
        },
      ],
      [
        '2 · Pencil',
        () => {
          s.tool = 'Pencil';
        },
      ],
      ['Space · Play or stop', panelPlay],
      ['Shift R · Record', record],
      ['D · Repeat region', () => repeatRegion()],
      ['Shift D · Make variation', variation],
      ['Home · Return to start', () => api.button('rewind')],
      ['C · Cycle', () => api.button('song-loop')],
      ['⌘ / Ctrl Z · Undo', () => api.button('project-undo')],
      ['⌘ / Ctrl Shift Z · Redo', () => api.button('project-redo')],
      ['⌘ / Ctrl K · Options', options],
    ]);
  }
  function tempo() {
    value('Set BPM', 'Tempo', model().bpm, 30, 300, 1, (v) =>
      edit('set tempo', (p) => (p.bpm = v)),
    );
  }
  function help() {
    menu('Controller help', [
      ['D-pad / arrows: move', context],
      ['Cross / X: place', context],
      ['Shift + arrows: select cells', context],
      ['Delete / Backspace: erase selection', context],
      ['Cmd / Ctrl + K: search commands', context],
      ['Circle / C: menu', context],
      ['Triangle / Esc: back', context],
      ['Start / Space: play', context],
      ['L1 / L: library', context],
      ['R1 / R: riff editor', context],
      ['R2 / P: palette', context],
      ['Select / A: area', context],
    ]);
  }
  function arrangementSizeActions() {
    return [
      [
        'Add channel',
        () =>
          edit('add channel', (p) => {
            if (p.lanes.length >= 24) throw Error('All 24 channels are in use.');
            ensure(p, p.lanes.length, p.bars);
          }),
      ],
      [
        'Add four bars',
        () =>
          edit('extend song', (p) => {
            p.bars = Math.min(maxBars, p.bars + 4);
          }),
      ],
    ];
  }
  function context(cellMenu = false) {
    if (s.page === 'Song' && s.lane >= 24) return masterMenu();
    if (s.page === 'Envelope')
      return menu(
        curves[s.curve].title,
        ['Flat', 'Attack', 'Decay', 'Triangle', 'Add point', 'Delete point', 'Back'].map((k) => [
          k,
          () => curveAction(k),
        ]),
      );
    if (s.page === 'Video') return cueMenu();
    if (s.page === 'Samples') return sampleMenu();
    if (s.page === 'CD') return cdMenu();
    if (s.page === 'Files') return files();
    if (s.page === 'Options') return options();
    if (s.page === 'Jam')
      return menu('Music jam', [
        [
          api.jam.isRecording() ? 'Keep performance' : 'Record jam',
          async () => {
            const result = await api.jamRecord();
            if (result === 'saved') go('Song');
          },
        ],
        ...Array.from({ length: 4 }, (_, i) => [
          'Set ' + (i + 1) + ' assignments',
          () => assignments(i),
        ]),
        ...(api.jam.isRecording()
          ? [
              [
                'Keep as new song',
                async () => {
                  if ((await api.jamRecord(true)) === 'saved') go('Song');
                },
              ],
              [
                'Discard performance',
                () =>
                  menu('Discard recorded performance?', [
                    ['Cancel', () => {}],
                    ['Discard', () => api.jam.discard()],
                  ]),
              ],
            ]
          : []),
        [
          'Cycle button sounds',
          () => {
            if (edit('rotate Jam assignments', rotatePlayers)) api.jam.render();
          },
        ],
        ['Set BPM', tempo],
        ['Song track', () => go('Song')],
      ]);
    if (s.page === 'Riff')
      return menu('Riff editor', [
        ['Sample library', instrumentsMenu],
        [recorder.active() ? 'Keep live recording' : 'Real-time recording', recorder.start],
        ['Note parameters', noteOptions],
        ['AM channel', amRouting],
        ['Audition riff', () => api.previewRiff(riff().id)],
        ['Delete note', remove],
        ['Riff parameters', riffPanel],
        [
          'Edit sample',
          () => {
            go('Samples');
            samplesMenu();
          },
        ],
        ...(s.inst === 'Sample'
          ? []
          : [
              [
                'Record this bar',
                () => {
                  advanced('Voice');
                  api.punch(s.riffId, s.riffBar, s.inst, s.channel);
                },
              ],
            ]),
        ['Song track', () => go('Song')],
      ]);
    const c = selected(),
      items = [
        ['Riff library', () => library()],
        ['Riff palette', () => library(true)],
        ['Riff editor', editRiff],
        ['Create new riff', createRiff],
        ['Duplicate one bar', () => repeatBar(s.lane, s.bar)],
        ['Make variation', variation],
        [
          'Pick up riff',
          () => {
            if (atRiff()) pick(atRiff());
          },
        ],
        [
          'Song controls',
          () =>
            menu('Song controls', [
              [api.looping() ? 'Turn loop off' : 'Loop song', () => api.button('song-loop')],
              ...arrangementSizeActions(),
            ]),
        ],
        ['Area selection', area],
        [
          'Set area bounds',
          () =>
            surfaceUI.form(
              'Set area bounds',
              [
                { label: 'First channel', value: Math.min(24, s.lane + 1), min: 1, max: 24 },
                { label: 'Last channel', value: Math.min(24, s.lane + 1), min: 1, max: 24 },
                { label: 'From bar', value: s.bar + 1, min: 1, max: maxBars },
                { label: 'Through bar', value: s.bar + 1, min: 1, max: maxBars },
              ],
              run(([first, last, from, to]) => {
                s.anchor = { lane: first - 1, bar: from - 1 };
                moveTo(last - 1, to - 1);
                area();
              }),
            ),
        ],
        [
          'Master channels',
          () => {
            s.world = false;
            moveTo(24, s.bar);
            songScreen.root
              .querySelector('.song-row [aria-current]')
              ?.focus({ preventScroll: true });
          },
        ],
        [s.world ? 'Cancel World view' : 'World view', toggleWorld],
      ];
    if (c)
      items.push(
        ['Delete riff', remove],
        [
          'Transpose region',
          () =>
            value('Transpose region', 'Semitones', c.transpose, -48, 48, 1, (v) =>
              edit('transpose region', (p) => {
                p.lanes[owner()].clips.find((x) => x.id === c.id).transpose = v;
              }),
            ),
        ],
        [
          'Duplicate region',
          () => {
            if (!s.selection.has(c.id)) s.selection = new Set([c.id]);
            regions.command('d');
          },
        ],
        [
          'Split after first bar',
          () => edit('split region', (p) => splitRegion(p, p.lanes[owner()].id, c.id, 1)),
        ],
        [
          'Join next region',
          () => edit('join region', (p) => joinNext(p, p.lanes[owner()].id, c.id)),
        ],
        [
          'Change riff volume',
          () =>
            surfaceUI.form(
              'Riff volume',
              [
                { label: 'Start %', value: Math.round(c.gain * 100), min: 0, max: 100 },
                {
                  label: 'End %',
                  value: Math.round((c.gainEnd ?? c.gain) * 100),
                  min: 0,
                  max: 100,
                },
              ],
              run(([start, end]) =>
                edit('riff fade', (p) =>
                  Object.assign(
                    p.lanes[owner()].clips.find((q) => q.id === c.id),
                    { gain: start / 100, gainEnd: end / 100 },
                  ),
                ),
              ),
            ),
        ],
        [
          'Re-record this occurrence',
          () =>
            menu(
              'Record instrument',
              ['Drums', 'Bass', 'Lead', 'Keys', 'Pad', 'Pluck'].map((instrument) => [
                instrument,
                () => {
                  s.armed = s.lane;
                  s.captureInstrument = instrument;
                  api.recordInSong(s.lane, s.bar, 1, instrument);
                },
              ]),
            ),
        ],
      );
    if (clipBuffer?.song === model().id) items.push(['Paste area', pasteBuffer]);
    items.push(
      [
        'Main icons',
        () =>
          menu(
            'Main icons',
            tabs.map((page, i) => [modes[i], () => go(page)]),
          ),
      ],
      [
        'Go to song start',
        () => {
          moveTo(s.lane, 0);
          api.button('rewind');
        },
      ],
      ['Go to song end', () => moveTo(s.lane, model().bars - 1)],
      ['Undo', () => api.button('project-undo')],
      ['Redo', () => api.button('project-redo')],
      ['Help', help],
    );
    if (cellMenu === true) {
      const allowed = [
        'Riff library',
        'Riff editor',
        'Clone riff',
        'Make variation',
        'Pick up riff',
        'Duplicate one bar',
        'Delete riff',
        'Duplicate region',
        'Split after first bar',
        'Join next region',
        'Transpose region',
        'Change riff volume',
        'Re-record this occurrence',
        'Area selection',
        'Paste area',
        'Undo',
      ];
      const commands = items.filter(([label]) => allowed.includes(label));
      if (c) {
        if (!s.selection.has(c.id)) s.selection = new Set([c.id]);
        commands.unshift(
          ['Cut regions', () => regions.command('x')],
          ['Copy regions', () => regions.command('c')],
        );
      }
      if (regions.canPaste()) commands.unshift(['Paste regions', () => regions.command('v')]);
      if (!c) commands.unshift(['Place selected riff', paste]);
      const groups = [
        [
          'Edit',
          [
            'Place selected riff',
            'Cut regions',
            'Copy regions',
            'Paste regions',
            'Delete riff',
            'Undo',
          ],
        ],
        [
          'Riff',
          [
            'Riff editor',
            'Riff library',
            'Clone riff',
            'Change riff volume',
            'Re-record this occurrence',
          ],
        ],
        ['Region', allowed],
      ];
      const ordered = [],
        headings = {};
      for (const [group, names] of groups) {
        const rows = names
          .map((name) => commands.find((item) => item[0] === name))
          .filter((item) => item && !ordered.includes(item));
        if (rows.length) headings[rows[0][0]] = group;
        ordered.push(...rows);
      }
      menu('Channel ' + digits(s.lane + 1, 2) + ' · Bar ' + digits(s.bar + 1), ordered, {
        layout: 'cell',
        headings,
      });
    } else menu('Song track', items);
  }
  function toggleWorld() {
    s.world = !s.world;
    if (s.world) s.lane = Math.min(s.lane, laneCount - 1);
    s.firstLane = s.firstBar = 0;
  }
  function riffPanel() {
    if (riff()) api.selectRiff(riff().id, s.channel, s.riffBar);
    advanced('Riff');
  }
  function advanced(next) {
    if (!api.canLeave()) return;
    if (recorder.active()) recorder.finish();
    else recorder.cancel();
    surfaceUI.close();
    api.stopPreview();
    setPanel(true);

    api.nav(next);
    draw();
  }
  function open() {
    if (!api.canLeave()) return;
    surfaceUI.host.hidden = false;
    document.body.classList.add('ps-mode');
    go('Song');
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }
  function reset() {
    returnPoint = null;
    regions.reset();
    picker.reset();
    newBrush = false;
    pickedId = model().riffs[0]?.id ?? null;
    s.armed = s.cellRange = s.rulerBar = null;
    s.tool = 'Pointer';
    s.riffId = null;
    s.sampleId = null;
    s.bar = s.lane = s.firstBar = s.firstLane = s.videoLane = 0;
    s.anchor = s.keyboardAnchor = s.noteAnchor = null;
    s.world = false;
    useRiff(model().riffs[0]?.id);
  }
  function back() {
    if (surfaceUI.menu) {
      surfaceUI.close();
      api.stopPreview();
      return draw();
    }
    if (s.anchor || s.pasteArea) {
      s.pasteArea = null;
      s.anchor = null;
      return draw();
    }
    if (s.page === 'Envelope') {
      s.page = 'Riff';
      return draw();
    }
    if (s.page === 'CD' && api.cd.recording()) return api.cd.stop();
    if (returnPoint) return returnEditor();
    if (s.page !== 'Song') go('Song');
    else context();
  }
  function historyAction(redo = false) {
    if (api.inlineRecording()) return api.takeAction(redo ? 'redo' : 'undo');
    api.button(redo ? 'project-redo' : 'project-undo');
  }
  function returnToStart() {
    if (!api.canLeave()) return;
    moveTo(s.lane, 0);
    api.button('rewind');
  }
  function panelPlay() {
    const take = api.inlineRecording();
    if (take) {
      if (take.mode === 'recording') return api.takeAction('finish');
      if (take.mode === 'review') return api.takeAction('hear');
      return;
    }
    if (!panel && s.page === 'Jam' && api.jam.sounding()) {
      if (api.jam.isRecording()) return record();
      api.stop();
      return api.jam.discard();
    }
    if (recorder.active()) return recorder.finish();
    if (api.canLeave()) api.play(Math.min(s.bar, model().bars - 1));
  }
  function play() {
    const m = surfaceUI.menu;
    if (m) {
      if (m.audition) m.audition(m.index);
      return;
    }
    if (s.page === 'Jam') return context();
    if (s.page === 'Samples') return ctl('audition').click();
    if (s.page === 'CD') return api.cd.toggle();
    if (recorder.active()) return recorder.finish();
    if (s.page === 'Riff' || s.page === 'Envelope') return riff() && api.previewRiff(riff().id);
    api.play(Math.min(s.bar, model().bars - 1));
  }
  function confirm() {
    const m = surfaceUI.menu;
    if (m) return m.form ? m.confirm() : m.rows[m.index]?.click();
    if (s.page === 'Song') {
      if (s.lane >= 24) return masterMenu();
      if (s.anchor) return area();
      if (s.pasteArea === 'Song') return pasteBuffer();
      const c = selected();
      if (c) {
        s.riffId = c.riff;
        return say('Picked riff  ·  ' + riff().name);
      }
      return paste();
    }
    if (s.page === 'Video')
      return s.anchor ? videoArea() : s.pasteArea === 'Video' ? pasteVideo() : cueMenu();
    if (s.page === 'Files') return loadSlot();
    if (s.page === 'Riff') return noteClick(s.pitch, s.step);
    return context();
  }
  function move(dx, dy, extend = false) {
    s.followCursor = true;
    const m = surfaceUI.menu;
    if (m) {
      if (m.form) return m.move(dx, dy);
      if (dx && m.side) m.side(dx);
      else surfaceUI.focus(m.index + (dy || dx));
      return;
    }
    if (s.page === 'Envelope') {
      const f = curves[s.curve],
        points = structuredClone(note()?.[s.curve] ?? defaultPoints(s.curve));
      s.point = clamp(s.point + dx, 0, points.length - 1);
      if (dy) {
        points[s.point][1] = clamp(points[s.point][1] - (dy * (f.max - f.min)) / 32, f.min, f.max);
        setPoints(points);
      }
    } else if (s.page === 'Riff') {
      s.noteAnchor = extend
        ? (s.noteAnchor ?? { pitch: s.pitch, at: s.riffBar * 16 + s.step })
        : null;
      const fromGrid = document.activeElement?.closest('.work-roll');
      const pos = clamp(s.riffBar * 16 + s.step + dx, 0, (riff()?.bars ?? 1) * 16 - 1);
      if (heldNote && dx) heldNote.length = Math.max(1, pos - heldNote.step + 1);
      s.step = pos % 16;
      s.riffBar = Math.floor(pos / 16);
      s.pitch = clamp(s.pitch - dy, 0, 127);
      s.oct = Math.floor(s.pitch / 12);
      draw();
      if (fromGrid)
        songScreen.root.querySelector('.work-roll [data-step][aria-pressed=true]')?.focus();
    } else if (s.page === 'Files') {
      s.slot = clamp(s.slot + dx + dy * 5, s.bank * 15, s.bank * 15 + 14);
    } else if (s.page === 'Samples') {
      const info = api.sample.snapshot();
      if (info) {
        const modes = ['Cursor', 'Start', 'End', 'Loop point'];
        if (dy) s.marker = modes[clamp(modes.indexOf(s.marker) + dy, 0, 3)];
        if (dx) {
          const ref = {
            Start: info.current.start,
            End: info.current.end,
            Cursor: info.cursor,
            'Loop point': info.current.loopPoint ?? info.current.start,
          }[s.marker];
          api.sample.mark(
            s.marker,
            clamp(
              ref + dx * Math.max(1, Math.floor((info.last - info.first) / 280)),
              info.first,
              info.last,
            ),
          );
        }
      }
    } else {
      const gridFocus = s.page === 'Song' && document.activeElement?.closest('.song-scroll');
      if (s.page === 'Song') {
        const lane = clamp(s.lane + dy, 0, s.world ? 23 : 27);
        const bar = clamp(s.bar + dx, 0, maxBars - 1);
        s.cellRange = s.rulerBar = null;
        s.keyboardAnchor = extend ? (s.keyboardAnchor ?? { lane: s.lane, bar: s.bar }) : null;
        const start = s.keyboardAnchor ?? { lane, bar };
        regions.marquee(start.lane, start.bar, lane, bar, false);
      } else {
        s.keyboardAnchor =
          extend && s.page === 'Video'
            ? (s.keyboardAnchor ?? { lane: s.videoLane, bar: s.bar })
            : null;
        moveTo((s.page === 'Video' ? s.videoLane : s.lane) + dy, s.bar + dx);
      }
      if (gridFocus)
        songScreen.root.querySelector('.song-row [aria-current]')?.focus({ preventScroll: true });
    }
    draw();
  }
  function fileBank(index) {
    s.fileDisc = index === -1;
    s.bank = s.fileDisc ? 0 : index;
    s.slot = s.bank * 15;
    draw();
  }
  function trackClick(lane, bar, act, shift = false, tool = s.tool) {
    s.cellRange = s.rulerBar = null;
    s.keyboardAnchor = null;
    moveTo(lane, bar, false);
    if (!act) return;
    if (s.page === 'Song' && lane >= 24) return masterMenu();
    if (s.anchor) return area();
    if (s.pasteArea === s.page) return s.page === 'Video' ? pasteVideo() : pasteBuffer();
    if (s.page === 'Video') return cueMenu();
    if (selected()) {
      if (tool === 'Pencil') return say('Choose an empty span to draw here.');
      const id = selected().id;
      if (!shift) s.selection.clear();
      if (shift && s.selection.has(id)) s.selection.delete(id);
      else s.selection.add(id);
      s.riffId = selected().riff;
      return draw();
    }
    if (!shift) s.selection.clear();
    if (tool === 'Pencil') {
      paste();
      if (selected()) s.selection.add(selected().id);
    }
    draw();
  }
  let savedTool;
  window.addEventListener('keydown', (e) => {
    if (
      e.key !== 'Meta' ||
      e.repeat ||
      savedTool ||
      panel ||
      surfaceUI.menu ||
      !['Song', 'Riff'].includes(s.page) ||
      e.target.closest?.('input,select,textarea,dialog')
    )
      return;
    savedTool = s.tool;
    s.tool = s.tool === 'Pointer' ? 'Pencil' : 'Pointer';
    draw();
  });
  function releaseTool() {
    if (!savedTool) return;
    s.tool = savedTool;
    savedTool = null;
    draw();
  }
  window.addEventListener('keyup', (e) => {
    if (e.key === 'Meta') releaseTool();
  });
  window.addEventListener('blur', releaseTool);
  let noteClipboard;
  function editNote(pitch, step, index, dy, dx, resize, copy) {
    s.noteAnchor = null;
    const r = riff(),
      at = step,
      old = r.notes[index];
    if (!old && s.tool === 'Pointer') {
      s.pitch = pitch;
      s.step = step % 16;
      s.riffBar = Math.floor(step / 16);
      return draw();
    }
    if (!dx && !dy && old) {
      s.pitch = pitch;
      s.step = step % 16;
      s.riffBar = Math.floor(step / 16);
      api.audition(old);
      return draw();
    }
    const n = old ? structuredClone(old) : { ...pitchNote(pitch), step: at, length: 1 };
    if (!old) {
      n.step = at + Math.min(0, dx);
      n.length = 1 + Math.abs(dx);
    } else if (resize) n.length = clamp(n.length + dx, 1, r.bars * 16 - n.step);
    else {
      n.step = clamp(n.step + dx, 0, r.bars * 16 - n.length);
      n.pitch = clamp(n.pitch + dy, 0, 127);
    }
    if (
      edit(old ? 'edit note' : 'draw note', (p) => {
        const notes = p.riffs.find((q) => q.id === r.id).notes;
        if (
          notes.some(
            (q, i) =>
              (copy || i !== index) &&
              q.pitch === n.pitch &&
              q.instrument === n.instrument &&
              (q.channel ?? 0) === (n.channel ?? 0) &&
              q.step < n.step + n.length &&
              n.step < q.step + q.length,
          )
        )
          throw Error('A note already occupies those steps.');
        if (old && !copy) notes[index] = n;
        else notes.push(n);
      })
    ) {
      s.pitch = n.pitch;
      s.step = n.step % 16;
      s.riffBar = Math.floor(n.step / 16);
      s.oct = Math.floor(n.pitch / 12);
      api.audition(n);
    }
    draw();
  }
  function noteCommand(key) {
    const r = riff();
    if (!r) return;
    const at = s.riffBar * 16 + s.step;
    const picked = s.noteAnchor ? notesInRange(r, s.noteAnchor, at) : note() ? [note()] : [];
    if (key === 'c' || key === 'x') {
      if (!picked.length) return;
      noteClipboard = { owner: model().id, notes: structuredClone(picked) };
      if (key === 'x') remove();
      return;
    }
    const notes =
      key === 'd' ? picked : noteClipboard?.owner === model().id ? noteClipboard.notes : [];
    if (!notes.length) return;
    const first = Math.min(...notes.map((n) => n.step)),
      low = Math.min(...notes.map((n) => n.pitch));
    const dx = key === 'd' ? Math.max(...notes.map((n) => n.step + n.length)) - first : at - first;
    const dy = key === 'd' ? 0 : s.pitch - low;
    const copies = notes.map((n) => ({
      ...structuredClone(n),
      channel: s.channel ?? 0,
      step: n.step + dx,
      pitch: n.pitch + dy,
    }));
    if (copies.some((n) => n.step + n.length > r.bars * 16 || n.pitch > 127))
      return say('The notes need more room in this riff.');
    if (
      edit('copy notes', (song) => {
        const dest = song.riffs.find((q) => q.id === r.id);
        for (const n of copies) {
          if (
            dest.notes.some(
              (q) =>
                q.instrument === n.instrument &&
                (q.channel ?? 0) === n.channel &&
                q.pitch === n.pitch &&
                q.step < n.step + n.length &&
                n.step < q.step + q.length,
            )
          )
            throw Error('A note already occupies those steps.');
          dest.notes.push(n);
        }
      })
    ) {
      const n = copies[0];
      s.noteAnchor = null;
      s.inst = n.instrument;
      s.sampleId = n.sampleId;
      s.riffBar = Math.floor(n.step / 16);
      s.step = n.step % 16;
      s.pitch = n.pitch;
      s.oct = Math.floor(n.pitch / 12);
      api.audition(n);
      draw();
    }
  }
  function toggleTrackMix(lane, key) {
    edit(
      key + ' track',
      (p) => {
        ensure(p, lane, p.bars);
        const mix = p.lanes[lane].mix;
        mix[key] = !mix[key];
      },
      Boolean(model().lanes[lane]),
    );
  }
  function trackActions(lane, point) {
    if (api.inlineRecording()) return;
    s.selection.clear();
    trackClick(lane, s.bar, false);
    if (point) surfaceUI.anchor(point);
    if (lane >= laneCount) return masterMenu();
    const track = model().lanes[lane];
    menu('Track ' + digits(lane + 1, 2), [
      [track?.mix.mute ? 'Unmute track' : 'Mute track', () => toggleTrackMix(lane, 'mute')],
      [track?.mix.solo ? 'Unsolo track' : 'Solo track', () => toggleTrackMix(lane, 'solo')],
      [s.armed === lane ? 'Disarm recording' : 'Arm for recording', () => armLane(lane)],
      [
        'Rename track',
        () =>
          surfaceUI.form(
            'Rename track',
            [
              {
                label: 'Track name',
                type: 'text',
                value: track?.name ?? 'Channel ' + digits(lane + 1, 2),
                maxLength: 100,
              },
            ],
            run(([name]) =>
              edit('rename track', (p) => {
                ensure(p, lane, p.bars);
                p.lanes[lane].name = name;
              }),
            ),
          ),
      ],
      ...(track
        ? [
            [
              'Open in mixer',
              () => {
                api.selectLane(lane);
                advanced('Mixer');
              },
            ],
          ]
        : []),
    ]);
  }
  function armLane(lane) {
    if (api.inlineRecording() || lane >= laneCount) return;
    s.armed = s.armed === lane ? null : lane;
    const item = clipAt(model(), lane, s.bar);
    const r = model().riffs.find((r) => r.id === item?.riff);
    s.captureInstrument =
      r?.notes.find(
        (n) =>
          (n.channel ?? 0) === lane - ownerAt(model(), lane, s.bar) && n.instrument !== 'Sample',
      )?.instrument ?? 'Drums';
    moveTo(lane, s.bar);
  }
  function repeatBar(lane, bar) {
    let copy;
    if (
      edit('duplicate bar', (song) => {
        copy = duplicateBar(song, lane, bar);
      })
    ) {
      s.selection = new Set([copy.id]);
      s.cellRange = null;
      s.rulerBar = bar + 1;
      moveTo(lane, bar + 1);
    }
  }
  function clearRange() {
    const a = s.cellRange ?? { lane: s.lane, bar: s.bar };
    edit('clear bars', (song) =>
      clearCells(
        song,
        Math.min(a.lane, s.lane),
        Math.max(a.lane, s.lane),
        Math.min(a.bar, s.bar),
        Math.max(a.bar, s.bar),
      ),
    );
    s.selection.clear();
    s.cellRange = s.keyboardAnchor = null;
  }
  function regionTakes() {
    const c = selected(),
      lane = owner();
    const takes =
      c?.takeFolder?.filter((t) => t.notes || model().riffs.some((r) => r.id === t.riff)) ?? [];
    if (!takes.length) return;
    menu(
      'Region takes',
      takes
        .map((t, i) => [
          'Take ' + (i + 1) + ' · ' + t.instrument + ' · Bar ' + (c.bar + t.bar + 1),
          () =>
            edit('restore region take', (song) => {
              const clip = song.lanes[lane].clips.find((q) => q.id === c.id);
              restoreRegionTake(song, lane, clip, t);
            }),
        ])
        .reverse(),
    );
  }
  function record() {
    const here = panel ? api.page() : s.page;
    if (here === 'Song') {
      const current = api.inlineRecording();
      if (current)
        return api.takeAction(
          current.mode === 'review' ? 'accept' : current.mode === 'recording' ? 'finish' : 'cancel',
        );
      const lane = s.armed ?? s.lane,
        range = api.cycleRange();
      const cycle =
        s.cellRange && lane === s.lane && s.cellRange.lane === lane
          ? { first: Math.min(s.bar, s.cellRange.bar), end: Math.max(s.bar, s.cellRange.bar) + 1 }
          : range && s.bar >= range.first && s.bar < range.end
            ? range
            : null;
      if (lane >= laneCount) return say('Select an instrument channel to record.');
      if (s.armed === null) armLane(lane);
      const first = cycle?.first ?? s.bar;
      moveTo(lane, first);
      return api.recordInSong(lane, first, cycle ? cycle.end - first : 1, s.captureInstrument);
    }
    if (here === 'Jam')
      return Promise.resolve(api.jamRecord()).then((result) => {
        if (result === 'saved') go('Song');
      });
    if (here === 'CD') return api.cd.markRecording();
    if (here === 'Samples') return ctl('record').click();
    if (here === 'Riff' && panel) {
      if (!api.selectedRiff()) return say('Choose a riff first.');
      return api.punchSelected();
    }
    if (here === 'Riff') {
      if (!riff()) return say('Choose a riff first.');
      return recorder.active() ? recorder.finish() : recorder.start();
    }
    if (here !== 'Voice') {
      if (!api.canLeave()) return;
      advanced('Voice');
    }
    document.querySelector('#tools [data-symbol="record"],#tools .recording')?.click();
  }
  const ui = {
    s,
    optionActions,
    editNote,
    selectNotes(pitch, step, endPitch, endStep, extend) {
      if (!extend || !s.noteAnchor) s.noteAnchor = { pitch, at: step };
      s.pitch = endPitch;
      s.step = endStep % 16;
      s.riffBar = Math.floor(endStep / 16);
      draw();
      songScreen.root.querySelector('.work-roll [data-step][aria-pressed=true]')?.focus();
    },
    cd: api.cd,
    videoFrame: api.videoFrame,
    riffPanel,
    createRiff,
    instrumentsMenu,
    auditionRiff: () => riff() && api.previewRiff(riff().id),
    videoParams: () => {
      api.selectVideo(s.bar, s.videoLane);
      advanced('Video');
    },
    devices: {
      'Voice recorder': () => advanced('Voice'),
      'Channel mixer': () => {
        api.selectLane(s.lane);
        advanced('Mixer');
      },
      'Sample editor': () => advanced('Samples'),
      'Riff editor': editRiff,
      'Video track': () => go('Video'),
    },

    get song() {
      return model();
    },
    riff,
    note,
    trackClick,
    goBar: (b) => moveTo(s.page === 'Video' ? s.videoLane : s.lane, b),
    goLane: (l) => moveTo(l, s.bar),
    cueMenu,
    context,
    assignments,
    fileList,
    fileBank,
    loadSlot,
    files,
    chooseSlot: (i) => {
      s.slot = i;
      draw();
    },
    saveSlot: fileOps.save,
    exportFile: () => api.button('project-save'),
    importFile: () => api.button('project-open'),
    sampleField,
    samplesMenu,
    jam: api.jam,
    sample: api.sample,
    noteClick,
    envelope,
    plotPoint,
    curveAction,
    chooseChannel: (i, bar = s.riffBar) => {
      s.noteAnchor = null;
      s.channel = i;
      const n = riff()?.notes.find(
        (n) => (n.channel ?? 0) === i && n.step < (bar + 1) * 16 && n.step + n.length > bar * 16,
      );
      s.step = n ? Math.max(0, n.step - bar * 16) : 0;
      if (n) {
        s.inst = n.instrument;
        s.pitch = n.pitch;
        s.oct = Math.floor(n.pitch / 12);
        s.sampleId = n.sampleId;
      }
      draw();
    },
    voice: (i) => {
      voice(i);
      draw();
    },
    param,
    notePreview: (p) => api.audition(pitchNote(p)),
    mark: (f) => {
      api.sample.mark(s.marker, f);
      draw();
    },
    octave: (o) => {
      s.noteAnchor = null;
      s.oct = o;
      s.pitch = Math.min(127, o * 12 + (s.pitch % 12));
      draw();
    },
    riffPage: (b) => {
      s.noteAnchor = null;
      s.riffBar = clamp(b, 0, (riff()?.bars ?? 1) - 1);
      draw();
      const scroll = songScreen.root.querySelector('.work-grid-scroll');
      const cell = scroll?.querySelector('[data-step="' + s.riffBar * 16 + '"]');
      if (cell) scroll.scrollLeft = s.riffBar * 16 * cell.getBoundingClientRect().width;
    },
  };
  editorController(open);
  const songScreen = songView(surfaceUI.frame, {
    back: () =>
      returnPoint
        ? returnEditor()
        : panel
          ? go({ Riff: 'Riff', Samples: 'Samples', Video: 'Video' }[api.page()] ?? 'Song')
          : back(),
    decks: (host) => workDeck(host, ui),
    tool: run((tool) => {
      s.tool = tool;
    }),
    home: run(returnToStart),
    record: run(record),
    undo: run(() => historyAction()),
    redo: run(() => historyAction(true)),
    cycle: run(() => api.button('song-loop')),
    looping: api.looping,
    trackActions: run(trackActions),
    trackMix: run(toggleTrackMix),
    channelLevel: api.channelLevel,
    repeatBar: run(repeatRegion),
    clearRange: run(clearRange),
    regionTakes: run(regionTakes),
    chooseCapture: run(() =>
      menu(
        'Record instrument',
        ['Drums', 'Lead', 'Bass', 'Keys', 'Pad', 'Pluck'].map((k) => [
          k,
          () => {
            s.captureInstrument = k;
          },
        ]),
      ),
    ),
    takeAction: run(api.takeAction),
    seekBar: run((bar) => {
      if (api.inlineRecording()) return;
      s.rulerBar = bar;
      s.cellRange = null;
      moveTo(s.lane, bar);
      api.seek(Math.min(bar, model().bars - 1));
    }),
    setCycle: run((first, end) => {
      if (api.inlineRecording()) return;
      s.rulerBar = first;
      s.cellRange = null;
      moveTo(s.lane, first);
      api.setCycle(first, end);
    }),
    recording: () =>
      recorder.active() ||
      api.jam.isRecording() ||
      api.cd.recording() ||
      document.querySelector('#tools .recording') !== null ||
      ctl('record').classList.contains('recording'),
    drawRiff: run(drawPicked),
    pickRegion: run((lane, bar) => {
      const c = clipAt(model(), lane, bar);
      if (c) pick(model().riffs.find((r) => r.id === c.riff));
    }),
    paintPreview: (lane, first, last) =>
      !newBrush && brush() ? paintSlots(model(), lane, first, last, brush()) : [],
    marquee: run((...args) => {
      s.cellRange = s.keyboardAnchor = { lane: args[0], bar: args[1] };
      regions.marquee(...args);
    }),

    tempo: run(() => {
      if (!panel || api.canLeave()) tempo();
    }),
    play: run(panelPlay),
    menu: run((position) => {
      surfaceUI.anchor(position);
      context(Boolean(position));
    }),
    drop: run(regions.drag),
    dropRiff: run((id, lane, bar) => {
      const r = model().riffs.find((r) => r.id === id) ?? catalogRiff(id);
      if (lane >= laneCount || !r) return;
      surfaceUI.close();
      pick(r);
      drawPicked(lane, bar, bar);
    }),
    library: run(() => library()),
    newRiff: run(startNew),
    next: run(nextOriginal),
    repeat: run(() => repeatRegion()),
    variation: run(variation),
    options: run(options),
    world: run(toggleWorld),
    track: run(trackClick),
    edit: run(editRiff),
  });
  surfaceUI.host.addEventListener('console-back', run(back));
  function draw() {
    if (surfaceUI.host.hidden) return;
    const p = model(),
      pos = api.position(),
      playing = pos !== null;
    if (lastSong !== p) {
      if (lastSong && lastSong.id !== p.id) reset();
      clock = conductor(p);
      lastSong = p;
    }
    s.take = api.inlineRecording();
    s.jamRunning = !panel && s.page === 'Jam' && api.jam.sounding();
    s.jamTime = s.jamRunning ? api.jam.elapsed() : null;
    s.jamBeat = s.jamRunning ? api.jam.beat() : -1;
    s.cycle = api.cycleRange();
    s.playhead = s.take ? s.take.first + s.take.progress * s.take.count : pos;
    s.voiceDisplay = panel && api.page() === 'Voice' ? api.voiceState() : null;
    s.brushName = newBrush ? 'New riff' : (brush()?.name ?? 'Choose riff');
    s.linkCount = riff() ? useCount(riff().id) : 0;
    s.hasRegion = Boolean(selected()) && (s.page !== 'Riff' || selected().riff === s.riffId);
    s.hasTakes = Boolean(selected()?.takeFolder?.length);
    const copied = noteClipboard?.owner === p.id ? noteClipboard.notes.length : 0;
    s.clipboardLabel =
      s.page === 'Riff'
        ? copied
          ? 'Clipboard · ' + copied + (copied === 1 ? ' note' : ' notes')
          : ''
        : regions.clipboardLabel();
    const status =
      performance.now() < messageUntil
        ? message
        : s.page === 'CD' && api.cd.recording()
          ? 'Recording sample'
          : (s.page === 'Samples' && api.sample.control('status').textContent) ||
            (s.page === 'CD' && api.cd.status.textContent) ||
            hover ||
            (s.page === 'Envelope'
              ? curves[s.curve].title
              : s.page === 'Riff'
                ? recorder.active()
                  ? 'Recording · Cross to play · Start to keep'
                  : 'Paste note'
                : s.page === 'Samples'
                  ? 'Edit sample'
                  : s.world && s.page === 'Song'
                    ? 'World view'
                    : s.anchor
                      ? 'Select area'
                      : actions[s.tab]);
    const detail =
      s.page === 'Samples'
        ? api.sample.snapshot()?.current.name
        : s.page === 'Riff'
          ? s.inst
          : (atRiff() ?? riff())?.name;
    songScreen.render({
      panel: panel ? api.page() : null,
      samples: api.samples().length,
      song: p,
      s,
      pos,
      clock,
      detail,
      status: performance.now() < messageUntil || s.anchor || s.pasteArea ? status : '',
    });
    s.followCursor = false;
  }
  let timelinePlaying = false;
  function tick(now) {
    if (surfaceUI.host.hidden) return;
    const onTimeline = !document.hidden && !panel && s.page === 'Song' && !s.take;
    const pos = document.hidden ? null : api.position();
    if (onTimeline) {
      s.playhead = pos;
      songScreen.updateHead(pos);
    }
    if (now - frame >= 65) {
      frame = now;
      if (!document.hidden) {
        gamepad(now);
        if (!panel && s.page === 'Song') songScreen.updateLevels();
        const expired = messageUntil && now >= messageUntil;
        const take = s.take || api.inlineRecording();
        if (onTimeline && model() === lastSong && !recorder.active() && !take && !expired) {
          if (pos !== null || timelinePlaying) songScreen.updateTransport(lastSong, s, pos, clock);
        } else if (
          (panel && ['Voice', 'Samples'].includes(api.page())) ||
          take ||
          recorder.active() ||
          pos !== null ||
          s.page === 'Jam' ||
          s.page === 'Samples' ||
          s.page === 'CD' ||
          expired
        ) {
          if (now >= messageUntil) messageUntil = 0;
          draw();
        }
        timelinePlaying = onTimeline && pos !== null;
      }
    }
    raf = requestAnimationFrame(tick);
  }
  const bindings = {
    ArrowLeft: () => move(-1, 0),
    ArrowRight: () => move(1, 0),
    ArrowUp: () => move(0, -1),
    ArrowDown: () => move(0, 1),
    x: confirm,
    Enter: confirm,
    c: context,
    ContextMenu: context,
    Escape: back,
    Backspace: remove,
    Delete: remove,
    l: () => library(),
    r: editRiff,
    p: () => library(true),
    a: area,
    ' ': () => (surfaceUI.menu ? play() : panelPlay()),
  };
  function key(e) {
    if (e.isComposing) return;
    if (
      (e.metaKey || e.ctrlKey) &&
      e.key.toLowerCase() === 'k' &&
      !document.querySelector('dialog[open]')
    ) {
      e.preventDefault();
      options();
      return;
    }
    if (e.target.closest('[role=scrollbar]') && e.key !== ' ') return;
    const toolbar = e.target.closest('[role=toolbar]');
    if (toolbar && ['ArrowRight', 'ArrowLeft'].includes(e.key) && !surfaceUI.menu) {
      const keys = [...toolbar.querySelectorAll('button:not(:disabled)')].filter(
        (b) => b.getClientRects().length,
      );
      const at = keys.indexOf(e.target.closest('button'));
      if (at >= 0) {
        e.preventDefault();
        keys[(at + keys.length + (e.key === 'ArrowRight' ? 1 : -1)) % keys.length].focus();
        return;
      }
    }
    if (surfaceUI.menu && e.target.closest('.picker-controls') && e.key !== 'Escape') return;
    if (surfaceUI.menu?.searchKey?.(e)) return;
    if (surfaceUI.menu && e.target.closest('dialog[open] .ps-popup')) {
      if (e.key === 'Tab' || e.target.closest('.song-close')) return;
      const action = {
        Escape: back,
        ArrowDown: () => move(0, 1),
        ArrowUp: () => move(0, -1),
        Enter: confirm,
      }[e.key];
      if (action) {
        e.preventDefault();
        run(action)();
      }
      return;
    }
    const editingText = e.target.isContentEditable || e.target.closest('input,select,textarea');
    if (!editingText && !surfaceUI.menu && !panel && !document.querySelector('dialog[open]')) {
      const k = e.key.toLowerCase();
      if (!e.metaKey && !e.ctrlKey && !e.altKey && ['Song', 'Riff'].includes(s.page)) {
        const fn =
          k === 'n'
            ? s.page === 'Riff'
              ? nextOriginal
              : startNew
            : k === 'd'
              ? e.shiftKey
                ? variation
                : () => repeatRegion()
              : k === 'r' && e.shiftKey
                ? record
                : k === 'c'
                  ? () => api.button('song-loop')
                  : k === 'home'
                    ? () => {
                        moveTo(s.lane, 0);
                        api.button('rewind');
                      }
                    : null;
        if (fn) {
          e.preventDefault();
          if (!e.repeat && !api.inlineRecording()) run(fn)();
          return;
        }
      }
      if (
        s.page === 'Song' &&
        (s.cellRange || s.rulerBar === s.bar) &&
        ['delete', 'backspace'].includes(k) &&
        s.lane < laneCount
      ) {
        e.preventDefault();
        run(clearRange)();
        return;
      }
      if (
        ['Song', 'Riff'].includes(s.page) &&
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        ['x', 'c', 'v', 'd'].includes(k)
      ) {
        e.preventDefault();
        if (!e.repeat)
          run(() => {
            if (s.page === 'Song' && k === 'd' && s.rulerBar === s.bar) return repeatRegion();
            return s.page === 'Song' ? regions.command(k) : noteCommand(k);
          })();
        return;
      }
      if (
        s.page === 'Song' &&
        !e.metaKey &&
        !e.ctrlKey &&
        ['delete', 'backspace'].includes(k) &&
        s.selection.size &&
        Math.max(s.lane, s.keyboardAnchor?.lane ?? 0) < 24
      ) {
        e.preventDefault();
        run(() => regions.command('delete'))();
        return;
      }
      if (['Song', 'Riff'].includes(s.page) && !e.metaKey && !e.ctrlKey && ['1', '2'].includes(k)) {
        e.preventDefault();
        s.tool = k === '1' ? 'Pointer' : 'Pencil';
        draw();
        return;
      }
    }
    if (
      !editingText &&
      !surfaceUI.menu &&
      !panel &&
      !document.querySelector('dialog[open]') &&
      (e.metaKey || e.ctrlKey) &&
      !e.altKey &&
      ['z', 'y'].includes(e.key.toLowerCase())
    ) {
      e.preventDefault();
      if (!e.repeat) historyAction(e.shiftKey || e.key.toLowerCase() === 'y');
      return;
    }
    if (
      surfaceUI.host.hidden ||
      document.querySelector('dialog[open]') ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey
    )
      return;
    if (!surfaceUI.menu && editingText) return;
    if (e.target.closest('[role="scrollbar"]') && e.key !== ' ') return;
    if (panel && !surfaceUI.menu) {
      if (e.key === ' ' && !e.target.closest('summary')) {
        e.preventDefault();
        if (!e.repeat) panelPlay();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (returnPoint) returnEditor();
        else go('Song');
      }
      return;
    }
    if (
      e.shiftKey &&
      !surfaceUI.menu &&
      e.key.startsWith('Arrow') &&
      ['Song', 'Riff', 'Video'].includes(s.page)
    ) {
      const [dx, dy] = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }[e.key];
      e.preventDefault();
      move(dx, dy, true);
      return;
    }
    if (surfaceUI.menu && e.key === 'Backspace') {
      e.preventDefault();
      back();
      return;
    }
    if (e.key === 'Enter' && e.target.closest('.console-rail button')) return;
    if (
      surfaceUI.menu &&
      e.target.closest('.song-close, .ps-popup header button') &&
      ['Enter', ' '].includes(e.key)
    )
      return;
    if (surfaceUI.menu?.form && e.key !== 'Escape') return;
    if (
      surfaceUI.menu &&
      ![
        'Escape',
        'Backspace',
        'Enter',
        'x',
        ' ',
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
      ].includes(e.key)
    ) {
      if (bindings[e.key]) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      return;
    }
    if (
      s.page === 'Riff' &&
      !surfaceUI.menu &&
      (e.key === 'x' || (e.key === 'Enter' && !e.target.closest('button')))
    ) {
      e.preventDefault();
      if (!e.repeat) pressNote();
      return;
    }
    if (e.key === 'Enter' && e.target.closest('.song-console button') && !surfaceUI.menu) return;
    if (s.page === 'Jam' && !surfaceUI.menu && /^[qwer]$/i.test(e.key)) return;
    const f = bindings[e.key] ?? bindings[e.key.toLowerCase()];
    if (!f) return;
    e.preventDefault();
    if (e.repeat && !e.key.startsWith('Arrow')) return;
    e.stopImmediatePropagation();
    run(f)();
  }
  function gamepad(now) {
    if ((panel && !surfaceUI.menu) || document.querySelector('dialog[open]')) {
      held.clear();
      return;
    }
    const pads = Array.from(navigator.getGamepads?.() ?? []);
    if (s.page === 'Jam' && !surfaceUI.menu) {
      const i = pads.findIndex((g) => g?.buttons[8]?.pressed);
      if (i >= 0) {
        s.jamMenuBank = i;
      }
    }
    const pad = (s.page === 'Jam' ? pads[s.jamMenuBank ?? 0] : null) ?? pads.find(Boolean);
    if (!pad) {
      held.clear();
      return;
    }
    const down = new Set(pad.buttons.flatMap((b, i) => (b.pressed ? [i] : [])));
    const commands = {
      0: confirm,
      1: context,
      2: remove,
      3: back,
      4: () => library(),
      5: editRiff,
      7: () => library(true),
      8: area,
      9: play,
      12: () => move(0, -1),
      13: () => move(0, 1),
      14: () => move(-1, 0),
      15: () => move(1, 0),
    };
    if (held.has(0) && !down.has(0)) releaseNote();
    for (const i of down) {
      if (
        surfaceUI.menu &&
        ![0, 3, 9, 12, 13, 14, 15, ...(surfaceUI.menu.form ? [4, 5] : [])].includes(i)
      )
        continue;
      if (s.page === 'Jam' && !surfaceUI.menu && i !== 8) continue;
      if (!held.has(i) || (i >= 12 && now >= repeatAt)) {
        let f = s.page === 'Jam' && i === 8 ? context : commands[i];
        if (surfaceUI.menu?.form && (i === 4 || i === 5))
          f = () => surfaceUI.menu.cursor(i === 4 ? -1 : 1);
        if (!surfaceUI.menu && s.page === 'Riff') {
          if (i === 0) f = pressNote;
          if (i === 6) f = () => ui.chooseChannel(((s.channel ?? 0) + 1) % (riff().channels ?? 1));
          if (i === 7) f = noteOptions;
        }
        if (f) run(f)();
        if (i >= 12) repeatAt = now + (held.has(i) ? 110 : 320);
      }
    }
    held = down;
  }
  surfaceUI.host.addEventListener('pointerover', (e) => {
    if (surfaceUI.menu) return;
    const next = e.target.closest('.workflow-edit button, .options-key')?.ariaLabel ?? '';
    if (next !== hover) {
      hover = next;
      draw();
    }
  });
  surfaceUI.host.addEventListener('pointerleave', () => {
    if (hover) {
      hover = '';
      draw();
    }
  });
  document.addEventListener('keydown', key, true);
  document.addEventListener(
    'keyup',
    (e) => {
      if (e.key === 'x' || e.key === 'Enter') releaseNote();
    },
    true,
  );
  surfaceUI.host.oncontextmenu = (e) => {
    if (surfaceUI.menu || panel || e.target.closest('input,textarea,select')) return;
    e.preventDefault();
    const label = e.target.closest('button')?.ariaLabel ?? '';
    const cue = /^Cue (\d+), bar (\d+)$/.exec(label);
    const note = /^Note (\d+) step (\d+)$/.exec(label);
    if (s.page === 'Video' && cue) moveTo(Number(cue[1]) - 1, Number(cue[2]) - 1);
    if (s.page === 'Riff' && note) {
      s.pitch = Number(note[1]);
      s.step = (Number(note[2]) - 1) % 16;
      s.riffBar = Math.floor((Number(note[2]) - 1) / 16);
    }
    surfaceUI.anchor({ x: e.clientX, y: e.clientY });
    context();
  };
  reset();
  let previous;
  try {
    previous = sessionStorage.getItem('pocket.console-panel');
    sessionStorage.removeItem('pocket.display');
  } catch {}
  open();
  if (['Voice', 'Samples', 'Mixer', 'Video', 'Riff'].includes(previous)) advanced(previous);
  return {
    sync: draw,
    moveRecording(lane, bar) {
      s.armed = lane;
      s.rulerBar = s.cellRange = null;
      s.followCursor = true;
      moveTo(lane, bar);
    },
    inPanel: () => panel,
    selectLibrary: (id) => {
      pickedId = id;
      newBrush = false;
      useRiff(id);
      draw();
    },
    returnSong: (id) => {
      go('Song');
      if (id) useRiff(id);
      draw();
    },
    open,
    notify: (text) => {
      if (!surfaceUI.host.hidden) say(text);
    },
  };
}
