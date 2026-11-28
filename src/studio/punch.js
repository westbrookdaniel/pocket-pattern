import { cloneRegion } from './regions.js';
import { riffSong } from './project.js';
import { replaceNoteRange } from './bake-note.js';
import { conductor } from '../sequencer/conductor.js';

export function preparePunch(song, riff, bar, instrument, channel, occurrence, count = 1) {
  const belongs = (n) => n.instrument === instrument && (n.channel ?? 0) === channel;
  const backing = occurrence ? structuredClone(song) : structuredClone(riffSong(song, riff));
  let clip,
    source = riff.id;
  if (occurrence) {
    clip = backing.lanes
      .find((l) => l.id === occurrence.lane)
      ?.clips.find((c) => c.id === occurrence.id);
    if (!clip || clip.riff !== riff.id) throw Error('Select the region again.');
    source = cloneRegion(backing, occurrence.lane, clip.id);
  }
  const target = backing.riffs.find((r) => r.id === source);
  target.notes = [
    ...target.notes.filter((n) => !belongs(n)),
    ...replaceNoteRange(target.notes.filter(belongs), bar * 16, 16 * count),
  ];
  const songBar = (clip?.bar ?? 0) + bar,
    map = conductor(backing),
    at = map.secondsAt(songBar);
  const bpm = map.tempos[songBar];
  const mapNotes = (notes) =>
    notes.map((n) => {
      const noteBar = songBar + Math.floor(n.step / 16) - bar;
      let pitch = n.pitch;
      if (occurrence && instrument !== 'Drums') {
        pitch -= clip.transpose + map.keys[noteBar];
        if (map.modes[noteBar] === 'minor' && [3, 8, 10].includes((pitch + 120) % 12)) pitch++;
        pitch = Math.min(127, Math.max(0, pitch));
      }
      return { ...n, pitch, instrument, channel };
    });
  return {
    mapNotes,
    backing,
    songBar,
    bpm,
    stepAt(seconds) {
      return seconds < 0 ? (seconds * bpm) / 15 : (map.barAt(at + seconds) - songBar) * 16;
    },
    apply(s, notes) {
      let id = riff.id;
      const existing = s.riffs.find((r) => r.id === id);
      if (!existing || JSON.stringify(existing) !== JSON.stringify(riff))
        throw Error('The original riff changed. Your take is saved as a voice pattern.');
      if (occurrence) {
        const current = s.lanes
          .find((l) => l.id === occurrence.lane)
          ?.clips.find((c) => c.id === occurrence.id);
        if (
          !current ||
          current.riff !== id ||
          current.bar !== clip.bar ||
          current.transpose !== clip.transpose
        )
          throw Error('The region changed. Your take is saved as a voice pattern.');
        id = cloneRegion(s, occurrence.lane, occurrence.id);
      }
      const target = s.riffs.find((r) => r.id === id);
      const insert = mapNotes(notes);
      target.notes = [
        ...target.notes.filter((n) => !belongs(n)),
        ...replaceNoteRange(target.notes.filter(belongs), bar * 16, 16 * count, insert),
      ];
      return id;
    },
  };
}
