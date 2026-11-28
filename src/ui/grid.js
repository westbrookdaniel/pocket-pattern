import { putNote } from '../sequencer/pattern.js';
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
      if (!b || this.locked || this.gesture || e.button !== 0 || !e.isPrimary) return;
      const bounds = b.getBoundingClientRect();
      const onHandle =
        b.classList.contains('tail') && e.clientX >= bounds.right - bounds.width * 0.35;
      this.gesture = { id: e.pointerId, cell: b, resize: e.shiftKey || onHandle, target: b };
      host.setPointerCapture(e.pointerId);
      this.focus = [...host.querySelectorAll('.pad')].indexOf(b);
      b.focus();
      b.classList.add('pressed');
      e.preventDefault();
    });
    const destination = (e) => {
      const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('.pad');
      return cell && host.contains(cell) ? cell : null;
    };
    host.addEventListener('pointermove', (e) => {
      const g = this.gesture;
      if (!g || g.id !== e.pointerId) return;
      const cell = destination(e);
      if (g.target === cell) return;
      g.target = cell;
      this.clearPreview();
      if (!cell || cell === g.cell) return;
      const { note } = this.proposal(g.cell, cell, g.resize);
      if (note)
        for (const b of host.querySelectorAll('[data-pitch="' + note.pitch + '"]')) {
          const step = Number(b.dataset.step);
          if (step >= note.step && step < note.step + note.length) b.classList.add('landing');
        }
    });
    host.addEventListener('pointerup', (e) => {
      const g = this.gesture;
      if (!g || g.id !== e.pointerId) return;
      const cell = destination(e);
      this.cancelDrag();
      if (cell) {
        const changed = !this.locked;
        this.change(g.cell, cell, g.resize && cell !== g.cell);
        if (changed && e.pointerType === 'touch') navigator.vibrate?.(8);
      }
    });
    host.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId === this.gesture?.id) this.cancelDrag();
    });
    host.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.gesture?.id) this.cancelDrag();
    });
    host.addEventListener('click', (e) => {
      const b = e.target.closest('.pad');
      if (b && e.detail === 0) this.change(b, b, false);
    });
    host.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.gesture) {
        this.cancelDrag();
        e.preventDefault();
        return;
      }
      if (!e.target.matches('.pad')) return;
      if (['Delete', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        if (!this.locked && e.target.getAttribute('aria-pressed') === 'true')
          this.change(e.target, e.target, false);
        return;
      }
      const pads = [...host.querySelectorAll('.pad')],
        move = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -this.columns, ArrowDown: this.columns }[
          e.key
        ];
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
  trace(take, start) {
    const canvas = document.createElement('canvas'),
      host = this.host;
    host.querySelector('.pitch-trace')?.remove();
    canvas.className = 'pitch-trace';
    canvas.ariaHidden = 'true';
    const cells = host.querySelectorAll('.pad');
    if (!cells.length || !host.clientWidth) return;
    const a = cells[0].getBoundingClientRect(),
      b = cells[cells.length - 1].getBoundingClientRect(),
      base = host.getBoundingClientRect();
    const width = b.right - a.left,
      height = b.bottom - a.top;
    if (!width || !height) return;
    Object.assign(canvas.style, {
      left: a.left - base.left + 'px',
      top: a.top - base.top + 'px',
      width: width + 'px',
      height: height + 'px',
    });
    canvas.width = Math.ceil(width * devicePixelRatio);
    canvas.height = Math.ceil(height * devicePixelRatio);
    const g = canvas.getContext('2d');
    g.scale(devicePixelRatio, devicePixelRatio);
    g.strokeStyle = '#ffe8a7';
    g.lineWidth = 1.5;
    g.beginPath();
    let prev = -1;
    for (const point of take.contour) {
      const t = point.time - take.offset;
      const step =
        take.range.first + (take.range.stepAt ? take.range.stepAt(t) : (t * take.bpm) / 15);
      const x = ((step - start) * width) / this.columns,
        y = ((this.low + 12.5 - point.pitch + (this.track === 'Bass' ? 12 : 0)) * height) / 13;
      if (point.time - prev > 0.04) g.moveTo(x, y);
      else g.lineTo(x, y);
      prev = point.time;
    }
    g.stroke();
    host.append(canvas);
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
  clearPreview() {
    this.host.querySelectorAll('.landing').forEach((b) => b.classList.remove('landing'));
  }
  cancelDrag() {
    const g = this.gesture;
    if (!g) return;
    this.gesture = null;
    g.cell.classList.remove('pressed');
    this.clearPreview();
    if (this.host.hasPointerCapture(g.id)) this.host.releasePointerCapture(g.id);
  }
  proposal(from, to, resize) {
    const step = Number(from.dataset.step),
      pitch = Number(from.dataset.pitch);
    const dest = Number(to.dataset.step),
      nextPitch = Number(to.dataset.pitch);
    const old = this.notes.find(
      (n) => n.pitch === pitch && n.step <= step && step < n.step + n.length,
    );
    const remaining = this.notes.filter((n) => n !== old);
    if (old && from === to && !resize) {
      return { remaining, note: null };
    }
    const extend = this.track !== 'Drums' && (resize || (!old && from !== to));
    const pos = extend
      ? (old?.step ?? Math.min(step, dest))
      : Math.max(0, dest - (old ? step - old.step : 0));
    const end = old ? dest : Math.max(step, dest);
    const length = extend ? Math.max(1, end - pos + 1) : (old?.length ?? 1);
    const note = {
      step: pos,
      length: Math.min(this.total - pos, length),
      pitch: extend ? pitch : nextPitch,
      velocity: old?.velocity ?? 0.8,
    };
    return { remaining, note };
  }
  change(from, to, resize) {
    if (this.locked) return;
    const { remaining, note } = this.proposal(from, to, resize);
    this.edit(note ? putNote(remaining, this.track, note) : remaining, note);
  }
  show(notes, start, columns, locked, total) {
    this.total = total;
    this.cancelDrag();
    this.columns = columns;
    this.locked = locked;
    this.notes = notes;
    const pitches =
      this.track === 'Drums'
        ? drumPitches
        : Array.from({ length: 13 }, (_, i) => this.low + 12 - i);
    const fragment = document.createDocumentFragment();
    fragment.append(document.createElement('span'));
    for (let i = 0; i < columns; i++) {
      const span = document.createElement('span');
      span.className = 'beat';
      span.textContent = i % 4 ? '·' : String(1 + ((start + i) % 16) / 4);
      fragment.append(span);
    }
    this.focus = Math.min(this.focus, pitches.length * columns - 1);
    let index = 0;
    for (const [r, pitch] of pitches.entries()) {
      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = this.track === 'Drums' ? ['Kick', 'Snare', 'Hat'][r] : pitchName(pitch);
      fragment.append(label);
      for (let i = 0; i < columns; i++) {
        const step = start + i,
          b = document.createElement('button');
        const match = notes.find(
          (n) => n.pitch === pitch && n.step <= step && step < n.step + n.length,
        );
        b.className = [
          'pad',
          Math.floor(i / 4) % 2 ? 'alt' : '',
          match && match.step !== step ? 'hold' : '',
          this.track !== 'Drums' && match && step === match.step + match.length - 1 ? 'tail' : '',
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
          label.textContent +
            ', bar ' +
            (Math.floor(step / 16) + 1) +
            ', step ' +
            ((step % 16) + 1),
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
