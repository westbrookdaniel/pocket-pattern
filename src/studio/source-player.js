import { createSample } from '../samples/model.js';
import { writeSamples } from '../samples/store.js';
import { node, button } from './arranger.js';

// File playback uses a blob URL; decode only when copying a selection into the sampler.
export function sourcePlayer(host, changed) {
  const box = node('details', 'source-player'),
    summary = node('summary', '', 'Source player'),
    fields = node('div', 'field-row');
  const file = node('input'),
    player = node('audio'),
    start = node('input'),
    duration = node('input'),
    rate = node('select'),
    status = node('p', 'hint');
  let captureStart = null;
  let source = null,
    url = null,
    version = 0;
  file.type = 'file';
  file.accept = 'audio/*';
  file.ariaLabel = 'Source audio file';
  player.controls = true;
  player.preload = 'metadata';
  player.ariaLabel = 'Source playback';
  start.type = duration.type = 'number';
  start.min = 0;
  start.step = 0.01;
  start.value = 0;
  duration.min = 0.01;
  duration.max = 30;
  duration.step = 0.01;
  duration.value = 4;
  for (const hz of [44100, 22050, 11025]) rate.add(new Option(hz / 1000 + ' kHz', hz));
  function field(name, input) {
    input.ariaLabel = name;
    const el = node('label', '', name);
    el.append(input);
    return el;
  }
  const mark = button('Mark start', () => (start.value = player.currentTime.toFixed(2)));
  const capture = button('Copy to samples', async () => {
    const id = version,
      f = source,
      offset = start.valueAsNumber,
      seconds = duration.valueAsNumber,
      hz = Number(rate.value);
    if (!f) return;
    if (
      !Number.isFinite(offset) ||
      !Number.isFinite(seconds) ||
      offset < 0 ||
      seconds <= 0 ||
      seconds > 30
    ) {
      status.textContent = 'Select up to 30 seconds of audio.';
      return;
    }
    capture.disabled = true;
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
      await changed(asset.id);
      status.textContent = 'Selection copied to the sample bank.';
    } catch (e) {
      status.textContent = e.message;
    } finally {
      capture.disabled = !source;
    }
  });
  file.onchange = () => {
    version++;
    player.pause();
    captureStart = null;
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
    capture.disabled = mark.disabled = !source;
  };
  capture.disabled = mark.disabled = true;
  fields.append(
    field('Start (s)', start),
    mark,
    field('Length (s)', duration),
    field('Rate', rate),
    capture,
  );
  box.append(summary, file, player, fields, status);
  host.append(box);
  async function markRecording() {
    if (!source) return file.click();
    if (captureStart === null) {
      if (player.paused) await player.play();
      captureStart = player.currentTime;
      return;
    }
    const elapsed = Math.min(30, player.currentTime - captureStart);
    if (elapsed < 0.01) {
      captureStart = null;
      return;
    }
    start.value = captureStart.toFixed(3);
    duration.value = elapsed.toFixed(3);
    captureStart = null;
    await capture.onclick();
  }
  return {
    markRecording,
    recording: () => captureStart !== null,
    stop: () => {
      player.pause();
      captureStart = null;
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
      if (Number.isFinite(player.duration))
        player.currentTime = Math.max(0, Math.min(player.duration, player.currentTime + offset));
    },
  };
}
