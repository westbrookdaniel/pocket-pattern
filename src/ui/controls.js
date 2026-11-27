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
  $('source-label').textContent =
    training !== null ? 'Voice setup' : track + (first ? ' / first take' : ' / two-bar loop');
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
        ? 'Perform two bars, then finish the take.'
        : 'Start after the two count-in clicks. The take ends after two bars.';
    add('Finish take', actions.finish, 'recording').dataset.symbol = 'stop';
    add('Cancel', actions.cancel);
  } else if (mode === 'review') {
    title.textContent = first ? 'Check the pulse' : 'Check your ' + track.toLowerCase() + ' take';
    hint.textContent = first
      ? pending.guessed
        ? 'Does the click land on your beat?'
        : 'Too few hits to infer a pulse. Set the BPM and listen.'
      : 'Hear the take against the pulse, then keep it to replace this track.';
    add(
      playing === 'raw' ? 'Stop take' : 'Hear pulse',
      actions.hear,
      '',
      'audition',
    ).dataset.symbol = playing === 'raw' ? 'stop' : 'play';
    if (first) {
      add('½ tempo', () => actions.bpm(pending.bpm / 2)).disabled = pending.bpm < 60;
      add('2× tempo', () => actions.bpm(pending.bpm * 2)).disabled = pending.bpm > 150;
    }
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
        ? 'Sing two bars on “da.” Your first take sets the tempo.'
        : 'Beatbox two bars freely. The first take sets the tempo.'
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
