import { validSong, emptySong } from './project.js';
import { demoSong, demoDisc } from './factory.js';

import { catalogSource } from './riff-catalog.js';
import { mergeLibrary } from './library-merge.js';

const key = 'pocket-studio.library.v1';
function entry(song) {
  return { song, past: [], future: [] };
}
function initial(storage) {
  try {
    const lib = JSON.parse(storage?.getItem(key));
    if (
      lib?.version === 1 &&
      Array.isArray(lib.songs) &&
      Array.isArray(lib.deleted) &&
      lib.songs.every(validSong) &&
      lib.deleted.every(validSong) &&
      lib.songs.some((s) => s.id === lib.current)
    ) {
      return { current: lib.current, songs: lib.songs.map(entry), deleted: lib.deleted.map(entry) };
    }
  } catch {}
  let song;
  try {
    const previous = JSON.parse(storage?.getItem('pocket-studio.song.v1'));
    if (validSong(previous)) song = previous;
  } catch {}
  if (song) return { current: song.id, songs: [entry(song)], deleted: [] };
  const demo = demoDisc[0].load();
  return { current: demo.id, songs: [entry(demoSong()), entry(demo)], deleted: [] };
}
export function session(storage, onWarning) {
  const lib = initial(storage);
  const current = () => lib.songs.find((e) => e.song.id === lib.current);
  const snapshot = () => ({
    version: 1,
    current: lib.current,
    songs: lib.songs.map((e) => e.song),
    deleted: lib.deleted.map((e) => e.song),
  });
  let baseline = snapshot(),
    pending = 0,
    firstPending = null;
  try {
    if (storage && !storage.getItem(key)) storage.setItem(key, JSON.stringify(baseline));
  } catch {}
  function save() {
    const base = baseline,
      next = snapshot();
    baseline = next;
    if (!pending) firstPending = base;
    const persist = () => {
      try {
        const remote = JSON.parse(storage.getItem(key)) ?? base;
        const { library, conflict } = mergeLibrary(base, next, remote);
        storage.setItem(key, JSON.stringify(library));
        if (baseline === next) {
          const known = new Map([...lib.songs, ...lib.deleted].map((e) => [e.song.id, e]));
          for (const group of ['songs', 'deleted'])
            lib[group] = library[group].map((song) => {
              const e = known.get(song.id);
              if (e && JSON.stringify(song) === JSON.stringify(e.song)) return e;
              return entry(song);
            });
          lib.current = library.current;
          baseline = library;
        }
        if (conflict) onWarning('Another tab edited this song. Both versions are in song memory.');
      } catch {
        onWarning('Local storage is full or unavailable. Save the project file to keep your work.');
      }
    };
    if (globalThis.navigator?.locks && globalThis.window) {
      pending++;
      navigator.locks
        .request(key, persist)
        .catch(() => onWarning('Could not save the library. Export your project.'))
        .finally(() => pending--);
    } else persist();
  }
  // A navigation can run before a queued Web Lock. Keep the tab’s base and final edit for replay.
  if (globalThis.window) {
    const recoveryKey = key + '.pending';
    window.addEventListener('pagehide', () => {
      if (pending)
        try {
          sessionStorage.setItem(
            recoveryKey,
            JSON.stringify({ base: firstPending, next: baseline }),
          );
        } catch {}
    });
    try {
      const recovery = JSON.parse(sessionStorage.getItem(recoveryKey));
      if (recovery) {
        const { library, conflict } = mergeLibrary(recovery.base, recovery.next, baseline);
        lib.songs = library.songs.map(entry);
        lib.deleted = library.deleted.map(entry);
        lib.current = library.current;
        save();
        sessionStorage.removeItem(recoveryKey);
        if (conflict) onWarning('Recovered a separate copy of the edits made before reloading.');
      }
    } catch {}
  }
  // Preserve the original snapshot as the merge base for songs saved by older versions.
  let renamedDemo = false;
  for (const entry of [...lib.songs, ...lib.deleted]) {
    const song = entry.song;
    if (song.id === 'factory-fut-beat') {
      const name = song.name === 'Fut Beat' ? 'Sick Beat' : song.name;
      const visuals = song.visuals.map((cue) =>
        cue.bar === 0 && cue.layer === 1 && cue.shape === 'Text' && cue.caption === 'Fut beat'
          ? { ...cue, caption: 'Sick Beat' }
          : cue,
      );
      if (name !== song.name || visuals.some((cue, i) => cue !== song.visuals[i])) {
        entry.song = { ...song, name, visuals };
        renamedDemo = true;
      }
    }
    const tagged = entry.song.riffs.map((r) => {
      const id = r.source ?? catalogSource(r);
      return !r.source && id ? { ...r, source: id } : r;
    });
    if (tagged.some((r, i) => r !== entry.song.riffs[i]))
      entry.song = { ...entry.song, riffs: tagged };
  }
  if (renamedDemo) save();
  function commit(label, next) {
    if (!validSong(next))
      throw Error(
        'That edit exceeds a project limit or puts notes or regions outside their range.',
      );
    const e = current();
    e.past.push({ label, song: e.song });
    if (e.past.length > 32) e.past.shift();
    e.future = [];
    e.song = next;
    save();
  }
  function change(label, edit) {
    const next = structuredClone(current().song);
    edit(next);
    commit(label, next);
  }
  function travel(from, to) {
    const e = current(),
      item = e[from].pop();
    if (!item) return;
    e[to].push({ label: item.label, song: e.song });
    e.song = item.song;
    save();
  }
  function replace(label, next) {
    if (!validSong(next)) throw Error('Invalid project.');
    const existing = lib.songs.find((e) => e.song.id === next.id);
    if (existing) {
      lib.current = next.id;
      commit(label, next);
      return;
    }
    lib.deleted = lib.deleted.filter((e) => e.song.id !== next.id);
    lib.songs.push(entry(next));
    lib.current = next.id;
    save();
  }
  function remove() {
    lib.deleted.unshift(current());
    lib.songs = lib.songs.filter((e) => e.song.id !== lib.current);
    if (!lib.songs.length) {
      const s = emptySong();

      lib.songs.push(entry(s));
    }
    lib.current = lib.songs.at(-1).song.id;
    save();
  }
  function recover(id) {
    const i = lib.deleted.findIndex((e) => e.song.id === id);
    if (i < 0) return;
    const [e] = lib.deleted.splice(i, 1);
    lib.songs.push(e);
    lib.current = id;
    save();
  }
  function activate(id) {
    if (!lib.songs.some((e) => e.song.id === id)) return;
    lib.current = id;
    save();
  }
  return {
    get song() {
      return current().song;
    },
    get past() {
      return current().past;
    },
    get future() {
      return current().future;
    },
    get songs() {
      return lib.songs.map((e) => e.song);
    },
    get deleted() {
      return lib.deleted.map((e) => e.song);
    },
    saving: () => pending > 0,
    songVersions() {
      const local = [...lib.songs, ...lib.deleted].flatMap((e) => [
        e.song,
        ...e.past.map((p) => p.song),
        ...e.future.map((p) => p.song),
      ]);
      try {
        const remote = JSON.parse(storage?.getItem(key));
        if (remote) local.push(...remote.songs, ...remote.deleted);
      } catch {}
      return local;
    },
    change,
    replace,
    remove,
    recover,
    activate,
    restore: (i) => commit('restore version', current().past[i].song),
    undo: () => travel('past', 'future'),
    redo: () => travel('future', 'past'),
  };
}
