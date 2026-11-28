import { videoClipboard } from './video-clipboard.js';
import { styleNames, styleRiffs } from '../studio/style-disc.js';
import { masterControls } from './master-controls.js';
import { editorController } from './editor-controller.js';

import { fileActions, memorySlots } from './library-actions.js';
import { riffRecorder } from './record-riff.js';
import { jamMenu } from './jam-menu.js';
import { noteMenu } from './note-menu.js';
import { rotatePlayers } from '../studio/jam-settings.js';
import { joinArea } from '../studio/area-join.js';
import { curves } from '../audio/expression.js';
import { defaultPoints, envelopeScreen } from './envelopes.js';
import { songView } from './song-view.js';
import { surface } from './surface.js';
import { chrome, box, bevel, clamp, digits, modes, text } from './paint.js';
import {
  clipAt,
  ownerAt,
  instrument,
  laneCount,
  maxBars,
  trackScreen,
  riffScreen,
} from './tracks.js';
import { sampleScreen, jamScreen, fileScreen } from './editors.js';
import { conductor } from '../sequencer/conductor.js';
import { makeLane, placeClip, shapes } from '../studio/project.js';
import { collectArea, pasteArea } from '../studio/area.js';
import { cloneRegion, splitRegion, joinNext } from '../studio/regions.js';
import { blankRiff } from '../studio/riff.js';
import { consoleDemo } from '../studio/factory.js';
import { riffControls } from './riff-controls.js';
import { sampleControls } from './sample-controls.js';

export function consolePlayer(api) {
  const surfaceUI = surface(),
    { g, hit } = surfaceUI,
    model = () => api.state.song;
  const s = {
    page: 'Song',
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
  function edit(label, fn) {
    const ok = api.change(label, fn);
    if (!ok) say(api.status() || 'Unable to make edit');
    return ok;
  }
  function ensure(song, lane, end) {
    if (end > maxBars) throw Error('End of song track');
    song.bars = Math.max(song.bars, end);
    while (song.lanes.length <= lane)
      song.lanes.push(makeLane('Channel ' + digits(song.lanes.length + 1, 2)));
  }
  function moveTo(lane, bar) {
    if (s.page === 'Video') s.videoLane = clamp(lane, 0, 7);
    else s.lane = clamp(lane, 0, s.page === 'Song' && !s.world ? 27 : laneCount - 1);
    s.bar = clamp(bar, 0, maxBars - 1);
    hover = '';
    draw();
  }
  let panel = false;
  function setPanel(active) {
    panel = active;
    document.body.classList.toggle('console-editor', active);
    try {
      if (!active) sessionStorage.removeItem('pocket.console-panel');
    } catch {}
  }
  function go(mode) {
    if (panel && !api.canLeave()) return;
    if (panel && api.page() === 'Riff' && api.selectedRiff()) useRiff(api.selectedRiff());
    setPanel(false);
    if (s.page === 'Jam' && mode !== 'Jam' && api.jam.isRecording())
      return say('Keep or discard the Jam recording first.');
    if (recorder.active()) recorder.finish();
    else recorder.cancel();
    surfaceUI.close();
    api.stopPreview();
    s.page = mode;
    surfaceUI.songMode(mode === 'Song' || mode === 'Options');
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
    if (mode === 'Options') options();
    if (mode === 'CD') cdMenu();
    draw();
  }
  function useRiff(id) {
    const r = model().riffs.find((r) => r.id === id);
    if (!r) return;
    s.riffId = id;
    s.channel = 0;
    s.riffBar = 0;
    s.step = 0;
    s.inst = instrument(r);
    s.pitch = r.notes[0]?.pitch ?? 60;
    s.oct = Math.floor(s.pitch / 12);
    s.step = (r.notes[0]?.step ?? 0) % 16;
    s.riffBar = Math.floor((r.notes[0]?.step ?? 0) / 16);
    s.sampleId = r.notes[0]?.sampleId;
  }
  function editRiff() {
    const r = atRiff() ?? riff();
    if (!r) return createRiff();
    s.riffId = r.id;
    go('Riff');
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
  function library(palette = false, group = 0) {
    s.pasteArea = null;
    if (s.page === 'Riff' && !palette) return instrumentsMenu();
    const p = model(),
      used = new Set(p.lanes.flatMap((l) => l.clips.map((c) => c.riff)));
    const instruments = [...new Set(p.riffs.map(instrument))];
    const groups = ['All riffs', ...instruments, ...(palette ? [] : styleNames)];
    const disc = group > instruments.length;
    const list = disc
      ? styleRiffs(group - instruments.length - 1)
      : p.riffs.filter(
          (r) =>
            (!palette || used.has(r.id) || !r.notes.length || r.name.startsWith('User riff')) &&
            (!group || instrument(r) === groups[group]),
        );
    menu(
      (palette ? 'Riff palette' : 'Riff library') + '  ◀ ' + groups[group] + ' ▶',
      list.length
        ? list.map((r) => [
            r.name,
            () => {
              api.stopPreview();
              if (
                disc &&
                !model().riffs.some((q) => q.id === r.id) &&
                !edit('load library riff', (p) => p.riffs.push(r))
              )
                return;
              s.riffId = r.id;
              s.page === 'Riff' ? go('Song') : draw();
              say('Paste riff  ·  ' + r.name);
            },
          ])
        : [['Empty palette', () => library(false)]],
      {
        index: Math.max(
          0,
          list.findIndex((r) => r.id === s.riffId),
        ),
        side: (d) => library(palette, (group + d + groups.length) % groups.length),
        dragRiff: s.page === 'Song' && !disc ? (i) => list[i]?.id : null,
        audition: (i) => list[i] && api.previewRiff(list[i].id, disc ? list[i] : null),
      },
    );
  }
  const owner = () => ownerAt(model(), s.lane, s.bar);
  function paste() {
    const r = riff();
    if (!r) return library();
    if (s.lane + (r.channels ?? 1) > laneCount) return say('The riff needs more channels');
    if (selected()) return say('Channel occupied  ·  Circle for riff menu');
    edit('paste riff', (p) => {
      ensure(p, s.lane + (r.channels ?? 1) - 1, s.bar + r.bars);
      placeClip(p, p.lanes[s.lane].id, r.id, s.bar);
    });
  }
  function remove() {
    if (s.page === 'Riff') {
      const idx = noteIndex(riff());
      if (idx < 0) return;
      return edit('delete note', (p) =>
        p.riffs.find((r) => r.id === riff().id).notes.splice(idx, 1),
      );
    }
    if (s.page === 'Video')
      return edit(
        'delete video clip',
        (p) =>
          (p.visuals = p.visuals.filter((c) => c.bar !== s.bar || (c.layer ?? 0) !== s.videoLane)),
      );
    if (s.page !== 'Song') return;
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
    return s.fileDisc
      ? [{ id: 'factory-ion-drive', name: 'Ion Drive' }]
      : memorySlots(api.state.songs);
  }
  function loadSlot() {
    const q = fileList()[s.slot];
    if (!q) return files();
    if (!api.state.songs.some((a) => a.id === q.id)) {
      api.state.replace('load demo', consoleDemo());
    }
    api.activate(q.id);
    reset();
    go('Song');
  }
  function files() {
    menu('Load and save', [
      ['Load selected song', loadSlot],
      ['Save to selected slot', fileOps.save],
      ['Jukebox', fileOps.jukebox],
      ['Exchange components', () => api.exchange()],
      [
        'Song memory',
        () =>
          menu(
            'Song memory',
            api.state.songs.map((q) => [
              q.name,
              () => {
                api.activate(q.id);
                reset();
                go('Song');
              },
            ]),
          ),
      ],
      ['Save song file', () => api.button('project-save')],
      ['Open song file', () => api.button('project-open')],
      [
        'New song',
        () => {
          api.button('project-new');
          reset();
          go('Song');
        },
      ],
      ['Export stereo WAV', () => api.button('bounce')],
      ...(typeof showSaveFilePicker === 'function'
        ? [['Stream WAV to disk', api.exportToDisk]]
        : []),
      ['Song history', () => api.button('song-history')],
    ]);
  }
  function options() {
    menu('Options', [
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
        'Rename song',
        () => {
          surfaceUI.form(
            'Song name',
            [{ label: 'Name', type: 'text', value: model().name, maxLength: 100 }],
            run(([v]) => edit('rename song', (p) => (p.name = v))),
          );
        },
      ],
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
      ['Square / Delete: erase', context],
      ['Circle / C: menu', context],
      ['Triangle / Esc: back', context],
      ['Start / Space: play', context],
      ['L1 / L: library', context],
      ['R1 / R: riff editor', context],
      ['R2 / P: palette', context],
      ['Select / A: area', context],
    ]);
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
          'Player ' + (i + 1) + ' buttons',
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
        [
          'Browse styles',
          () =>
            menu(
              'Music styles',
              styleNames.map((name, i) => [
                name,
                () => library(false, new Set(model().riffs.map(instrument)).size + i + 1),
              ]),
            ),
        ],
        ['Riff palette', () => library(true)],
        ['Riff editor', editRiff],
        ['Create new riff', createRiff],
        [
          'Song controls',
          () =>
            menu('Song controls', [
              [api.looping() ? 'Turn loop off' : 'Loop song', () => api.button('song-loop')],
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
          },
        ],
        [s.world ? 'Cancel World view' : 'World view', toggleWorld],
      ];
    if (c)
      items.push(
        [
          'Clone riff',
          () => {
            let id;
            if (edit('clone riff', (p) => (id = cloneRegion(p, p.lanes[owner()].id, c.id))))
              s.riffId = id;
          },
        ],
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
          () =>
            edit('duplicate region', (p) => {
              const lane = owner(),
                start = c.bar + atRiff().bars;
              ensure(p, lane + (atRiff().channels ?? 1) - 1, start + atRiff().bars);
              const copy = placeClip(p, p.lanes[lane].id, c.riff, start);
              copy.transpose = c.transpose;
              copy.gain = c.gain;
              if (c.gainEnd !== undefined) copy.gainEnd = c.gainEnd;
            }),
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
                  const lane = model().lanes[owner()].id,
                    channel = s.lane - owner(),
                    offset = s.bar - c.bar;
                  advanced('Voice');
                  api.punch(c.riff, offset, instrument, channel, { lane, id: c.id });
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
      ['Go to song start', () => moveTo(s.lane, 0)],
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
      if (!c) commands.unshift(['Place selected riff', paste]);
      menu('Channel ' + digits(s.lane + 1, 2) + ' · Bar ' + digits(s.bar + 1), commands);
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
    surfaceUI.close();
    api.stopPreview();
    setPanel(true);
    surfaceUI.songMode(true);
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
    s.riffId = null;
    s.sampleId = null;
    s.bar = s.lane = s.firstBar = s.firstLane = s.videoLane = 0;
    s.anchor = null;
    s.world = false;
    useRiff(model().riffs[0]?.id);
  }
  function back() {
    if (surfaceUI.menu) {
      surfaceUI.close();
      api.stopPreview();
      if (!panel && ['Files', 'Options'].includes(s.page)) go('Song');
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
    if (s.page !== 'Song') go('Song');
    else context();
  }
  function panelPlay() {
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
  function move(dx, dy) {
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
      const pos = clamp(s.riffBar * 16 + s.step + dx, 0, (riff()?.bars ?? 1) * 16 - 1);
      if (heldNote && dx) heldNote.length = Math.max(1, pos - heldNote.step + 1);
      s.step = pos % 16;
      s.riffBar = Math.floor(pos / 16);
      s.pitch = clamp(s.pitch - dy, 0, 127);
      s.oct = Math.floor(s.pitch / 12);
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
      moveTo((s.page === 'Video' ? s.videoLane : s.lane) + dy, s.bar + dx);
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
  function moveClip(id, lane, bar) {
    const clip = model()
      .lanes.flatMap((l) => l.clips)
      .find((c) => c.id === id);
    if (!clip || lane < 0 || lane >= laneCount) return;
    const r = model().riffs.find((r) => r.id === clip.riff);
    if (
      edit('move region', (p) => {
        ensure(p, lane + (r.channels ?? 1) - 1, bar + r.bars);
        placeClip(p, p.lanes[lane].id, r.id, bar, id);
      })
    ) {
      useRiff(r.id);
      moveTo(lane, bar);
    }
  }
  function trackClick(lane, bar, act) {
    moveTo(lane, bar);
    if (!act) return;
    if (s.page === 'Song' && lane >= 24) return masterMenu();
    if (s.anchor) return area();
    if (s.pasteArea === s.page) return s.page === 'Video' ? pasteVideo() : pasteBuffer();
    if (s.page === 'Video') return cueMenu();
    if (selected()) {
      s.riffId = selected().riff;
      return draw();
    }
    paste();
    draw();
  }
  const ui = {
    g,
    s,
    hit,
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
    chooseChannel: (i) => {
      s.channel = i;
      const n = riff()?.notes.find((n) => (n.channel ?? 0) === i);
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
      s.oct = o;
      s.pitch = o * 12 + (s.pitch % 12);
      draw();
    },
    riffPage: (b) => {
      s.riffBar = clamp(b, 0, (riff()?.bars ?? 1) - 1);
      draw();
    },
  };
  editorController(open);
  const tabs = ['Song', 'Video', 'Jam', 'Files', 'CD', 'Options'];
  const songScreen = songView(surfaceUI.frame, {
    back: () => go({ Riff: 'Riff', Samples: 'Samples', Video: 'Video' }[api.page()] ?? 'Song'),
    mode: (i) => go(tabs[i]),
    tempo: run(() => {
      if (!panel || api.canLeave()) tempo();
    }),
    play: run(() => (panel ? panelPlay() : play())),
    menu: run((position) => {
      surfaceUI.anchor(position);
      context(Boolean(position));
    }),
    drop: run(moveClip),
    dropRiff: run((id, lane, bar) => {
      if (lane >= laneCount || !model().riffs.some((r) => r.id === id)) return;
      surfaceUI.close();
      useRiff(id);
      moveTo(lane, bar);
      paste();
    }),
    library: run(() => library()),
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
    let bar = playing ? Math.floor(pos) : s.bar;
    if (playing && (s.page === 'Song' || s.page === 'Video')) s.bar = bar;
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
    const htmlSong = panel || s.page === 'Song' || s.page === 'Options';
    surfaceUI.songMode(htmlSong);
    if (htmlSong) {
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
      return;
    }
    surfaceUI.start();
    if (s.page === 'Jam') {
      jamScreen(ui);
      if (message && performance.now() < messageUntil) {
        bevel(g, 12, 328, 456, 24, '#192a36');
        text(g, message, 18, 333, 12, '#e3f3ed', 440);
      }
    } else {
      chrome(g, {
        song: p,
        bar,
        tab: s.tab,
        playing,
        beat: Math.floor((pos ?? 0) * 4) % 4,
        seconds: clock.secondsAt(playing ? pos : bar),
        total: clock.secondsAt(p.bars),
        status,
        detail,
        samples: api.samples().length,
      });
      tabs.forEach((mode, i) => hit(18 + i * 32.5, 16, 32, 39, modes[i], () => go(mode)));
      hit(223, 12, 48, 45, 'Set tempo', tempo);
      hit(278, 12, 151, 45, 'Start or stop playback', play);
      hit(15, 66, 453, 20, 'Screen menu', context);
      if (s.page === 'Envelope') envelopeScreen(ui);
      else if (s.page === 'Riff') riffScreen(ui);
      else if (s.page === 'Samples') sampleScreen(ui);
      else if (s.page === 'Files') fileScreen(ui);
      else if (s.page === 'CD') {
        bevel(g, 65, 127, 350, 157, '#30464e');
        box(g, 78, 143, 324, 64, '#101c23');
        text(
          g,
          api.cd.file.files?.[0]?.name ?? 'Please insert an audio disc',
          86,
          151,
          16,
          '#d7eddf',
          304,
        );
        text(
          g,
          'TRACK 01     ' +
            digits(Math.floor(api.cd.player.currentTime / 60), 2) +
            ':' +
            digits(Math.floor(api.cd.player.currentTime) % 60, 2),
          86,
          181,
          15,
        );
        const controls = [
          ['⏏', () => api.cd.file.click(), 'Insert audio file'],
          ['◀◀', () => api.cd.seek(-5), 'Seek back'],
          ['▶', () => api.cd.toggle(), 'Play or pause source'],
          ['■', () => api.cd.stop(), 'Stop source'],
          ['▶▶', () => api.cd.seek(5), 'Seek forward'],
          [api.cd.recording() ? '■' : '●', () => api.cd.markRecording(), 'Sample source'],
        ];
        controls.forEach(([l, f, title], i) => {
          const x = 78 + i * 54;
          bevel(g, x, 223, 48, 32, '#46585b');
          text(g, l, x + 10, 228, 18, i === 5 ? '#ff4238' : '#e2e5e5');
          hit(x, 223, 48, 32, title, run(f));
        });
      } else {
        if (s.page === 'Video' && !playing) api.videoFrame(s.bar);
        trackScreen(ui, s.page === 'Video');
      }
    }
    surfaceUI.finish();
  }
  function tick(now) {
    if (surfaceUI.host.hidden) return;
    if (now - frame >= 65) {
      frame = now;
      if (!document.hidden) {
        gamepad(now);
        if (
          api.position() !== null ||
          s.page === 'Jam' ||
          s.page === 'Samples' ||
          s.page === 'CD' ||
          (messageUntil && now >= messageUntil)
        ) {
          if (now >= messageUntil) messageUntil = 0;
          draw();
        }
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
    Backspace: back,
    Delete: remove,
    l: () => library(),
    r: editRiff,
    p: () => library(true),
    a: area,
    ' ': play,
  };
  function key(e) {
    const editingText = e.target.isContentEditable || e.target.closest('input,select,textarea');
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
      if (!e.repeat)
        api.button(e.shiftKey || e.key.toLowerCase() === 'y' ? 'project-redo' : 'project-undo');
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
        go('Song');
      }
      return;
    }
    if (e.key === 'Enter' && e.target.closest('.console-rail button')) return;
    if (surfaceUI.menu && e.target.closest('.song-close') && ['Enter', ' '].includes(e.key)) return;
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
      (e.key === 'x' || (e.key === 'Enter' && !e.target.closest('button[tabindex="0"], .ps-pad')))
    ) {
      e.preventDefault();
      if (!e.repeat) pressNote();
      return;
    }
    if (
      e.key === 'Enter' &&
      e.target.closest(
        '.song-toolbar button, .song-tools button, .ps-pad, .ps-hotspots button[tabindex="0"]',
      ) &&
      !surfaceUI.menu
    )
      return;
    if (s.page === 'Jam' && !surfaceUI.menu && /^[1234qwerasdfzxcv]$/i.test(e.key)) return;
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
        api.jam.menuBank(i);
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
    const label = e.target.closest('[data-zone]')?.dataset.zone;
    const next = modes.includes(label) ? label : '';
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
    const label = e.target.closest('[data-zone]')?.dataset.zone ?? '';
    const cue = /^Cue (\d+), bar (\d+)$/.exec(label);
    const note = /^Note (\d+) step (\d+)$/.exec(label);
    if (s.page === 'Video' && cue) moveTo(Number(cue[1]) - 1, Number(cue[2]) - 1);
    if (s.page === 'Riff' && note) {
      s.pitch = Number(note[1]);
      s.step = (Number(note[2]) - 1) % 16;
    }
    surfaceUI.anchor({ x: e.clientX, y: e.clientY });
    context();
  };
  surfaceUI.host.querySelector('.ps-hotspots').addEventListener('dblclick', (e) => {
    if (s.page === 'Song' && e.target.ariaLabel?.startsWith('Track ') && selected()) editRiff();
  });
  const commands = [
    ['◀', '', 'Move left', () => move(-1, 0)],
    ['▲', '', 'Move up', () => move(0, -1)],
    ['▼', '', 'Move down', () => move(0, 1)],
    ['▶', '', 'Move right', () => move(1, 0)],
    ['×', 'Place', 'Place or select', confirm],
    ['○', 'Menu', 'Open screen menu', context],
    ['△', 'Back', 'Go back', back],
    ['L1', 'Library', 'Riff library', () => library()],
    ['START', 'Play', 'Play or audition', play],
  ];
  for (const [symbol, title, name, fn] of commands) {
    const control = surfaceUI.control(symbol, title, name, run(fn));
    if (fn !== confirm) continue;
    let pointer = null;
    control.onpointerdown = (e) => {
      if (s.page !== 'Riff' || surfaceUI.menu) return;
      pointer = e.pointerId;
      control.setPointerCapture(pointer);
      pressNote();
    };
    control.onpointerup = control.onpointercancel = (e) => {
      if (pointer === e.pointerId) releaseNote();
    };
    control.onclick = (e) => {
      if (pointer !== null && e.detail) {
        pointer = null;
        return;
      }
      run(fn)();
    };
  }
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
    inPanel: () => panel,
    selectLibrary: (id) => {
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
