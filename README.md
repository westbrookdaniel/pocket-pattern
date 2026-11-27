# Pocket Pattern

A browser chiptune sequencer. Beatbox or sing a two-bar phrase, check the detected pulse, and edit the resulting notes. Drums, lead and bass share the same 32-step loop. Recognition, recording and synthesis run locally.

## Run

Use Node 22 or newer and a current browser.

```sh
npm ci
npm start
```

Open [localhost:4178](http://localhost:4178). The server binds to loopback. Use headphones when recording over another track. The build also produces a self-contained [HTML file](dist/index.html). For microphone access, use the localhost address or HTTPS.

## Play

- Choose a track and record your first two bars at a steady tempo. You can also try the included beat or click a pad to start at 120 BPM.
- Finish the take and listen to the click against your original recording. Adjust BPM or move beat one by a sixteenth. Play loop auditions the quantized instruments. Keep the take to edit it.
- On subsequent recordings, two clicks count you in. The other tracks play while you perform, and recording ends after two bars. Discarding the take preserves the existing track.
- Click a pad to add or remove a hit. Drag a hit to move it. On a pitched track, drag across empty steps to draw a held note in either direction. Drag the handle at its right edge or Shift-drag it to change its length. Release outside the grid or press Escape to cancel a drag. On narrow screens, the arrows page through two beats at a time. The octave buttons scroll the visible pitch range. Arrow keys navigate pads and Space toggles one.
- For personal calibration, open **Session & voice setup**. Record separate runs of spaced kicks, snares and closed hats. All three classes need at least three recognized examples. Try 15–20 per class. Bass plays one octave below the sung input.
- Accepted notes, tempo and calibration survive a refresh. Original takes and undo history last for the current visit. New pattern is undoable.

## Code

| Directory | Responsibility |
| --- | --- |
| `src/analysis/` | PCM resampling, spectral onsets, drum features and model, pitch and tempo estimation |
| `src/audio/` | Timestamped microphone capture, audio-clock scheduling, chip instruments, example recording |
| `src/sequencer/` | Quantization, note overlap rules and local session storage |
| `src/ui/` | Vercel UI SDK track tabs, editable grids, take controls, waveform and styles |
| `src/main.js` | Recording, review, acceptance and undo across the instrument |
| `tools/` | Build, local server and repeatable offline model fitting |
| `test/` | Signal and sequence regressions and the browser microphone workflow |

The recorder timestamps PCM using the same Web Audio clock as the backing loop. The original take remains available through tempo review. Adjusting the BPM or downbeat requantizes the detected events. A pitched track accepts one note at a time, and copying it to bass requires no instrument-specific model.

## Model and data

The factory drum model has 24 spectral prototypes per class. Training clusters 19-feature attack and decay measurements for kick, snare and hi-hat. The two annotated hat types share one output. A complete personal calibration replaces the factory prototypes with your labeled examples. Tempo uses onset timing and a two-bar prior. Melody uses a YIN-style pitch estimator and voiced note segmentation.

The model and demo derive from Alejandro Delgado's [Amateur Vocal Percussion Dataset](https://doi.org/10.5281/zenodo.3250230), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The demo uses three trimmed and normalized sounds from participant 8, arranged into a new two-bar beat. The raw corpus is an offline training input.

To reproduce the bundled assets, download the linked archive, extract it, then run from the project root:

```sh
node tools/train.js /path/to/AVP_Dataset/Personal
```

The trainer uses the 20 non-discarded personal-subset participants numbered 1–22. The bundled centroids were fitted on 3,317 annotated hits. The five eligible participants above 22 are evaluated separately. On their five improvisations, the detector proposed 396 hits against 376 reference hits. The factory model matched 220 with the correct class within 50 ms (event F1 0.57). With up to 20 detected examples per class from each performer's separate isolated recordings, it matched 267 (F1 0.69). These measurements precede grid quantization. Expect to correct some hits. Free-tempo recognition assumes a reasonably steady pulse. Sustained humming can merge repeated notes, so articulate each new note.

## Checks

```sh
npm test
npm run test:browser
npm run build
```

The browser test launches installed Google Chrome with a prerecorded vocal-percussion file as the microphone. It also feeds a synthetic pitched phrase through lead and bass overdubs and checks playback controls, edits, undo, calibration, reload and narrow-screen layout. To select another installed Chromium channel, set `CHROME_CHANNEL`.
