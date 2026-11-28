import { validateTemplates } from './jam-templates.js';
import { validOwnedSamples } from '../samples/model.js';
import { shapes } from './video-shapes.js';
import { validChases } from './chase-model.js';
import { curves, validCurve } from '../audio/expression.js';
import { validReverbRoom } from '../sequencer/conductor.js';
// Times in a project are zero-based bars. Compiled note times are sixteenths.
export const MAX_SONG_BARS = 999;
export const instruments = ['Drums', 'Bass', 'Lead', 'Keys', 'Pad', 'Pluck', 'Sample'];
export const colors = ['#e5b949', '#4bcaa1', '#53bde3', '#a598ed', '#ec886f', '#b8d458'];
export { shapes } from './video-shapes.js';
export const mixDefaults = () => ({
  volume: 0.76,
  pan: 0,
  mute: false,
  solo: false,
  delay: 0,
  reverb: 0,
  cutoff: 20000,
});
export const uid = () => crypto.randomUUID();
export const blankRiff = () => ({ id: uid(), name: 'New riff', color: 2, bars: 1, notes: [] });
export const makeLane = (name) => ({
  id: uid(),
  name,
  mix: mixDefaults(),
  automation: [],
  clips: [],
});
export function emptySong() {
  return {
    version: 1,
    id: uid(),
    name: 'Untitled song',
    bpm: 120,
    bars: 8,
    lanes: [makeLane('Channel 01')],
    riffs: [],
    visuals: [],
  };
}
const inRange = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const int = (v, min, max) => Number.isInteger(v) && inRange(v, min, max);
const name = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 100;
const list = (a, max) => Array.isArray(a) && a.length <= max;
const unique = (a) => new Set(a.map((x) => x.id)).size === a.length;
export const limits = { volume: [0, 1], pan: [-1, 1], cutoff: [20, 20000] };
export const modes = ['chromatic', 'major', 'minor'];
export const noteEffects = ['none', 'echo', 'reverb'];
export const subdivisionStyles = ['off', 'dry', 'reverb'];

function validMaster(point, first, bars) {
  if (!point || !int(point.bar, first, bars - 1)) return false;
  if (point.bpm !== undefined && !int(point.bpm, 30, 300)) return false;
  if (point.transpose !== undefined && !int(point.transpose, -48, 48)) return false;
  if (point.mode !== undefined && !modes.includes(point.mode)) return false;
  const end = (range) => range && int(range.endBar, point.bar + 1, bars);
  if (
    point.tempoRamp !== undefined &&
    (!end(point.tempoRamp) || !int(point.tempoRamp.bpm, 30, 300))
  )
    return false;
  const levels = (range, max) => range && inRange(range.from, 0, max) && inRange(range.to, 0, max);
  if (point.volume !== undefined && (!end(point.volume) || !levels(point.volume, 1))) return false;
  const reverb = point.reverb;
  return (
    reverb === undefined ||
    (end(reverb) &&
      levels(reverb, 1) &&
      (reverb.room === undefined || validReverbRoom(reverb.room)) &&
      (reverb.delay === undefined || levels(reverb.delay, 500)) &&
      (reverb.feedback === undefined || levels(reverb.feedback, 1)))
  );
}

function validAmChannels(riff) {
  const routing = riff.amChannels;
  if (routing === undefined) return true;
  if (!routing || typeof routing !== 'object' || Array.isArray(routing)) return false;
  const last = (riff.channels ?? 1) - 1;
  return Object.entries(routing).every(
    ([source, target]) =>
      String(Number(source)) === source &&
      int(Number(source), 0, last) &&
      int(target, 0, last) &&
      !Object.hasOwn(routing, target),
  );
}

function validNote(n, bars, channels) {
  return !(
    !n ||
    !instruments.includes(n.instrument) ||
    !int(n.channel ?? 0, 0, channels - 1) ||
    !int(n.step, 0, bars * 16 - 1) ||
    !int(n.length, 1, bars * 16 - n.step) ||
    !int(n.pitch, 0, 127) ||
    (n.originalPitch !== undefined && !int(n.originalPitch, 0, 127)) ||
    !inRange(n.velocity, 0, 1) ||
    (n.gainRamps !== undefined &&
      (!list(n.gainRamps, 32) ||
        !n.gainRamps.every(
          (ramp) =>
            Array.isArray(ramp) &&
            ramp.length === 2 &&
            inRange(ramp[0], 0, 1) &&
            inRange(ramp[1], 0, 1),
        ))) ||
    (n.amTarget !== undefined &&
      (!int(n.amTarget, 0, channels - 1) || n.amTarget === (n.channel ?? 0))) ||
    (n.repeat !== undefined && !int(n.repeat, 1, 8)) ||
    (n.subdivisions !== undefined &&
      (!list(n.subdivisions, 8) ||
        !n.subdivisions.length ||
        !n.subdivisions.every((style) => subdivisionStyles.includes(style)))) ||
    (n.effect !== undefined && !noteEffects.includes(n.effect)) ||
    (n.am !== undefined && (!n.am || !inRange(n.am.rate, 0.1, 32) || !inRange(n.am.depth, 0, 1))) ||
    (n.muted !== undefined && typeof n.muted !== 'boolean') ||
    (n.bend !== undefined && !inRange(n.bend, -12, 12)) ||
    (n.vibrato !== undefined && !inRange(n.vibrato, 0, 1)) ||
    Object.keys(curves).some((k) => n[k] !== undefined && !validCurve(n[k], k)) ||
    (n.sampleStart !== undefined && !inRange(n.sampleStart, 0, 1)) ||
    (n.vibratoRate !== undefined && !inRange(n.vibratoRate, 0.1, 32)) ||
    (n.pan !== undefined && !inRange(n.pan, -1, 1)) ||
    (n.instrument === 'Sample' && !name(n.sampleId))
  );
}

export function validSong(s) {
  if (
    !s ||
    s.version !== 1 ||
    !name(s.id) ||
    !name(s.name) ||
    (s.author !== undefined && !name(s.author)) ||
    !int(s.bars, 1, MAX_SONG_BARS) ||
    !int(s.bpm, 30, 300) ||
    !list(s.riffs, 2048) ||
    !list(s.lanes, 24) ||
    !s.lanes.length ||
    !list(s.visuals, MAX_SONG_BARS * 8)
  )
    return false;
  if (
    s.master !== undefined &&
    (!list(s.master, MAX_SONG_BARS) ||
      !s.master.every((m, i) => validMaster(m, i ? s.master[i - 1].bar + 1 : 0, s.bars)))
  )
    return false;
  const ids = new Map();
  const eventCounts = new Map();
  for (const r of s.riffs) {
    if (
      !r ||
      !name(r.id) ||
      ids.has(r.id) ||
      !name(r.name) ||
      (r.source !== undefined && !name(r.source)) ||
      (r.instrument !== undefined && !instruments.includes(r.instrument)) ||
      !int(r.bars, 1, 16) ||
      !int(r.channels ?? 1, 1, 24) ||
      !int(r.color, 0, 5) ||
      !validAmChannels(r) ||
      !list(r.notes, 8192)
    )
      return false;
    ids.set(r.id, r);
    let count = 0;
    for (const n of r.notes) {
      if (!validNote(n, r.bars, r.channels ?? 1)) return false;
      if (!n.muted)
        count += n.subdivisions?.filter((style) => style !== 'off').length ?? n.repeat ?? 1;
    }
    eventCounts.set(r.id, count);
  }
  if (!s.lanes.every((l) => l && name(l.id) && name(l.name)) || !unique(s.lanes)) return false;
  if (
    s.jam !== undefined &&
    (!Array.isArray(s.jam) ||
      s.jam.length !== 4 ||
      s.jam.some(
        (row) =>
          !Array.isArray(row) || row.length !== 4 || row.some((id) => id !== null && !ids.has(id)),
      ))
  )
    return false;
  if (
    s.jamMelody !== undefined &&
    (!Array.isArray(s.jamMelody) ||
      s.jamMelody.length !== 4 ||
      !s.jamMelody.every((id) => id === null || ids.has(id)))
  )
    return false;
  let eventCount = 0;
  const clipIds = new Set();
  const occupied = s.lanes.map(() => new Uint8Array(s.bars));
  for (const [index, l] of s.lanes.entries()) {
    const m = l.mix;
    if (
      !m ||
      !['volume', 'reverb', 'delay'].every((k) => inRange(m[k], 0, 1)) ||
      !inRange(m.pan, -1, 1) ||
      !inRange(m.cutoff, 20, 20000) ||
      typeof m.mute !== 'boolean' ||
      typeof m.solo !== 'boolean' ||
      !list(l.clips, MAX_SONG_BARS) ||
      !list(l.automation, MAX_SONG_BARS * 3)
    )
      return false;
    let end = 0;
    for (const c of l.clips) {
      if (
        !c ||
        !name(c.id) ||
        clipIds.has(c.id) ||
        (c.takeFolder !== undefined &&
          (!list(c.takeFolder, 16) ||
            !c.takeFolder.every(
              (t) =>
                t &&
                name(t.riff) &&
                int(t.bar, 0, 15) &&
                int(t.count, 1, 16 - t.bar) &&
                int(t.channel, 0, 23) &&
                instruments.includes(t.instrument) &&
                list(t.notes, 8192) &&
                t.notes.every(
                  (n) =>
                    validNote(n, 16, 24) &&
                    n.instrument === t.instrument &&
                    (n.channel ?? 0) === t.channel &&
                    int(n.step, t.bar * 16, (t.bar + t.count) * 16 - 1) &&
                    int(n.length, 1, (t.bar + t.count) * 16 - n.step) &&
                    int(n.pitch, 0, 127) &&
                    inRange(n.velocity, 0, 1),
                ),
            ))) ||
        !ids.has(c.riff) ||
        !int(c.bar, end, s.bars - 1) ||
        !int(c.transpose, -48, 48) ||
        !inRange(c.gain, 0, 1) ||
        (c.gainEnd !== undefined && !inRange(c.gainEnd, 0, 1))
      )
        return false;
      end = c.bar + ids.get(c.riff).bars;
      const last = index + (ids.get(c.riff).channels ?? 1);
      if (end > s.bars || last > s.lanes.length) return false;
      for (let i = index; i < last; i++) {
        if (occupied[i].subarray(c.bar, end).includes(1)) return false;
        occupied[i].fill(1, c.bar, end);
      }
      eventCount += eventCounts.get(c.riff);
      if (eventCount > 120000) return false;
      clipIds.add(c.id);
    }
    const points = new Set();
    for (const p of l.automation) {
      if (
        !p ||
        !Object.hasOwn(limits, p.param) ||
        !int(p.bar, 0, s.bars - 1) ||
        !inRange(p.value, ...limits[p.param])
      )
        return false;
      const key = p.param + ':' + p.bar;
      if (points.has(key)) return false;
      points.add(key);
    }
  }
  if (!validChases(s) || !validateTemplates(s)) return false;
  if (!validOwnedSamples(s.sampleIds) || (s.memorySlot !== undefined && !int(s.memorySlot, 0, 299)))
    return false;
  if (
    s.jamBreaks !== undefined &&
    (!list(s.jamBreaks, 4) ||
      s.jamBreaks.length !== 4 ||
      !s.jamBreaks.every(
        (row) =>
          Array.isArray(row) && row.length === 4 && row.every((id) => id === null || ids.has(id)),
      ))
  )
    return false;
  if (
    s.jamMix !== undefined &&
    (!list(s.jamMix, 4) ||
      s.jamMix.length !== 4 ||
      !s.jamMix.every((m) => m && inRange(m.volume, 0, 1) && int(m.octave, -3, 3)))
  )
    return false;
  const cues = new Set();
  return s.visuals.every((v) => {
    if (
      !v ||
      !int(v.bar, 0, s.bars - 1) ||
      !int(v.layer ?? 0, 0, 7) ||
      !shapes.includes(v.shape) ||
      !int(v.color, 0, 5) ||
      !inRange(v.speed, 0.25, 4) ||
      (v.caption !== undefined && (typeof v.caption !== 'string' || v.caption.length > 60))
    )
      return false;
    const key = (v.layer ?? 0) + ':' + v.bar;
    if (cues.has(key)) return false;
    cues.add(key);
    return true;
  });
}
export function spanFree(s, startLane, bar, bars, channels = 1, movingId = null) {
  const lastLane = startLane + channels;
  if (startLane < 0 || lastLane > 24 || bar < 0 || bar + bars > MAX_SONG_BARS) return false;
  const byId = new Map(s.riffs.map((r) => [r.id, r]));
  for (let i = 0; i < Math.min(s.lanes.length, lastLane); i++) {
    for (const c of s.lanes[i].clips) {
      const other = byId.get(c.riff);
      if (
        c.id !== movingId &&
        i + (other.channels ?? 1) > startLane &&
        bar < c.bar + other.bars &&
        c.bar < bar + bars
      )
        return false;
    }
  }
  return true;
}
export function placeClip(s, laneId, riffId, bar, movingId = null) {
  const lane = s.lanes.find((l) => l.id === laneId),
    riff = s.riffs.find((r) => r.id === riffId);
  if (!lane || !riff || !Number.isInteger(bar) || bar < 0 || bar + riff.bars > s.bars)
    throw Error('The riff needs more room. Extend the song or choose an earlier bar.');
  const startLane = s.lanes.indexOf(lane),
    lastLane = startLane + (riff.channels ?? 1);
  if (lastLane > s.lanes.length) throw Error('The riff needs more channels.');
  if (!spanFree(s, startLane, bar, riff.bars, riff.channels ?? 1, movingId))
    throw Error('That channel already has a riff in those bars.');
  const old = s.lanes.flatMap((l) => l.clips).find((c) => c.id === movingId);
  if (old) for (const l of s.lanes) l.clips = l.clips.filter((c) => c.id !== old.id);
  const c = {
    id: old?.id ?? uid(),
    riff: riffId,
    bar,
    transpose: old?.transpose ?? 0,
    gain: old?.gain ?? 1,
    ...(old?.gainEnd !== undefined ? { gainEnd: old.gainEnd } : {}),
  };
  lane.clips.push(c);
  lane.clips.sort((a, b) => a.bar - b.bar);
  return c;
}
export function compileSong(s) {
  const riffs = new Map(s.riffs.map((r) => [r.id, r]));
  const lanes = s.lanes.map(({ id, mix, automation }) => ({
    id,
    mix: { ...mix },
    automation: [...automation],
    events: [],
  }));
  for (const [base, lane] of s.lanes.entries())
    for (const c of lane.clips) {
      const riff = riffs.get(c.riff);
      const regionGain =
        c.gainEnd === undefined || c.gainEnd === c.gain
          ? undefined
          : {
              start: c.bar * 16,
              end: (c.bar + riff.bars) * 16,
              from: c.gain,
              to: c.gainEnd,
            };
      for (const n of riff.notes) {
        if (n.muted) continue;
        const channel = n.channel ?? 0;
        const target = n.amTarget ?? riff.amChannels?.[channel];
        const modulator = target !== undefined;
        const output = lanes[base + (target ?? channel)].events;
        const repeats = n.subdivisions?.length ?? n.repeat ?? 1;
        const length = n.length / repeats;
        for (let i = 0; i < repeats; i++) {
          const subdivision = n.subdivisions?.[i];
          if (subdivision === 'off') continue;
          const gainRamps = n.gainRamps?.map(([from, to]) => [
            from + ((to - from) * i) / repeats,
            from + ((to - from) * (i + 1)) / repeats,
          ]);
          output.push({
            ...n,
            step: c.bar * 16 + n.step + i * length,
            length,
            pitch:
              n.instrument === 'Drums' && !modulator
                ? n.pitch
                : Math.max(0, Math.min(127, n.pitch + c.transpose)),
            velocity: n.velocity * (modulator || regionGain ? 1 : c.gain),
            ...(c.transpose ? { originalPitch: n.originalPitch ?? n.pitch } : {}),
            ...(gainRamps ? { gainRamps } : {}),
            ...(regionGain && !modulator ? { regionGain } : {}),
            ...(subdivision ? { subdivision } : {}),
            ...(modulator ? { modulator: true } : {}),
          });
        }
      }
    }
  lanes.forEach((l) => l.events.sort((a, b) => a.step - b.step));
  return { bpm: s.bpm, master: s.master ?? [], bars: s.bars, lanes };
}
export function riffSong(s, riff) {
  const lanes = Array.from({ length: riff.channels ?? 1 }, () => makeLane(riff.name));
  lanes[0].clips.push({ id: 'audition', bar: 0, riff: riff.id, gain: 1, transpose: 0 });
  return { ...s, bars: riff.bars, master: [], lanes };
}
export function captureRiff(pattern, title, track = null) {
  const notes = Object.entries(pattern.tracks)
    .filter(([t]) => !track || t === track)
    .flatMap(([instrument, notes]) => notes.map((n) => ({ ...n, instrument })));
  if (!notes.length) throw Error('Record or draw some notes first.');
  return { id: uid(), name: title, bars: pattern.bars ?? 2, color: 0, notes };
}
