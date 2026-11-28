import processor from './recorder.worklet.js' with { type: 'text' };

const installed = new WeakMap();
function installProcessor(ctx) {
  if (!installed.has(ctx)) {
    const url = URL.createObjectURL(new Blob([processor], { type: 'text/javascript' }));
    const load = ctx.audioWorklet
      .addModule(url)
      .catch((error) => {
        installed.delete(ctx);
        throw error;
      })
      .finally(() => URL.revokeObjectURL(url));
    installed.set(ctx, load);
  }
  return installed.get(ctx);
}

export async function requestMic() {
  if (!navigator.mediaDevices?.getUserMedia)
    throw Error('Open the app on localhost or HTTPS to use the mic.');
  return navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
}

export async function openCapture(ctx, onFailure) {
  const stream = await requestMic();
  let input,
    node,
    onState,
    muteTimer,
    released = false;
  const release = () => {
    if (released) return;
    released = true;
    clearTimeout(muteTimer);
    if (onState) ctx.removeEventListener('statechange', onState);
    for (const track of stream.getTracks()) {
      track.onmute = track.onunmute = null;
      track.onended = null;
      track.stop();
    }
    if (node) {
      node.onprocessorerror = null;
      node.port.onmessage = null;
    }
    input?.disconnect();
    node?.disconnect();
  };
  try {
    if (!ctx.audioWorklet)
      throw Error('This browser needs localhost or HTTPS for microphone capture.');
    await installProcessor(ctx);
    input = ctx.createMediaStreamSource(stream);
    node = new AudioWorkletNode(ctx, 'pocket-take');
    // Processor leaves output at zero. Connecting it keeps the audio graph active.
    const chunks = [];
    const levels = new Float32Array(96);
    let complete;
    const done = new Promise((resolve) => (complete = resolve));
    node.port.onmessage = ({ data }) => {
      if (data.done) {
        complete();
        return;
      }
      chunks.push(data);
      let peak = 0;
      for (const s of data.block) peak = Math.max(peak, Math.abs(s));
      levels.copyWithin(0, 1);
      levels[levels.length - 1] = Math.min(1, peak * 3);
    };
    input.connect(node);
    node.connect(ctx.destination);
    const interrupted = (message) => {
      if (released) return;
      complete();
      release();
      onFailure(message);
    };
    const mic = stream.getAudioTracks()[0];
    node.onprocessorerror = () => interrupted('The microphone stopped. Try another take.');
    mic.onended = () => interrupted('Microphone disconnected. Try another take.');
    mic.onmute = () => {
      clearTimeout(muteTimer);
      muteTimer = setTimeout(() => {
        if (mic.muted) interrupted('Microphone interrupted. Resume audio and record again.');
      }, 1000);
    };
    mic.onunmute = () => clearTimeout(muteTimer);
    onState = () => {
      if (ctx.state === 'interrupted' || ctx.state === 'suspended' || ctx.state === 'closed')
        interrupted('Audio was interrupted. Resume audio and record again.');
    };
    ctx.addEventListener('statechange', onState);
    return {
      settings: mic.getSettings?.() ?? {},
      preview: () => levels,
      get revision() {
        return chunks.length;
      },
      async finish() {
        let timer;
        try {
          node.port.postMessage('finish');
          await Promise.race([
            done,
            new Promise((_, reject) => {
              timer = setTimeout(
                () => reject(Error('The microphone did not finish the take.')),
                1200,
              );
            }),
          ]);
          if (!chunks.length)
            throw Error('No microphone audio arrived. Check the input and try again.');
          const first = chunks[0].frame,
            last = chunks.at(-1);
          const samples = new Float32Array(last.frame + last.block.length - first);
          for (const { frame, block } of chunks) samples.set(block, frame - first);
          return { samples, rate: ctx.sampleRate, startTime: first / ctx.sampleRate };
        } finally {
          clearTimeout(timer);
          release();
        }
      },
      cancel: release,
    };
  } catch (e) {
    release();
    throw e;
  }
}
