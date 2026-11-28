// Capture against the same AudioContext clock as the looping riff preview.
export function riffRecorder({ api, riff, note, edit, say }) {
  let session,
    held,
    request = 0;
  function release() {
    if (!held || !session) return;
    const steps = Math.round(((session.clock.currentTime - held.time) * session.bpm) / 15);
    held.note.length = Math.max(1, Math.min(session.steps - held.note.step, steps));
    held = null;
  }
  function press() {
    if (!session || held) return;
    const step = Math.round(session.player.position() * 16) % session.steps;
    const n = { ...note(), step };
    held = { note: n, time: session.clock.currentTime };
    session.notes.push(n);
    api.monitorNote(n);
  }
  function cancel() {
    request++;
    session?.player.stop();
    session = null;
    held = null;
  }
  function finish() {
    if (!session) {
      cancel();
      return;
    }
    release();
    const { notes, id } = session;
    if (
      notes.length &&
      !edit('record live notes', (p) => p.riffs.find((r) => r.id === id).notes.push(...notes))
    )
      return;
    cancel();
    say('Kept ' + notes.length + ' notes');
  }
  async function start() {
    if (session) return finish();
    const r = riff(),
      token = ++request;
    const playback = await api.loopRiff(r.id);
    if (token !== request) {
      playback.player.stop();
      return;
    }
    session = { ...playback, id: r.id, steps: r.bars * 16, notes: [] };
    say('Recording · Cross to play · Start to keep');
  }
  return {
    start,
    press,
    release,
    finish,
    cancel,
    active: () => !!session,
    position: () => session?.player.position(),
  };
}
