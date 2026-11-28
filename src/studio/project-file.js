import { validSong } from './project.js';
import { exportSamples, importPortableSamples, listSamples } from '../samples/index.js';
import { validOwnedSamples } from '../samples/model.js';
export { validOwnedSamples };

export const MAX_PORTABLE_BYTES = 256 * 1024 * 1024;

export function referencedSampleIds(riffs) {
  const ids = new Set();
  for (const riff of riffs)
    for (const note of riff.notes) if (note.instrument === 'Sample') ids.add(note.sampleId);
  return [...ids];
}

export function sampleIds(song) {
  return [...new Set([...referencedSampleIds(song.riffs), ...(song.sampleIds ?? [])])];
}

export function verifyAssets(assets, expected) {
  if (!Array.isArray(assets)) throw Error('The file has no sample list.');
  const ids = new Set(assets.map((asset) => asset?.id));
  if (
    ids.size !== assets.length ||
    [...ids].some((id) => typeof id !== 'string') ||
    expected.some((id) => !ids.has(id))
  )
    throw Error('The sample list is incomplete or contains duplicates.');
}

export async function portableJSON(file) {
  if (file.size > MAX_PORTABLE_BYTES) throw Error('Choose a file under 256 MB.');
  try {
    return JSON.parse(await file.text());
  } catch {
    throw Error('This file is not valid Pocket Pattern JSON.');
  }
}

export function portableBlob(doc) {
  const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
  if (blob.size > MAX_PORTABLE_BYTES)
    throw Error('These samples make the file larger than 256 MB.');
  return blob;
}

export function remapRiffSamples(riffs, ids) {
  for (const riff of riffs)
    for (const note of riff.notes)
      if (note.instrument === 'Sample') note.sampleId = ids.get(note.sampleId);
}

export async function projectFile(song) {
  const available = new Set((await listSamples()).map(({ id }) => id));
  const owned = song.sampleIds?.filter((id) => available.has(id));
  const portable = owned ? { ...song, sampleIds: owned } : song;
  const samples = await exportSamples(sampleIds(portable));
  return portableBlob({ format: 'pocket-studio/1', song: portable, samples });
}

export async function readProject(file) {
  const doc = await portableJSON(file);
  if (
    doc?.format !== 'pocket-studio/1' ||
    !validSong(doc.song) ||
    !validOwnedSamples(doc.song.sampleIds)
  )
    throw Error('Unsupported or damaged Pocket Pattern project.');
  const required = sampleIds(doc.song);
  verifyAssets(doc.samples, required);
  const expected = new Set(required);
  const extra = doc.samples.filter(({ id }) => !expected.has(id)).map(({ id }) => id);
  const owned = [...(doc.song.sampleIds ?? []), ...extra];
  if (!validOwnedSamples(owned)) throw Error('There are too many samples to open this project.');

  const remapped = await importPortableSamples(doc.samples);
  remapRiffSamples(doc.song.riffs, remapped);
  if (owned.length || doc.song.sampleIds) doc.song.sampleIds = owned.map((id) => remapped.get(id));
  return doc.song;
}
