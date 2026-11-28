import { sampleInfo } from './model.js';
import { factorySamples } from './factory.js';

let opening;
function connect() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open('pocket-pattern.samples', 2);
      request.onupgradeneeded = ({ oldVersion }) => {
        if (oldVersion < 1) {
          request.result.createObjectStore('audio', { keyPath: 'id' });
          request.result.createObjectStore('catalogue', { keyPath: 'id' });
        }
        const audio = request.transaction.objectStore('audio');
        const catalogue = request.transaction.objectStore('catalogue');
        for (const sample of factorySamples()) {
          const lookup = audio.getKey(sample.id);
          lookup.onsuccess = () => {
            if (lookup.result !== undefined) return;
            audio.put(sample);
            catalogue.put(sampleInfo(sample));
          };
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      opening = null;
      throw error;
    });
  }
  return opening;
}

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listSamples() {
  const db = await connect();
  const catalogue = await result(db.transaction('catalogue').objectStore('catalogue').getAll());
  return catalogue.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export async function readSamples(ids) {
  if (!ids.length) return [];
  const db = await connect();
  const audio = db.transaction('audio').objectStore('audio');
  return Promise.all(ids.map((id) => result(audio.get(id))));
}

export async function readSample(id) {
  if (!id) return null;
  const [sample] = await readSamples([id]);
  return sample ?? null;
}

function completed(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () =>
      reject(transaction.error ?? Error('Sample storage was interrupted.'));
  });
}

export async function writeSamples(samples, { existingOnly = false } = {}) {
  if (!samples.length) return;
  const db = await connect();
  const transaction = db.transaction(['audio', 'catalogue'], 'readwrite');
  const audio = transaction.objectStore('audio');
  const catalogue = transaction.objectStore('catalogue');
  let removed = false;
  try {
    for (const sample of samples) {
      const save = () => {
        audio.put(sample);
        catalogue.put(sampleInfo(sample));
      };
      if (existingOnly) {
        const lookup = audio.getKey(sample.id);
        lookup.onsuccess = () => {
          if (lookup.result !== undefined) save();
          else {
            removed = true;
            transaction.abort();
          }
        };
      } else save();
    }
  } catch (error) {
    transaction.abort();
    throw error;
  }
  try {
    await completed(transaction);
  } catch (error) {
    if (removed) throw Error('This sample was removed in another tab.');
    throw error;
  }
}

export async function deleteSamples(ids, protectedIds) {
  if (!ids.length) return;
  const db = await connect();
  const protectedSet = protectedIds();
  if (ids.some((id) => protectedSet.has(id))) throw Error('One of these samples is still in use.');
  const tx = db.transaction(['audio', 'catalogue'], 'readwrite');
  const audio = tx.objectStore('audio');
  const catalogue = tx.objectStore('catalogue');
  for (const id of ids) {
    audio.delete(id);
    catalogue.delete(id);
  }
  await completed(tx);
}

function sameSample(a, b) {
  const fields = [
    'name',
    'rate',
    'frames',
    'start',
    'end',
    'reverse',
    'normalize',
    'pitch',
    'loop',
    'loopPoint',
  ];
  const envelope = ['attack', 'decay', 'sustain', 'release'];
  return (
    fields.every((key) => a[key] === b[key]) &&
    envelope.every((key) => a.adsr?.[key] === b.adsr?.[key]) &&
    a.channels.length === b.channels.length &&
    a.channels.every((channel, index) =>
      channel.every((value, frame) => Object.is(value, b.channels[index][frame])),
    )
  );
}

export async function writePortableSamples(samples) {
  const ids = new Map();
  if (!samples.length) return ids;
  const db = await connect();
  const tx = db.transaction(['audio', 'catalogue'], 'readwrite');
  const audio = tx.objectStore('audio');
  const catalogue = tx.objectStore('catalogue');
  const listed = catalogue.getAllKeys();
  listed.onsuccess = () => {
    const used = new Set([...listed.result, ...samples.map(({ id }) => id)]);
    for (const sample of samples) {
      const request = audio.get(sample.id);
      request.onsuccess = () => {
        let id = sample.id;
        if (request.result && sameSample(request.result, sample)) {
          ids.set(id, id);
          return;
        }
        if (request.result) {
          do id = crypto.randomUUID();
          while (used.has(id));
          used.add(id);
        }
        const saved = { ...sample, id };
        audio.add(saved);
        catalogue.add(sampleInfo(saved));
        ids.set(sample.id, id);
      };
    }
  };
  await completed(tx);
  return ids;
}
