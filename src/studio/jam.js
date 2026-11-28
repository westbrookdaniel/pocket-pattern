import { jamSets } from './jam-sets.js';
import { assignment, defaultJamMix } from './jam-settings.js';

import { riffSong } from './project.js';
import { playJam } from '../studio-audio/jam-player.js';
import { jamClock } from './jam-clock.js';

export function jam({
  song,
  score,
  context,
  transport,
  loadSample,
  onError,
  commitJam,
  changeMix,
}) {
  let voices = new Map(),
    serial = 0,
    take = null,
    keyboardSet = 0,
    previousSong,
    sets,
    active = false,
    frame,
    gameKeys = new Set();
  let grid, sessionStart;
  function loops() {
    const current = song();
    if (current !== previousSong) {
      if (previousSong?.id !== current.id) keyboardSet = 0;
      sets = jamSets(current);
      previousSong = current;
      keyboardSet = Math.min(keyboardSet, sets.length - 1);
    }
    return sets;
  }
  function beatGrid(ctx) {
    return (grid ??= jamClock(
      () => ctx.currentTime,
      () => song().bpm,
      transport,
    ));
  }
  let clock, recordControl;
  const momentary = new Set(),
    breaks = new Map(),
    melodySteps = [11, 9, 12, 7, 4, 5, 2, 0];
  function beginHit(v, atBeat) {
    if (!take || !v.player || v.silent) return;
    const beat = Math.max(atBeat ?? grid.beatAt(clock.currentTime), v.player.launch, take.beat);
    v.hit = {
      bank: v.bank,
      riff: v.riff,
      start: Math.round((beat - take.beat) * 4),
      offset: Math.floor(v.player.position(beat) * 16),
      note: v.note,
      volume: v.volume,
      octave: v.octave,
    };
    take.hits.push(v.hit);
  }
  function silence(bank, value, beat) {
    for (const v of voices.values())
      if (v.bank === bank && !v.extra && v.player && v.silent !== value) {
        if (value) closeHit(v, beat);
        v.silent = value;
        for (const id of v.lanes) v.player.setMix(id, { mute: value }, beat);
        if (!value) beginHit(v, beat);
      }
  }
  const step = () => Math.max(0, Math.round((grid.beatAt(clock.currentTime) - take.beat) * 4));
  function closeHit(voice, beat) {
    if (take && voice?.hit) {
      voice.hit.end = beat === undefined ? step() : Math.round((beat - take.beat) * 4);
      delete voice.hit;
    }
  }
  const stopVoice = (k) => {
    const voice = voices.get(k);
    closeHit(voice);
    voice?.player?.stop();
    voices.delete(k);
  };
  function releaseVoice(key) {
    const v = voices.get(key);
    if (!v) return;
    v.releasing = true;
    if (!v.player) return;
    v.endBeat = Math.max(v.player.launch + 1, grid.next());
    v.player.finish(v.endBeat);
  }
  function padState(bank, pad) {
    const v = voices.get(bank + ':' + pad);
    if (!v) return 'off';
    if (v.releasing) return 'stopping';
    return !v.player || grid.beatAt(clock.currentTime) < v.player.launch ? 'queued' : 'playing';
  }
  function pause() {
    sessionStart = undefined;
    if (take && take.pausedAt === undefined) take.pausedAt = clock.currentTime;
    serial++;
    for (const k of voices.keys()) stopVoice(k);
    cancelAnimationFrame(frame);
    gameKeys.clear();
    momentary.clear();
    breaks.clear();
    active = false;
  }
  function stop() {
    pause();
    take = null;
    grid = null;
  }
  async function trigger(bank, pad, oneShot = false, keyOverride) {
    const k = keyOverride ?? bank + ':' + (oneShot ? 'break' : '') + pad;
    let intendedVoice;
    try {
      const s = song(),
        riff =
          s.riffs.find(
            (r) =>
              r.id === (s.jamMelody?.[bank] ?? (oneShot ? assignment(s, bank, pad, true) : null)),
          ) ?? loops()[bank]?.[pad];
      if (!riff) return;
      if (voices.has(k)) {
        const v = voices.get(k);
        if (v.releasing) {
          v.releasing = false;
          delete v.endBeat;
          v.player?.resume();
        } else releaseVoice(k);

        return;
      }
      const token = serial,
        voice = {};
      intendedVoice = voice;
      voices.set(k, voice);

      const ctx = await context();
      clock = ctx;
      if (token !== serial || voices.get(k) !== voice) return;
      let audition = riff;
      const melody = !!s.jamMelody?.[bank];
      if (melody) {
        const src = riff.notes.find((n) => n.instrument !== 'Drums') ?? riff.notes[0];
        if (!src) {
          stopVoice(k);

          return;
        }
        const base = 12 * Math.floor(src.pitch / 12);
        voice.note = {
          ...src,
          pitch: Math.min(127, base + melodySteps[pad + (oneShot ? 4 : 0)]),
          channel: 0,
          step: 0,
          length: 16,
        };
        audition = { ...riff, bars: 1, channels: 1, notes: [voice.note] };
      }
      const solo = riffSong(s, audition);
      solo.riffs = [audition];
      const mix = s.jamMix?.[bank] ?? { volume: 1, octave: 0 };
      const music = await score(solo);
      for (const lane of music.lanes) {
        lane.mix.volume *= mix.volume;
        for (const n of lane.events)
          if (n.instrument !== 'Drums')
            n.pitch = Math.max(0, Math.min(127, n.pitch + 12 * mix.octave));
      }
      Object.assign(voice, { volume: mix.volume, octave: mix.octave, pad, bank, oneShot });
      const player = await playJam(ctx, music, {
        grid: beatGrid(ctx),
        cancelled: () => token !== serial || voices.get(k) !== voice,
        loadSample,
        loop: !oneShot,
        onEnd: (beat) => {
          if (voices.get(k) === voice) {
            closeHit(voice, beat);
            voices.delete(k);
          }
        },
      });
      if (token !== serial || voices.get(k) !== voice) {
        player?.stop();
        return;
      }
      if (player) sessionStart ??= grid.timeAt(player.launch);
      voice.player = player;
      voice.bank = bank;
      voice.riff = riff.id;
      voice.extra = oneShot;
      voice.lanes = music.lanes.map((l) => l.id);
      if (keyOverride?.endsWith(':fill') && breaks.get(bank) === pad)
        silence(bank, true, player.launch);
      const fill = voices.get(bank + ':' + breaks.get(bank) + ':fill');
      if (fill?.player && !oneShot)
        silence(bank, true, Math.max(fill.player.launch, player.launch));
      else beginHit(voice);
      if (voice.releasing) releaseVoice(k);
    } catch (e) {
      if (voices.get(k) !== intendedVoice) return;
      stopVoice(k);

      onError(e);
    }
  }
  function setPlayerMix(bank, values) {
    if (!changeMix(bank, values)) return;
    const mix = song().jamMix[bank];
    for (const [key, v] of [...voices]) {
      if (v.bank !== bank || !v.player) continue;
      if (v.octave !== mix.octave) {
        stopVoice(key);
        trigger(bank, v.pad, v.oneShot, key);
      } else {
        closeHit(v);
        v.volume = mix.volume;
        for (const id of v.lanes) v.player.setMix(id, { volume: 0.76 * mix.volume });
        beginHit(v);
      }
    }
  }
  function endBreak(bank) {
    if (!breaks.has(bank)) return;
    const key = bank + ':' + breaks.get(bank) + ':fill';
    const fill = voices.get(key);
    breaks.delete(bank);
    if (fill?.player) releaseVoice(key);
    else stopVoice(key);
    silence(bank, false, fill?.endBeat ?? grid?.next());
  }
  function poll() {
    if (!active) return;
    if (document.querySelector('dialog[open]')) {
      frame = requestAnimationFrame(poll);
      return;
    }
    const down = new Set();
    const consoleMode = document.body.classList.contains('ps-mode');
    const popup = consoleMode && !document.querySelector('.ps-popup')?.hidden;
    for (const g of [Array.from(navigator.getGamepads?.() ?? []).find(Boolean)])
      if (g) {
        const i = keyboardSet;
        const menuOpen = popup;
        const shoulder = g.buttons.slice(4, 8).some((b) => b.pressed);
        for (const [index, property, delta] of [
          [12, 'volume', 0.1],
          [13, 'volume', -0.1],
          [14, 'octave', -1],
          [15, 'octave', 1],
        ]) {
          if (
            i >= 4 ||
            menuOpen ||
            !g.buttons[index]?.pressed ||
            (property === 'octave' && !shoulder)
          )
            continue;
          const k = i + ':adjust' + index;
          down.add(k);
          if (!gameKeys.has(k)) {
            const m = song().jamMix?.[i] ?? defaultJamMix()[i];
            const next = Math.min(
              property === 'volume' ? 1 : 3,
              Math.max(property === 'volume' ? 0 : -3, m[property] + delta),
            );
            setPlayerMix(i, { [property]: next });
          }
        }
        const direction =
          !menuOpen && !shoulder && consoleMode
            ? g.buttons[14]?.pressed
              ? 0
              : g.buttons[15]?.pressed
                ? 1
                : null
            : null;
        if (breaks.get(i) !== direction && (breaks.has(i) || direction !== null)) {
          endBreak(i);
          if (direction !== null) {
            breaks.set(i, direction);
            trigger(i, direction, true, i + ':' + direction + ':fill');
          }
        }
        for (let p = 0; p < 8; p++)
          if (g.buttons[p]?.pressed) {
            const k = i + ':' + p;
            down.add(k);
            if (!gameKeys.has(k) && !menuOpen) {
              const id = i + ':' + (p >= 4 ? 'break' : '') + (p % 4);
              const had = voices.has(id) && !voices.get(id).releasing;
              trigger(i, p % 4, p >= 4);
              if (consoleMode && !had && (p >= 4 || !g.buttons[9]?.pressed)) momentary.add(k);
            }
          }
      }
    for (const bank of breaks.keys())
      if (bank !== keyboardSet || !Array.from(navigator.getGamepads?.() ?? []).some(Boolean)) {
        endBreak(bank);
      }
    for (const key of momentary)
      if (!down.has(key)) {
        const [i, p] = key.split(':').map(Number);
        releaseVoice(i + ':' + (p >= 4 ? 'break' : '') + (p % 4));
        momentary.delete(key);
      }
    gameKeys = down;
    frame = requestAnimationFrame(poll);
  }
  function render() {
    cancelAnimationFrame(frame);
    if (take?.pausedAt !== undefined) {
      take.beat += grid.beatAt(clock.currentTime) - grid.beatAt(take.pausedAt);
      take.start += clock.currentTime - take.pausedAt;
      delete take.pausedAt;
    }
    active = true;
    recordControl = async (asNew) => {
      try {
        if (!take) {
          clock = await context();
          const beat = beatGrid(clock).next();
          take = { start: grid.timeAt(beat), beat, hits: [] };
          for (const v of voices.values()) beginHit(v);

          return;
        }
        for (const v of voices.values()) closeHit(v, v.endBeat);
        const hits = take.hits;
        if (hits.length && !commitJam(hits, asNew === true)) {
          for (const v of voices.values()) beginHit(v);
          return;
        }
        stop();

        if (hits.length) return 'saved';
        render();
      } catch (e) {
        onError(e);
      }
    };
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
    if (
      document.querySelector('.ps-popup:not([hidden]), dialog[open]') ||
      e.isComposing ||
      e.target.isContentEditable
    )
      return;
    const k = e.key.toLowerCase();
    if (k === '[' || k === ']') {
      e.preventDefault();
      const count = loops().length;
      keyboardSet = (keyboardSet + count + (k === ']' ? 1 : -1)) % count;
      return;
    }
    const pad = 'qwer'.indexOf(k);
    if (k.length === 1 && pad >= 0) {
      e.preventDefault();
      trigger(keyboardSet, pad);
    }
  });
  return {
    render,
    sets: loops,
    activePads: () => voices.keys(),
    releaseLoops() {
      for (const key of voices.keys()) releaseVoice(key);
    },
    keyboardSet: () => keyboardSet,
    selectSet(bank) {
      if (loops()[bank]) keyboardSet = bank;
    },
    nextBeatTime(ctx) {
      const timing = beatGrid(ctx);
      return timing.timeAt(timing.next());
    },
    phase: () => (grid && clock ? ((grid.beatAt(clock.currentTime) % 1) + 1) % 1 : 0),
    beat: () => (grid && clock ? Math.max(0, Math.floor(grid.beatAt(clock.currentTime))) % 4 : -1),

    stop,
    trigger,
    record: (asNew = false) => recordControl?.(asNew),
    pause,
    setPlayerMix,
    discard: () => {
      stop();
      render();
    },
    break: (bank, pad) => trigger(bank, pad, true),
    padState,
    down: (bank, pad) => voices.has(bank + ':' + pad) && !voices.get(bank + ':' + pad).releasing,
    elapsed: () => {
      const start = take?.start ?? sessionStart;
      const sec =
        start === undefined
          ? 0
          : Math.max(0, Math.floor((take?.pausedAt ?? clock.currentTime) - start));
      return [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60]
        .map((v) => String(v).padStart(2, '0'))
        .join(':');
    },
    sounding: () => voices.size > 0 || !!take,
    isRecording: () => !!take,
  };
}
