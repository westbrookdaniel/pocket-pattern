import { compileSong } from './project.js';
import { chasePose } from './chase-model.js';
export function chasePlayer(song) {
  const events = song.chases?.length ? compileSong(song).lanes.map((l) => l.events) : [];
  const buttons = new Map();
  return (cue, pos) => {
    const c = song.chases?.find((c) => c.id === cue.chase);
    if (!c) return [cue];
    if (pos >= cue.bar + c.bars) return [];
    let step = (pos - cue.bar) * 16;
    if (c.trigger === 'Sixteenth') step = Math.floor(step);
    if (c.trigger === 'First beat') step = Math.floor(step / 16) * 16;
    if (c.trigger === 'Random')
      step = Math.abs(Math.sin(17 + Math.floor(step / 4) * 73.3)) * c.bars * 16;
    if (c.trigger === 'Beat') step = Math.floor(step / 4) * 4;
    if (c.trigger === 'Channel') {
      const hit = events[c.channel]?.findLast(
        (n) => n.step <= pos * 16 && n.step >= cue.bar * 16 && n.velocity >= c.threshold,
      );
      if (!hit) return [];
      step = pos * 16 - hit.step;
    }
    if (c.trigger === 'Controller') {
      const pressed = Array.from(navigator.getGamepads?.() ?? []).some(
        (g) => g?.buttons[0]?.pressed,
      );
      const state = buttons.get(cue) ?? {};
      if (pos < state.pos) delete state.at;
      if (pressed && !state.down) state.at = pos;
      Object.assign(state, { pos, down: pressed });
      buttons.set(cue, state);
      if (state.at === undefined) return [];
      step = (pos - state.at) * 16;
    }
    return c.objects.map((o) => ({
      ...cue,
      shape: o.shape,
      color: o.color,
      pose: chasePose(c, o, step),
    }));
  };
}
