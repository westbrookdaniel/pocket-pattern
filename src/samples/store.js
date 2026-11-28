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

export async function writeSamples(samples) {
  if (!samples.length) return;
  const db = await connect();
  const transaction = db.transaction(['audio', 'catalogue'], 'readwrite');
  const audio = transaction.objectStore('audio');
  const catalogue = transaction.objectStore('catalogue');
  try {
    for (const sample of samples) {
      audio.put(sample);
      catalogue.put(sampleInfo(sample));
    }
  } catch (error) {
    transaction.abort();
    throw error;
  }
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () =>
      reject(transaction.error ?? Error('Sample storage was interrupted.'));
  });
}
