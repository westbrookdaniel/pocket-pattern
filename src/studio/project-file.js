import { validSong, uid } from './project.js';
import { listSamples, importSamples, exportSamples } from '../samples/index.js';
export function sampleIds(song) {
  return [
    ...new Set(
      song.riffs.flatMap((r) =>
        r.notes.filter((n) => n.instrument === 'Sample').map((n) => n.sampleId),
      ),
    ),
  ];
}
export async function projectFile(song) {
  const samples = await exportSamples(sampleIds(song));
  return new Blob([JSON.stringify({ format: 'pocket-studio/1', song, samples })], {
    type: 'application/json',
  });
}
export async function readProject(file) {
  if (file.size > 256 * 1024 * 1024) throw Error('Project files must be under 256 MB.');
  const doc = JSON.parse(await file.text());
  if (doc?.format !== 'pocket-studio/1' || !validSong(doc.song) || !Array.isArray(doc.samples))
    throw Error('Unsupported or damaged Pocket Pattern project.');
  const ids = new Set(doc.samples.map((x) => x?.id));
  if (ids.size !== doc.samples.length || sampleIds(doc.song).some((id) => !ids.has(id)))
    throw Error('The project sample list is incomplete or contains duplicates.');
  // A saved revision can contain different audio under a local sample ID.
  // Keep both versions so undoing Open restores the previous song's sound.
  const local = new Set((await listSamples()).map((a) => a.id));
  const incoming = [];
  for (const asset of doc.samples) {
    if (!local.has(asset.id)) {
      incoming.push(asset);
      continue;
    }
    const [existing] = await exportSamples([asset.id]);
    if (JSON.stringify(existing) === JSON.stringify(asset)) continue;
    const replacement = uid();
    incoming.push({ ...asset, id: replacement });
    for (const riff of doc.song.riffs)
      for (const note of riff.notes) if (note.sampleId === asset.id) note.sampleId = replacement;
  }
  await importSamples(incoming);
  return doc.song;
}
