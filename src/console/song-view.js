import { background, digits, modes, symbol, tileGlyph } from './paint.js';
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
    <header class="song-toolbar">
      <nav class="song-modes song-shell" aria-label="Console screens"></nav>
      <div class="song-transport song-shell">
        <button class="song-tempo" type="button" aria-label="Set tempo"><span class="song-leds" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span><b></b> BPM</span></button>
        <div class="song-lcd"><strong></strong><b aria-label="Bar"></b><div class="transport-times"><time aria-label="Song position"></time><time aria-label="Song duration"></time></div></div>
        <button class="transport-key" data-cmd="home" aria-label="Return to start" title="Return to start">|◀</button><button class="song-play" type="button" aria-label="Start or stop playback"></button><button class="transport-key record-key" data-cmd="record" aria-label="Record" title="Record">●</button><button class="transport-key" data-cmd="cycle" aria-label="Cycle playback" title="Cycle playback">↻</button>
      </div>
    </header>
    <section class="song-deck song-shell">
      <header class="song-tools">
        <div class="song-view-title"><h1>Song track</h1><span class="song-selection"></span></div>
        <div class="song-actions"><div class="tool-pair" role="group" aria-label="Editing tool"><button data-tool="Pointer" aria-label="Pointer" title="Pointer (1)"></button><button data-tool="Pencil" aria-label="Pencil" title="Pencil (2)"></button></div><button type="button" data-action="library">Riff library</button><button type="button" data-action="world" aria-pressed="false">World view</button><button type="button" data-action="menu" aria-label="Screen menu">Menu ▾</button></div>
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
  const nav = root.querySelector('nav');
  const labels = ['Song', 'Video', 'Jam', 'Files', 'CD', 'Options'];
  const icons = modes.map((name, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.ariaLabel = name;
    button.title = name;
    const icon = document.createElement('img');
    icon.alt = '';
    const art = [false, true].map((lit) => bitmap(28, 30, (g) => symbol(g, i, 0, 0, lit)));
    icon.src = art[0];
    const caption = document.createElement('span');
    lettering(caption, labels[i]);
    button.append(icon, caption);
    button.onclick = () => actions.mode(i);
    nav.append(button);
    return { button, icon, art };
  });
  const tempo = root.querySelector('.song-tempo'),
    play = root.querySelector('.song-play'),
    world = root.querySelector('[data-action=world]'),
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
  root.querySelector('[data-action=menu]').onclick = () => actions.menu();
  world.onclick = actions.world;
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
  const history = document.createElement('div');
  history.className = 'project-history-keys';
  for (const [name, glyph] of [
    ['undo', 'Undo'],
    ['redo', 'Redo'],
  ]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.ariaLabel = (name === 'undo' ? 'Undo' : 'Redo') + ' song edit';
    b.title = b.ariaLabel;
    b.textContent = glyph;
    b.onclick = actions[name];
    history.append(b);
  }
  for (const b of root.querySelectorAll('[data-cmd]')) b.onclick = actions[b.dataset.cmd];
  for (const b of root.querySelectorAll('.tool-pair [data-tool]'))
    b.onclick = () => actions.tool(b.dataset.tool);
  const chooser = document.createElement('button');
  chooser.type = 'button';
  chooser.className = 'device-select';
  chooser.ariaLabel = 'Open editor';
  chooser.setAttribute('aria-haspopup', 'dialog');
  chooser.textContent = 'Editors ▾';
  chooser.onclick = actions.editors;
  nav.after(chooser);
  function label(el, value) {
    if (el.textContent !== value) el.textContent = value;
  }
  return {
    root,
    render({ song, s, pos, clock, status, detail, samples, panel }) {
      root.dataset.screen = panel || s.page;
      root.dataset.tool = s.tool;
      const stripHeader = panel
        ? panelHost.querySelector('.panel-console-title')
        : deck.querySelector('.song-tools');
      if (stripHeader.nextElementSibling !== strip.host) stripHeader.after(strip.host);
      strip.update(s, panel, detail, status);
      deck.classList.toggle('has-edit-strip', !strip.host.hidden);
      const barHost = root.querySelector(panel ? '.panel-console-title' : '.song-tools');
      if (history.parentNode !== barHost) barHost.append(history);
      history.children[0].disabled = document.getElementById('project-undo').disabled;
      history.children[1].disabled = document.getElementById('project-redo').disabled;
      chooser.textContent =
        (panel
          ? ({ Voice: 'Voice', Mixer: 'Mixer', Samples: 'Sampler', Video: 'Video', Riff: 'Riff' }[
              panel
            ] ?? panel)
          : 'Editors') + ' ▾';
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
      icons.forEach(({ button, icon, art }, i) => {
        const active = !panel && i === s.tab;
        if (button.hasAttribute('aria-current') !== active) {
          if (active) button.setAttribute('aria-current', 'page');
          else button.removeAttribute('aria-current');
          icon.src = art[Number(active)];
        }
      });
      label(name, song.name);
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
      label(play, pos === null && !s.jamRunning ? '▶ Play' : '■ Stop');
      play.setAttribute('aria-pressed', String(pos !== null || s.jamRunning));
      const menuButton = root.querySelector('[data-action=menu]');
      menuButton.ariaLabel = s.page === 'Jam' ? 'Jam menu' : 'Screen menu';
      label(menuButton, s.page === 'Jam' ? 'Jam menu ▾' : 'Menu ▾');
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
        b.hidden = !isSong && s.page !== 'Riff';
        b.ariaPressed = String(s.tool === b.dataset.tool);
      }
      root.querySelector('.tool-pair').hidden = !isSong && s.page !== 'Riff';
      world.hidden = !isSong;
      root.querySelector('[data-action=library]').hidden = !isSong;
      if (!panel && !isSong) renderDeck(s.page, pos);
      label(selection, ['Song', 'Riff', 'Samples'].includes(s.page) ? detail || '' : '');
      world.setAttribute('aria-pressed', String(s.world));
      if (!panel && isSong) grid.update(song, s);
    },
  };
}
