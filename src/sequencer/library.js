import { blankPattern, validPattern } from './pattern.js';
const KEY = 'pocket-pattern.library.v1';
let lastRead = null,
  unsaved = false,
  pending = 0,
  latest = null;
export const voiceLibraryUnsaved = () => unsaved || pending > 0;
const recoveryKey = KEY + '.pending';
globalThis.window?.addEventListener('pagehide', () => {
  if (latest && voiceLibraryUnsaved())
    try {
      sessionStorage.setItem(recoveryKey, JSON.stringify({ base: lastRead, text: latest }));
    } catch {}
});
const entry = (id, pattern = blankPattern()) => ({
  id,
  name: 'Pattern ' + id,
  pattern,
  history: [],
});
const validEntry = (e) =>
  Number.isSafeInteger(e?.id) &&
  typeof e.name === 'string' &&
  validPattern(e.pattern) &&
  Array.isArray(e.history) &&
  e.history.every(
    (h) => typeof h.label === 'string' && Number.isFinite(h.time) && validPattern(h.pattern),
  );
export function loadLibrary(legacy) {
  try {
    lastRead = localStorage.getItem(KEY);
    const recovery = JSON.parse(sessionStorage.getItem(recoveryKey));
    const lib = JSON.parse(recovery?.text ?? lastRead);
    if (
      lib &&
      Array.isArray(lib.entries) &&
      lib.entries.every(validEntry) &&
      lib.entries.some((e) => e.id === lib.current) &&
      Array.isArray(lib.deleted) &&
      lib.deleted.every(validEntry) &&
      Number.isSafeInteger(lib.next)
    ) {
      // Thumbnails are optional. Keep older libraries and skip unreadable take previews.
      for (const entry of [...lib.entries, ...lib.deleted]) {
        if (entry.takes === undefined) continue;
        entry.takes = (Array.isArray(entry.takes) ? entry.takes : [])
          .filter((t) => {
            if (
              !t ||
              !Number.isFinite(t.time) ||
              !['Drums', 'Lead', 'Bass'].includes(t.track) ||
              !Number.isInteger(t.first) ||
              t.first < 0 ||
              !Number.isInteger(t.count) ||
              t.count < 1 ||
              t.first + t.count > 256 ||
              !Array.isArray(t.peaks) ||
              t.peaks.length !== 64 ||
              !t.peaks.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)
            )
              return false;
            const pattern = blankPattern();
            pattern.bpm = t.bpm;
            pattern.bars = Math.ceil((t.first + t.count) / 16);
            pattern.tracks[t.track] = t.notes;
            return (
              Number.isFinite(t.bpm) &&
              validPattern(pattern) &&
              t.notes.every((n) => n.step >= t.first && n.step + n.length <= t.first + t.count)
            );
          })
          .slice(-16);
      }
      if (recovery) {
        lastRead = recovery.base;
        latest = recovery.text;
        saveLibrary(lib, () => {
          unsaved = true;
        });
      }
      return lib;
    }
  } catch {}
  return { entries: [entry(1, legacy)], deleted: [], current: 1, next: 2 };
}
export function saveLibrary(lib, onWarning) {
  const text = JSON.stringify(lib);
  latest = text;
  const write = () => {
    try {
      const current = localStorage.getItem(KEY);
      if (current !== lastRead && current !== text) {
        unsaved = true;
        onWarning(
          'Voice patterns changed in another tab. Keep this pattern with Add to riff library before reloading.',
        );
        return;
      }
      localStorage.setItem(KEY, text);
      lastRead = text;
      if (latest === text) {
        unsaved = false;
        sessionStorage.removeItem(recoveryKey);
      }
    } catch {
      unsaved = true;
      onWarning('Browser storage is unavailable. Keep your pattern as a project file.');
    }
  };
  if (globalThis.navigator?.locks) {
    pending++;
    navigator.locks
      .request(KEY, write)
      .catch(() => {
        unsaved = true;
        onWarning('Voice patterns could not be saved.');
      })
      .finally(() => pending--);
  } else write();
}
export const currentEntry = (lib) => lib.entries.find((e) => e.id === lib.current);
export function newEntry(lib) {
  const added = entry(lib.next++);
  lib.entries.push(added);
  lib.current = added.id;
}
export function deleteEntry(lib) {
  lib.deleted.unshift(currentEntry(lib));
  lib.entries = lib.entries.filter((e) => e.id !== lib.current);
  if (lib.entries.length) lib.current = lib.entries.at(-1).id;
  else newEntry(lib);
}
export function recoverEntry(lib, id) {
  const i = lib.deleted.findIndex((e) => e.id === id);
  if (i < 0) return;
  const [restored] = lib.deleted.splice(i, 1);
  lib.entries.push(restored);
  lib.current = id;
}
export function remember(entry, pattern, label) {
  entry.history.push({ label, time: Date.now(), pattern: entry.pattern });
  if (entry.history.length > 45) entry.history.shift();
  entry.pattern = pattern;
}
