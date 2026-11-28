import { MAX_SONG_BARS as maxBars } from '../studio/project.js';
export function videoClipboard({ s, model, edit, say, menu }) {
  let videoBuffer;
  function videoArea() {
    if (!s.anchor) {
      s.anchor = { lane: s.videoLane, bar: s.bar };
      return say('Select opposite video corner');
    }
    const left = Math.min(s.anchor.bar, s.bar),
      right = Math.max(s.anchor.bar, s.bar),
      lo = Math.min(s.anchor.lane, s.videoLane),
      hi = Math.max(s.anchor.lane, s.videoLane);
    const inside = (v) =>
      v.bar >= left && v.bar <= right && (v.layer ?? 0) >= lo && (v.layer ?? 0) <= hi;
    const copy = (cut) => {
      const cues = model()
        .visuals.filter(inside)
        .map((v) => ({ ...v, bar: v.bar - left, layer: (v.layer ?? 0) - lo }));
      if (!cues.length) return say('No cues in this area.');
      if (cut && !edit('cut video area', (p) => (p.visuals = p.visuals.filter((v) => !inside(v)))))
        return;
      videoBuffer = { song: model().id, cues };
      s.pasteArea = 'Video';
      s.anchor = null;
      say('Choose where to paste the video area');
    };
    menu('Video area', [
      ['Copy video area', () => copy(false)],
      ['Cut video area', () => copy(true)],
      ['Cancel selection', () => (s.anchor = null)],
    ]);
  }
  function pasteVideo() {
    if (
      edit('paste video area', (p) => {
        for (const v of videoBuffer.cues) {
          const layer = v.layer + s.videoLane,
            bar = v.bar + s.bar;
          if (
            layer > 7 ||
            bar >= maxBars ||
            p.visuals.some((v) => v.bar === bar && (v.layer ?? 0) === layer)
          )
            throw Error('Choose empty cells inside the video track.');
          const length = p.chases?.find((c) => c.id === v.chase)?.bars ?? 1;
          p.bars = Math.max(p.bars, bar + length);
          p.visuals.push({ ...v, bar, layer });
        }
      })
    )
      s.pasteArea = null;
  }
  return { videoArea, pasteVideo, hasVideo: () => videoBuffer?.song === model().id };
}
