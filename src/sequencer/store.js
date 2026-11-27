import { blankPattern, validPattern } from './pattern.js';
function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function loadPattern() {
  const p = read('pocket-pattern.session.v1');
  return validPattern(p) ? p : blankPattern();
}
export const savePattern = (pattern) => write('pocket-pattern.session.v1', pattern);
export function loadVoice() {
  const data = read('pocket-pattern.voice.v1');
  if (!Array.isArray(data) || data.length !== 3) return [[], [], []];
  return data.map((group) =>
    Array.isArray(group)
      ? group
          .filter((f) => Array.isArray(f) && f.length === 19 && f.every(Number.isFinite))
          .slice(0, 60)
      : [],
  );
}
export const saveVoice = (voice) => write('pocket-pattern.voice.v1', voice);
