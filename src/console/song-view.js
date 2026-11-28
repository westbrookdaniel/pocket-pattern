import { background, digits, tileGlyph } from './paint.js';
import { paintToolCursor, riffIcon } from './riff-icons.js';
import { editStrip } from './edit-strip.js';
import { lettering } from './lettering.js';
import { songGrid } from './song-grid.js';

// Rasterize the original console artwork once. Buttons, labels and focus are native HTML.
function bitmap(w, h, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'));
  return canvas.toDataURL();
}

function elapsed(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60]
    .map((v) => digits(v, 2))
    .join(':');
}

export function songView(frame, actions) {
  const root = document.createElement('section');
  root.className = 'song-console';
  root.setAttribute('aria-label', 'Song workstation');
  root.innerHTML = `
    <header role="toolbar" class="song-toolbar workflow-toolbar" aria-label="Song controls">
      <div class="workflow-edit song-actions song-shell" role="group" aria-label="Riff tools">
        <button data-cmd="newRiff" aria-label="New riff" title="Draw a new riff (N)"></button>
        <button data-cmd="next" aria-label="Next riff" title="Create the next riff (N)"></button>
        <button data-action="library" aria-label="Riff library" aria-haspopup="dialog" title="Riff library (L)"></button>
        <div class="tool-pair" role="group" aria-label="Editing tool"><button data-tool="Pointer" aria-label="Pointer" title="Pointer (1)"></button><button data-tool="Pencil" aria-label="Pencil" title="Pencil (2)"></button></div>
        <button data-cmd="repeat" aria-label="Repeat" title="Repeat this linked riff (D)"></button>
        <button data-cmd="variation" aria-label="Variation" title="Make an independent variation (Shift-D)"></button>
        <div class="project-history-keys" role="group" aria-label="Edit history">
          <button data-cmd="undo" aria-label="Undo song edit" title="Undo song edit"></button>
          <button data-cmd="redo" aria-label="Redo song edit" title="Redo song edit"></button>
        </div>
      </div>
      <div class="song-transport song-shell">
        <button class="song-tempo" type="button" aria-label="Set tempo"><span class="song-leds" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span><b></b> BPM</span></button>
        <div class="song-lcd"><strong></strong><b aria-label="Bar"></b><div class="transport-times"><time aria-label="Song position"></time><time aria-label="Song duration"></time></div></div>
        <button class="transport-key" data-cmd="home" aria-label="Return to start" title="Return to start"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h2v12H2zM14 2v12L5 8z"/></svg></button><button class="song-play" type="button" aria-label="Start or stop playback"><svg viewBox="0 0 16 16" aria-hidden="true"><path class="play-icon" d="M3 2v12l11-6z"/><path class="stop-icon" d="M2 2h12v12H2z"/></svg><span>Play</span></button><button class="transport-key record-key" data-cmd="record" aria-label="Record" title="Record">●</button><button class="transport-key" data-cmd="cycle" aria-label="Cycle playback" title="Cycle playback">↻</button>
      </div>
      <button class="transport-key options-key" data-cmd="options" aria-label="Options" title="Options" aria-haspopup="dialog"></button>
    </header>
    <section class="song-deck song-shell">
      <header class="song-tools">
        <div class="song-view-title"><h1>Song track</h1><span class="song-selection"></span></div>
        <button data-cmd="back" class="screen-back">Back</button>
      </header>
      <div class="song-timeline"></div><div class="work-deck" hidden></div>
    </section><section class="console-panel song-shell" hidden><header class="panel-console-title"><h2></h2><button type="button">Back</button></header></section>`;
  frame.prepend(root);
  root.querySelector('[data-cmd=home]').before(document.querySelector('#output-meter'));
  const panelHost = root.querySelector('.console-panel'),
    deck = root.querySelector('.song-deck');
  const panelTitle = panelHost.querySelector('h2');
  panelHost.querySelector('button').onclick = actions.back;
  panelHost.append(document.querySelector('#studio-pages'), document.querySelector('#machine'));
  root.style.setProperty('--song-texture', 'url(' + bitmap(480, 360, background) + ')');
  for (const [tool, hotspot] of [
    ['Pointer', '6 3'],
    ['Pencil', '3 21'],
  ]) {
    const sprite = bitmap(24, 24, (g) => paintToolCursor(g, tool));
    root.style.setProperty('--cursor-' + tool.toLowerCase(), 'url(' + sprite + ') ' + hotspot);
  }
  // Let keyboard navigation reclaim the reticle even when the mouse is parked over a cell.
  const point = (e) => root.toggleAttribute('data-grid-hover', e.pointerType !== 'touch');
  root.addEventListener('pointermove', point);
  root.addEventListener('pointerdown', point);
  root.addEventListener('pointerleave', () => root.removeAttribute('data-grid-hover'));
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key.startsWith('Arrow') || e.key === 'Tab' || e.key === 'Home' || e.key === 'End')
        root.removeAttribute('data-grid-hover');
    },
    true,
  );
  const tempo = root.querySelector('.song-tempo'),
    play = root.querySelector('.song-play'),
    title = root.querySelector('h1'),
    selection = root.querySelector('.song-selection'),
    name = root.querySelector('.song-lcd strong'),
    bar = root.querySelector('.song-lcd b'),
    [positionTime, durationTime] = root.querySelectorAll('.transport-times time'),
    bpm = tempo.querySelector('b'),
    leds = [...tempo.querySelectorAll('i')];
  tempo.onclick = actions.tempo;
  play.onclick = actions.play;
  root.querySelector('[data-action=library]').onclick = actions.library;
  const tileImages = new Map();
  const grid = songGrid(root.querySelector('.song-timeline'), actions, (kind, variant) => {
    const key = kind + ':' + variant;
    if (!tileImages.has(key))
      tileImages.set(
        key,
        bitmap(22, 25, (g) => tileGlyph(g, 0, 0, 22, 25, kind, variant)),
      );
    return tileImages.get(key);
  });
  const work = root.querySelector('.work-deck'),
    timeline = root.querySelector('.song-timeline');
  const strip = editStrip(actions);
  root.querySelector('.song-tools').after(strip.host);
  root.addEventListener('pointerover', (e) =>
    strip.point(e.pointerType === 'touch' ? null : e.target),
  );
  root.addEventListener('pointerleave', () => strip.point(null));
  const renderDeck = actions.decks(work);
  const history = root.querySelector('.project-history-keys');
  for (const key of root.querySelectorAll('.workflow-edit button, .options-key')) {
    const action = key.dataset.cmd || key.dataset.tool || key.dataset.action;
    const icon = document.createElement('img');
    icon.alt = '';
    icon.draggable = false;
    icon.src = bitmap(20, 20, (g) => riffIcon(g, action));
    key.append(icon);
  }
  for (const b of root.querySelectorAll('[data-cmd]')) b.onclick = actions[b.dataset.cmd];
  for (const b of root.querySelectorAll('.tool-pair [data-tool]'))
    b.onclick = () => actions.tool(b.dataset.tool);
  function label(el, value) {
    if (el.textContent !== value) el.textContent = value;
  }
  function updateTransport(song, s, pos, clock) {
    const capture = s.take || s.voiceDisplay;
    lettering(
      bar,
      capture?.countdown
        ? String(capture.countdown)
        : digits(
            Math.floor(
              capture?.mode === 'review' ? (capture.first ?? s.bar) : (s.playhead ?? s.bar),
            ) + 1,
          ),
      true,
    );
    bar.classList.toggle('counting', Boolean(capture?.countdown));
    label(
      positionTime,
      pos === null && s.jamRunning ? s.jamTime : elapsed(clock.secondsAt(pos ?? s.bar)),
    );
    label(durationTime, elapsed(clock.secondsAt(song.bars)));
    lettering(
      bpm,
      capture
        ? capture.bpm
          ? String(capture.bpm)
          : '—'
        : String(
            Number(
              (
                clock.tempos[Math.min(song.bars - 1, Math.floor(pos ?? s.bar))] ?? song.bpm
              ).toFixed(1),
            ),
          ),
      true,
    );
    bpm.classList.toggle('pending-tempo', Boolean(capture?.guessing));
    leds.forEach((led, i) =>
      led.classList.toggle('lit', pos !== null ? Math.floor(pos * 4) % 4 === i : s.jamBeat === i),
    );
    label(play.lastElementChild, pos === null && !s.jamRunning ? 'Play' : 'Stop');
    play.setAttribute('aria-pressed', String(pos !== null || s.jamRunning));
  }
  return {
    root,
    updateHead: grid.updateHead,
    updateTransport,
    updateLevels: grid.updateLevels,
    render({ song, s, pos, clock, status, detail, samples, panel }) {
      root.dataset.screen = panel || s.page;
      root.dataset.tool = s.tool;
      const stripHeader = panel
        ? panelHost.querySelector('.panel-console-title')
        : deck.querySelector('.song-tools');
      if (stripHeader.nextElementSibling !== strip.host) stripHeader.after(strip.host);
      strip.update(s, panel, detail, status);
      deck.classList.toggle('has-edit-strip', !strip.host.hidden);
      const writing = !panel && ['Song', 'Riff'].includes(s.page);
      const taking = Boolean(s.take);
      const button = (cmd) => root.querySelector('[data-cmd="' + cmd + '"]');
      for (const cmd of ['newRiff', 'repeat', 'variation', 'next']) {
        const key = button(cmd);
        key.hidden =
          !writing || (cmd === 'next' ? s.page !== 'Riff' : cmd === 'newRiff' && s.page === 'Riff');
        key.disabled = taking || (['repeat', 'variation'].includes(cmd) && !s.hasRegion);
      }
      button('back').hidden = ['Song', 'Envelope'].includes(s.page) || Boolean(panel);
      for (const cmd of ['home', 'cycle', 'options']) button(cmd).disabled = taking;
      history.children[0].disabled = taking
        ? !s.take.canUndo
        : document.getElementById('project-undo').disabled;
      history.children[1].disabled = taking
        ? !s.take.canRedo
        : document.getElementById('project-redo').disabled;
      const library = root.querySelector('[data-action=library]');
      library.hidden = !writing;
      library.disabled = taking;
      library.setAttribute('aria-description', 'Selected riff: ' + s.brushName);
      tempo.ariaLabel = panel ? 'Set song tempo' : 'Set tempo';
      if (panel)
        lettering(
          panelTitle,
          {
            Voice: 'Voice recorder',
            Mixer: 'Channel mixer',
            Video: 'Video parameters',
            Samples: 'Sample parameters',
            Riff: 'Riff parameters',
          }[panel] ?? panel,
        );
      panelHost.hidden = !panel;
      deck.hidden = Boolean(panel);
      label(name, song.name);
      updateTransport(song, s, pos, clock);
      const isSong = s.page === 'Song';
      const titles = {
        Song: s.world ? 'World view' : 'Song track',
        Jam: 'Music jam',
        Files: 'Song memory',
        Samples: 'Sample editor',
        Riff: 'Piano roll',
        Video: 'Video track',
        CD: 'CD player',
        Envelope: 'Note envelope',
        Options: 'Options',
      };
      lettering(title, titles[s.page] ?? s.page);
      timeline.hidden = !isSong;
      work.hidden = isSong;
      root.querySelector('[data-cmd=cycle]').ariaPressed = String(actions.looping());
      root.querySelector('[data-cmd=record]').ariaPressed = String(
        Boolean(s.take) || actions.recording(),
      );
      for (const b of root.querySelectorAll('.tool-pair [data-tool]')) {
        b.hidden = !writing;
        b.disabled = taking;
        b.ariaPressed = String(s.tool === b.dataset.tool);
      }
      root.querySelector('.tool-pair').hidden = !writing;

      if (!panel && !isSong) renderDeck(s.page, pos);
      label(selection, ['Song', 'Riff', 'Samples'].includes(s.page) ? detail || '' : '');

      if (!panel && isSong) grid.update(song, s);
    },
  };
}
