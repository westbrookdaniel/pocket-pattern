import { placeClip, uid } from '../studio/project.js';
import { cropRamps } from '../studio/bake-note.js';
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
          let id = item.riff.id;
          if (copy) {
            id = uid();
            p.riffs.push({
              ...structuredClone(item.riff),
              id,
              name: item.riff.name.slice(0, 88) + ' copy',
            });
          }
          const c = placeClip(p, p.lanes[lane].id, id, bar);
          Object.assign(c, item.clip, { bar, riff: id, id: copy ? c.id : item.clip.id });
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
    const bars = Math.abs(last - first) + 1,
      bar = Math.min(first, last);
    if (lane + (source.channels ?? 1) > laneCount || bars > 16)
      return say('Draw a riff of up to 16 bars within the instrument channels.');
    let regionId;
    if (
      edit('draw region', (p) => {
        ensure(p, lane + (source.channels ?? 1) - 1, bar + bars);
        let id = source.id;
        if (bars !== source.bars) {
          const r = { ...structuredClone(source), id: uid(), bars, notes: [] };
          for (let offset = 0; offset < bars * 16; offset += 16 * source.bars) {
            for (const n of source.notes) {
              const step = n.step + offset,
                length = Math.min(n.length, bars * 16 - step);
              if (length > 0)
                r.notes.push({
                  ...structuredClone(n),
                  ...(length < n.length ? cropRamps(n, 0, length / n.length) : {}),
                  step,
                  length,
                });
            }
          }
          p.riffs.push(r);
          id = r.id;
        }
        regionId = placeClip(p, p.lanes[lane].id, id, bar).id;
      })
    ) {
      s.selection = new Set([regionId]);
      moveTo(lane, bar);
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
