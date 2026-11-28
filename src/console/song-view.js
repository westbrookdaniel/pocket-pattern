import { background, digits, modes, projectLevels, symbol, tileGlyph } from './paint.js';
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
        <div class="song-lcd"><strong></strong><span><b aria-label="Bar"></b> <time></time></span></div>
        <div class="song-levels" role="img" aria-label="Project usage for samples, riffs, video and arrangement" title="Project usage · samples / riffs / video / arrangement"><i></i><i></i><i></i><i></i></div>
        <button class="song-play" type="button" aria-label="Start or stop playback"></button>
      </div>
    </header>
    <section class="song-deck song-shell">
      <header class="song-tools">
        <div class="song-view-title"><h1>Song track</h1><span class="song-selection"></span></div>
        <div class="song-actions"><button type="button" data-action="library">Riff library</button><button type="button" data-action="world" aria-pressed="false">World view</button><button type="button" data-action="menu" aria-label="Screen menu">Menu ▾</button></div>
      </header>
      <div class="song-timeline"></div>
    </section><section class="console-panel song-shell" hidden><header class="panel-console-title"><h2></h2><button type="button">Back</button></header></section>`;
  frame.prepend(root);
  root.querySelector('.song-play').before(document.querySelector('#output-meter'));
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
    time = root.querySelector('time'),
    bpm = tempo.querySelector('b'),
    leds = [...tempo.querySelectorAll('i')],
    levels = [...root.querySelectorAll('.song-levels i')];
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
  function label(el, value) {
    if (el.textContent !== value) el.textContent = value;
  }
  return {
    root,
    render({ song, s, pos, clock, status, detail, samples, panel }) {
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
        const active = i === (panel ? ({ Video: 1, Riff: 0 }[panel] ?? 5) : s.tab);
        if (button.hasAttribute('aria-current') !== active) {
          if (active) button.setAttribute('aria-current', 'page');
          else button.removeAttribute('aria-current');
          icon.src = art[Number(active)];
        }
      });
      projectLevels(song, samples).forEach((value, i) =>
        levels[i].style.setProperty('--fill', Math.max(6, value * 100) + '%'),
      );
      label(name, song.name);
      lettering(bar, digits(s.bar + 1), true);
      label(
        time,
        elapsed(clock.secondsAt(pos ?? s.bar)) + ' / ' + elapsed(clock.secondsAt(song.bars)),
      );
      lettering(bpm, String(song.bpm), true);
      leds.forEach((led, i) =>
        led.classList.toggle('lit', pos !== null && Math.floor(pos * 4) % 4 === i),
      );
      label(play, pos === null ? '▶ Play' : '■ Stop');
      play.setAttribute('aria-pressed', String(pos !== null));
      lettering(title, s.world ? 'World view' : 'Song track');
      label(selection, status || detail || '');
      world.setAttribute('aria-pressed', String(s.world));
      if (!panel) grid.update(song, s);
    },
  };
}
