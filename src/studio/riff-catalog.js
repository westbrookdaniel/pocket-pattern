import { factoryRiffs } from './factory.js';
import { styleNames, styleRiffs } from './style-disc.js';
import { uid } from './project.js';

const factoryKeys = {
  'Break / 01': 'break-01',
  Turnaround: 'turnaround',
  'Sub circuit': 'sub-circuit',
  'Low return': 'low-return',
  'Glass relay': 'glass-relay',
  'Night chord': 'night-chord',
  Afterimage: 'afterimage',
  'Offbeat keys': 'offbeat-keys',
  'Four floor': 'four-floor',
  'Pulse steps': 'pulse-steps',
  'High wire': 'high-wire',
  'Dusk keys': 'dusk-keys',
};
export const factoryLoops = factoryRiffs().map((r) => ({
  ...r,
  id: 'factory-' + factoryKeys[r.name],
}));
export const catalog = [...factoryLoops, ...styleNames.flatMap((_, i) => styleRiffs(i))];
const byId = new Map(catalog.map((r) => [r.id, r]));
export const catalogRiff = (id) => byId.get(id);
export function catalogSource(r) {
  if (r.source) return r.source;
  // Older projects have random IDs. Identify exact stock content without changing its identity.
  const matches = catalog.filter(
    (c) =>
      c.name === r.name &&
      c.bars === r.bars &&
      (r.channels ?? 1) === (c.channels ?? 1) &&
      JSON.stringify(c.notes) === JSON.stringify(r.notes),
  );
  return matches.length === 1 ? matches[0].id : undefined;
}
export function projectSource(song, picked) {
  return (
    song.riffs.find((r) => r.id === picked.id) ??
    (byId.has(picked.id) ? song.riffs.find((r) => catalogSource(r) === picked.id) : undefined)
  );
}
export function importPicked(song, picked) {
  const existing = projectSource(song, picked);
  if (existing) return existing;
  if (!byId.has(picked.id)) throw Error('Choose a riff again.');
  const r = { ...structuredClone(picked), id: uid(), source: picked.id };
  song.riffs.push(r);
  return r;
}
export function libraryRows(song, all) {
  if (!all) return song.riffs;
  const used = new Set(song.riffs.map(catalogSource));
  return [...song.riffs, ...catalog.filter((r) => !used.has(r.id))];
}

export function unusedRiffs(song) {
  const used = new Set(
    song.lanes.flatMap((l) =>
      l.clips.flatMap((c) => [c.riff, ...(c.takeFolder ?? []).map((t) => t.riff)]),
    ),
  );
  for (const id of [
    ...(song.jam ?? []).flat(),
    ...(song.jamBreaks ?? []).flat(),
    ...(song.jamMelody ?? []),
  ])
    used.add(id);
  for (const t of song.jamTemplates ?? [])
    for (const id of [...t.pads, ...t.breaks, t.melody]) used.add(id);
  return song.riffs.filter((r) => !used.has(r.id));
}
export function removeProjectRiffs(song, ids) {
  const clear = (id) => (ids.has(id) ? null : id);
  for (const lane of song.lanes) lane.clips = lane.clips.filter((c) => !ids.has(c.riff));
  song.riffs = song.riffs.filter((r) => !ids.has(r.id));
  for (const key of ['jam', 'jamBreaks'])
    if (song[key]) song[key] = song[key].map((row) => row.map(clear));
  if (song.jamMelody) song.jamMelody = song.jamMelody.map(clear);
  for (const t of song.jamTemplates ?? []) {
    t.pads = t.pads.map(clear);
    t.breaks = t.breaks.map(clear);
    t.melody = clear(t.melody);
  }
}
