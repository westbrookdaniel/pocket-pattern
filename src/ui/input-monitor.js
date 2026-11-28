import { requestMic } from '../audio/capture.js';
export function inputMonitor(button, meter, ready, report) {
  let generation = 0,
    stream,
    source,
    analyser,
    frame;
  function stop() {
    generation++;
    cancelAnimationFrame(frame);
    source?.disconnect();
    analyser?.disconnect();
    stream?.getTracks().forEach((t) => t.stop());
    source = analyser = stream = null;
    button.textContent = 'Check mic';
    button.ariaPressed = 'false';
    meter.value = 0;
    meter.hidden = true;
  }
  button.onclick = async () => {
    if (button.ariaPressed === 'true') return stop();
    const id = ++generation;
    button.ariaPressed = 'true';
    button.textContent = 'Cancel mic check';
    try {
      const ctx = await ready();
      if (id !== generation) return;
      const input = await requestMic();
      if (id !== generation || !button.getClientRects().length) {
        input.getTracks().forEach((t) => t.stop());
        if (id === generation) stop();
        return;
      }
      stream = input;
      stream.getAudioTracks()[0].addEventListener('ended', stop, { once: true });
      source = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      button.textContent = 'Stop mic check';
      meter.hidden = false;
      function draw() {
        if (document.hidden || !button.getClientRects().length) return stop();
        analyser.getFloatTimeDomainData(samples);
        let peak = 0;
        for (const v of samples) peak = Math.max(peak, Math.abs(v));
        meter.value = Math.min(1, peak * 2);
        frame = requestAnimationFrame(draw);
      }
      draw();
    } catch (e) {
      if (id === generation) {
        stop();
        report(e.name === 'NotAllowedError' ? 'Microphone access was denied.' : e.message, true);
      }
    }
  };
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });
  stop();
  return stop;
}
