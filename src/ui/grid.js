import { putNote, STEPS } from '../sequencer/pattern.js';
import { drumPitches } from '../analysis/drums.js';
const colors = ['#ff996d', '#e8b775', '#9fbbb9'];
const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const pitchName = (pitch) => names[pitch % 12] + (Math.floor(pitch / 12) - 1);
export class Grid {
  constructor(track, edit) {
    this.track = track;
    this.host = document.getElementById(track);
    this.edit = edit;
    this.low = track === 'Bass' ? 36 : 60;
    this.focus = 0;
    const host = this.host;
    host.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.pad');
      if (!b || this.locked || e.button !== 0) return;
      this.gesture = { id: e.pointerId, cell: b, resize: e.shiftKey };
      host.setPointerCapture(e.pointerId);
      b.focus();
      e.preventDefault();
    });
    host.addEventListener('pointerup', (e) => {
      if (!this.gesture || e.pointerId !== this.gesture.id) return;
      const from = this.gesture.cell,
        target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.pad');
      const resize = this.gesture.resize;
      this.gesture = null;
      if (target && host.contains(target)) this.change(from, target, resize);
    });
    host.addEventListener('pointercancel', () => {
      this.gesture = null;
    });
    host.addEventListener('click', (e) => {
      const b = e.target.closest('.pad');
      if (b && e.detail === 0) this.change(b, b, false);
    });
    host.addEventListener('keydown', (e) => {
      if (!e.target.matches('.pad')) return;
      const pads = [...host.querySelectorAll('.pad')],
        move = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -16, ArrowDown: 16 }[e.key];
      if (move) {
        e.preventDefault();
        const i = Math.max(0, Math.min(pads.length - 1, pads.indexOf(e.target) + move));
        e.target.tabIndex = -1;
        pads[i].tabIndex = 0;
        pads[i].focus();
        this.focus = i;
      }
    });
  }
  fit(notes) {
    if (!notes.length || this.track === 'Drums') return;
    const pitches = notes.map((n) => n.pitch).sort((a, b) => a - b);
    const first = pitches[0],
      last = pitches.at(-1);
    const low =
      last - first <= 12
        ? Math.max(last - 12, Math.min(first, 12 * Math.floor(first / 12)))
        : pitches[Math.floor(pitches.length / 2)] - 6;
    this.low = Math.max(0, Math.min(115, low));
  }
  change(from, to, resize) {
    if (this.locked) return;
    const step = Number(from.dataset.step),
      pitch = Number(from.dataset.pitch);
    const dest = Number(to.dataset.step),
      nextPitch = Number(to.dataset.pitch);
    const old = this.notes.find(
      (n) => n.pitch === pitch && n.step <= step && step < n.step + n.length,
    );
    const remaining = this.notes.filter((n) => n !== old);
    if (old && from === to && !resize) {
      this.edit(remaining);
      return;
    }
    const extend = this.track !== 'Drums' && (resize || (!old && from !== to));
    const pos = extend
      ? (old?.step ?? Math.min(step, dest))
      : Math.max(0, dest - (old ? step - old.step : 0));
    const length = extend ? Math.max(1, dest - pos + 1) : (old?.length ?? 1);
    const note = {
      step: pos,
      length: Math.min(STEPS - pos, length),
      pitch: extend ? pitch : nextPitch,
      velocity: old?.velocity ?? 0.8,
    };
    this.edit(putNote(remaining, this.track, note), note);
  }
  show(notes, bar, locked) {
    this.locked = locked;
    this.notes = notes;
    const pitches =
      this.track === 'Drums'
        ? drumPitches
        : Array.from({ length: 13 }, (_, i) => this.low + 12 - i);
    const fragment = document.createDocumentFragment();
    fragment.append(document.createElement('span'));
    for (let i = 0; i < 16; i++) {
      const span = document.createElement('span');
      span.className = 'beat';
      span.textContent = i % 4 ? '·' : String(1 + i / 4);
      fragment.append(span);
    }
    let index = 0;
    for (const [r, pitch] of pitches.entries()) {
      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = this.track === 'Drums' ? ['Kick', 'Snare', 'Hat'][r] : pitchName(pitch);
      fragment.append(label);
      for (let i = 0; i < 16; i++) {
        const step = bar * 16 + i,
          b = document.createElement('button');
        const match = notes.find(
          (n) => n.pitch === pitch && n.step <= step && step < n.step + n.length,
        );
        b.className = [
          'pad',
          Math.floor(i / 4) % 2 ? 'alt' : '',
          match && match.step !== step ? 'hold' : '',
          this.track !== 'Drums' && names[pitch % 12].includes('♯') ? 'black' : '',
        ].join(' ');
        b.style.setProperty(
          '--hit',
          this.track === 'Drums' ? colors[r] : this.track === 'Lead' ? '#96c4be' : '#aaaed1',
        );
        b.dataset.step = step;
        b.dataset.pitch = pitch;
        b.tabIndex = index++ === this.focus ? 0 : -1;
        b.setAttribute(
          'aria-label',
          label.textContent + ', bar ' + (bar + 1) + ', step ' + (i + 1),
        );
        b.setAttribute('aria-pressed', !!match);
        b.setAttribute('aria-disabled', locked);
        fragment.append(b);
      }
    }
    const active = this.host.contains(document.activeElement)
      ? document.activeElement.dataset
      : null;
    this.host.replaceChildren(fragment);
    if (active)
      this.host
        .querySelector('[data-step="' + active.step + '"][data-pitch="' + active.pitch + '"]')
        ?.focus();
  }
  mark(step) {
    this.host.querySelectorAll('.current').forEach((el) => el.classList.remove('current'));
    this.host
      .querySelectorAll('[data-step="' + step + '"]')
      .forEach((el) => el.classList.add('current'));
  }
}
