import { barsIn } from '../sequencer/pattern.js';
export const $ = (id) => document.getElementById(id);
export function key(label, action, style = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'key ' + style;
  b.textContent = label;
  b.onclick = action;
  return b;
}
export function takeControls(state, actions) {
  const { mode, pending, pattern, track, training, playing, latest } = state;
  const first = !pattern.bpm,
    melodic = track !== 'Drums';
  const title = $('title'),
    hint = $('hint'),
    box = $('tools');
  // Preserve the button under the pointer when editing BPM triggers a blur.
  // The same identity also keeps keyboard focus during repeated adjustments.
  const ordered = [];
  const add = (label, action, style = '', id = label) => {
    let button = [...box.children].find((b) => b.dataset.control === id);
    if (!button) button = key(label, action, style);
    button.dataset.control = id;
    button.textContent = label;
    button.className = 'key ' + style;
    button.onclick = action;
    button.disabled = false;
    ordered.push(button);
    return button;
  };
  const range = pending?.range ?? state.captureRange;
  const single = range?.count === 16 && ['recording', 'review'].includes(mode);
  const scope = single ? 'bar ' + (1 + range.first / 16) : barsIn(pattern) + '-bar loop';
  $('source-label').textContent =
    training !== null ? 'Voice setup' : track + (first ? ' / first take' : ' / ' + scope);
  $('rate').textContent = pending?.bpm ?? pattern.bpm ?? '—';
  const bpmInput = $('take-bpm');
  const editingTempo = first && mode === 'review';
  $('rate').hidden = editingTempo;
  bpmInput.hidden = !editingTempo;
  if (editingTempo) {
    bpmInput.value = pending.bpm;
    bpmInput.onchange = () => actions.bpm(bpmInput.valueAsNumber);
  }
  if (mode === 'opening' || mode === 'analyzing') {
    title.textContent = mode === 'opening' ? 'Opening microphone…' : 'Listening back…';
    hint.textContent =
      mode === 'opening'
        ? 'Allow microphone access in your browser.'
        : 'Finding the notes in your take.';
    if (mode === 'opening') add('Cancel', actions.cancel);
  } else if (mode === 'recording') {
    const label = ['kick', 'snare', 'hat'][training];
    title.textContent = label
      ? 'Record your ' + label
      : !first
        ? 'Record ' + track.toLowerCase()
        : 'Record freely';
    hint.textContent = label
      ? 'Make at least three spaced hits, varying how loud you play.'
      : first
        ? 'Perform ' + (single ? 'one bar' : barsIn(pattern) + ' bars') + ', then finish the take.'
        : 'Start after the four count-in clicks. Record ' +
          (single ? 'one bar' : barsIn(pattern) + ' bars') +
          '.';
    add('Finish take', actions.finish, 'recording').dataset.symbol = 'stop';
    add('Cancel', actions.cancel);
  } else if (mode === 'review') {
    title.textContent = first ? 'Check the pulse' : 'Check your ' + track.toLowerCase() + ' take';
    hint.textContent = first
      ? pending.guessed
        ? 'Does the click land on your beat?'
        : 'Too few hits to infer a pulse. Set the BPM and listen.'
      : 'Keep this take to replace ' +
        track.toLowerCase() +
        ' in ' +
        (single ? scope : 'the recorded bars') +
        '.';
    add(
      playing === 'raw' ? 'Stop take' : 'Hear pulse',
      actions.hear,
      '',
      'audition',
    ).dataset.symbol = playing === 'raw' ? 'stop' : 'play';
    if (first) {
      for (const [label, factor] of [
        ['½ tempo', 0.5],
        ['2× tempo', 2],
      ]) {
        const value = pending.bpm * factor;
        const available = value >= 30 && value <= 300;
        const control = add(label, () => {
          if (available) actions.bpm(value);
        });
        control.setAttribute('aria-disabled', String(!available));
      }
    }
    add('Re-quantize', actions.align);
    add('Shift earlier 10 ms', actions.earlier);
    add('Beat 1 ←', () => actions.nudge(-1));
    add('Beat 1 →', () => actions.nudge(1));
    add('Discard take', actions.cancel);
    add(
      first ? 'Use ' + pending.bpm + ' BPM' : 'Keep take',
      actions.accept,
      'primary accept',
      'accept',
    );
  } else {
    title.textContent = first ? 'Start at your own tempo' : 'Tempo locked';
    hint.textContent = first
      ? melodic
        ? 'Sing your loop on “da.” Your first take sets the tempo.'
        : 'Beatbox your loop freely. The first take sets the tempo.'
      : melodic
        ? 'Use headphones and sing one note at a time over the loop.'
        : 'Use headphones to beatbox a new drum take over the loop.';
    add('Record ' + track.toLowerCase(), actions.record, 'primary').dataset.symbol = 'record';
    if (first) add('Try example beat', actions.demo);
    if (latest)
      add(
        playing === 'raw' ? 'Stop take' : 'Original take',
        actions.hear,
        '',
        'original',
      ).dataset.symbol = playing === 'raw' ? 'stop' : 'play';
  }
  const focused = box.contains(document.activeElement);
  for (const old of [...box.children]) if (!ordered.includes(old)) old.remove();
  ordered.forEach((button, index) => {
    if (box.children[index] !== button) box.insertBefore(button, box.children[index] ?? null);
  });
  if (focused && !box.contains(document.activeElement)) ordered.find((b) => !b.disabled)?.focus();
}
