import { button, node } from './arranger.js';
import { makeLane } from './project.js';
import { playSong } from '../studio-audio/index.js';
const keyBanks = ['1234', 'qwer', 'asdf', 'zxcv'];
export function jam(host, { song, score, context, loadSample, onError, commitJam, assign }) {
  let voices = new Map(),
    serial = 0,
    take = null,
    selected = [],
    active = false,
    frame,
    gameKeys = new Set();
  let clock;
  const step = () => Math.max(0, Math.round(((clock.currentTime - take.start) * song().bpm) / 15));
  function closeHit(voice) {
    if (take && voice?.hit) {
      voice.hit.end = Math.max(voice.hit.start + 1, step());
      delete voice.hit;
    }
  }
  const stopVoice = (k) => {
    const voice = voices.get(k);
    closeHit(voice);
    voice?.player?.stop();
    voices.delete(k);
  };
  function stop() {
    serial++;
    for (const k of voices.keys()) stopVoice(k);
    cancelAnimationFrame(frame);
    gameKeys.clear();
    active = false;
    take = null;
  }
  async function trigger(bank, pad) {
    try {
      const s = song(),
        riff = s.riffs.find((r) => r.id === selected[bank]?.[pad]);
      if (!riff) return;
      const k = bank + ':' + pad;
      if (voices.has(k)) {
        stopVoice(k);
        updateLights();
        return;
      }
      const token = serial,
        voice = {};
      voices.set(k, voice);
      updateLights();
      const ctx = await context();
      clock = ctx;
      if (token !== serial || voices.get(k) !== voice) return;
      const lane = makeLane(riff.name);
      lane.clips = [{ id: 'jam', bar: 0, riff: riff.id, gain: 1, transpose: 0 }];
      const music = await score({ ...s, bars: riff.bars, master: [], lanes: [lane] });
      const player = await playSong(ctx, music, { loadSample, loop: true });
      if (token !== serial || voices.get(k) !== voice) {
        player.stop();
        return;
      }
      voice.player = player;
      voice.bank = bank;
      voice.riff = riff.id;
      if (take) {
        voice.hit = { bank, riff: riff.id, start: step() };
        take.hits.push(voice.hit);
      }
    } catch (e) {
      stopVoice(bank + ':' + pad);
      updateLights();
      onError(e);
    }
  }
  function updateLights() {
    host
      .querySelectorAll('.jam-pad')
      .forEach((b) => (b.ariaPressed = String(voices.has(b.dataset.key))));
  }
  function poll() {
    if (!active) return;
    const down = new Set();
    for (const [i, g] of Array.from(navigator.getGamepads?.() ?? []).entries())
      if (g && i < 4) {
        for (let p = 0; p < 4; p++)
          if (g.buttons[p]?.pressed) {
            const k = i + ':' + p;
            down.add(k);
            if (!gameKeys.has(k)) trigger(i, p);
          }
      }
    gameKeys = down;
    frame = requestAnimationFrame(poll);
  }
  function render() {
    stop();
    active = true;
    const s = song(),
      banks = node('div', 'jam-banks'),
      top = node('div', 'panel-title'),
      record = button('Record jam', async () => {
        try {
          if (!take) {
            clock = await context();
            take = { start: clock.currentTime, hits: [] };
            for (const v of voices.values())
              if (v.player) {
                v.hit = { bank: v.bank, riff: v.riff, start: 0 };
                take.hits.push(v.hit);
              }
            record.textContent = 'Keep performance';
            return;
          }
          const hits = take.hits;
          stop();
          record.textContent = 'Record jam';
          if (hits.length) commitJam(hits);
          else render();
        } catch (e) {
          onError(e);
        }
      });
    top.append(node('h2', '', 'Music jam'), record);
    for (let bank = 0; bank < 4; bank++) {
      const part = node('section', 'jam-player');
      part.style.setProperty('--player', ['#d76866', '#629edc', '#be80db', '#d4ae5b'][bank]);
      part.append(node('h3', '', 'Player ' + (bank + 1)));
      const pads = node('div', 'jam-grid'),
        assignments = node('details', 'jam-assign');
      assignments.append(node('summary', '', 'Pad assignments'));
      selected[bank] ??= [];
      for (let pad = 0; pad < 4; pad++) {
        const row = node('div', 'jam-row'),
          choice = node('select'),
          key = keyBanks[bank][pad];
        s.riffs.forEach((r) => choice.add(new Option(r.name, r.id)));
        selected[bank][pad] = s.jam?.[bank]?.[pad];
        if (!s.riffs.some((r) => r.id === selected[bank][pad]))
          selected[bank][pad] = s.riffs[(bank * 4 + pad) % s.riffs.length]?.id;
        choice.value = selected[bank][pad] ?? '';
        choice.ariaLabel = 'Player ' + (bank + 1) + ' pad ' + key;
        choice.onchange = () => {
          stopVoice(bank + ':' + pad);
          selected[bank][pad] = choice.value;
          assign(bank, pad, choice.value);
          btn.querySelector('span').textContent = s.riffs.find((r) => r.id === choice.value)?.name;
          updateLights();
        };
        const btn = button(key.toUpperCase(), () => trigger(bank, pad), 'jam-pad');
        btn.dataset.key = bank + ':' + pad;
        btn.ariaLabel = 'Trigger ' + key;
        btn.append(node('span', '', s.riffs.find((r) => r.id === choice.value)?.name ?? 'Empty'));
        pads.append(btn);
        row.append(node('b', '', key.toUpperCase()), choice);
        assignments.append(row);
      }
      part.append(pads, assignments);
      banks.append(part);
    }
    host.replaceChildren(
      top,
      banks,
      node(
        'p',
        'hint',
        'Press a pad or its key to toggle a looping riff. Each connected controller uses its four face buttons.',
      ),
    );
    updateLights();
    poll();
  }
  document.addEventListener('keydown', (e) => {
    if (
      !active ||
      e.repeat ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.target.closest('input,select,textarea')
    )
      return;
    for (const [i, keys] of keyBanks.entries()) {
      const p = keys.indexOf(e.key.toLowerCase());
      if (p >= 0) {
        e.preventDefault();
        trigger(i, p);
        return;
      }
    }
  });
  return { render, stop };
}
