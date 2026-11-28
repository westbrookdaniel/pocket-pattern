import { cropNotes, replaceNoteRange } from './bake-note.js';
import { blankRiff, makeLane, placeClip, uid, MAX_SONG_BARS } from './project.js';
import { cloneRegion, splitRegion } from './regions.js';
import { preparePunch } from './punch.js';
// Transactions mutate a draft before it becomes the visible song. Never cache its layout.
function placementAt(song, lane, bar) {
  const riffs = new Map(song.riffs.map((r) => [r.id, r]));
  for (let owner = 0; owner <= lane && owner < song.lanes.length; owner++) {
    for (const clip of song.lanes[owner].clips) {
      const riff = riffs.get(clip.riff);
      if (owner + (riff.channels ?? 1) > lane && bar >= clip.bar && bar < clip.bar + riff.bars)
        return { clip, owner, riff };
    }
  }
  return { owner: lane };
}
function room(song, lane, end) {
  if (lane < 0 || lane >= 24 || end > MAX_SONG_BARS)
    throw Error('Choose a recording range inside the song.');
  song.bars = Math.max(song.bars, end);
  while (song.lanes.length <= lane)
    song.lanes.push(makeLane('Channel ' + String(song.lanes.length + 1).padStart(2, '0')));
}
export function songTake(song, lane, first, count, instrument) {
  const { clip: prior, owner, riff: existing } = placementAt(song, lane, first);
  const channel = lane - owner;
  const bar = prior ? first - prior.bar : 0;
  if (count < 1 || count > 16 || (existing && bar + count > existing.bars))
    throw Error('Choose up to 16 bars inside one region or an empty lane.');
  const riff = existing ?? { ...blankRiff(), bars: count, name: instrument + ' take' };
  const working = structuredClone(song);
  room(working, lane, first + count);
  if (!prior) working.riffs.push(riff);
  const clip = prior ?? placeClip(working, working.lanes[lane].id, riff.id, first);
  const occurrence = { lane: working.lanes[owner].id, id: clip.id };
  const punch = preparePunch(working, riff, bar, instrument, channel, occurrence, count);
  const free =
    !song.lanes.some((l) => l.clips.length) && !song.master?.some((p) => p.bpm || p.tempoRamp);
  return {
    ...punch,
    free,
    bar,
    bars: riff.bars,
    count,
    instrument,
    apply(target, notes, bpm) {
      if (target.id !== song.id) throw Error('The recording belongs to another song.');
      let placement;
      if (prior) {
        punch.apply(target, notes);
        placement = target.lanes[owner].clips.find((c) => c.id === clip.id);
      } else {
        room(target, lane, first + count);
        const created = { ...riff, notes: punch.mapNotes(notes) };
        target.riffs.push(created);
        placement = placeClip(target, target.lanes[lane].id, riff.id, first);
      }
      if (free) target.bpm = bpm;
      const item = (id) => {
        const source = target.riffs.find((r) => r.id === id);
        const picked = source.notes.filter(
          (n) => n.instrument === instrument && (n.channel ?? 0) === channel,
        );
        return {
          riff: id,
          bar,
          count,
          channel,
          instrument,
          notes: structuredClone(cropNotes(picked, bar * 16, count * 16)),
        };
      };
      const folder = (placement.takeFolder ?? []).slice();
      if (prior) {
        const original = item(riff.id);
        if (
          !folder.some(
            (t) =>
              t.bar === bar &&
              t.count === count &&
              t.instrument === instrument &&
              t.channel === channel &&
              JSON.stringify(t.notes) === JSON.stringify(original.notes),
          )
        )
          folder.push(original);
      }
      folder.push(item(placement.riff));
      placement.takeFolder = folder.slice(-16);
      return placement;
    },
  };
}
export function restoreRegionTake(song, lane, clip, take) {
  const source = song.riffs.find((r) => r.id === take.riff);
  if (!source && !take.notes) throw Error('This take is no longer in the riff library.');
  const active = song.riffs.find((r) => r.id === clip.riff);
  if (take.bar + take.count > active.bars || take.channel >= (active.channels ?? 1))
    throw Error('This take no longer fits the region.');
  const id = cloneRegion(song, song.lanes[lane].id, clip.id);
  const r = song.riffs.find((r) => r.id === id);
  const owns = (n) => n.instrument === take.instrument && (n.channel ?? 0) === take.channel;
  const first = take.bar * 16,
    count = take.count * 16;
  r.notes = [
    ...r.notes.filter((n) => !owns(n)),
    ...replaceNoteRange(
      r.notes.filter(owns),
      first,
      count,
      take.notes ?? cropNotes(source.notes.filter(owns), first, count),
    ),
  ];
}
export function clearCells(song, fromLane, toLane, first, last) {
  for (let lane = 0; lane < song.lanes.length; lane++) {
    const track = song.lanes[lane];
    for (const clip of [...track.clips]) {
      const riff = song.riffs.find((r) => r.id === clip.riff),
        channels = riff.channels ?? 1;
      const a = Math.max(first, clip.bar) - clip.bar,
        b = Math.min(last + 1, clip.bar + riff.bars) - clip.bar;
      if (a >= b || lane > toLane || lane + channels <= fromLane) continue;
      if (fromLane <= lane && lane + channels - 1 <= toLane) {
        if (b < riff.bars) splitRegion(song, track.id, clip.id, b);
        let remove = clip;
        if (a > 0) {
          splitRegion(song, track.id, clip.id, a);
          remove = track.clips.find((c) => c.bar === clip.bar + a);
        }
        track.clips = track.clips.filter((c) => c.id !== remove.id);
      } else {
        const id = cloneRegion(song, track.id, clip.id);
        const r = song.riffs.find((r) => r.id === id);
        r.notes = r.notes.flatMap((n) => {
          const row = lane + (n.channel ?? 0);
          return row < fromLane || row > toLane ? [n] : replaceNoteRange([n], a * 16, (b - a) * 16);
        });
      }
    }
  }
}
export function duplicateBar(song, lane, bar) {
  const { clip, owner, riff } = placementAt(song, lane, bar);
  if (!clip) throw Error('Choose a recorded bar first.');
  const offset = bar - clip.bar;
  const next = {
    ...structuredClone(riff),
    id: uid(),
    bars: 1,
    notes: cropNotes(riff.notes, offset * 16, 16).map((n) => ({
      ...n,
      step: n.step - offset * 16,
    })),
  };
  delete next.source;
  song.riffs.push(next);
  room(song, owner, bar + 2);
  const c = placeClip(song, song.lanes[owner].id, next.id, bar + 1);
  c.transpose = clip.transpose;
  const slope = ((clip.gainEnd ?? clip.gain) - clip.gain) / riff.bars;
  c.gain = clip.gain + offset * slope;
  if (slope) c.gainEnd = c.gain + slope;
  return c;
}
