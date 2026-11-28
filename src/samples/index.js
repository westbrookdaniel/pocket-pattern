import { decodeSample, encodeSample, renderSample } from './model.js';
import { readSample, readSamples, writePortableSamples, writeSamples } from './store.js';

export { listSamples } from './store.js';
export { mountSamples } from './editor.js';

export async function loadSample(ctx, id) {
  const sample = await readSample(id);
  return sample ? renderSample(ctx, sample) : null;
}

export async function exportSamples(ids) {
  const unique = [...new Set(ids)];
  const samples = await readSamples(unique);
  return samples.map((sample, index) => {
    if (!sample) throw Error('Project sample ' + unique[index] + ' is missing.');
    return encodeSample(sample);
  });
}

function decodeAssets(assets) {
  if (!Array.isArray(assets)) throw Error('The project sample list is invalid.');
  const samples = assets.map(decodeSample);
  if (new Set(samples.map(({ id }) => id)).size !== samples.length)
    throw Error('The project contains duplicate sample IDs.');
  return samples;
}

export async function importSamples(assets) {
  await writeSamples(decodeAssets(assets));
}

export async function importPortableSamples(assets) {
  return writePortableSamples(decodeAssets(assets));
}
