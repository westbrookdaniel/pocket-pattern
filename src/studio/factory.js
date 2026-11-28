import { emptySong, makeLane, placeClip, uid } from './project.js';
const note = (instrument, step, pitch, length = 1, velocity = 0.78) => ({
  instrument,
  step,
  pitch,
  length,
  velocity,
});
const riff = (name, color, instrument, events) => ({
  id: uid(),
  name,
  color,
  bars: 1,
  notes: events.map((args) => note(instrument, ...args)),
});
export function factoryRiffs() {
  const drum = (name, kick, snare, hats) =>
    riff(name, 0, 'Drums', [
      ...kick.map((s) => [s, 36, 1, 0.93]),
      ...snare.map((s) => [s, 38, 1, 0.78]),
      ...hats.map((s, i) => [s, 42, 1, i % 2 ? 0.48 : 0.67]),
    ]);
  return [
    drum('Break / 01', [0, 6, 10], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14]),
    drum('Turnaround', [0, 3, 10], [4, 11, 12, 14, 15], [2, 6, 8, 10, 14]),
    riff('Sub circuit', 1, 'Bass', [
      [0, 36, 3],
      [4, 36, 2],
      [7, 43, 2],
      [10, 39, 3],
      [14, 34, 2],
    ]),
    riff('Low return', 1, 'Bass', [
      [0, 32, 4],
      [6, 39, 2],
      [9, 34, 3],
      [14, 36, 2],
    ]),
    riff('Glass relay', 2, 'Pluck', [
      [2, 67, 2],
      [6, 70, 1],
      [8, 72, 2],
      [13, 67, 2],
    ]),
    riff('Night chord', 3, 'Pad', [
      [0, 48, 14, 0.4],
      [0, 55, 14, 0.38],
      [0, 63, 14, 0.32],
    ]),
    riff('Afterimage', 4, 'Lead', [
      [0, 72, 3],
      [5, 70, 2],
      [10, 67, 4],
    ]),
    riff('Offbeat keys', 5, 'Keys', [
      [2, 60, 2],
      [2, 67, 2],
      [6, 63, 2],
      [10, 65, 2],
      [14, 67, 2],
    ]),
    drum('Four floor', [0, 4, 8, 12], [4, 12], [2, 6, 10, 14]),
    riff('Pulse steps', 1, 'Bass', [
      [0, 36, 2],
      [3, 48, 1],
      [6, 43, 2],
      [9, 39, 2],
      [12, 34, 3],
    ]),
    riff('High wire', 2, 'Lead', [
      [0, 67, 2],
      [3, 72, 2],
      [6, 75, 2],
      [9, 79, 2],
      [12, 75, 3],
    ]),
    riff('Dusk keys', 5, 'Keys', [
      [0, 55, 6],
      [0, 62, 6],
      [8, 58, 6],
      [8, 65, 6],
    ]),
  ];
}
export function demoSong() {
  const s = emptySong();
  s.name = 'Night Transit';
  s.bpm = 112;
  s.riffs = factoryRiffs();
  s.lanes = ['Breakbeat', 'Sub bass', 'Glass pluck', 'Chord bed', 'Lead line', 'Offbeat keys'].map(
    makeLane,
  );
  const parts = [
    [0, 0, 0, 1, 0, 0, 0, 1],
    [2, 2, 3, 2, 2, 2, 3, 3],
    [null, null, 4, 4, 4, 4, null, 4],
    [5, null, 5, null, 5, null, 5, null],
    [null, null, null, 6, null, 6, 6, null],
    [null, 7, null, 7, null, 7, 7, 7],
  ];
  parts.forEach((part, i) =>
    part.forEach((r, b) => {
      if (r !== null) placeClip(s, s.lanes[i].id, s.riffs[r].id, b);
    }),
  );
  for (let n = 7; n <= 10; n++) s.lanes.push(makeLane('Channel ' + String(n).padStart(2, '0')));
  s.lanes[2].mix.delay = 0.25;
  s.lanes[3].mix.reverb = 0.27;
  s.lanes[3].mix.volume = 0.48;
  s.lanes[3].automation = [
    { bar: 0, param: 'volume', value: 0.34 },
    { bar: 4, param: 'volume', value: 0.64 },
    { bar: 7, param: 'volume', value: 0.42 },
  ];
  s.visuals = [
    { bar: 0, shape: 'Tunnel', color: 2, speed: 1 },
    { bar: 2, layer: 1, shape: 'Particles', color: 1, speed: 0.75 },
    { bar: 4, shape: 'Wireframe', color: 3, speed: 1.5 },
    { bar: 4, layer: 4, shape: 'Orbit', color: 2, speed: 0.5 },
  ];
  return s;
}
