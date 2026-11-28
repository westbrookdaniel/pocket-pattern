import { paintWave } from '../samples/wave.js';
import { curves } from '../audio/expression.js';
import { defaultPoints } from './envelopes.js';
import { maxBars } from './tracks.js';

import { control, element, group, row } from './deck-controls.js';
import { pianoDeck } from './piano-deck.js';
function devices(parent, ui) {
  const items = new Map(ui.optionActions());
  for (const [title, names] of [
    ['Song settings', ['Set BPM', 'Rename song', 'Set author']],
    ['Recording and mixing', ['Voice recorder', 'Channel mixer', 'Edit sample']],
    ['Parameters', ['Riff parameters', 'Sample parameters', 'Video parameters']],
    ['Controller', ['Controller help']],
  ]) {
    const r = row(group(parent, title));
    for (const name of names) control(r, name, items.get(name));
  }
}
function files(host, ui) {
  const s = ui.s,
    list = ui.fileList(),
    picked = list[s.slot];
  const bank = group(host, 'Song memory');
  const cards = row(bank);
  ['Memory card one', 'Memory card two', 'Demo disc'].forEach((name, i) =>
    control(
      cards,
      name,
      () => ui.fileBank(i === 2 ? -1 : i),
      name,
      s.fileDisc ? i === 2 : s.bank === i,
    ),
  );
  const max = Math.max(2, Math.ceil(list.length / 15));
  if (max > 2 && !s.fileDisc) {
    control(cards, 'Previous card', () => ui.fileBank(Math.max(0, s.bank - 1)));
    control(cards, 'Next card', () => ui.fileBank(Math.min(max - 1, s.bank + 1)));
  }
  const slots = element('div', 'work-slots');
  bank.append(slots);
  for (let i = 0; i < 15; i++) {
    const n = s.bank * 15 + i;
    const b = control(
      slots,
      String(n + 1).padStart(2, '0'),
      () => ui.chooseSlot(n),
      'Select song slot ' + (n + 1),
      n === s.slot,
    );
    const title = list[n]?.name ?? 'Empty';
    b.title += ' · ' + title;
    b.ariaDescription = title;
    b.append(element('span', 'slot-name', title));
    if (list[n]) b.classList.add('occupied');
  }
  const detail = group(host, 'Selected slot', 'memory-detail');
  const metadata = element('dl', 'slot-metadata');
  for (const [label, value] of [
    ['Name', picked?.name ?? 'Empty slot'],
    ['Author', picked?.author ?? '—'],
  ])
    metadata.append(element('dt', '', label), element('dd', 'memory-name', value));
  detail.append(metadata);
  if (picked?.bpm) detail.append(element('p', '', picked.bpm + ' BPM · ' + picked.bars + ' bars'));
  const actions = row(detail);
  control(actions, 'Load', ui.loadSlot, 'Load song slot').disabled = !picked;
  control(actions, 'Save here', ui.saveSlot, 'Save to selected slot').disabled = s.fileDisc;
  control(actions, 'Open file', ui.importFile, 'Open project file');
  control(actions, 'Save file', ui.exportFile, 'Save project file');
  control(actions, 'File actions', ui.files);
}
function jam(host, ui) {
  const keys = ['1234', 'qwer', 'asdf', 'zxcv'];
  const banks = element('div', 'work-banks');
  const players = element('nav', 'jam-players');
  players.ariaLabel = 'Jam players';
  let player = ui.s.jamPlayer;
  const keysForPlayers = [];
  function choose(bank) {
    ui.s.jamPlayer = player = bank;
    banks.dataset.player = bank;
    keysForPlayers.forEach((b, i) => (b.ariaPressed = String(i === bank)));
  }
  for (let i = 0; i < 4; i++)
    keysForPlayers.push(
      control(players, String(i + 1), () => choose(i), 'Show player ' + (i + 1), i === player),
    );
  choose(player);
  banks.append(players);
  const clock = element('div', 'jam-clock');
  clock.ariaLabel = 'Jam beat clock';
  clock.append(element('strong', '', ui.song.bpm + ' BPM'), element('span', '', 'Beat sync'));
  for (let i = 0; i < 4; i++) clock.append(element('i'));
  const elapsed = element('time', '', ui.jam.elapsed());
  elapsed.ariaLabel = 'Jam elapsed time';
  clock.append(elapsed);
  banks.append(clock);
  host.append(banks);
  keys.forEach((set, bank) => {
    const section = group(banks, 'Player ' + (bank + 1), 'work-player bank-' + bank);
    const soundReadout = element('span', 'jam-sound');
    section.querySelector('h3').append(soundReadout);
    const pads = row(section);
    pads.classList.add('jam-pads');
    const callout = element('strong', 'jam-go', 'GO!');
    callout.ariaHidden = 'true';
    callout.hidden = true;
    section.append(callout);
    [...set].forEach((key, i) => {
      const sound =
        ui.song.riffs.find((r) => r.id === ui.song.jam?.[bank]?.[i]) ??
        ui.song.riffs[(bank * 4 + i) % ui.song.riffs.length];
      const b = control(
        pads,
        key.toUpperCase(),
        () => ui.jam.trigger(bank, i),
        'Player ' + (bank + 1) + ' pad ' + key,
      );
      const face = element('i', 'jam-face');
      face.ariaHidden = 'true';
      b.prepend(face);
      b.dataset.sound =
        ui.song.riffs.find((r) => r.id === ui.song.jamMelody?.[bank])?.name ??
        sound?.name ??
        'Empty';
      b.ariaDescription = b.dataset.sound;
      const showSound = () => {
        soundReadout.textContent = b.dataset.sound;
      };
      b.addEventListener('pointerenter', showSound);
      b.addEventListener('focus', showSound);
      // Each player owns a quarter circle. The clipped button is also the hit target.
      const point = (angle, radius) => {
        const x = radius * Math.cos(angle),
          y = radius * Math.sin(angle);
        return [bank % 2 ? x : 100 - x, bank < 2 ? 100 - y : y];
      };
      const arc = (j, radius) => point((Math.PI * (i + (j + 0.05) / 10.1)) / 8, radius);
      const polygon = [
        ...Array.from({ length: 11 }, (_, j) => arc(j, 99)),
        ...Array.from({ length: 11 }, (_, j) => arc(10 - j, 42)),
      ];
      const xs = polygon.map((p) => p[0]),
        ys = polygon.map((p) => p[1]);
      const left = Math.min(...xs),
        top = Math.min(...ys),
        width = Math.max(...xs) - left,
        height = Math.max(...ys) - top;
      Object.assign(b.style, {
        left: left + '%',
        top: top + '%',
        width: width + '%',
        height: height + '%',
      });
      b.style.setProperty(
        '--sector',
        'polygon(' +
          polygon
            .map(([x, y]) => ((x - left) * 100) / width + '% ' + ((y - top) * 100) / height + '%')
            .join(',') +
          ')',
      );
      const [x, y] = point((Math.PI * (i + 0.5)) / 8, 73);
      b.style.setProperty('--face-x', ((x - left) * 100) / width + '%');
      b.style.setProperty('--face-y', ((y - top) * 100) / height + '%');
      const caption = element('span', 'jam-pad-caption');
      caption.append(...b.childNodes);
      b.append(caption);
      b.dataset.bank = bank;
      b.dataset.pad = i;
    });
    const breaks = row(section);
    breaks.classList.add('jam-shoulders');
    ['L1', 'R1', 'L2', 'R2'].forEach((key, i) =>
      control(
        breaks,
        key,
        () => ui.jam.break(bank, i),
        'Player ' + (bank + 1) + ' break ' + (i + 1),
      ),
    );
    control(breaks, 'Assign', () => ui.assignments(bank), 'Player ' + (bank + 1) + ' assignments');
  });
}
function cd(host, ui) {
  const deck = group(host, 'Source deck'),
    cd = ui.cd;
  deck.append(element('strong', 'work-readout', cd.file.files[0]?.name ?? 'Insert an audio file'));
  const time = element('output', 'work-clock');
  deck.append(time);
  const scrub = element('input', 'source-scrub');
  scrub.type = 'range';
  scrub.min = 0;
  scrub.step = 0.05;
  scrub.ariaLabel = 'Source position';
  scrub.oninput = () => {
    if (!cd.recording() && Number.isFinite(cd.player.duration))
      cd.player.currentTime = +scrub.value;
  };
  deck.append(scrub);
  const bar = row(deck);
  for (const [name, fn] of [
    ['Insert audio file', () => cd.file.click()],
    ['Seek back', () => cd.seek(-5)],
    ['Play or pause source', () => cd.toggle()],
    ['Stop source', () => cd.stop()],
    ['Seek forward', () => cd.seek(5)],
    ['Sample source', () => cd.markRecording()],
  ])
    control(bar, name, fn);
}
function samples(host, ui) {
  const snap = ui.sample.snapshot(),
    section = group(host, snap?.current.name ?? 'Sample palette'),
    bar = row(section);
  control(bar, 'Sample palette', ui.samplesMenu);
  control(bar, 'Edit audio and effects', ui.devices['Sample editor']);
  if (!snap) return;
  const { current: a, first, last, cursor } = snap;
  const wave = control(
    section,
    '',
    (e) => {
      const rect = wave.getBoundingClientRect();
      const f = e.detail ? Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) : 0.5;
      ui.mark(first + Math.round(f * (last - first)));
    },
    'Move sample marker',
  );
  wave.className = 'work-wave';
  const canvas = element('canvas');
  canvas.width = 900;
  canvas.height = 160;
  wave.append(canvas);
  const g = canvas.getContext('2d'),
    pos = (n) => ((n - first) * 900) / Math.max(1, last - first);
  paintWave(canvas, a.channels, first, last, a);
  for (const [n, color] of [
    [a.start, '#b2fa74'],
    [a.end, '#b2fa74'],
    [cursor, '#fff1a0'],
  ]) {
    g.fillStyle = color;
    g.fillRect(Math.max(0, Math.min(898, pos(n))), 0, 2, 160);
  }
  const markers = row(section);
  for (const label of ['Cursor', 'Start', 'End', 'Loop point'])
    control(
      markers,
      label,
      () => ui.sampleField(label),
      'Set ' + label + ' marker',
      ui.s.marker === label,
    );
  const data = group(host, 'Sample data'),
    r = row(data);
  for (const [label, v] of Object.entries({
    Frames: a.frames,
    Cursor: cursor,
    Start: a.start,
    End: a.end,
    'Loop point': a.loopPoint ?? 0,
    'Rate Hz': a.rate,
    Pitch: a.pitch,
  })) {
    const button = control(r, label, () => ui.sampleField(label), label);
    button.className = 'sample-register';
    const formatted =
      Number.isInteger(v) && v >= 0 && label !== 'Pitch' ? String(v).padStart(6, '0') : String(v);
    button.append(element('output', '', formatted));
    button.ariaDescription = formatted;
  }
}
function envelope(host, ui) {
  const { curve, point } = ui.s,
    f = curves[curve],
    points = ui.note()?.[curve] ?? defaultPoints(curve);
  const section = group(host, f.title),
    chart = control(
      section,
      '',
      (e) => {
        const rect = chart.getBoundingClientRect();
        const norm = (v) => Math.max(0, Math.min(1, v));
        ui.plotPoint(
          e.detail ? norm((e.clientX - rect.left) / rect.width) : 0.5,
          e.detail ? norm((e.clientY - rect.top) / rect.height) : 0.5,
        );
      },
      'Edit envelope graph',
    );
  chart.className = 'work-wave envelope-chart';
  const canvas = element('canvas');
  canvas.width = 800;
  canvas.height = 260;
  chart.append(canvas);
  const g = canvas.getContext('2d');
  const xy = ([x, y]) => [3 + x * 794, 3 + (254 * (f.max - y)) / (f.max - f.min)];
  g.strokeStyle = '#6cccdc';
  g.lineWidth = 3;
  g.beginPath();
  points.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...xy(p)));
  g.stroke();
  points.forEach((p, i) => {
    const [x, y] = xy(p);
    g.fillStyle = i === point ? '#c5ff64' : '#e0f5ff';
    g.fillRect(x - 4, y - 4, 8, 8);
  });
  const r = row(section);
  for (const name of ['Flat', 'Attack', 'Decay', 'Triangle', 'Add point', 'Delete point', 'Back'])
    control(r, name, () => ui.curveAction(name));
}
function video(host, ui) {
  const s = ui.s,
    first = Math.floor(s.bar / 16) * 16,
    section = group(host, 'Cue sequence');
  const controls = row(section);
  control(controls, '◀ 16 bars', () => ui.goBar(Math.max(0, first - 16)));
  control(controls, '16 bars ▶', () => ui.goBar(Math.min(maxBars - 1, first + 16)));
  control(controls, 'Video parameters', () => ui.videoParams());
  const scroll = element('div', 'work-grid-scroll'),
    grid = element('div', 'work-cues');
  scroll.append(grid);
  section.append(scroll);
  grid.append(element('b', '', 'Layer'));
  for (let i = 0; i < 16; i++) grid.append(element('b', '', String(first + i + 1)));
  const tracks = [
    'Scene 1',
    'Scene 2',
    'Scene 3',
    'Scene 4',
    'Camera',
    'Color FX',
    'Kaleidoscope',
    'Video clip',
  ];
  tracks.forEach((name, lane) => {
    grid.append(element('strong', '', name));
    for (let i = 0; i < 16; i++) {
      const bar = first + i,
        cue = ui.song.visuals.find((c) => (c.layer ?? 0) === lane && c.bar === bar);
      const b = control(
        grid,
        cue ? ({ 4: 'Orbit', 5: 'Tint', 6: 'Mirror' }[lane] ?? cue.shape) : '',
        () => ui.trackClick(lane, bar, true),
        'Cue ' + (lane + 1) + ', bar ' + (bar + 1),
        lane === s.videoLane && bar === s.bar,
      );
      const a = s.keyboardAnchor;
      if (
        a &&
        lane >= Math.min(a.lane, s.videoLane) &&
        lane <= Math.max(a.lane, s.videoLane) &&
        bar >= Math.min(a.bar, s.bar) &&
        bar <= Math.max(a.bar, s.bar)
      )
        b.setAttribute('data-range', '');
      b.dataset.layer = lane;
      b.disabled = bar >= maxBars;
      if (cue) b.className = 'has-cue';
    }
  });
  const preview = group(host, 'Video monitor');
  const display = element('canvas', 'work-monitor');
  display.width = 480;
  display.height = 240;
  preview.append(display);
}
export function workDeck(host, ui) {
  let previousSong, previousKey, previousSample;
  return (page, pos) => {
    const s = ui.s,
      snap = page === 'Samples' ? ui.sample.snapshot() : null;
    const key = [
      page,
      s.slot,
      s.bank,
      s.fileDisc,
      s.bar,
      s.videoLane,
      s.channel,
      s.oct,
      s.pitch,
      s.step,
      s.riffBar,
      s.curve,
      s.point,
      s.riffId,
      s.inst,
      s.tool,
      s.noteAnchor?.pitch,
      s.noteAnchor?.at,
      s.keyboardAnchor?.bar,
      s.keyboardAnchor?.lane,
      s.marker,
      snap?.current.id,
      snap?.current.start,
      snap?.current.end,
      snap?.current.frames,
      snap?.current.rate,
      snap?.current.pitch,
      snap?.cursor,
      snap?.first,
      snap?.last,
      ui.cd.file.files[0]?.name,
    ].join('|');
    if (
      previousSong !== ui.song ||
      previousKey !== key ||
      (snap && snap.current !== previousSample)
    ) {
      const active = host.contains(document.activeElement)
        ? document.activeElement.ariaLabel
        : null;
      const scrollTop =
        previousKey?.split('|')[0] === page
          ? host.querySelector('.work-grid-scroll')?.scrollTop
          : 0;
      const scrollLeft =
        previousKey?.split('|')[0] === page
          ? host.querySelector('.work-grid-scroll')?.scrollLeft
          : 0;
      host.replaceChildren();
      ({
        Riff: pianoDeck,
        Envelope: envelope,
        Video: video,
        Jam: jam,
        CD: cd,
        Files: files,
        Samples: samples,
        Options: devices,
      })[page]?.(host, ui);
      if (scrollLeft && host.querySelector('.work-grid-scroll'))
        host.querySelector('.work-grid-scroll').scrollLeft = scrollLeft;
      if (scrollTop && host.querySelector('.work-grid-scroll'))
        host.querySelector('.work-grid-scroll').scrollTop = scrollTop;
      previousSong = ui.song;
      previousKey = key;
      previousSample = snap?.current;
      if (active)
        Array.from(host.querySelectorAll('button'))
          .find((b) => b.ariaLabel === active)
          ?.focus({ preventScroll: true });
    }
    if (page === 'Jam') {
      const time = host.querySelector('.jam-clock time');
      const elapsed = ui.jam.elapsed();
      if (time.textContent !== elapsed) time.textContent = elapsed;
      const beat = ui.jam.beat();
      host.dataset.downbeat = String(beat === 0);
      host.style.setProperty('--jam-phase', ui.jam.phase() * 100 + '%');
      host
        .querySelectorAll('.jam-clock i')
        .forEach((el, i) => el.classList.toggle('lit', beat === i));
      host.querySelectorAll('[data-pad]').forEach((b) => {
        const state = ui.jam.padState(+b.dataset.bank, +b.dataset.pad);
        b.ariaPressed = String(state === 'queued' || state === 'playing');
        if (b.dataset.state !== state && state === 'playing')
          b.closest('.work-player').querySelector('.jam-sound').textContent = b.dataset.sound;
        if (b.dataset.state !== state) b.dataset.state = state;
      });
      for (const bank of host.querySelectorAll('.work-player'))
        bank.querySelector('.jam-go').hidden = !bank.querySelector('[data-state="playing"]');
    }
    if (page === 'CD') {
      const cd = ui.cd,
        t = cd.player.currentTime,
        slider = host.querySelector('.source-scrub');
      host.querySelector('.work-clock').textContent = new Date(Math.max(0, t) * 1000)
        .toISOString()
        .slice(11, 19);
      slider.disabled = !Number.isFinite(cd.player.duration) || cd.recording();
      slider.max = cd.player.duration || 0;
      slider.value = t;
    }
    if (page === 'Video') {
      ui.videoFrame(pos ?? s.bar);
      const src = document.querySelector('#video-view canvas'),
        dest = host.querySelector('canvas');
      if (src && dest) dest.getContext('2d').drawImage(src, 0, 0, dest.width, dest.height);
    }
  };
}
