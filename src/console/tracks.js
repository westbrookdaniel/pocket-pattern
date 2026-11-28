import { MAX_SONG_BARS } from '../studio/project.js';
export const laneCount = 24,
  maxBars = MAX_SONG_BARS;
let layoutSong, coverage;
export function trackLayout(song) {
  if (song === layoutSong) return coverage;
  layoutSong = song;
  coverage = song.lanes.map(() => []);
  const riffs = new Map(song.riffs.map((r) => [r.id, r]));
  for (const [row, l] of song.lanes.entries())
    for (const clip of l.clips) {
      const r = riffs.get(clip.riff),
        cell = { clip, r, owner: row };
      for (let j = row; j < row + (r.channels ?? 1); j++)
        for (let b = clip.bar; b < clip.bar + r.bars; b++) coverage[j][b] = cell;
    }
  return coverage;
}
export const clipAt = (song, lane, bar) => trackLayout(song)[lane]?.[bar]?.clip;
export const ownerAt = (song, lane, bar) => trackLayout(song)[lane]?.[bar]?.owner ?? lane;
export const instrument = (r) => r?.notes[0]?.instrument ?? r?.instrument ?? 'Keys';
