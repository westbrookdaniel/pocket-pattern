// Library riffs stay on the sound disc until a player places one in a project.
const styles = [
  ['House', [0, 4, 8, 12], [4, 12], [2, 6, 10, 14], [0, 3, 7, 10, 12, 15], [0, 0, 7, 3, 0, 10]],
  ['Garage', [0, 7, 10], [4, 12], [1, 3, 6, 9, 11, 14], [0, 5, 7, 10, 14], [0, 12, 7, 0, 10]],
  [
    'Drum and bass',
    [0, 10],
    [4, 12],
    [0, 2, 4, 6, 8, 10, 12, 14, 15],
    [0, 6, 9, 14],
    [0, 0, 3, -2],
  ],
  [
    'Techno',
    [0, 4, 8, 12],
    [4, 11, 12],
    [2, 6, 10, 13, 14],
    [0, 2, 5, 8, 10, 13],
    [0, 7, 12, 0, 7, 10],
  ],
  ['Hip hop', [0, 3, 10], [4, 12], [0, 2, 6, 8, 10, 14], [0, 3, 8, 11, 14], [0, -2, 3, 7, 5]],
  ['Trance', [0, 4, 8, 12], [4, 12], [2, 6, 10, 14, 15], [2, 6, 10, 14], [0, 7, 3, 10]],
  ['Dub', [6, 8, 14], [4, 12], [2, 5, 10, 13], [0, 6, 8, 14], [0, 7, 3, -2]],
  ['Electro', [0, 3, 8, 10], [4, 12], [1, 2, 6, 9, 10, 14], [0, 3, 6, 10, 13], [0, 12, 7, 3, -2]],
];
export const styleNames = styles.map(([name]) => name);
export function styleRiffs(index) {
  const [style, kicks, snares, hats, steps, degrees] = styles[index];
  const drum = (steps, pitch, velocity) =>
    steps.map((step, i) => ({
      instrument: 'Drums',
      step,
      pitch,
      length: 1,
      velocity: velocity * (i % 2 ? 0.82 : 1),
    }));
  const rhythm = [...drum(kicks, 36, 0.95), ...drum(snares, 38, 0.82), ...drum(hats, 42, 0.65)];
  const voices = [
    ['Beat', rhythm],
    ['Fill', [...rhythm.filter((n) => n.step < 12), ...drum([12, 14, 15], 38, 0.88)]],
    [
      'Sub',
      steps.map((step, i) => ({
        instrument: 'Bass',
        step,
        pitch: 36 + degrees[i],
        length: Math.min(3, (steps[i + 1] ?? 16) - step),
        velocity: 0.83,
      })),
    ],
    [
      'Stabs',
      steps
        .filter((_, i) => i % 2 === 0)
        .flatMap((step, i) =>
          [0, 3, 7].map((interval) => ({
            instrument: 'Keys',
            step,
            pitch: 48 + degrees[i] + interval,
            length: Math.min(2, 16 - step),
            velocity: 0.5,
          })),
        ),
    ],
    [
      'Sequence',
      Array.from({ length: 8 }, (_, i) => ({
        instrument: 'Pluck',
        step: 2 * i,
        pitch: 60 + degrees[i % degrees.length],
        length: 1,
        velocity: i % 2 ? 0.58 : 0.8,
      })),
    ],
  ];
  return voices.map(([label, notes], i) => ({
    id: 'disc-' + index + '-' + i,
    name: style + ' ' + label,
    bars: 1,
    color: i,
    notes,
  }));
}
