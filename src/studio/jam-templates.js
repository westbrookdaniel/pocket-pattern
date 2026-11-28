import { assignment, defaultJamMix } from './jam-settings.js';

const emptyPads = () => Array(4).fill(null);

export function playerTemplate(song, bank, name = 'Player ' + (bank + 1)) {
  return {
    id: crypto.randomUUID(),
    name,
    pads: Array.from({ length: 4 }, (_, index) => assignment(song, bank, index) ?? null),
    breaks: Array.from({ length: 4 }, (_, index) => assignment(song, bank, index, true) ?? null),
    melody: song.jamMelody?.[bank] ?? null,
    ...(song.jamMix?.[bank] ?? { volume: 1, octave: 0 }),
  };
}

export function applyJamTemplate(song, template, bank) {
  (song.jam ??= Array.from({ length: 4 }, emptyPads))[bank] = [...template.pads];
  (song.jamBreaks ??= Array.from({ length: 4 }, emptyPads))[bank] = [...template.breaks];
  (song.jamMelody ??= emptyPads())[bank] = template.melody;
  (song.jamMix ??= defaultJamMix())[bank] = {
    volume: template.volume,
    octave: template.octave,
  };
}

export function templateRiffs(template) {
  return [...template.pads, ...template.breaks, template.melody].filter((id) => id !== null);
}

export function validateTemplates(song) {
  if (song.jamTemplates === undefined) return true;
  const list = song.jamTemplates;
  if (!Array.isArray(list) || list.length > 128) return false;
  const used = new Set();
  const riffs = new Set(song.riffs.map(({ id }) => id));
  return list.every((template) => {
    if (
      !template ||
      typeof template.id !== 'string' ||
      !template.id.trim() ||
      template.id.length > 100 ||
      used.has(template.id) ||
      typeof template.name !== 'string' ||
      !template.name.trim() ||
      template.name.length > 100 ||
      !Array.isArray(template.pads) ||
      template.pads.length !== 4 ||
      !Array.isArray(template.breaks) ||
      template.breaks.length !== 4 ||
      !Number.isFinite(template.volume) ||
      template.volume < 0 ||
      template.volume > 1 ||
      !Number.isInteger(template.octave) ||
      template.octave < -3 ||
      template.octave > 3 ||
      !templateRiffs(template).every((id) => riffs.has(id))
    )
      return false;
    used.add(template.id);
    return true;
  });
}
