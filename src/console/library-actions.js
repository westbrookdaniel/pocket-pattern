import { uid } from '../studio/project.js';
export function memorySlots(songs) {
  const slots = [],
    unassigned = [];
  for (const song of songs) {
    if (
      Number.isInteger(song.memorySlot) &&
      song.memorySlot >= 0 &&
      song.memorySlot < 300 &&
      !slots[song.memorySlot]
    )
      slots[song.memorySlot] = song;
    else unassigned.push(song);
  }
  let next = 0;
  for (const song of unassigned) {
    while (slots[next]) next++;
    slots[next] = song;
  }
  return slots;
}
export function fileActions({ api, menu, say, s, go, fileList }) {
  let queue = [];
  function save() {
    if (s.fileDisc) return say('Select a memory card to save.');
    const slot = s.slot,
      target = fileList()[slot],
      source = api.state.song;
    const write = () => {
      const copy = structuredClone(source);
      copy.id = target?.id ?? uid();
      copy.memorySlot = slot;
      if (copy.id !== source.id) copy.name = copy.name.slice(0, 88) + ' copy';
      api.state.replace('save to slot', copy);
      say('Saved to slot ' + (slot + 1));
    };
    if (target && target.id !== source.id)
      menu('Replace ' + target.name + '?', [
        ['Cancel', () => {}],
        ['Replace slot', write],
      ]);
    else write();
  }
  function jukebox() {
    const songs = api.state.songs;
    queue = queue.filter((id) => songs.some((s) => s.id === id));
    menu('Jukebox · ' + queue.length + ' songs', [
      [
        'Add song',
        () =>
          menu(
            'Add to queue',
            songs.map((song) => [
              song.name,
              () => {
                queue.push(song.id);
                jukebox();
              },
            ]),
          ),
      ],
      ...queue.map((id, i) => [
        i + 1 + '. ' + songs.find((s) => s.id === id).name,
        () =>
          menu('Queue entry', [
            [
              'Move earlier',
              () => {
                if (i > 0) [queue[i - 1], queue[i]] = [queue[i], queue[i - 1]];
                jukebox();
              },
            ],
            [
              'Remove entry',
              () => {
                queue.splice(i, 1);
                jukebox();
              },
            ],
          ]),
      ]),
      [
        'Play queue',
        () => {
          if (!queue.length) return say('Add a song first.');
          go('Song');
          api.playQueue([...queue]);
        },
      ],
      ['Stop queue', () => api.playQueue([])],
    ]);
  }
  return { save, jukebox };
}
