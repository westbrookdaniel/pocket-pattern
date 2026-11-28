import { openCapture } from '../audio/capture.js';
import {
  changeSample,
  copySelection,
  createSample,
  cutSelection,
  DEFAULT_ADSR,
  MAX_SECONDS,
  pasteSelection,
  renderSample,
  sampleInfo,
  trimSample,
  trimSelection,
} from './model.js';
import { applyEnvelope, EFFECTS, processEffect } from './effects.js';
import { listSamples, readSample, writeSamples } from './store.js';
import { markup } from './markup.js';
import { drawSample } from './wave.js';

const MAX_FILE = 32 * 1024 * 1024;
const EDGES = ['start', 'end'];
const FLAGS = ['reverse', 'normalize', 'loop'];
const ENVELOPE = Object.keys(DEFAULT_ADSR);
const ACTIONS = [
  'cut',
  'copy',
  'trim',
  'paste',
  'mix',
  'undo',
  'zoom',
  'unzoom',
  'loop-point',
  'apply-effect',
];
const seconds = (frames, rate) => String(Number((frames / rate).toFixed(6)));

export function mountSamples(host, { onChange = () => {} } = {}) {
  host.classList.add('sample-editor');
  host.innerHTML = markup;
  const el = Object.fromEntries(
    [...host.querySelectorAll('[data-sample]')].map((node) => [node.dataset.sample, node]),
  );
  let current = null;
  let drag = null;
  let cursor = 0;
  let zoom = null;
  let clipboard,
    undoSample = null;
  let working = false;
  let selection = 0;
  let writes = Promise.resolve();
  let context;
  let audition;
  let auditionVersion = 0;
  let animation;
  let recorder;
  let captureVersion = 0;
  let captureTimer;
  for (const [id, effect] of Object.entries(EFFECTS)) el.effect.add(new Option(effect.label, id));
  effectChoice();

  function status(message = '', isError = false) {
    el.status.textContent = message;
    el.status.dataset.error = String(isError);
  }

  function showError(error) {
    status(
      error?.name === 'QuotaExceededError'
        ? 'There is no browser storage space left for this sample.'
        : (error?.message ?? 'The sample could not be saved.'),
      true,
    );
  }

  function editorState() {
    const recording = !!recorder;
    const busy = working || recording;
    el.import.disabled = busy;
    el.record.disabled = working;
    el.record.textContent = recording ? 'Finish sample' : 'Record sample';
    el.record.classList.toggle('recording', recording);
    el.cancel.hidden = !recording;
    el.editor.hidden = !current;
    el.empty.hidden = !!current;
    for (const name of [
      'name',
      'list',
      'pitch',
      'trim-start',
      'trim-end',
      'cursor',
      'audition',
      'effect',
      'effect-value',
      ...FLAGS,
      ...ENVELOPE,
      ...ACTIONS,
    ])
      el[name].disabled = busy;
    if (current) {
      const fullySelected = current.start === 0 && current.end === current.frames;
      el.cut.disabled ||= fullySelected;
      el.trim.disabled ||= fullySelected;
      el.zoom.disabled ||=
        fullySelected || (zoom?.first === current.start && zoom?.last === current.end);
      el.unzoom.disabled ||= !zoom;
      el.paste.disabled ||= !clipboard;
      el.mix.disabled ||= !clipboard;
      el.undo.disabled ||= undoSample?.id !== current.id;
      el['loop-point'].disabled ||= cursor < current.start || cursor >= current.end;
    }
    for (const edge of EDGES) {
      el[edge].tabIndex = busy ? -1 : 0;
      el[edge].setAttribute('aria-disabled', String(busy));
    }
  }

  function viewport() {
    return zoom ?? { first: 0, last: current.frames };
  }

  function position(frame) {
    const { first, last } = viewport();
    return ((frame - first) / (last - first)) * 100;
  }

  function marker(node, frame) {
    const x = position(frame);
    node.hidden = !Number.isFinite(x) || x < 0 || x > 100;
    node.style.left = x + '%';
  }

  function drawWave() {
    if (!current) return;
    const { first, last } = viewport();
    drawSample(el.canvas, current.channels, first, last);
    el['ruler-start'].textContent = seconds(first, current.rate) + ' s';
    el['ruler-end'].textContent = seconds(last, current.rate) + ' s';
  }

  function updateCursor(frame) {
    cursor = Math.max(0, Math.min(current.frames, frame));
    el.cursor.value = seconds(cursor, current.rate);
    el.cursor.max = seconds(current.frames, current.rate);
    marker(el['cursor-mark'], cursor);
    editorState();
  }

  function updateTrim(sample) {
    const { start, end, rate, frames } = sample;
    const positions = { start, end };
    const bounds = { start: [0, end - 1], end: [start + 1, frames] };
    for (const edge of EDGES) {
      const value = seconds(positions[edge], rate);
      const min = seconds(bounds[edge][0], rate);
      const max = seconds(bounds[edge][1], rate);
      marker(el[edge], positions[edge]);
      el[edge].setAttribute('aria-valuemin', min);
      el[edge].setAttribute('aria-valuemax', max);
      el[edge].setAttribute('aria-valuenow', value);
      el[edge].setAttribute('aria-valuetext', value + ' seconds');
      const input = el['trim-' + edge];
      input.min = min;
      input.max = max;
      input.value = value;
    }
    el['shade-start'].style.width = Math.max(0, Math.min(100, position(start))) + '%';
    el['shade-end'].style.width = Math.max(0, Math.min(100, 100 - position(end))) + '%';
    el.length.textContent = seconds(end - start, rate) + ' s selected';
  }

  function showSample(sample) {
    const sourceChanged = current?.channels !== sample?.channels;
    const newClip = current?.id !== sample?.id || current?.frames !== sample?.frames;
    const previousZoom = zoom;
    current = sample;
    if (newClip || (zoom && sample && (zoom.first > sample.start || zoom.last < sample.end)))
      zoom = null;
    if (newClip) cursor = sample?.start ?? 0;
    editorState();
    if (!current) return;
    el.list.value = current.id;
    el.name.value = current.name;
    el.pitch.value = current.pitch;
    for (const option of FLAGS) el[option].checked = current[option];
    for (const field of ENVELOPE) el[field].value = (current.adsr ?? DEFAULT_ADSR)[field];
    updateCursor(cursor);
    marker(el['loop-mark'], current.loopPoint);
    updateTrim(current);
    if (sourceChanged || previousZoom !== zoom) drawWave();
  }

  async function refresh(preferred = current?.id) {
    const version = ++selection;
    try {
      await writes;
      const catalogue = await listSamples();
      const id = catalogue.some((sample) => sample.id === preferred) ? preferred : catalogue[0]?.id;
      const sample = await readSample(id);
      if (version !== selection) return;
      el.list.replaceChildren(...catalogue.map(({ id, name }) => new Option(name, id)));
      showSample(sample);
    } catch (error) {
      if (version === selection) showError(error);
    }
  }

  function select(id) {
    const version = ++selection;
    run(async () => {
      await writes;
      const sample = await readSample(id);
      if (version === selection) showSample(sample);
    });
  }

  function audioContext() {
    context ??= new AudioContext({ latencyHint: 'interactive' });
    return context;
  }

  function stopAudition() {
    auditionVersion++;
    cancelAnimationFrame(animation);
    el.audition.textContent = 'Audition';
    el.audition.dataset.symbol = 'play';
    el.playhead.hidden = true;
    if (audition) {
      const { source, gain } = audition;
      source.onended = null;
      source.stop();
      source.disconnect();
      gain.disconnect();
      audition = null;
    }
  }

  async function playSample() {
    if (audition) {
      stopAudition();
      return;
    }
    if (!current || drag) return;
    const version = ++auditionVersion;
    try {
      const ctx = audioContext();
      await ctx.resume();
      if (version !== auditionVersion) return;
      const sample = current;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = renderSample(ctx, sample);
      source.loop = sample.loop;
      source.loopStart = sampleInfo(sample).loopStart;
      source.connect(gain).connect(ctx.destination);
      const started = ctx.currentTime;
      const duration = source.buffer.duration;
      applyEnvelope(gain.gain, sample.adsr, started, sample.loop ? Infinity : duration);
      source.start(started);
      source.onended = () => stopAudition();
      audition = { source, gain };
      el.audition.textContent = 'Stop audition';
      el.audition.dataset.symbol = 'stop';
      el.playhead.hidden = false;
      function frame() {
        const elapsed = ctx.currentTime - started;
        const at =
          sample.loop && elapsed >= duration
            ? source.loopStart + ((elapsed - duration) % (duration - source.loopStart))
            : Math.min(duration, elapsed);
        const phase = at / duration;
        const offset = (sample.end - sample.start) * phase;
        const position = sample.reverse ? sample.end - offset : sample.start + offset;
        marker(el.playhead, position);
        animation = requestAnimationFrame(frame);
      }
      frame();
    } catch (error) {
      if (version === auditionVersion) showError(error);
    }
  }

  function apply(next, remember = true) {
    undoSample = remember ? current : null;
    selection++;
    stopAudition();
    showSample(next);
    const selected = el.list.selectedOptions[0];
    if (selected) selected.textContent = next.name;
    status();
    writes = writes
      .then(async () => {
        try {
          await writeSamples([next]);
        } catch (error) {
          if (current === next) {
            const saved = await readSample(next.id).catch(() => null);
            if (current === next && saved) {
              showSample(saved);
              if (selected) selected.textContent = saved.name;
            }
          }
          showError(error);
          return;
        }
        onChange();
      })
      .catch(showError);
  }

  async function run(task) {
    working = true;
    editorState();
    try {
      await task();
    } catch (error) {
      if (error?.name === 'NotAllowedError')
        status('Allow microphone access in the browser to record a sample.', true);
      else showError(error);
    } finally {
      working = false;
      editorState();
    }
  }

  async function addSample(sample) {
    stopAudition();
    await writes;
    await writeSamples([sample]);
    await refresh(sample.id);
    status('Saved ' + sample.name + '.');
    onChange();
  }

  function importFile(file) {
    if (!file) return;
    run(async () => {
      status('Reading audio…');
      if (file.size > MAX_FILE) throw Error('Choose an audio file smaller than 32 MiB.');
      let buffer;
      try {
        buffer = await audioContext().decodeAudioData(await file.arrayBuffer());
      } catch {
        throw Error(
          'This audio could not be read. Try a WAV or another audio file your browser supports.',
        );
      }
      if (buffer.duration > MAX_SECONDS || buffer.numberOfChannels > 2)
        throw Error('Choose a mono or stereo clip up to 30 seconds long.');
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) =>
        buffer.getChannelData(channel).slice(),
      );
      const name =
        file.name
          .replace(/\.[^.]+$/, '')
          .trim()
          .slice(0, 80) || 'Imported sample';
      await addSample(createSample(name, buffer.sampleRate, channels));
    });
  }

  function cancelRecording() {
    ++captureVersion;
    clearTimeout(captureTimer);
    recorder?.cancel();
    recorder = null;
    editorState();
  }

  function record() {
    stopAudition();
    if (recorder) {
      const active = recorder;
      const version = ++captureVersion;
      clearTimeout(captureTimer);
      recorder = null;
      run(async () => {
        status('Saving recording…');
        const { samples, rate } = await active.finish();
        if (version !== captureVersion) return;
        const count = (await listSamples()).length;
        const name = 'Recording ' + (count + 1);
        await addSample(createSample(name, rate, [samples.subarray(0, MAX_SECONDS * rate)]));
      });
      return;
    }
    const version = ++captureVersion;
    run(async () => {
      status('Opening microphone…');
      try {
        const ctx = audioContext();
        await ctx.resume();
        if (version !== captureVersion) return;
        const active = await openCapture(ctx, (message) => {
          if (version !== captureVersion) return;
          cancelRecording();
          status(message, true);
        });
        if (version !== captureVersion) {
          active.cancel();
          return;
        }
        recorder = active;
        status('Recording up to 30 seconds.');
        captureTimer = setTimeout(record, MAX_SECONDS * 1000);
      } catch (error) {
        if (version === captureVersion) throw error;
      }
    });
  }

  function edit(edits) {
    if (!current || drag || working || recorder) return;
    try {
      apply(changeSample(current, edits));
    } catch (error) {
      showSample(current);
      showError(error);
    }
  }

  function finishDrag(commit) {
    if (!drag) return;
    const { next, pointer, edge } = drag;
    drag = null;
    if (el[edge].hasPointerCapture(pointer)) el[edge].releasePointerCapture(pointer);
    if (commit && next !== current) apply(next);
    else updateTrim(current);
  }

  function changeView(next) {
    zoom = next;
    drawWave();
    updateCursor(cursor);
    marker(el['loop-mark'], current.loopPoint);
    updateTrim(current);
  }

  function effectChoice() {
    const config = EFFECTS[el.effect.value];
    el['effect-label'].textContent = config.parameter;
    el['effect-value'].min = config.min;
    el['effect-value'].max = config.max;
    el['effect-value'].value = config.value;
  }

  function copy() {
    clipboard = copySelection(current);
    editorState();
    status('Copied the selection.');
  }

  function performEdit(operation) {
    try {
      apply(operation());
    } catch (error) {
      showError(error);
    }
  }

  for (const edge of EDGES) {
    const handle = el[edge];
    const input = el['trim-' + edge];
    input.onchange = () => {
      if (!current || drag || working || recorder) return;
      const frame = input.valueAsNumber * current.rate;
      if (!Number.isFinite(frame)) updateTrim(current);
      else apply(trimSample(current, edge, frame));
    };
    handle.onpointerdown = (event) => {
      if (!current || drag || working || recorder || event.button !== 0) return;
      stopAudition();
      handle.focus();
      handle.setPointerCapture(event.pointerId);
      drag = { edge, next: current, pointer: event.pointerId, origin: event.clientX };
    };
    handle.onpointermove = (event) => {
      if (event.pointerId !== drag?.pointer) return;
      const { first, last } = viewport();
      const delta = ((event.clientX - drag.origin) * (last - first)) / el.wave.clientWidth;
      drag.next = trimSample(current, edge, current[edge] + delta);
      updateTrim(drag.next);
    };
    handle.onpointerup = (event) => {
      if (event.pointerId === drag?.pointer) finishDrag(true);
    };
    handle.onpointercancel = handle.onlostpointercapture = (event) => {
      if (event.pointerId === drag?.pointer) finishDrag(false);
    };
    handle.onkeydown = (event) => {
      if (event.key === 'Escape' && drag) {
        event.preventDefault();
        event.stopPropagation();
        finishDrag(false);
        return;
      }
      if (!current || drag || working || recorder) return;
      const increment = Math.max(1, Math.round(current.rate * (event.shiftKey ? 0.1 : 0.01)));
      const next = {
        Home: 0,
        End: current.frames,
        ArrowLeft: current[edge] - increment,
        ArrowDown: current[edge] - increment,
        ArrowRight: current[edge] + increment,
        ArrowUp: current[edge] + increment,
      }[event.key];
      if (!Number.isFinite(next)) return;
      event.preventDefault();
      apply(trimSample(current, edge, next));
    };
  }

  el.import.onclick = () => el.file.click();
  el.file.onchange = () => {
    importFile(el.file.files[0]);
    el.file.value = '';
  };
  el.record.onclick = record;
  el.cancel.onclick = () => {
    cancelRecording();
    status();
  };
  el.audition.onclick = playSample;
  el.wave.onclick = (event) => {
    if (!current || working || recorder || event.target !== el.canvas) return;
    const { first, last } = viewport();
    const rect = el.canvas.getBoundingClientRect();
    const fraction = (event.clientX - rect.left) / rect.width;
    updateCursor(Math.round(first + (last - first) * fraction));
  };
  el.cursor.onchange = () => {
    if (!current) return;
    const value = el.cursor.valueAsNumber * current.rate;
    updateCursor(Number.isFinite(value) ? Math.round(value) : cursor);
  };
  el.copy.onclick = copy;
  el.cut.onclick = () =>
    performEdit(() => {
      const next = cutSelection(current);
      copy();
      return next;
    });
  el.trim.onclick = () => performEdit(() => trimSelection(current));
  el.mix.onclick = () => performEdit(() => pasteSelection(current, clipboard, cursor, true));
  el.undo.onclick = () => {
    if (undoSample?.id === current.id) apply(undoSample, false);
  };
  el.paste.onclick = () => performEdit(() => pasteSelection(current, clipboard, cursor));
  el.zoom.onclick = () => changeView({ first: current.start, last: current.end });
  el.unzoom.onclick = () => changeView(null);
  el['loop-point'].onclick = () => edit({ loopPoint: cursor });
  el.effect.onchange = effectChoice;
  el['apply-effect'].onclick = () =>
    run(async () => {
      stopAudition();
      status('Applying ' + EFFECTS[el.effect.value].label.toLowerCase() + '…');
      const sample = current;
      const next = await processEffect(sample, el.effect.value, el['effect-value'].valueAsNumber);
      if (sample !== current) return;
      apply(next);
    });
  el.list.onchange = () => {
    finishDrag(false);
    stopAudition();
    status();
    select(el.list.value);
  };
  el.name.onchange = () => edit({ name: el.name.value.trim() });
  el.pitch.onchange = () => edit({ pitch: el.pitch.valueAsNumber });
  for (const option of FLAGS) el[option].onchange = () => edit({ [option]: el[option].checked });
  for (const field of ENVELOPE)
    el[field].onchange = () =>
      edit({
        adsr: { ...(current.adsr ?? DEFAULT_ADSR), [field]: el[field].valueAsNumber },
      });
  new ResizeObserver(drawWave).observe(el.canvas);
  refresh();

  return {
    refresh,
    snapshot: () => current && { current, cursor, ...viewport() },
    mark(kind, frame) {
      if (!current || working || recorder) return;
      if (kind === 'Cursor') updateCursor(Math.round(frame));
      else if (kind === 'Loop point')
        edit({
          loopPoint: Math.min(current.end - 1, Math.max(current.start, Math.round(frame))),
          loop: true,
        });
      else apply(trimSample(current, kind === 'Start' ? 'start' : 'end', frame));
    },
    control: (id) => el[id],
    stop() {
      const capturing = !!recorder || el.status.textContent === 'Opening microphone…';
      finishDrag(false);
      stopAudition();
      if (capturing) {
        cancelRecording();
        status();
      }
    },
  };
}
