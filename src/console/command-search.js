// Alternate names belong to commands, so a search can use the user's vocabulary
// while each button keeps one stable visible and accessible name.
export const commandAliases = {
  'New project': 'new song blank empty create project',
  'Open project file': 'open song file import load pocket',
  'Save project file': 'save song file download export pocket',
  'Switch project': 'song memory open recent saved projects library load',
  'Song history': 'project history restore recover deleted versions',
  'Rename song': 'rename project change name title',
  'Export stereo WAV': 'bounce render audio download wav',
  'Exchange components': 'import export selected tracks riffs samples',
  'Set BPM': 'tempo speed beats per minute',
  'Riff library': 'loops browser browse patterns',
  'New riff': 'create pattern draw new loop',
  'Repeat region': 'duplicate linked riff',
  'Make variation': 'independent copy unlink riff',
  'Return to start': 'rewind beginning home',
  'Cycle playback': 'loop range repeat playback',
  'Voice recorder': 'microphone beatbox sing transcribe',
  'Channel mixer': 'mix volume pan effects',
  'Riff editor': 'piano roll notes',
  'Import audio sample': 'load sound file wav sampler',
  'Music jam': 'live loops launch pads',
  'World view': 'overview zoom arrangement',
};

export const normalizeSearch = (value) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function commandRank(query, label, aliases = '') {
  const name = normalizeSearch(label);
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  const words = query.split(/\s+/);
  if (words.every((word) => name.includes(word))) return 2;
  const text = name + ' ' + normalizeSearch(aliases);
  if (aliases && words.every((word) => text.includes(word))) return 3;
  let at = 0;
  for (const ch of query.replace(/\s/g, '')) {
    at = name.indexOf(ch, at);
    if (at < 0) return Infinity;
    at++;
  }
  return 4;
}
