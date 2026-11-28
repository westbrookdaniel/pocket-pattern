import { validSong, emptySong } from './project.js';
import { demoSong, factoryRiffs, consoleDemo } from './factory.js';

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
  const demo = consoleDemo();
  return { current: demo.id, songs: [entry(demoSong()), entry(demo)], deleted: [] };
}
export function session(storage, onWarning) {
  const lib = initial(storage);
  const current = () => lib.songs.find((e) => e.song.id === lib.current);
  function save() {
    try {
      storage.setItem(
        key,
        JSON.stringify({
          version: 1,
          current: lib.current,
          songs: lib.songs.map((e) => e.song),
          deleted: lib.deleted.map((e) => e.song),
        }),
      );
    } catch {
      onWarning('Local storage is full or unavailable. Save the project file to keep your work.');
    }
  }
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
      s.riffs = factoryRiffs();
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
