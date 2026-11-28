export const markup = `
  <header class="sample-heading">
    <h2>Samples</h2>
    <div class="sample-actions">
      <input data-sample="file" type="file" accept="audio/*,.wav,.aif,.aiff,.flac,.ogg,.m4a,.mp3" hidden />
      <button class="key" data-sample="import" type="button">Import audio</button>
      <button class="key" data-sample="record" type="button">Record sample</button>
      <button class="key" data-sample="cancel" type="button" hidden>Cancel recording</button>
      <button class="key" data-sample="purge" type="button">Purge unused samples</button>
    </div>
  </header>
  <p class="sample-empty" data-sample="empty">Import audio or record a sample up to 30 seconds.</p>
  <div data-sample="editor" hidden>
    <div class="sample-fields">
      <label>Sample <select data-sample="list" aria-label="Sample"></select></label>
      <label>Name <input data-sample="name" type="text" maxlength="80" /></label>
    </div>
    <div class="sample-actions sample-management">
      <button class="key" data-sample="keep" type="button">Keep with song</button>
      <button class="key" data-sample="delete" type="button">Delete sample</button>
      <label>Sample rate <select data-sample="rate" aria-label="Sample rate"></select></label>
      <button class="key" data-sample="convert" type="button">Convert</button>
    </div>
    <div class="sample-display">
      <div class="sample-wave-label"><span>Source waveform</span><span data-sample="length"></span></div>
      <div class="sample-wave" data-sample="wave">
        <canvas data-sample="canvas" aria-hidden="true"></canvas>
        <span class="sample-shade sample-shade-start" data-sample="shade-start"></span>
        <span class="sample-shade sample-shade-end" data-sample="shade-end"></span>
        <span class="sample-cursor" data-sample="cursor-mark" aria-hidden="true"></span>
        <span class="sample-loop-point" data-sample="loop-mark" aria-hidden="true" hidden></span>
        <span class="sample-playhead" data-sample="playhead" aria-hidden="true" hidden></span>
        <span data-sample="start" role="slider" tabindex="0" aria-label="Trim start" aria-orientation="horizontal" class="sample-handle sample-handle-start"></span>
        <span data-sample="end" role="slider" tabindex="0" aria-label="Trim end" aria-orientation="horizontal" class="sample-handle sample-handle-end"></span>
      </div>
      <div class="sample-ruler" aria-hidden="true"><span data-sample="ruler-start"></span><span data-sample="ruler-end"></span></div>
    </div>
    <div class="sample-trim">
      <label>Start (s) <input data-sample="trim-start" type="number" min="0" step="any" /></label>
      <label>End (s) <input data-sample="trim-end" type="number" step="any" /></label>
      <label>Pitch (st) <input data-sample="pitch" type="number" min="-12" max="12" step="1" /></label>
      <label>Cursor (s) <input data-sample="cursor" type="number" min="0" step="any" /></label>
    </div>
    <div class="sample-actions sample-edits">
      <button class="key" data-sample="cut" type="button" title="Remove the selection and copy it">Cut</button>
      <button class="key" data-sample="copy" type="button">Copy</button>
      <button class="key" data-sample="trim" type="button" title="Keep the selection and remove the rest">Trim</button>
      <button class="key" data-sample="paste" type="button" title="Insert copied audio at the cursor">Paste</button>
      <button class="key" data-sample="mix" type="button">Mix at cursor</button>
      <button class="key" data-sample="undo" type="button">Undo edit</button>
      <button class="key" data-sample="zoom" type="button">Zoom to selection</button>
      <button class="key" data-sample="unzoom" type="button">Zoom out</button>
      <button class="key" data-sample="loop-point" type="button" title="Start the loop at the cursor">Set loop point</button>
    </div>
    <div class="sample-footer">
      <button class="key play" data-sample="audition" data-symbol="play" type="button">Audition</button>
      <div class="sample-effects">
        <label><input data-sample="reverse" type="checkbox" /> Reverse</label>
        <label><input data-sample="normalize" type="checkbox" /> Normalize</label>
        <label><input data-sample="loop" type="checkbox" /> Loop</label>
      </div>
    </div>
    <details class="sample-processing">
      <summary>Envelope &amp; effects</summary>
      <div class="sample-adsr">
        <label>Attack (s) <input data-sample="attack" type="number" min="0" max="5" step="any" /></label>
        <label>Decay (s) <input data-sample="decay" type="number" min="0" max="5" step="any" /></label>
        <label>Sustain <input data-sample="sustain" type="number" min="0" max="1" step="any" /></label>
        <label>Release (s) <input data-sample="release" type="number" min="0" max="5" step="any" /></label>
      </div>
      <div class="sample-effect-options">
        <label>Effect <select data-sample="effect" aria-label="Effect"></select></label>
        <label><span data-sample="effect-label"></span><input data-sample="effect-value" type="number" step="any" /></label>
        <button class="key" data-sample="apply-effect" type="button">Apply to selection</button>
      </div>
    </details>
  </div>
  <p class="sample-status" data-sample="status" role="status"></p>
  <dialog class="sample-confirm" data-sample="confirm" aria-label="Remove samples">
    <p data-sample="confirm-text"></p>
    <form method="dialog" class="sample-actions">
      <button class="key" value="cancel" autofocus>Cancel</button>
      <button class="key" value="remove">Remove</button>
    </form>
  </dialog>
`;
