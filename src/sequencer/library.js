import { blankPattern, validPattern } from './pattern.js';
const KEY = 'pocket-pattern.library.v1';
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
    const lib = JSON.parse(localStorage.getItem(KEY));
    if (
      lib &&
      Array.isArray(lib.entries) &&
      lib.entries.every(validEntry) &&
      lib.entries.some((e) => e.id === lib.current) &&
      Array.isArray(lib.deleted) &&
      lib.deleted.every(validEntry) &&
      Number.isSafeInteger(lib.next)
    )
      return lib;
  } catch {}
  return { entries: [entry(1, legacy)], deleted: [], current: 1, next: 2 };
}
export function saveLibrary(lib) {
  try {
    localStorage.setItem(KEY, JSON.stringify(lib));
    return true;
  } catch {
    return false;
  }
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
