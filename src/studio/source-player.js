import { createSample, MAX_SECONDS, SAMPLE_RATES } from '../samples/model.js';
import { writeSamples } from '../samples/store.js';
import { node, button } from './arranger.js';

// File playback uses a blob URL; decode only when copying a selection into the sampler.
export function sourcePlayer(host, changed, { ownerId = () => undefined } = {}) {
  const box = node('details', 'source-player'),
    summary = node('summary', '', 'Source player'),
    fields = node('div', 'field-row');
  const file = node('input'),
    player = node('audio'),
    start = node('input'),
    duration = node('input'),
    rate = node('select'),
    status = node('p', 'hint');
  let recording = null;
  let saving = false;
  let source = null,
    url = null,
    version = 0;
  file.type = 'file';
  file.accept = 'audio/*';
  file.ariaLabel = 'Source audio file';
  player.controls = true;
  player.preload = 'metadata';
  player.ariaLabel = 'Source playback';
  status.setAttribute('role', 'status');
  start.type = duration.type = 'number';
  start.min = 0;
  start.step = 0.01;
  start.value = 0;
  duration.min = 0.01;
  duration.max = MAX_SECONDS;
  duration.step = 0.01;
  duration.value = 4;
  for (const hz of SAMPLE_RATES) rate.add(new Option(hz / 1000 + ' kHz', hz));
  function field(name, input) {
    input.ariaLabel = name;
    const el = node('label', '', name);
    el.append(input);
    return el;
  }
  const mark = button('Mark start', () => (start.value = player.currentTime.toFixed(2)));
  const recordButton = button('Start sampling', markRecording);
  const stopButton = button('Stop source', stop);
  const capture = button('Copy to samples', () =>
    copySelection(start.valueAsNumber, duration.valueAsNumber, Number(rate.value), ownerId()),
  );
  function updateControls() {
    capture.disabled = !source || saving || !!recording;
    mark.disabled = !source || !!recording;
    recordButton.disabled = !source || saving;
    recordButton.textContent = recording ? 'Finish sampling' : 'Start sampling';
    stopButton.disabled = !source;
  }
  async function copySelection(offset, seconds, hz, owner) {
    const id = version,
      f = source;
    if (!f || saving) return;
    if (
      !Number.isFinite(offset) ||
      !Number.isFinite(seconds) ||
      offset < 0 ||
      seconds <= 0 ||
      seconds > MAX_SECONDS
    ) {
      status.textContent = 'Select up to 30 seconds of audio.';
      return;
    }
    saving = true;
    status.textContent = 'Saving source selection…';
    updateControls();
    try {
      const offline = new OfflineAudioContext(2, 1, hz),
        buffer = await offline.decodeAudioData(await f.arrayBuffer());
      const a = Math.round(offset * hz),
        b = Math.min(buffer.length, a + Math.round(seconds * hz));
      if (b <= a) throw Error('Set the start inside the recording.');
      if (id !== version) return;
      const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) =>
        buffer.getChannelData(i).slice(a, b),
      );
      const asset = createSample(
        (f.name.replace(/\.[^.]+$/, '').slice(0, 56) || 'Source') + ' · ' + offset.toFixed(2) + 's',
        hz,
        channels,
      );
      await writeSamples([asset]);
      await changed(asset.id, owner);
      if (id === version) status.textContent = 'Selection copied to the sample bank.';
    } catch (e) {
      if (id === version) status.textContent = e.message;
    } finally {
      saving = false;
      updateControls();
    }
  }
  file.onchange = () => {
    version++;
    player.pause();
    recording = null;
    if (url) URL.revokeObjectURL(url);
    url = null;
    source = file.files[0];
    player.removeAttribute('src');
    if (source?.size > 128 * 1024 * 1024) {
      source = null;
      status.textContent = 'Choose a source file under 128 MB.';
    } else if (source) {
      url = URL.createObjectURL(source);
      player.src = url;
      start.value = 0;
      status.textContent = '';
    }
    updateControls();
  };
  updateControls();
  fields.append(
    field('Start (s)', start),
    mark,
    field('Length (s)', duration),
    field('Rate', rate),
    capture,
    recordButton,
    stopButton,
  );
  box.append(summary, file, player, fields, status);
  host.append(box);
  async function finishRecording() {
    const take = recording;
    if (!take) return;
    const elapsed = Math.min(MAX_SECONDS, player.currentTime - take.start);
    recording = null;
    updateControls();
    if (elapsed < 0.01) {
      status.textContent = 'Play at least 0.01 seconds before stopping the sample.';
      return;
    }
    start.value = take.start.toFixed(3);
    duration.value = elapsed.toFixed(3);
    await copySelection(take.start, elapsed, take.rate, take.owner);
  }
  player.addEventListener('ended', finishRecording);
  async function markRecording() {
    if (!source) return file.click();
    if (saving) return;
    if (recording) return finishRecording();
    if (player.ended) player.currentTime = 0;
    const take = { start: player.currentTime, rate: Number(rate.value), owner: ownerId() };
    recording = take;
    status.textContent = 'Sampling source…';
    updateControls();
    try {
      if (player.paused) await player.play();
    } catch (e) {
      if (recording !== take) return;
      recording = null;
      updateControls();
      status.textContent = e.message;
    }
  }
  function stop() {
    player.pause();
    return finishRecording();
  }
  return {
    markRecording,
    recording: () => !!recording,
    stop,
    cancel: () => {
      version++;
      player.pause();
      if (recording || saving) status.textContent = '';
      recording = null;
      updateControls();
    },
    player,
    file,
    duration,
    rate,
    mark,
    capture,
    status,
    toggle: () => {
      if (!source) return file.click();
      if (player.paused) return player.play();
      player.pause();
    },
    seek: (offset) => {
      if (!recording && Number.isFinite(player.duration))
        player.currentTime = Math.max(0, Math.min(player.duration, player.currentTime + offset));
    },
  };
}
