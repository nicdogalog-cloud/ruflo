// Coach tips (test feature). Looks at one ball and checks the one thing the
// camera spot behind the bowler can see well:
//   bowling: does your body tip sideways as you let go ("falling away")?
//   batting: does your head drift off line as the ball arrives?
// It runs on the phone. The body checker (Google MediaPipe, about 10 MB) is
// downloaded once; the video itself never leaves the phone.

const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';

const NOSE = 0, SH_L = 11, SH_R = 12, WR_L = 15, WR_R = 16, HIP_L = 23, HIP_R = 24, AN_L = 27, AN_R = 28;
const STEP = 0.1;              // look every tenth of a second
const MIN_SEEN = 0.6;          // must see you in 60% of the frames, or we say nothing

let ready = null;
function loadChecker() {
  ready ||= (async () => {
    const { PoseLandmarker, FilesetResolver } = await import(/* @vite-ignore */ `${LIB}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${LIB}/wasm`);
    return PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
      runningMode: 'IMAGE', numPoses: 2, minPoseDetectionConfidence: 0.3, minPosePresenceConfidence: 0.3,
    });
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

const seen = (p, ...ids) => ids.every((i) => (p[i].visibility ?? 1) > 0.5);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function openVideo(src) {
  return new Promise((res, rej) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = src;
    v.onloadeddata = () => res(v);
    v.onerror = () => rej(new Error('video'));
  });
}
const seek = (v, t) => new Promise((res) => {
  const done = () => { v.removeEventListener('seeked', done); res(); };
  v.addEventListener('seeked', done); v.currentTime = t;
});

// Batting is filmed zoomed in from 20 m away, so the batter is small: look
// at a square in the middle of the picture, made bigger, like the guide frame.
function frameBox(v, mode) {
  const W = v.videoWidth, H = v.videoHeight;
  if (mode === 'bowl') return { sx: 0, sy: 0, sw: W, sh: H, k: Math.min(1, 640 / Math.max(W, H)) };
  const s = Math.round(Math.min(W, H) * 0.6);
  return { sx: (W - s) / 2, sy: (H - s) / 2, sw: s, sh: s, k: 512 / s };
}

function pickPose(list, mode) {
  if (!list.length) return null;
  const box = (p) => { const xs = p.map((q) => q.x), ys = p.map((q) => q.y); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), cx: (Math.max(...xs) + Math.min(...xs)) / 2 }; };
  // Bowling: the bowler is the nearest, biggest person. Batting: the one in the middle.
  return list.map((p) => ({ p, b: box(p) }))
    .sort((a, b) => (mode === 'bowl' ? b.b.h - a.b.h : Math.abs(a.b.cx - 0.5) - Math.abs(b.b.cx - 0.5)))[0].p;
}

// Look at one ball. t = where the ball starts in the clip (seconds).
export async function checkBall(src, t, mode, onStep = () => {}) {
  onStep('Getting the coach ready…');
  const pl = await loadChecker();
  const v = await openVideo(src);
  const box = frameBox(v, mode);
  const c = document.createElement('canvas');
  c.width = Math.round(box.sw * box.k); c.height = Math.round(box.sh * box.k);
  const g = c.getContext('2d', { willReadFrequently: true });
  // Bowling: from the last strides to just after letting go. Batting: while the ball arrives and is played.
  const from = mode === 'bowl' ? t + 0.3 : t + 1.1, to = Math.min((v.duration || t + 3) - 0.05, from + 2);
  const frames = [];
  for (let s = from; s <= to; s += STEP) {
    onStep(`Watching ball… ${Math.round(((s - from) / (to - from)) * 100)}%`);
    await seek(v, s);
    g.drawImage(v, box.sx, box.sy, box.sw, box.sh, 0, 0, c.width, c.height);
    const p = pickPose(pl.detect(c).landmarks, mode);
    frames.push({ s, p, img: p ? c.toDataURL('image/jpeg', 0.7) : null });
  }
  v.removeAttribute('src'); v.load();
  return mode === 'bowl' ? judgeBowl(frames, c.width / c.height) : judgeBat(frames);
}

const unsure = (why) => ({ ok: false, title: "Couldn't see clearly enough", text: why });

function judgeBowl(frames, aspect) {
  const good = frames.filter((f) => f.p && seen(f.p, SH_L, SH_R, HIP_L, HIP_R));
  if (good.length < frames.length * MIN_SEEN) return unsure('Make sure all of you is in the picture as you run in, with good light. Then try again.');
  // Release = the frame where a hand is highest above the shoulders.
  let rel = good[0], best = -1;
  for (const f of good) { const sh = mid(f.p[SH_L], f.p[SH_R]).y, hi = sh - Math.min(f.p[WR_L].y, f.p[WR_R].y); if (hi > best) best = hi, rel = f; }
  // Only trust it if a hand is really up high (arm above the head), or we never saw you let go.
  const torso = mid(rel.p[HIP_L], rel.p[HIP_R]).y - mid(rel.p[SH_L], rel.p[SH_R]).y;
  if (best < torso * 0.35) return unsure("Couldn't see the moment you let go of the ball. Make sure all of you is in the picture as you bowl.");
  const i = good.indexOf(rel), near = good.slice(Math.max(0, i - 1), i + 2);
  // Lean of the line from hips to shoulders, measured in real picture shape (x is stretched by the aspect).
  const leans = near.map((f) => { const s = mid(f.p[SH_L], f.p[SH_R]), h = mid(f.p[HIP_L], f.p[HIP_R]); return Math.abs(Math.atan2((s.x - h.x) * aspect, h.y - s.y)) * 180 / Math.PI; }).sort((a, b) => a - b);
  const lean = leans[Math.floor(leans.length / 2)];
  const deg = Math.round(lean);
  const base = { ok: true, img: rel.img, draw: { kind: 'lean', p: rel.p } };
  const leanC = deg >= 22 ? { good: false, title: 'Falling away as you let go', number: `Body lean at release: about ${deg}°`,
    text: 'Your body tips over to the side as the ball comes out. That can make it hard to control line, and it puts strain on your back. Try to stay tall, with your chest up and your head over your front leg.',
    drill: 'Drill: bowl 6 balls off a short run, only thinking "tall". Film them and compare.' }
    : deg <= 14 ? { good: true, title: 'Staying tall at the crease', number: `Body lean at release: about ${deg}°`, text: 'Your body stays nice and upright as you let go. Keep doing that.' }
    : { good: true, mid: true, title: 'A little lean, nothing big', number: `Body lean at release: about ${deg}°`, text: 'Your body leans a bit as you let go. That is normal. Keep an eye on it if it grows.' };
  // Arm at release: from behind you see how upright the bowling arm is (shoulder to hand).
  const arms = near.map((f) => {
    const L = f.p[WR_L].y < f.p[WR_R].y, sh = f.p[L ? SH_L : SH_R], wr = f.p[L ? WR_L : WR_R];
    if (!seen(f.p, L ? WR_L : WR_R) || sh.y - wr.y <= 0) return null;
    return Math.abs(Math.atan2((wr.x - sh.x) * aspect, sh.y - wr.y)) * 180 / Math.PI;
  }).filter((x) => x != null).sort((a, b) => a - b);
  let armC = null;
  if (arms.length) {
    const a = Math.round(arms[Math.floor(arms.length / 2)]);
    if (a >= 40) armC = { good: false, title: 'Arm coming round low', number: `Bowling arm at release: about ${a}° from upright`,
      text: 'Your bowling arm comes round to the side as you let go, instead of over the top. A higher arm usually helps you bowl straighter and get more bounce.',
      drill: 'Drill: stand at the crease and bowl gently, brushing your ear with your bowling arm. Then try it off a short run.' };
    else if (a <= 25) armC = { good: true, title: 'High arm at release', number: `Bowling arm at release: about ${a}° from upright`, text: 'Your bowling arm comes nice and high over the top.' };
  }
  return combine(base, [leanC, armC]);
}

// One ball can have more than one finding. The main one is the first thing to work on, if any.
function combine(base, list) {
  const checks = list.filter(Boolean);
  const main = checks.find((c) => !c.good) || checks[0];
  return { ...base, ...main, checks };
}

function judgeBat(frames) {
  const good = frames.filter((f) => f.p && seen(f.p, NOSE, HIP_L, HIP_R, AN_L, AN_R));
  if (good.length < frames.length * MIN_SEEN) return unsure('The batter was too small or hidden. Use the batting zoom so the batter fills the guide frame, then try again.');
  const leg = (f) => Math.max(0.01, mid(f.p[AN_L], f.p[AN_R]).y - mid(f.p[HIP_L], f.p[HIP_R]).y);
  const off = (f) => (f.p[NOSE].x - mid(f.p[AN_L], f.p[AN_R]).x) / leg(f);
  // How far the head ends up from where it started in the stance, sideways.
  const start = good.slice(0, 3).reduce((a, f) => a + off(f), 0) / Math.min(3, good.length);
  let worst = good[0], drift = 0;
  for (const f of good) { const d = Math.abs(off(f) - start); if (d > drift) drift = d, worst = f; }
  const pct = Math.round(drift * 100);
  const base = { ok: true, img: worst.img, draw: { kind: 'head', p: worst.p }, number: `Head moved sideways: about ${pct}% of your leg length` };
  return combine(base, [headCheck(drift, base.number)]);
}
function headCheck(drift, number) {
  const base = { number };
  if (drift >= 0.35) return { ...base, good: false, title: 'Head falling over',
    text: 'Your head moves away to the side as the ball arrives, so your weight goes with it. Try to keep your head still and lead with it towards the ball, eyes level.',
    drill: 'Drill: gentle throw-downs. Freeze when you finish the shot and check your head is over your front foot.' };
  if (drift <= 0.18) return { ...base, good: true, title: 'Head still and in line', text: 'Your head stays steady as the ball arrives. That is a great base for every shot.' };
  return { ...base, good: true, mid: true, title: 'Head moves a little', text: 'Your head moves a bit as the ball arrives. Not a big worry. Stillness helps you judge length.' };
}

// Draw the frame with a simple line, so you can see what the coach means.
export function drawResult(canvas, r) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      canvas.width = img.width; canvas.height = img.height;
      const g = canvas.getContext('2d'); g.drawImage(img, 0, 0);
      const X = (q) => q.x * img.width, Y = (q) => q.y * img.height, p = r.draw.p;
      g.lineWidth = Math.max(2, img.width / 160); g.lineCap = 'round';
      const line = (a, b, col, dash = []) => { g.setLineDash(dash); g.strokeStyle = col; g.beginPath(); g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); g.stroke(); };
      if (r.draw.kind === 'lean') {
        const s = mid(p[SH_L], p[SH_R]), h = mid(p[HIP_L], p[HIP_R]);
        line(h, { x: h.x, y: h.y - (h.y - s.y) * 1.3 }, 'rgba(255,255,255,.8)', [8, 8]);
        line(h, s, r.good ? '#3ccf6e' : '#f2b705');
        const L = p[WR_L].y < p[WR_R].y;
        line(p[L ? SH_L : SH_R], p[L ? WR_L : WR_R], '#2f8cff');
      } else {
        const a = mid(p[AN_L], p[AN_R]);
        line(a, { x: a.x, y: p[NOSE].y - 0.05 }, 'rgba(255,255,255,.8)', [8, 8]);
        g.setLineDash([]); g.fillStyle = r.good ? '#3ccf6e' : '#f2b705';
        g.beginPath(); g.arc(X(p[NOSE]), Y(p[NOSE]), g.lineWidth * 2.5, 0, Math.PI * 2); g.fill();
      }
      res();
    };
    img.src = r.img;
  });
}
export const _test = { judgeBowl, judgeBat };
