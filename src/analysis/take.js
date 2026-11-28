import { resample } from './signal.js';
import { drumOnsets, transcribeDrums } from './drums.js';
import { melodyNotes } from './melody.js';
import { estimateTempo } from './tempo.js';
import { waveform } from './waveform.js';
import baseModel from './model.json' with { type: 'json' };

export function analyzeTake(raw, track, voice, tempoSteps) {
  const samples = resample(raw.samples, raw.rate);
  let events, pulse;
  const contour = [];
  if (track === 'Drums') {
    pulse = drumOnsets(samples);
    // A partial calibration should not bias the three-way decision.
    const groups = voice.every((g) => g.length >= 3) ? voice : baseModel.groups;
    events = transcribeDrums(samples, pulse, groups);
  } else {
    events = melodyNotes(samples, contour);
    pulse = events;
  }
  return {
    raw,
    events,
    contour,
    tempo: tempoSteps === null ? null : estimateTempo(pulse, tempoSteps),
    peaks: waveform(raw.samples),
    duration: raw.samples.length / raw.rate,
  };
}
