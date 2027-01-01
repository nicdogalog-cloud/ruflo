// Cuts one ball (a few seconds) out of a recording so it can be saved or sent
// on its own. It plays that bit once, out of sight, and records it again on the
// phone. Takes about as long as the ball (4 s). The whole recording is never changed.

const TYPES = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

export function canCut() {
  return !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && TYPES.some((t) => MediaRecorder.isTypeSupported(t)));
}

const once = (el, ev) => new Promise((res, rej) => {
  const ok = () => { el.removeEventListener('error', bad); res(); };
  const bad = () => { el.removeEventListener(ev, ok); rej(new Error('video')); };
  el.addEventListener(ev, ok, { once: true }); el.addEventListener('error', bad, { once: true });
});

export async function cutClip(src, start, end) {
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  // iPhones only decode a video that is on the page, so park it out of sight.
  v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.append(v);
  let alive = true, rec = null;
  try {
    v.src = src;
    await once(v, 'loadeddata');
    const c = document.createElement('canvas');
    const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    c.width = Math.round((v.videoWidth * k) / 2) * 2; c.height = Math.round((v.videoHeight * k) / 2) * 2;
    const g = c.getContext('2d');
    const seeked = once(v, 'seeked'); v.currentTime = start; await seeked;
    let frames = 0;
    const draw = () => { g.drawImage(v, 0, 0, c.width, c.height); frames++; };
    draw();
    rec = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 8_000_000 });
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise((res) => (rec.onstop = res));
    rec.start(250);
    let raf = 0;
    const done = new Promise((res) => {
      const tick = () => {
        if (!alive) return res();
        draw();
        if (v.currentTime >= end - 0.01 || v.ended) return res();
        raf = v.requestVideoFrameCallback ? v.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
      };
      tick();
    });
    await v.play();
    // Safety net: never wait much longer than the ball itself.
    await Promise.race([done, new Promise((r) => setTimeout(r, (end - start) * 1000 + 3000))]);
    v.pause(); if (!v.requestVideoFrameCallback) cancelAnimationFrame(raf);
    rec.stop(); await stopped;
    const blob = new Blob(chunks, { type: (rec.mimeType || type).split(';')[0] });
    if (blob.size < 1000) throw new Error('empty');
    // A stalled replay (iOS never played the hidden video) gives a frozen clip: refuse it.
    const reached = v.ended || v.currentTime >= end - 0.3;
    if (!reached || frames < (end - start) * 10) throw new Error('stalled');
    return blob;
  } finally {
    alive = false;
    try { if (rec && rec.state !== 'inactive') rec.stop(); } catch {}
    v.pause(); v.removeAttribute('src'); v.load(); v.remove();
  }
}
