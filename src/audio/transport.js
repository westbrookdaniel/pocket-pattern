import { makeSynth } from './synth.js';
import { stepsIn } from '../sequencer/pattern.js';

export class Transport {
  async ready() {
    if (!this.ctx || this.ctx.state === 'closed')
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
    if (this.ctx.state !== 'running') await this.ctx.resume();
    return this.ctx;
  }
  async previewNote(track, note, bpm) {
    const ctx = await this.ready();
    if (this.active) return;
    this.previewSynth ??= makeSynth(ctx);
    this.previewSynth.note(
      track,
      note.pitch,
      note.velocity,
      ctx.currentTime,
      Math.min(0.5, (note.length * 15) / bpm),
    );
  }
  stop() {
    this.previewSynth?.dispose();
    this.previewSynth = null;
    clearInterval(this.timer);
    clearTimeout(this.end);
    this.synth?.dispose();
    this.synth = null;
    if (this.source) {
      this.source.onended = null;
      try {
        this.source.stop();
      } catch {}
      this.source.disconnect();
      this.source = null;
    }
    this.active = false;
  }
  play(
    getPattern,
    {
      start = this.ctx.currentTime + 0.06,
      exclude = null,
      buffer = null,
      first = 0,
      count = stepsIn(getPattern()),
      once = false,
      countIn = false,
      onEnd = () => {},
    } = {},
  ) {
    this.stop();
    this.synth = makeSynth(this.ctx);
    this.active = true;
    const tick = 15 / getPattern().bpm;
    this.start = start;
    this.first = first;
    this.count = count;
    this.tick = tick;
    if (countIn)
      for (let i = 4; i > 0; i--)
        this.synth.note('Click', i === 4 ? 1 : 0, 0.85, start - i * tick * 4, 0.03);
    if (buffer) {
      this.source = this.ctx.createBufferSource();
      this.source.buffer = buffer;
      this.source.connect(this.ctx.destination);
      this.source.start(start);
    }
    let next = 0;
    const schedule = () => {
      const now = this.ctx.currentTime;
      if (now > start + next * tick + 0.12) next = Math.ceil((now - start) / tick);
      while (start + next * tick < now + 0.12 && (!once || next < count)) {
        const s = first + (next % count),
          time = Math.max(now, start + next * tick);
        for (const [track, notes] of Object.entries(getPattern().tracks)) {
          if (track === exclude) continue;
          for (const n of notes) {
            // A bar may start in the middle of a held backing note.
            if (n.step === s || (s === first && n.step < s && n.step + n.length > s))
              this.synth.note(
                track,
                n.pitch,
                n.velocity,
                time,
                tick * Math.min(first + count - s, n.step + n.length - s),
              );
          }
        }
        next++;
      }
      if (once && now >= start + (buffer?.duration ?? count * tick)) {
        this.stop();
        onEnd();
      }
    };
    this.timer = setInterval(schedule, 25);
    schedule();
    return start;
  }
  position() {
    if (!this.active || !this.tick) return -1;
    const step = Math.floor((this.ctx.currentTime - this.start) / this.tick);
    return step < 0 ? -1 : this.first + (step % this.count);
  }
  audition(raw, bpm, offset, click, onEnd) {
    this.stop();
    this.active = true;
    this.tick = 0;
    const ctx = this.ctx,
      start = ctx.currentTime + 0.04;
    this.auditionStart = start;
    const buffer = ctx.createBuffer(1, raw.samples.length, raw.rate);
    buffer.copyToChannel(raw.samples, 0);
    this.source = ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.connect(ctx.destination);
    this.synth = makeSynth(ctx);
    if (click)
      for (let beat = 0; offset + (beat * 60) / bpm < buffer.duration; beat++) {
        const at = offset + (beat * 60) / bpm;
        if (at >= 0) this.synth.note('Click', beat % 4 === 0 ? 1 : 0, 0.85, start + at, 0.04);
      }
    this.source.onended = () => {
      if (this.active && !this.tick) {
        this.stop();
        onEnd();
      }
    };
    this.source.start(start);
  }
}
