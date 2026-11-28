# Pocket Pattern

A browser recreation of the PlayStation Music 2000 editor. All screens share a responsive HTML console with a transport, riff toolbar and searchable Options menu. The timeline shows more bars and channels as the window grows. The waveforms, graphs, video preview and bitmap artwork are drawn locally. Original screenshots appear in the separate [comparison gallery](review/index.html).

## Play

On a fresh library, **Start / Space** plays Sick Beat, a 20-bar track at 120 BPM with sub bass, breakbeat, plucks and garage stabs. If you already have songs, open **Options → Load and save → Demo disc → Load** to try it. Ion Drive is in the second demo slot. Your existing songs stay in local memory.

| Original control | Browser | Action on the song track |
| --- | --- | --- |
| Directional pad | Arrow keys | Move the cursor across 24 channels and 999 bars |
| Cross | X or Enter on the grid | Pick up the riff under the cursor or place the loaded riff |
| Circle | Right-click or Options → Screen menu | Open the current screen’s commands |
| Triangle | Escape or Back | Leave the menu or editor |
| Square | Delete or Backspace | Clear the highlighted regions or notes. Shift + arrows extends the selection |
| Start | Space or Play | Play from the cursor. Space in the library auditions the highlighted riff |
| L1 / R1 / R2 | L / R / P | Open the library, riff editor, or palette |
| Select | A | Mark the first and last corners of an area to cut or copy |

Press Cmd/Ctrl-K to find a command, or type into an open menu to filter its entries. Use Up/Down and Enter to choose a result. Hover over a control for a moment to see its help beside the pointer.

Press L to open Riffs. Choose This project or All loops, then filter by instrument or type a name. Up and Down audition at song tempo. Enter picks the pencil sound. Drag across the timeline to paint linked repeats. D repeats a placement and Shift-D makes a variation. N draws a new riff or starts the next one from the piano roll. World view uses smaller cells and adds a song overview. In the piano roll, choose the channel and instrument below the notes. The envelope controls open volume, pan and pitch graphs. Click the graph to add or adjust a point, or choose a preset. The same envelopes drive live playback and WAV export.

Jam displays project and catalog loops in sets of four. Click any loop to launch or stop it on the next beat. Select a set or press [ and ] to map Q, W, E and R to its loops. Other sets keep playing. Record in the transport captures the performance as editable regions. Existing song assignments remain available under Options → Jam menu.

Press **⌘/Ctrl K** or click **Options** to search project, editing, transport and editor commands. Try “new project”, “tempo” or “bounce”. Click a track number for its actions, including **Arm for recording**. **M** mutes the track, **S** solos it, and the segmented bar shows its playback level. The transport provides Return to start, Play/Stop, Record and Cycle. Record on Song captures into the armed lane. Keep & record next moves to the next free span on that lane. On the piano roll it records a live performance, and on Jam it captures pad triggers.

**1** selects Pointer and **2** selects Pencil. Shift-click or drag across empty space with Pointer to select multiple regions. Drag to move them, or hold Option/Alt while dragging to make independently editable copies. Cmd/Ctrl-X, C, V and D cut, copy, paste and duplicate. Pencil draws a region across a range of bars. Double-click a region to open the piano roll, where Pencil draws notes and dragging the right edge adjusts duration.

 Song memory, History and component exchange live under Files. On Song, right-click or touch and hold a cell for its actions, drag a region to move it, or use the green rails to scroll. Space starts or stops playback, Enter activates the focused control and Escape or an outside click dismisses menus. The CD player accepts local audio. Press its red record button to mark a sample start, then press it again to copy the played section. Source audio stays on the device.

## Run

Use Node 22 or newer and a current browser.

```sh
npm ci
npm start
```

Open [localhost:4178](http://localhost:4178). The server binds to loopback. Use headphones when recording over another track. The build also produces a self-contained [HTML file](dist/index.html). For microphone access, use the localhost address or HTTPS.

## Studio

| View | What you can do |
| --- | --- |
| Song | Layer reusable riffs across up to 24 channels and 999 bars. Choose a riff and click an empty bar, or move it by dragging. Duplicate, transpose, adjust gain, clone an independent version, split a multi-bar region or join its neighbour. World view shows the whole song and supports copying rectangular channel/bar selections. |
| Riff | Draw polyphonic notes on sixteenth steps, drag a note to move it, edit length, velocity, pan, repeats, mute, bend and vibrato, or sing a replacement bar. Edits follow the riff wherever it appears. |
| Samples | Import or record mono/stereo audio. Select a waveform range, zoom, cut, copy, paste, mix, trim, reverse, normalize, pitch, set a loop point and ADSR, or process the selection with a filter or effect. Source player lets you audition a longer local file and copy up to 30 seconds at a selected rate. |
| Mixer | Change channel level, stereo pan, filter, echo and reverb. Mute or solo individual channels. Write volume, pan or cutoff points at bar boundaries; the renderer interpolates between them. The four master channels control volume, reverb, tempo ramps and key changes. |
| Video | Place timed scenes on four visual layers and add camera, DVE, kaleidoscope and video-clip cues. Choose text, particle, tunnel, terrain, orbit or wireframe scenes, generate cues from the arrangement, and preview them with the song. |
| Jam | Launch overlapping loops from one grid with pointer, keyboard or controller. Pad assignments persist per song. Record a performance and keep it as editable channel regions. |
| Voice | Beatbox drums or sing lead/bass, review the tempo and detected notes, then send the result to the riff library. |

The Files screen switches between locally saved songs. **History** restores edits from the current visit and recovers deleted songs. **Save project** bundles the arrangement, note edits, mix, jam assignments, video cues and project-owned or referenced sample audio in a portable file. **Export WAV** renders stereo 44.1 kHz, 16-bit audio, including effects and automation, for the full 999-bar arrangement. Compatible browsers also offer **Stream WAV to disk**.

Use **Screen menu → Browse styles** to audition genre riffs. In the riff editor, **Real-time recording** captures Cross or the X key against the looping riff. Release to set the length and press Start or Space to keep. In step entry, hold Cross and move right to extend a note. **AM channel** adds a silent modulation channel for the selected carrier. **Note parameters** includes effects and a programmable repeat pattern.

**Video parameters** creates reusable chases with object keyframes, musical or controller triggers and playback direction. **Load and save** offers local memory slots, selective component exchange and an ordered Jukebox. The Jam player menu saves and loads individual player templates. Keep a performance in a new song when the arrangement is full.

## Voice recording

- Choose a track and record your first two bars at a steady tempo. You can also try the included beat or click a pad to start at 120 BPM.
- Finish the take and listen to the click against your original recording. Adjust BPM or move beat one by a sixteenth. Play loop auditions the quantized instruments. Keep the take to edit it.
- On subsequent recordings, two clicks count you in. The other tracks play while you perform, and recording ends at the end of the selected take. Discarding the take preserves the existing track.
- Select a track and a bar, then choose **Re-record bar**. Keep the take to replace those four beats, or discard it to keep the original. **Clear bar** removes just that instrument in the selected bar. **+ Add bar** copies the final bar across all three instruments, up to 16 bars.
- Click a pad to add or remove a hit. Drag a hit to move it. On a pitched track, drag across empty steps to draw a held note in either direction. Drag the handle at its right edge or Shift-drag it to change its length. Release outside the grid or press Escape to cancel a drag. On narrow screens, the arrows page through two beats at a time. The octave buttons scroll the visible pitch range. Arrow keys navigate pads and Space toggles one.
- For personal calibration, open **Session & voice setup**. Record separate runs of spaced kicks, snares and closed hats. All three classes need at least three recognized examples. Try 15–20 per class. Bass plays one octave below the sung input.
- Use the header to create, switch and delete patterns. History restores earlier versions of the current pattern and recovers deleted patterns. Patterns, recent edits and calibration survive a refresh. Original recordings and unaccepted takes last for the current visit.

## Code

| Directory | Responsibility |
| --- | --- |
| `src/console/` | Logical-pixel display, controller input, song/riff grids, waveform, envelopes, file slots and four-player screen |
| `src/analysis/` | PCM resampling, spectral onsets, drum features and model, pitch and tempo estimation |
| `src/audio/` | Timestamped microphone capture, audio-clock scheduling, chip instruments, example recording |
| `src/sequencer/` | Quantization, note overlap rules and local session storage |
| `src/studio/` | Song model, versioned files, region operations, arranger, mixer controls, video cues and jam performance capture |
| `src/studio-audio/` | Shared score scheduler, voice synthesis, effect routing, automation and WAV encoding |
| `src/samples/` | Sample model, PCM editing/effects, IndexedDB audio and metadata, waveform editor |
| `src/ui/` | Vercel UI SDK track tabs, editable grids, take controls, waveform and styles |
| `src/main.js` | Recording, review, acceptance and undo across the instrument |
| `tools/` | Build, local server and repeatable offline model fitting |
| `test/` | Signal and sequence regressions and the browser microphone workflow |

The recorder timestamps PCM using the same Web Audio clock as the backing loop. The original take remains available through tempo review. Adjusting the BPM or downbeat requantizes the detected events. A pitched track accepts one note at a time, and copying it to bass requires no instrument-specific model.

## Model and data

The factory drum model has 24 spectral prototypes per class. Training clusters 19-feature attack and decay measurements for kick, snare and hi-hat. The two annotated hat types share one output. A complete personal calibration replaces the factory prototypes with your labeled examples. Tempo uses onset timing and the length of the requested phrase. Melody uses a YIN-style pitch estimator and voiced note segmentation.

The model and demo derive from Alejandro Delgado's [Amateur Vocal Percussion Dataset](https://doi.org/10.5281/zenodo.3250230), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The demo uses three trimmed and normalized sounds from participant 8, arranged into a new two-bar beat. The raw corpus is an offline training input.

To reproduce the bundled assets, download the linked archive, extract it, then run from the project root:

```sh
node tools/train.js /path/to/AVP_Dataset/Personal
```

The trainer uses the 20 non-discarded personal-subset participants numbered 1–22. The bundled centroids were fitted on 3,317 annotated hits. The five eligible participants above 22 are evaluated separately. On their five improvisations, the detector proposed 396 hits against 376 reference hits. The factory model matched 220 with the correct class within 50 ms (event F1 0.57). With up to 20 detected examples per class from each performer's separate isolated recordings, it matched 267 (F1 0.69). These measurements precede grid quantization. Expect to correct some hits. Free-tempo recognition assumes a reasonably steady pulse. Sustained humming can merge repeated notes, so articulate each new note.

For a single placement of a shared riff, select its bar on Song track and choose **Re-record this occurrence**. The count-in leads into the selected bar with samples, the other instruments and the current tempo map. Keeping the take makes that placement independent. The riff editor also retains **Re-record this bar** for editing every use of a riff.

To evaluate a set of labeled mono PCM WAV takes through the recorder’s actual tempo and grid code, run `node tools/verify-voice.js manifest.json`. Each JSON array entry contains `file` (relative to the manifest), `track`, `bars`, intended `bpm`, `downbeat` in seconds, and `notes` with zero-based sixteenth `step`, MIDI `pitch` and sixteenth `length`. For Bass, label the intended bass output pitch. The report measures tempo and downbeat error and counts insertions and deletions needed on the resulting grid.

## Module contracts

A song stores riff IDs in its regions. Region starts and automation points use zero-based bars. Riff events use sixteenth steps. The pure project compiler resolves repeats, transposition and region gain into absolute note events. The live player and the offline renderer consume that same score. Both resolve edited samples by ID. The sample editor owns PCM and per-sample metadata. Voice analysis returns timed events and the sequencer quantizes them before adding them to a riff.

The session validates a candidate change before swapping it into the song. A failed move keeps the original region in place. File import validates references and imports assets in an IndexedDB transaction. A sample-ID collision with different audio gets a new ID so the previous song remains audible after opening a file.

## Checks

```sh
npm test
npm run test:browser
npm run build
```

The browser test launches installed Google Chrome with a prerecorded vocal-percussion file as the microphone. It also feeds a synthetic pitched phrase through lead and bass overdubs and checks playback controls, edits, undo, calibration, reload and narrow-screen layout. It also exercises song placement, cloning, jam capture, automation, source sampling, direct riff punch-in, project round-trip and stereo WAV export. To select another installed Chromium channel, set `CHROME_CHANNEL`.

The local [visual comparison](review/index.html) pairs captured editor screens with PlayStation footage and explains the original controls using the printed manual.
