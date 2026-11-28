import { placeClip, spanFree } from '../studio/project.js';
import { importPicked } from '../studio/riff-catalog.js';
import { laneCount } from './tracks.js';

// Each gesture is one session edit. Keep a source snapshot so cut/paste survives undo.
export function arrangementEdits({ s, model, ensure, edit, moveTo, say }) {
  let clipboard;
  function selected() {
    const song = model(),
      items = [];
    song.lanes.forEach((lane, i) =>
      lane.clips.forEach((clip) => {
        if (s.selection.has(clip.id))
          items.push({ lane: i, clip, riff: song.riffs.find((r) => r.id === clip.riff) });
      }),
    );
    return items;
  }
  function erase(items) {
    const ids = new Set(items.map((it) => it.clip.id));
    if (
      edit('delete regions', (p) => {
        for (const l of p.lanes) l.clips = l.clips.filter((c) => !ids.has(c.id));
      })
    )
      s.selection.clear();
  }
  function place(items, dy, dx, copy) {
    if (!items.length) return;
    const ids = new Set(items.map((i) => i.clip.id)),
      next = [];
    if (
      !edit(copy ? 'copy regions' : 'move regions', (p) => {
        if (!copy) for (const l of p.lanes) l.clips = l.clips.filter((c) => !ids.has(c.id));
        for (const item of items) {
          const lane = item.lane + dy,
            bar = item.clip.bar + dx,
            rows = item.riff.channels ?? 1;
          if (lane < 0 || lane + rows > laneCount || bar < 0)
            throw Error('Choose a position inside the song track.');
          ensure(p, lane + rows - 1, bar + item.riff.bars);
          const id = item.riff.id;
          if (!p.riffs.some((r) => r.id === id)) p.riffs.push(structuredClone(item.riff));
          const c = placeClip(p, p.lanes[lane].id, id, bar);
          Object.assign(c, structuredClone(item.clip), {
            bar,
            riff: id,
            id: copy ? c.id : item.clip.id,
          });
          next.push(c.id);
        }
      })
    )
      return;
    s.selection = new Set(next);
    moveTo(
      Math.min(...items.map((i) => i.lane)) + dy,
      Math.min(...items.map((i) => i.clip.bar)) + dx,
    );
  }
  function drag(id, lane, bar, copy) {
    if (!s.selection.has(id)) s.selection = new Set([id]);
    const items = selected(),
      source = items.find((i) => i.clip.id === id);
    if (source) place(items, lane - source.lane, bar - source.clip.bar, copy);
  }
  function command(key) {
    const items = selected();
    if (key === 'v') {
      if (!clipboard?.length) return say('Copy a region first.');
      return place(
        clipboard,
        s.lane - Math.min(...clipboard.map((i) => i.lane)),
        s.bar - Math.min(...clipboard.map((i) => i.clip.bar)),
        true,
      );
    }
    if (!items.length) return;
    if (key === 'c' || key === 'x') clipboard = structuredClone(items);
    if (key === 'x' || key === 'delete') erase(items);
    if (key === 'd')
      place(
        items,
        0,
        Math.max(...items.map((i) => i.clip.bar + i.riff.bars)) -
          Math.min(...items.map((i) => i.clip.bar)),
        true,
      );
  }
  function drawRiff(lane, first, last, source) {
    if (!source) return say('Choose a riff from the library.');
    const slots = paintSlots(model(), lane, first, last, source);
    if (!slots.some((slot) => slot.free)) return say('There is no room for this riff here.');
    const ids = [];
    if (
      edit('paint linked riffs', (p) => {
        const r = importPicked(p, source);
        for (const slot of slots.filter((x) => x.free)) {
          ensure(p, lane + (r.channels ?? 1) - 1, slot.bar + r.bars);
          ids.push(placeClip(p, p.lanes[lane].id, r.id, slot.bar).id);
        }
      })
    ) {
      s.selection = new Set(ids);
      moveTo(lane, slots.find((x) => x.free).bar);
    }
  }
  function marquee(lane, bar, endLane, endBar, add) {
    const ids = add ? new Set(s.selection) : new Set();
    const lo = Math.min(lane, endLane),
      hi = Math.max(lane, endLane),
      left = Math.min(bar, endBar),
      right = Math.max(bar, endBar);
    const p = model();
    p.lanes.forEach((l, i) =>
      l.clips.forEach((c) => {
        const r = p.riffs.find((r) => r.id === c.riff);
        if (i <= hi && i + (r.channels ?? 1) > lo && c.bar <= right && c.bar + r.bars > left)
          ids.add(c.id);
      }),
    );
    s.selection = ids;
    moveTo(endLane, endBar);
  }
  return {
    drag,
    command,
    drawRiff,
    marquee,
    clipboardLabel: () =>
      clipboard?.length
        ? 'Clipboard · ' + clipboard.length + (clipboard.length === 1 ? ' region' : ' regions')
        : '',
    canPaste: () => !!clipboard?.length,
    reset: () => {
      clipboard = null;
      s.selection = new Set();
    },
  };
}

export function paintSlots(song, lane, first, last, riff) {
  const slots = [];
  for (let bar = Math.min(first, last); bar <= Math.max(first, last); bar += riff.bars) {
    slots.push({
      bar,
      bars: riff.bars,
      channels: riff.channels ?? 1,
      free: spanFree(song, lane, bar, riff.bars, riff.channels ?? 1),
    });
  }
  return slots;
}
