const help = {
  'Song track': 'Arrange riffs across channels. Double-click a region to edit its notes.',
  'Video track': 'Place scenes, cameras, and visual effects on the song timeline.',
  'Load and save': 'Load a song, save a slot, export audio, or restore an earlier version.',
  Options: 'Change tempo, open device editors, and configure the song.',
  'Channel mixer': 'Adjust each channel’s level, pan, filter, and effects.',
  'Voice recorder': 'Beatbox drums or sing a melody, then edit the detected notes.',
  'Choose instrument': 'Choose which instrument to draw and audition on this channel.',
  'Audition riff': 'Listen to this riff in isolation.',
  Parameters: 'Edit the riff name, length, instrument, and individual notes.',
  'Edit envelope graph': 'Click to add a point or move the selected envelope point.',
  'Move sample marker': 'Click the waveform to move the active sample marker.',
  'Sample palette': 'Choose a sound from the project sample bank.',
  'Cycle playback': 'Repeat the highlighted range. Drag the ruler to choose bars.',
  'Open editor': 'Switch instruments and editors. Use ⌘/Ctrl K to find a command.',
  'Riff library': 'Choose a riff to place on the song track. L opens the library.',
  Pointer:
    'Drag a region to move it or drag empty cells to select. Hold ⌘ for Pencil. Press 1 to switch.',
  Pencil: 'Drag to draw a region or note. Hold ⌘ for Pointer. Press 2 to switch.',
  'World view': 'Zoom out to see the whole arrangement.',
  'Screen menu': 'Open actions for this editor. Type to find a command.',
  'Set tempo': 'Change the song speed in beats per minute.',
  'Set song tempo': 'Change the song speed in beats per minute.',
  'Start or stop playback': 'Play or stop the arrangement. Space.',
  'Return to start': 'Move the playhead and editing cursor to bar one.',
  'Stereo output level': 'Left and right output peaks during song playback.',
  'Music jam': 'Launch any loop on the beat. Select a set to play it with Q, W, E and R.',
  'CD player': 'Load an audio file, play it, or sample an excerpt.',
  'Volume envelope': 'Shape the selected note’s volume over its duration.',
  'Pitch envelope': 'Shape the selected note’s pitch over its duration.',
  'Pan envelope': 'Move the selected note between left and right over time.',
  'Jam menu': 'Keep a performance, change assignments or load a saved set.',
};
const recording = {
  Song: 'Record a bar on the armed channel. Drag the ruler to choose a longer take.',
  Jam: 'Start or keep a beat-synced pad performance.',
  Riff: 'Record notes into the selected riff.',
  CD: 'Mark the beginning or end of a sample from the source.',
  Samples: 'Record microphone audio into a sample.',
};
export function cursorHelp() {
  const tip = document.createElement('div');
  tip.id = 'console-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  let current, timer, x, y, nativeTitle;
  function position() {
    const rect = tip.getBoundingClientRect();
    tip.style.left = Math.max(4, Math.min(innerWidth - rect.width - 6, x + 14)) + 'px';
    const target = current.getBoundingClientRect();
    const below = Math.max(y + 16, target.bottom + 6);
    tip.style.top =
      (below + rect.height + 4 < innerHeight ? below : Math.max(4, target.top - rect.height - 6)) +
      'px';
  }
  function hide() {
    clearTimeout(timer);
    tip.hidden = true;
    if (current) {
      if (nativeTitle) current.title = nativeTitle;
      const ids = (current.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .filter((id) => id && id !== tip.id);
      if (ids.length) current.setAttribute('aria-describedby', ids.join(' '));
      else current.removeAttribute('aria-describedby');
    }
    current = null;
  }
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || e.buttons) return hide();
    x = e.clientX;
    y = e.clientY;
    const el = e.target.closest(
      'button,select,summary,[role=scrollbar],[title],#output-meter,input[type=range]',
    );
    if (el === current) {
      if (!tip.hidden) position();
      return;
    }
    hide();
    if (!el) return;
    current = el;
    nativeTitle = el.getAttribute('title');
    if (nativeTitle) el.removeAttribute('title');
    const label = el.ariaLabel || el.textContent.trim() || nativeTitle;
    const screen = document.querySelector('.song-console')?.dataset.screen;
    let message = help[label] || nativeTitle || label;
    if (label === 'Record')
      message = recording[screen] || 'Record a microphone take in the voice recorder.';
    if (el.matches('.song-row button'))
      message = el.dataset.clip
        ? nativeTitle + ' · Drag to move. Option/Alt-drag copies.'
        : el.classList.contains('repeat-bar')
          ? 'Repeat the previous bar here.'
          : label + ' · Drag to select cells or switch to Pencil to draw.';
    if (el.matches('.work-roll [data-step]'))
      message = label + ' · Shift + arrows selects. Delete clears.';
    if (el.matches('.work-roll .piano-white,.work-roll .piano-black'))
      message = 'Preview this pitch without placing a note.';
    if (el.matches('.song-labels button'))
      message =
        (nativeTitle || label) +
        (+el.dataset.lane < 24
          ? ' · Click to arm or disarm recording.'
          : ' · Select this automation lane.');
    if (el.matches('.work-cues [data-layer]'))
      message = label + ' · Choose a scene or effect at this bar.';
    if (el.closest('.parameter-rack'))
      message =
        {
          Velocity: 'Set how hard this note plays.',
          Length: 'Set how many grid steps the note lasts.',
          Pan: 'Position the note between left and right.',
          Mute: 'Silence this note or bring it back.',
          Repeat: 'Divide the note into repeated attacks.',
          Bend: 'Slide the pitch over the note.',
          Vibrato: 'Set how far the pitch wobbles.',
          'Vibrato rate': 'Set how quickly the pitch wobbles.',
          'Sample start': 'Start playback farther into the sample.',
        }[el.ariaLabel.slice(7)] || message;
    if (el.hasAttribute('data-pad'))
      message = el.dataset.sound + ' · Launch or stop on the next beat.';
    if (!message) return;
    timer = setTimeout(() => {
      if (!el.isConnected || !el.matches(':hover')) return hide();
      (el.closest('dialog[open]') || document.body).append(tip);
      tip.textContent = message;
      tip.hidden = false;
      el.setAttribute(
        'aria-describedby',
        [el.getAttribute('aria-describedby'), tip.id].filter(Boolean).join(' '),
      );
      position();
    }, 900);
  });
  for (const name of ['keydown', 'pointerdown', 'scroll'])
    document.addEventListener(name, hide, true);
  document.documentElement.addEventListener('pointerleave', hide);
  window.addEventListener('blur', hide);
}
