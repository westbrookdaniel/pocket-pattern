// The strip stays mounted so a clock update cannot steal focus from a take action.
export function editStrip(actions) {
  const host = document.createElement('div');
  host.className = 'edit-strip';
  const caption = document.createElement('span');
  host.append(caption);
  const keys = new Map();
  function key(label, fn, help = label) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.title = help;
    b.onclick = fn;
    b.hidden = true;
    keys.set(label, b);
    host.append(b);
    return b;
  }
  const source = key('Drums', actions.chooseCapture, 'Choose recording instrument');
  key('Takes', actions.regionTakes, 'Open region take folder');
  key('Clear', actions.clearRange, 'Clear selected cells');
  key('Finish take', () => actions.takeAction('finish'));
  key('Keep take', () => actions.takeAction('accept'));
  key('Keep & record next', () => actions.takeAction('acceptNext'));
  key('Discard', () => actions.takeAction('cancel'));
  key('Hear pulse', () => actions.takeAction('hear'));
  key('Beat 1 ←', () => actions.takeAction('nudge', -1));
  key('Beat 1 →', () => actions.takeAction('nudge', 1));
  key('Shift earlier', () => actions.takeAction('earlier'));
  key('½ tempo', () => actions.takeAction('bpm', current.bpm / 2));
  key('2× tempo', () => actions.takeAction('bpm', current.bpm * 2));
  let current,
    pointed,
    state,
    base = '',
    locked = false;
  function paint() {
    let hint = base;
    if (!locked && pointed?.isConnected && !state.cellRange && !state.noteAnchor) {
      const el = pointed.closest(
        '.song-ruler span,.song-labels button,.song-row button,.work-roll button',
      );
      if (el) {
        let action;
        if (el.matches('.song-ruler span')) action = 'Click to seek · drag to cycle';
        else if (el.closest('.song-labels') && +el.dataset.lane < 24)
          action = 'Open track ' + (+el.dataset.lane + 1) + ' actions';
        else if (el.classList.contains('repeat-bar') && state.tool === 'Pointer')
          action = 'Repeat the whole linked riff';
        else if (el.classList.contains('note-end'))
          action = 'Drag the right edge to change note length';
        else if (
          state.tool === 'Pointer' &&
          el.matches('.song-row button:not([data-clip]),.work-roll button[data-index="-1"]')
        )
          action = 'Drag to select cells · Delete clears the selection';
        if (action)
          hint =
            state.tool +
            ' · ' +
            action +
            (state.clipboardLabel ? ' · ' + state.clipboardLabel : '');
      }
    }
    if (caption.textContent !== hint) caption.textContent = hint;
  }
  return {
    host,
    point(el) {
      pointed = el;
      if (state) paint();
    },
    update(s, panel, detail, status) {
      const song = !panel && s.page === 'Song';
      const take = song && s.take;
      current = take;
      const enabled = new Set();
      let hint;
      if (take) {
        hint = take.countdown
          ? 'Count in · ' + take.countdown
          : {
              opening: 'Opening microphone…',
              recording: 'Recording',
              analyzing: 'Finding notes…',
              review: 'Review take',
            }[take.mode];
        hint += ' · Ch ' + (take.lane + 1) + ' · Bar ' + (take.first + 1);
        if (take.error) hint = take.error;
        enabled.add('Discard');
        if (take.mode === 'recording') enabled.add('Finish take');
        if (take.mode === 'review') {
          for (const k of [
            'Keep take',
            'Keep & record next',
            'Hear pulse',
            'Beat 1 ←',
            'Beat 1 →',
            'Shift earlier',
          ])
            enabled.add(k);
          if (take.guessing) {
            enabled.add('½ tempo');
            enabled.add('2× tempo');
          }
        }
      } else if (song) {
        hint =
          s.tool === 'Pencil'
            ? 'Draw · ' + (s.brushName || 'Choose a riff')
            : 'Pointer · drag to move · Alt-drag to copy';
        if (s.cellRange)
          hint =
            (Math.abs(s.cellRange.lane - s.lane) + 1) * (Math.abs(s.cellRange.bar - s.bar) + 1) +
            ' cells · Delete to clear';
        else if (s.selection.size) hint += ' · ' + s.selection.size + ' selected';
        if (s.clipboardLabel) hint += ' · ' + s.clipboardLabel;
        if (s.armed !== null) {
          hint = 'Armed · Channel ' + (s.armed + 1) + ' · ' + hint;
          enabled.add('Drums');
        }
        if (s.hasTakes) enabled.add('Takes');
        if (s.cellRange || s.rulerBar === s.bar) enabled.add('Clear');
      } else if (!panel && s.page === 'Riff') {
        hint = s.noteAnchor
          ? 'Selected notes · Delete to clear'
          : (s.tool === 'Pencil'
              ? 'Draw notes'
              : 'Move notes · drag edge to resize · Alt-drag to copy') +
            ' · ' +
            s.inst +
            ' · ' +
            s.linkCount +
            (s.linkCount === 1 ? ' use' : ' uses');
        if (s.clipboardLabel) hint += ' · ' + s.clipboardLabel;
      }
      if (!hint)
        hint = {
          Voice: 'Record a pattern · choose Drums, Lead or Bass',
          Samples: panel
            ? 'Set sample points and process audio'
            : 'Select the waveform · drag to mark a range',
          Jam: 'Click a loop · [ ] change keyboard set · loops launch on the next beat',
          Video: panel ? 'Choose a scene to edit' : 'Click a bar to place a video cue',
          Mixer: 'Select a channel · drag to set levels',
          Envelope: 'Click to add or move an envelope point',
          Files: 'Select a song slot to load or save',
          CD: 'Choose a source · mark a sample',
          Options: 'Choose a device or song setting',
          Riff: 'Select a riff to edit its parameters',
        }[panel || s.page];
      state = s;
      base = status || hint || '';
      locked = Boolean(take || status || panel);
      paint();
      host.hidden = !caption.textContent && !enabled.size;
      for (const [name, b] of keys) b.hidden = !enabled.has(name);
      source.textContent = s.captureInstrument;
      keys.get('Hear pulse').textContent = take?.raw ? 'Stop preview' : 'Hear pulse';
      keys.get('Keep take').textContent = take?.guessing ? 'Use ' + take.bpm + ' BPM' : 'Keep take';
      keys.get('½ tempo').disabled = !take || take.bpm < 60;
      keys.get('2× tempo').disabled = !take || take.bpm > 150;
    },
  };
}
