import { clips, settings } from './store.js';
import { Camera, DemoCamera, ZOOM } from './camera.js';
import { BallSpotter } from './balls.js';
import { checkBall, drawResult, closeChecker, prefetchCoach } from './coach.js';
import { canCut, cutClip } from './clipcut.js';
import { sessOf, ballsOf, verdictOf, sessionItems, summary, tileHTML } from './review.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
// Website preview: no real camera, demo clips instead. Set to false for the real app.
const DEMO = false;
const cam = DEMO ? new DemoCamera($('#demoFeed')) : new Camera($('#preview'));
const spotter = DEMO ? null : new BallSpotter($('#preview'), () => cam.snapshot());
// While filming: flash a blue ring and "Ball 3" so you can see from your mark that it was picked up.
let ballCount = 0, lastBallAt = 0;
if (spotter) spotter.onBall = () => {
  ballCount++; lastBallAt = Date.now();
  const f = $('#ballFlash');
  $('#ballFlashText').textContent = `Ball ${ballCount}`;
  f.classList.remove('is-on'); void f.offsetWidth; f.classList.add('is-on');
  navigator.vibrate?.(40);
};
const DEMO_CLIP = { bat: { src: 'demo/bat-1.mp4', thumb: 'demo/hero-batter-nets-thumb.jpg', duration: 4 },
  bowl: { src: 'demo/bowl-1.mp4', thumb: 'demo/nets-empty-lane-thumb.jpg', duration: 4 } };
let state = settings.get();
let current = 'film';
let filter = 'all';
// Each spotted ball is a 4-second clip: from the last strides to the shot.
// The long recording is kept until you have picked your balls, so a missed ball is never lost.
const BALL_LEN = 4;
let sessionId = '';

/* ---------------- guide card ---------------- */
const MODES = {
  bat: { name: 'Batting', sees: "The batter face-on, over the bowler's shoulder.", zoom: '3x', zoomNote: 'tight on the batter',
    watch: 'Head position, stance and trigger, front foot stride, bat path, balance.', cone: 'M292 75L80 60L80 90Z', hint: 'Start a session, then bat' },
  bowl: { name: 'Bowling', sees: 'You from behind as you bowl, and the whole pitch.', zoom: '1x', zoomNote: 'wide, whole pitch',
    watch: 'Last strides, front foot landing and no-balls, arm and release, line and where it pitches, follow-through.', cone: 'M292 75L40 46L40 104Z', hint: 'Start a session, then bowl' },
};

function renderGuides() {
  const m = MODES[state.mode];
  $$('.guide-card-slot').forEach((slot) => {
    if (!slot.firstElementChild) slot.append($('#guideTpl').content.cloneNode(true));
    $('[data-gc="modeName"]', slot).textContent = m.name;
    $('[data-gc="sees"]', slot).textContent = m.sees;
    $('[data-gc="zoom"]', slot).textContent = `${zoomFor(state.mode)}x`;
    $('[data-gc="zoomNote"]', slot).textContent = m.zoomNote;
    $('[data-gc="watch"]', slot).textContent = m.watch;
    $('[data-gc="cone"]', slot).setAttribute('d', m.cone);
  });
}

/* ---------------- mode and zoom ---------------- */
// Each mode remembers the zoom you last picked (batting starts at 3x, bowling at 1x).
const zoomFor = (mode) => (state.zoom && state.zoom[mode]) || ZOOM[mode];
function filmHint() {
  const m = MODES[state.mode];
  $('#filmHint').textContent = `${m.name} · zoom ${zoomFor(state.mode)}x · ${m.hint}`;
}
function renderZoom() {
  const row = $('#zoomRow');
  if (!cam.on || DEMO) { row.innerHTML = ''; return; }
  const max = cam.maxZoom;
  const levels = [1, 2, 3, 4, 5, 6, 8, 10].filter((z) => z <= max + 0.01);
  const cur = zoomFor(state.mode);
  row.innerHTML = levels.map((z) => `<button class="zoom-btn${z === cur ? ' is-on' : ''}" data-zoom="${z}" aria-pressed="${z === cur}">${z}x</button>`).join('');
}
function setZoom(z) {
  state = settings.set({ zoom: { ...(state.zoom || {}), [state.mode]: z } });
  if (cam.on) cam.setZoom(z);
  renderZoom(); filmHint(); renderGuides();
}
$('#zoomRow').addEventListener('click', (e) => {
  const b = e.target.closest('[data-zoom]');
  if (b) setZoom(+b.dataset.zoom);
});
function setMode(mode) {
  state = settings.set({ mode });
  $$('[data-setmode]').forEach((b) => b.classList.toggle('is-on', b.dataset.setmode === mode));
  if (cam.on) cam.setZoom(zoomFor(mode));
  renderZoom(); filmHint();
  renderGuides();
}

/* ---------------- navigation ---------------- */
function go(tab) {
  if (app.classList.contains('recording')) return;
  current = tab;
  $$('.screen').forEach((s) => (s.hidden = s.dataset.tab !== tab));
  $$('.tab').forEach((t) => t.classList.toggle('is-on', t.dataset.goto === tab));
  if (tab === 'clips') renderClips();
  if (tab === 'settings') renderSettings();
  if (tab === 'film') { if (DEMO) startCamera(); else if (cam.on) cam.video.play().catch(() => {}); }
  else if (cam.on && !app.classList.contains('recording')) cam.stop(), showIdle();
}

/* ---------------- sheets ---------------- */
function openSheet(id) {
  $('#scrim').hidden = false;
  $$('.sheet').forEach((s) => (s.hidden = s.id !== id));
}
function closeSheets() {
  $('#scrim').hidden = true;
  $$('.sheet').forEach((s) => (s.hidden = true));
}
function confirm(title, text, yesLabel) {
  $('#confirmTitle').textContent = title;
  $('#confirmText').textContent = text;
  $('#confirmYes').textContent = yesLabel;
  openSheet('confirmSheet');
  return new Promise((res) => {
    const yes = () => { cleanup(); closeSheets(); res(true); };
    const no = () => { cleanup(); res(false); };
    // Cancel and the scrim both answer "no", and every listener is removed,
    // so an old "yes" can never fire on a later delete.
    const cancel = $('#confirmSheet [data-close-sheet]');
    const cleanup = () => {
      $('#confirmYes').removeEventListener('click', yes);
      $('#scrim').removeEventListener('click', no);
      cancel.removeEventListener('click', no);
    };
    $('#confirmYes').addEventListener('click', yes);
    $('#scrim').addEventListener('click', no);
    cancel.addEventListener('click', no);
  });
}

let toastT;
function toast(msg, ms = 2800) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms);
}

/* ---------------- first run ---------------- */
function showStep(name) {
  $$('.ob-step').forEach((s) => (s.hidden = s.dataset.step !== name));
}
function startOnboarding() {
  $('#onboard').hidden = false;
  showStep('welcome');
}
$('#onboard').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.age) { state = settings.set({ family: b.dataset.age === 'junior' }); showStep(b.dataset.age === 'junior' ? 'parent' : 'private'); }
  else if (b.dataset.mode) {
    const m = b.dataset.mode === 'both' ? 'bowl' : b.dataset.mode;   // "Both" starts wide; switch at the top
    setMode(m); state = settings.set({ defMode: m, both: b.dataset.mode === 'both' }); showStep('guide');
  }
  else if (b.dataset.next) showStep(b.dataset.next);
  else if ('finish' in b.dataset) {
    state = settings.set({ onboarded: true });
    $('#onboard').hidden = true;
    go('film');
    startCamera();
    if (navigator.standalone === false && !localStorage.getItem('cc.installTip')) {
      try { localStorage.setItem('cc.installTip', '1'); } catch {}
      setTimeout(() => openSheet('installSheet'), 1200);
    }
  }
});

/* ---------------- camera ---------------- */
function showIdle() {
  $('#vfIdle').hidden = cam.on; $('#vfError').hidden = true;
  $('#recBtn').disabled = false;
}
async function startCamera() {
  try {
    await cam.start();
    const z = Math.min(zoomFor(state.mode), cam.maxZoom);
    await cam.setZoom(z);
    renderZoom();
    $('#vfIdle').hidden = true; $('#vfError').hidden = true;
    // Keep-awake doesn't work in home-screen apps before iOS 18.4, so show the tip there too.
    const ios = /OS (\d+)_(\d+)/.exec(navigator.userAgent), oldIOS = ios && (+ios[1] < 18 || (+ios[1] === 18 && +ios[2] < 4));
    if (!DEMO && (!navigator.wakeLock || (oldIOS && navigator.standalone)) && !sessionStorage.getItem('cc.lockTip')) {
      sessionStorage.setItem('cc.lockTip', '1');
      toast('Tip: in Settings › Display & Brightness, set Auto-Lock to Never while you film, so the screen stays on.', 6000);
    }
  } catch (err) {
    $('#vfIdle').hidden = true; $('#vfError').hidden = false;
  }
}
$('#startCam').addEventListener('click', () => {
  if (state.showGuide && !sessionStorage.getItem('cc.guideSeen')) {
    sessionStorage.setItem('cc.guideSeen', '1');
    openSheet('guideSheet');
    $('#guideSheet [data-close-sheet]').addEventListener('click', startCamera, { once: true });
  } else startCamera();
});
$('#retryCam').addEventListener('click', startCamera);

let recStart = 0, recTimer = 0, recSnap = '', rolling = false, recZoom = 1;
// Long sessions are saved as 5-minute clips. This keeps each clip small enough
// for the phone's memory and makes a ball easier to find later.
const CLIP_MAX = 180;
async function toggleRecord() {
  if (state.family === 'pending') return toast('A parent or guardian needs to finish setup before filming.');
  if (!cam.on) { await startCamera(); if (!cam.on) return; }
  if (!app.classList.contains('recording')) {
    try { cam.startRecording(); } catch { return toast("This phone can't record here yet. Try Safari's latest version."); }
    cam.onUnexpectedStop = () => { if (app.classList.contains('recording') && !rolling) finishRecording(true); };
    ballCount = 0; sessionId = String(Date.now()); spotter?.start();
    recStart = Date.now(); recZoom = zoomFor(state.mode);
    app.classList.add('recording', 'recording-lock');
    $('#recPill').hidden = false;
    $('#recTime').textContent = '00:00';
    recTimer = setInterval(() => {
      const s = Math.floor((Date.now() - recStart) / 1000);
      $('#recTime').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
      if (s === 1) recSnap = cam.snapshot();
      // Start the next part between balls, not in the middle of one (at most 20 s late).
      if (s >= CLIP_MAX && !rolling && (Date.now() - lastBallAt > 3500 || s >= CLIP_MAX + 20)) rollClip();
    }, 250);
    navigator.vibrate?.(15);
  } else {
    await finishRecording();
  }
}
async function saveBlob(blob, thumb, duration, mode, extra = {}) {
  const first = !(await clips.all()).length;
  const clip = { id: String(Date.now()), created: Date.now(), started: Date.now() - duration * 1000, session: sessionId || undefined, mode, zoom: recZoom, duration, blob, type: blob.type, thumb, ...extra };
  try { await clips.add(clip); }
  catch { toast("Your phone is out of space, so this clip can't be saved. Free up some space and try again.", 4500); return null; }
  navigator.storage?.persist?.();
  setLastThumb(thumb);
  return { first };
}
async function rollClip() {
  rolling = true;
  const thumb = recSnap || cam.snapshot(); recSnap = '';
  const duration = (Date.now() - recStart) / 1000, mode = state.mode;
  const balls = spotter ? spotter.stop() : [];
  const blob = await cam.stopRecording();
  let goingOn = true;
  try { cam.startRecording(); spotter?.start(true); } catch { goingOn = false; }
  recStart = Date.now(); $('#recTime').textContent = '00:00';
  if (blob && blob.size) { const r = await saveBlob(blob, thumb, duration, mode, { balls }); if (r && goingOn) toast('Saved. Still filming.', 2000); }
  rolling = false;
  // If the phone stopped the camera while we were saving, end the session properly.
  if (goingOn && app.classList.contains('recording') && cam.live === false) return finishRecording(true);
  if (!goingOn) { clearInterval(recTimer); app.classList.remove('recording', 'recording-lock'); $('#recPill').hidden = true; }
}
let finishing = false;
async function finishRecording(interrupted = false) {
  if (finishing) return;
  finishing = true;
  try { await endSession(interrupted); } finally { finishing = false; }
}
async function endSession(interrupted) {
  clearInterval(recTimer);
  while (rolling) await new Promise((r) => setTimeout(r, 50));
  const thumb = recSnap || cam.snapshot();
  recSnap = '';
  const balls = spotter ? spotter.stop() : [];
  const blob = await cam.stopRecording();
  app.classList.remove('recording', 'recording-lock');
  $('#recPill').hidden = true;
  if (DEMO) {
    const clip = { id: String(Date.now()), created: Date.now(), mode: state.mode, duration: (Date.now() - recStart) / 1000, src: DEMO_CLIP[state.mode].src, thumb };
    await clips.add(clip); setLastThumb(thumb); return toast('Saved to Clips', 1800);
  }
  if (!blob || !blob.size) return;
  const r = await saveBlob(blob, thumb, (Date.now() - recStart) / 1000, state.mode, { balls });
  if (!r) return;
  if (interrupted) toast('Session stopped. What you filmed is saved.', 4000);
  // If the app was closed mid-session, don't start the coach in the background.
  openReview(sessionId, !interrupted);
}
$('#recBtn').addEventListener('click', toggleRecord);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && app.classList.contains('recording')) finishRecording(true);
  // The phone drops the keep-awake lock when you leave; ask again on return.
  if (!document.hidden && cam.on) {
    // After being away the camera is often switched off by the phone: start again cleanly.
    if (!app.classList.contains('recording') && cam.live === false) { cam.stop(); showIdle(); }
    else cam.keepAwake?.();
  }
});

function setLastThumb(src) {
  const b = $('#lastClip');
  b.innerHTML = src ? `<img src="${src}" alt="">` : '<span class="thumb-empty"></span>';
}
$('#lastClip').addEventListener('click', async () => {
  const [c] = await clips.all();
  if (c) openPlayer(c); else go('clips');
});
$('#showGuide').addEventListener('click', () => openSheet('guideSheet'));

/* ---------------- clips ---------------- */
const fmtDur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
function dayLabel(ts) {
  const d = new Date(ts), today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
async function renderClips() {
  if (filter === 'sessions') return renderSessions();
  const list = (await clips.all()).filter((c) => filter === 'all' || c.mode === filter);
  const box = $('#clipList');
  box.innerHTML = '';
  $('#clipsEmpty').hidden = list.length > 0;
  const groups = new Map();
  list.forEach((c) => { const k = dayLabel(c.created); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); });
  for (const [label, items] of groups) {
    const sec = document.createElement('div');
    sec.innerHTML = `<p class="day-label">${label} · ${items.length} clip${items.length > 1 ? 's' : ''}</p>`;
    const grid = document.createElement('div');
    grid.className = 'clip-grid';
    items.forEach((c) => {
      const b = document.createElement('button');
      b.className = 'clip';
      const time = new Date(c.created).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      b.innerHTML = `${c.thumb ? `<img src="${c.thumb}" alt="">` : ''}<span class="clip-tag ${c.mode}">${c.kind === 'ball' ? `BALL ${c.no || ''}` : (c.mode === 'bat' ? 'BAT' : 'BOWL') + (c.imported ? ' · PHOTOS' : ` ${c.zoom || ZOOM[c.mode]}x`)}</span><span class="clip-info"><span>${time}</span><span>${c.balls && c.balls.length ? `${c.balls.length} ball${c.balls.length > 1 ? 's' : ''} · ` : ''}${fmtDur(c.duration)}</span></span>`;
      b.addEventListener('click', () => openPlayer(c));
      grid.append(b);
    });
    sec.append(grid);
    box.append(sec);
  }
}
// Sessions: one card per net session. Tap to see its balls and report.
async function renderSessions() {
  const all = await clips.all();
  const box = $('#clipList');
  box.innerHTML = '';
  $('#clipsEmpty').hidden = true;
  const groups = new Map();
  all.forEach((c) => { const k = sessOf(c); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); });
  const cards = [...groups.entries()].map(([id, cs]) => {
    const balls = cs.reduce((n, c) => n + (c.kind === 'ball' ? 1 : c.reviewed ? 0 : ballsOf(c).filter((b) => !b.savedId).length), 0);
    return { id, cs, balls, when: Math.min(...cs.map((c) => c.started || c.created)) };
  }).filter((g) => g.balls);
  if (!cards.length) {
    box.innerHTML = '<p class="balls-empty">No sessions with balls yet. Tap the record button to start a session, bowl or bat, then tap it again to end. Your balls show up here.</p>';
    return;
  }
  const grid = document.createElement('div');
  grid.className = 'clip-grid';
  for (const g of cards) {
    const first = g.cs.find((c) => c.kind === 'ball') || g.cs[0];
    const thumb = first.kind === 'ball' ? first.thumb : ballsOf(first)[0]?.thumb || first.thumb;
    const b = document.createElement('button');
    b.className = 'clip';
    b.innerHTML = `${thumb ? `<img src="${thumb}" alt="">` : ''}<span class="clip-tag ${first.mode}">${MODES[first.mode].name.toUpperCase()}</span><span class="clip-info"><span>${dayLabel(g.when)}, ${new Date(g.when).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span><span>${g.balls} ball${g.balls > 1 ? 's' : ''}</span></span>`;
    b.addEventListener('click', () => openReview(g.id));
    grid.append(b);
  }
  box.append(grid);
}
// Add a video that's already in Photos (filmed with the phone's own camera).
function probeVideo(file) {
  return new Promise((res) => {
    const v = document.createElement('video'), u = URL.createObjectURL(file);
    let done = false;
    const finish = (thumb) => {
      if (done) return;
      done = true;
      const d = isFinite(v.duration) ? v.duration : 0;
      URL.revokeObjectURL(u);
      res({ duration: d, thumb });
    };
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = u;
    v.addEventListener('loadedmetadata', () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); });
    v.addEventListener('seeked', () => {
      try {
        const c = document.createElement('canvas'); c.width = 480; c.height = 300;
        const vw = v.videoWidth, vh = v.videoHeight, k = Math.max(c.width / vw, c.height / vh);
        c.getContext('2d').drawImage(v, (c.width - vw * k) / 2, (c.height - vh * k) / 2, vw * k, vh * k);
        finish(c.toDataURL('image/jpeg', 0.72));
      } catch { finish(''); }
    });
    v.addEventListener('error', () => finish(''));
    setTimeout(() => finish(''), 8000);
  });
}
$('#importFile').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (!f.type.startsWith('video/')) return toast('Please pick a video.');
  toast('Adding your video…', 1500);
  const { duration, thumb } = await probeVideo(f);
  const mode = filter === 'bat' || filter === 'bowl' ? filter : state.mode;
  const r = await saveBlob(f, thumb, duration, mode, { imported: true, zoom: null });
  if (r) { toast('Added to Clips', 1800); renderClips(); }
});
$$('[data-filter]').forEach((b) => b.addEventListener('click', () => {
  filter = b.dataset.filter;
  $$('[data-filter]').forEach((x) => x.classList.toggle('is-on', x === b));
  renderClips();
}));

/* ---------------- player ---------------- */
const pv = $('#pVideo');
let playing = null, url = '', seg = null;
let ballNo = null;   // the ball's number in the whole session, when opened from the review
function openPlayer(c, ball = null, no = null) {
  playing = c; ballNo = ball != null && no ? { i: ball, no } : null;
  url && URL.revokeObjectURL(url);
  url = c.blob ? URL.createObjectURL(c.blob) : '';
  pv.src = url || c.src; pv.playbackRate = 1; pv.load();
  $('#pTitle').textContent = MODES[c.mode].name + (c.imported ? ' · from Photos' : ` · ${c.zoom || ZOOM[c.mode]}x`);
  $('#pDate').textContent = new Date(c.created).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  $$('[data-rate]').forEach((b) => b.classList.toggle('is-on', b.dataset.rate === '1'));
  seg = null;
  pv.addEventListener('loadedmetadata', () => setBall(ball), { once: true });
  renderBalls(c);
  $('#player').hidden = false;
  if (cam.on && !app.classList.contains('recording')) cam.stop(), showIdle();
}
// Ball buttons: each ball plays as its own 4-second clip. "Whole clip" shows
// everything you filmed. You can mark a ball the app missed, or remove a wrong one.
function setBall(i) {
  const bs = ballsOf(playing);
  const d = isFinite(pv.duration) ? pv.duration : playing.duration || 0;
  if (i == null || !bs[i]) seg = null;
  else { const s = Math.min(bs[i].t, Math.max(0, d - 0.5)); seg = { i, start: s, end: Math.min(d || s + BALL_LEN, s + BALL_LEN) }; }
  pv.pause();
  if (seg) pv.currentTime = seg.start;
  $('#pTitle').textContent = seg ? `Ball ${numOf(i)} · ${MODES[playing.mode].name}`
    : playing.kind === 'ball' ? `Ball ${playing.no || ''} · ${MODES[playing.mode].name}` : MODES[playing.mode].name + (playing.imported ? ' · from Photos' : ` · ${playing.zoom || ZOOM[playing.mode]}x`);
  renderBalls(playing);
  syncScrub();
}
// Ball number to show: the session number if we know it, else its place in this video.
const numOf = (i) => (ballNo && ballNo.i === i ? ballNo.no : i + 1);
function renderBalls(c) {
  const box = $('#pBalls'), list = ballsOf(c);
  box.hidden = c.kind === 'ball';
  if (c.kind === 'ball') { box.innerHTML = ''; return; }
  box.innerHTML = (list.length ? `<span class="balls-label">Balls</span>` + list.map((b, i) => `<button class="ball-btn${seg && seg.i === i ? ' is-on' : ''}" data-ball="${i}">${i + 1}</button>`).join('')
    + `<button class="ball-btn ball-all${seg ? '' : ' is-on'}" data-ball="all">Whole clip</button>` : '')
    + (c.blob || c.src ? (seg ? '<button class="ball-edit" data-ball-edit="remove">Not a ball</button>' : '<button class="ball-edit" data-ball-edit="add">+ Mark a ball here</button>') : '');
}
$('#pBalls').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-ball]'), ed = e.target.closest('[data-ball-edit]');
  if (b) return setBall(b.dataset.ball === 'all' ? null : +b.dataset.ball);
  if (!ed || !playing) return;
  const bs = ballsOf(playing);
  if (ed.dataset.ballEdit === 'add') {
    const t = Math.max(0, pv.currentTime - 1);
    if (bs.some((x) => Math.abs(x.t - t) < 1.5)) return toast('There is already a ball here.');
    bs.push({ t, thumb: '' }); bs.sort((x, y) => x.t - y.t);
    playing.balls = bs;
    await clips.update(playing.id, (c) => { const cur = ballsOf(c); if (!cur.some((x) => Math.abs(x.t - t) < 1.5)) { cur.push({ t, thumb: '' }); cur.sort((x, y) => x.t - y.t); } c.balls = cur; return c; });
    ballNo = null;
    toast('Ball added. It starts 1 second before where you were.', 2200);
    setBall(bs.findIndex((x) => x.t === t));
  } else if (seg) {
    const gone = bs[seg.i].t;
    bs.splice(seg.i, 1); playing.balls = bs;
    await clips.update(playing.id, (c) => { c.balls = ballsOf(c).filter((x) => Math.abs(x.t - gone) > 0.01); return c; });
    ballNo = null;
    toast('Removed. The whole clip is still saved.', 2000);
    setBall(null);
  }
});
// Coach tips (test): checks the chosen ball, or the bit of clip you are on.
let coachReq = 0;
$('#coachBtn').addEventListener('click', async () => {
  if (!playing) return;
  const req = ++coachReq;
  pv.pause();
  const t = seg ? seg.start : playing.kind === 'ball' ? 0 : Math.max(0, pv.currentTime - 0.5);
  const show = (id, txt) => { const el = $(id); el.hidden = txt == null; if (txt != null) el.textContent = txt; };
  $('#coachTitle').className = 'sheet-title';
  show('#coachTitle', seg ? `Ball ${numOf(seg.i)}` : playing.kind === 'ball' ? `Ball ${playing.no || ''}` : 'This bit of the clip');
  ['#coachNum', '#coachText', '#coachDrill'].forEach((id) => show(id, null)); $('#coachPic').hidden = true; $('#coachMore').innerHTML = '';
  show('#coachStep', 'Getting the coach ready…');
  openSheet('coachSheet');
  try {
    const c = playing, i = seg ? seg.i : null;
    const r = await checkBall(url || c.src, t, c.mode, (m) => show('#coachStep', m));
    if (req !== coachReq) return;   // a newer check was started: drop this one
    show('#coachStep', null);
    // Keep the result with the ball, for the session report.
    const v = verdictOf(r);
    if (c.kind === 'ball') { c.coach = v; clips.update(c.id, (x) => { x.coach = v; return x; }); }
    else if (i != null) { const bs = ballsOf(c), bt = bs[i]?.t; if (bs[i]) { bs[i].coach = v; c.balls = bs; clips.update(c.id, (x) => { const cur = ballsOf(x), b = cur.find((y) => Math.abs(y.t - bt) < 0.01); if (b) b.coach = v; x.balls = cur; return x; }); } }
    show('#coachTitle', r.title);
    $('#coachTitle').classList.toggle('is-good', r.ok && r.good && !r.mid);
    $('#coachTitle').classList.toggle('is-work', r.ok && !r.good);
    show('#coachText', r.text);
    if (r.ok) { show('#coachNum', r.number); if (r.drill) show('#coachDrill', r.drill); await drawResult($('#coachPic'), r); $('#coachPic').hidden = false; }
    // Any other findings for this ball, under the main one.
    (r.checks || []).filter((x) => x.title !== r.title).forEach((x) => {
      const d = document.createElement('div');
      d.className = `rv-block ${!x.good ? 'v-work' : x.mid ? 'v-ok' : 'v-good'}`;
      const b = document.createElement('b'); b.textContent = x.title;
      const s = document.createElement('span'); s.textContent = x.text;
      const n = document.createElement('em'); n.textContent = x.number + (x.drill ? ` · ${x.drill}` : '');
      d.append(b, s, n); $('#coachMore').append(d);
    });
  } catch (err) {
    if (req !== coachReq) return;
    show('#coachStep', navigator.onLine ? "The coach couldn't start on this phone. Try again later." : 'The first time, the coach needs internet to download. Try again with Wi-Fi or data.');
  }
});
function closePlayer() {
  pv.pause(); $('#player').hidden = true;
  pv.removeAttribute('src'); pv.load(); if (url) { URL.revokeObjectURL(url); url = ''; }
  if (!$('#review').hidden) renderReview();
  else if (current === 'clips') renderClips();
}

/* ---------------- session review ---------------- */
// After "End session": every ball, tick the ones to keep, coach them, read the report.
let rv = null;
async function openReview(id, auto = false) {
  if (!id) return;
  stopCoach();
  rv = { id, skip: new Set(), msg: '' };
  if (cam.on && !app.classList.contains('recording')) cam.stop(), showIdle();
  $('#review').hidden = false;
  await renderReview();
  // Straight after a session the coach starts by itself, ball by ball.
  if (auto) coachSession();
}
let rvDraw = 0;
async function renderReview() {
  if (!rv) return;
  const me = rv, n0 = ++rvDraw;
  const s = await sessionItems(clips, rv.id);
  if (rv !== me || n0 !== rvDraw) return;   // a newer draw, or the page was closed
  rv.items = s.items; rv.parts = s.parts.filter((c) => !c.reviewed); rv.mode = s.mode;
  $('#rvTitle').textContent = `${MODES[s.mode].name} session`;
  $('#rvDate').textContent = isFinite(s.when) ? new Date(s.when).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const n = s.items.length, todo = s.items.filter((it) => !it.coach).length;
  const rep = summary(s.items, MODES[s.mode].name);
  $('#rvSummary').innerHTML = !n
    ? '<p class="card-title">No balls spotted</p><p class="card-text">The app didn\'t pick up any balls. If it missed some, watch the whole session below and tap "+ Mark a ball here".</p>'
    : `<p class="card-title">${n} ball${n > 1 ? 's' : ''} this session</p>${rep || '<p class="card-text">Get the coach to look at every ball and tell you what went well and what to work on.</p>'}`
      + (rv.msg ? `<p class="rv-working"><span class="rv-spin"></span>${rv.msg}</p>`
        : todo ? `<button class="btn btn-yellow btn-sm" id="rvCoach">${rep ? `Coach the other ${todo} ball${todo > 1 ? 's' : ''}` : 'Coach this session'} <b class="test-tag">TEST</b></button>` : '');
  const grid = $('#rvGrid');
  grid.innerHTML = '';
  s.items.forEach((it) => {
    const d = document.createElement('div');
    d.className = 'clip rv-tile' + (rv.skip.has(it.key) ? ' is-skip' : '');
    d.setAttribute('role', 'button');
    d.innerHTML = tileHTML(it) + `<button class="rv-keep" aria-label="Keep ball ${it.no}">${rv.skip.has(it.key) ? '' : '✓'}</button>`;
    d.addEventListener('click', (e) => {
      if (e.target.closest('.rv-keep')) { rv.skip.has(it.key) ? rv.skip.delete(it.key) : rv.skip.add(it.key); return renderReview(); }
      openPlayer(it.clip, it.i, it.no);
    });
    grid.append(d);
  });
  $('#rvPickLabel').hidden = !n;
  $('#rvWhole').hidden = !rv.parts.length;
  if (rv.parts.length > 1) $('#rvWhole').textContent = `Watch the whole session (${rv.parts.length} parts)`;
  const keep = s.items.filter((it) => !rv.skip.has(it.key) && it.i !== null).length;
  const drop = s.items.filter((it) => rv.skip.has(it.key) && it.i === null).length;
  $('#rvSave').hidden = rv.parts.length ? !keep : !drop;
  $('#rvSave').textContent = rv.parts.length ? `Save ${keep} ball${keep === 1 ? '' : 's'}` : `Delete ${drop} unticked ball${drop > 1 ? 's' : ''}`;
}
$('#closeReview').addEventListener('click', () => { if (saving) return toast('Saving your balls… one moment.'); stopCoach(); $('#review').hidden = true; rv = null; if (current === 'clips') renderClips(); });
// Watch the whole session: the first part first; tap again for the next part.
$('#rvWhole').addEventListener('click', () => {
  if (!rv?.parts.length) return;
  const ps = [...rv.parts].sort((a, b) => (a.started || a.created) - (b.started || b.created));
  rv.part = ((rv.part ?? -1) + 1) % ps.length;
  openPlayer(ps[rv.part]);
  if (ps.length > 1) toast(`Part ${rv.part + 1} of ${ps.length}`, 1500);
});
// The coach job: one at a time. stopCoach() asks it to stop after the current ball.
let coachJob = null, saving = false;
function stopCoach() { if (coachJob) coachJob.stop = true; }
// Keep the screen on while the coach works or balls are saved.
let awake = null;
async function stayAwake(on) {
  try { if (on && !awake) awake = await navigator.wakeLock?.request('screen'); else if (!on && awake) { await awake.release(); awake = null; } } catch { awake = null; }
}
async function coachSession() {
  while (coachJob?.stop) await new Promise((r) => setTimeout(r, 100));   // an old job still finishing
  if (!rv || coachJob || saving) return;
  const job = coachJob = { stop: false }, me = rv, todo = rv.items.filter((it) => !it.coach);
  let k = 0, fails = 0, done = 0;
  stayAwake(true);
  try {
    for (const it of todo) {
      if (job.stop || rv !== me || document.hidden) break;   // left the page, saving, or app closed
      k++;
      me.msg = `Coach is watching ball ${it.no} (${k} of ${todo.length})…`;
      await renderReview();
      const c = await clips.get(it.clip.id); if (!c?.blob) continue;
      const bt = it.i === null ? 0 : it.t;
      const u = URL.createObjectURL(c.blob);
      try {
        const v = verdictOf(await checkBall(u, bt, c.mode));
        // Write only this ball's result into the latest copy of the clip.
        await clips.update(c.id, (x) => {
          if (it.i === null) x.coach = v;
          else { const cur = ballsOf(x), b = cur.find((y) => Math.abs(y.t - bt) < 0.01); if (!b) return null; b.coach = v; x.balls = cur; }
          return x;
        });
        done++;
      } catch {
        // Not saved, so the ball can be tried again later with the Coach button.
        fails++;
        if (document.hidden) break;
        if (!done && fails >= 2) { toast(navigator.onLine ? "The coach couldn't start on this phone." : 'The coach needs internet the first time. Try again with Wi-Fi or data.', 3500); break; }
      } finally { URL.revokeObjectURL(u); }
    }
  } finally {
    me.msg = ''; coachJob = null;
    if (!saving) stayAwake(false);
    closeChecker();
    if (rv === me) renderReview();
  }
}
$('#rvSummary').addEventListener('click', (e) => { if (e.target.closest('#rvCoach')) coachSession(); });
$('#rvSave').addEventListener('click', async () => {
  if (!rv || saving) return;
  saving = true; stayAwake(true);
  try { await saveSession(rv); } finally { saving = false; stayAwake(false); if (rv) renderReview(); }
});
async function saveSession(me) {
  // Let the coach finish its current ball first, so it can't write over the save.
  if (coachJob) { stopCoach(); me.msg = 'Finishing the coach…'; renderReview(); while (coachJob) await new Promise((r) => setTimeout(r, 100)); }
  const rv = me, b = $('#rvSave');
  const keep = rv.items.filter((it) => !rv.skip.has(it.key) && it.i !== null);
  const drop = rv.items.filter((it) => rv.skip.has(it.key) && it.i === null);
  if (drop.length && !(await confirm(`Delete ${drop.length} ball${drop.length > 1 ? 's' : ''}?`, 'The unticked saved balls will be removed from this phone.', 'Delete'))) return;
  for (const it of drop) await clips.remove(it.clip.id);
  if (keep.length && !canCut()) return toast("This phone can't cut out single balls, so the whole session stays saved.", 4000);
  b.disabled = true;
  let saved = 0, failed = 0;
  for (const it of keep) {
    b.textContent = `Saving ball ${it.no}… (${saved + failed + 1} of ${keep.length})`;
    const part = await clips.get(it.clip.id), ball = part && ballsOf(part).find((y) => Math.abs(y.t - it.t) < 0.01);
    if (!ball || !part.blob) { failed++; continue; }
    const u = URL.createObjectURL(part.blob);
    try {
      const end = Math.min(part.duration || ball.t + BALL_LEN, ball.t + BALL_LEN);
      const blob = await cutClip(u, ball.t, end);
      const at = (part.started || part.created - part.duration * 1000) + ball.t * 1000;
      const id = `${Math.round(at)}-${it.no}`;
      await clips.add({ id, created: Math.round(at), kind: 'ball', no: it.no, session: rv.id, mode: part.mode, zoom: part.zoom,
        duration: end - ball.t, blob, type: blob.type, thumb: ball.thumb || part.thumb, coach: ball.coach || null });
      // Mark it saved in the long recording, so it isn't shown twice or saved again.
      await clips.update(part.id, (x) => { const cur = ballsOf(x), y = cur.find((z) => Math.abs(z.t - ball.t) < 0.01); if (y) y.savedId = id; x.balls = cur; return x; });
      saved++;
    } catch { failed++; }
    URL.revokeObjectURL(u);
  }
  b.disabled = false;
  if (failed) { toast(`${failed} ball${failed > 1 ? 's' : ''} couldn't be saved, so the long recording is kept.`, 4500); }
  else if (rv.parts.length) {
    const mb = Math.round(rv.parts.reduce((n, c) => n + (c.blob?.size || 0), 0) / 1e6);
    const del = await confirm('Delete the long recording?', `Your ${saved} ball${saved === 1 ? '' : 's'} ${saved === 1 ? 'is' : 'are'} saved on their own. The long recording takes ${mb} MB. Keep it only if you think the app missed a ball.`, 'Delete it');
    for (const c of rv.parts) { if (del) await clips.remove(c.id); else await clips.update(c.id, (x) => { x.reviewed = true; return x; }); }
    toast(`${saved} ball${saved === 1 ? '' : 's'} saved`, 2000);
  }
  const [last] = await clips.all(); setLastThumb(last?.thumb || '');
}
const fmtT = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
function syncScrub() {
  const full = isFinite(pv.duration) ? pv.duration : playing?.duration || 0;
  const a = seg ? seg.start : 0, d = seg ? seg.end - seg.start : full;
  const cur = Math.min(d, Math.max(0, (pv.currentTime || 0) - a));
  const p = d ? Math.min(100, (cur / d) * 100) : 0;
  $('#pScrub').value = p * 10;
  $('#pScrub').style.setProperty('--p', p + '%');
  $('#pCur').textContent = fmtT(cur);
  $('#pDur').textContent = fmtT(d);
}
// A ball clip stops at its end; press play again to watch it from the start.
let segTimer = 0;
const segCheck = () => { if (seg && pv.currentTime >= seg.end - 0.02) { pv.pause(); pv.currentTime = seg.end; syncScrub(); } };
pv.addEventListener('timeupdate', segCheck);
pv.addEventListener('play', () => { clearInterval(segTimer); segTimer = setInterval(segCheck, 30); });
pv.addEventListener('pause', () => clearInterval(segTimer));
pv.addEventListener('timeupdate', syncScrub);
pv.addEventListener('loadedmetadata', syncScrub);
pv.addEventListener('play', () => $('#player').classList.add('playing'));
pv.addEventListener('pause', () => $('#player').classList.remove('playing'));
pv.addEventListener('error', () => { if (playing) toast("This clip can't be opened. It may have been deleted from your phone."); });
$('#pPlay').addEventListener('click', () => {
  if (!pv.paused) return pv.pause();
  if (seg && (pv.currentTime >= seg.end - 0.05 || pv.currentTime < seg.start)) pv.currentTime = seg.start;
  pv.play();
});
$('#pScrub').addEventListener('input', (e) => {
  const full = isFinite(pv.duration) ? pv.duration : playing?.duration || 0;
  const a = seg ? seg.start : 0, d = seg ? seg.end - seg.start : full;
  pv.pause(); pv.currentTime = a + (e.target.value / 1000) * d; syncScrub();
});
$('#stepBack').addEventListener('click', () => { pv.pause(); pv.currentTime = Math.max(0, pv.currentTime - 1 / 30); });
$('#stepFwd').addEventListener('click', () => { pv.pause(); pv.currentTime = pv.currentTime + 1 / 30; });
$$('[data-rate]').forEach((b) => b.addEventListener('click', () => {
  pv.playbackRate = +b.dataset.rate;
  $$('[data-rate]').forEach((x) => x.classList.toggle('is-on', x === b));
}));
$('#closePlayer').addEventListener('click', closePlayer);
// Save to Photos / send. Watching one ball? Just that ball is cut out (about 4 s
// of work on the phone). The whole recording stays as it is.
let cutFile = null;
async function shareFile(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch {}
  } else {
    const a = document.createElement('a'), u = URL.createObjectURL(file);
    a.href = u; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
}
$('#shareCutBtn').addEventListener('click', () => { closeSheets(); if (cutFile) shareFile(cutFile); });
$('#saveClip').addEventListener('click', async () => {
  if (!playing) return;
  if (!playing.blob) return toast('In the app, this saves the clip to your Photos.');
  if (seg && canCut()) {
    const n = numOf(seg.i), s = seg;
    $('#saveClip').disabled = true;
    toast(`Cutting out ball ${n}…`, 4500);
    try {
      const blob = await cutClip(url, s.start, s.end);
      const ext = blob.type.includes('webm') ? 'webm' : 'mp4';
      cutFile = new File([blob], `crease-cam-ball-${n}-${playing.id}.${ext}`, { type: blob.type });
      $('#cutTitle').textContent = `Ball ${n} is ready`;
      $('#shareCutBtn').textContent = 'Save or send this ball';
      openSheet('cutSheet');
    } catch {
      const ext = (playing.type || '').includes('webm') ? 'webm' : 'mp4';
      cutFile = new File([playing.blob], `crease-cam-${playing.id}.${ext}`, { type: playing.type || 'video/mp4' });
      $('#cutTitle').textContent = "Couldn't cut out just this ball";
      openSheet('cutSheet');
      $('#shareCutBtn').textContent = 'Save or send the whole recording';
    } finally { $('#saveClip').disabled = false; }
    return;
  }
  const ext = (playing.type || '').includes('webm') ? 'webm' : 'mp4';
  const file = new File([playing.blob], `crease-cam-${playing.id}.${ext}`, { type: playing.type || 'video/mp4' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch {}
  } else {
    const a = document.createElement('a');
    a.href = url; a.download = file.name; a.click();
  }
});
$('#deleteClip').addEventListener('click', async () => {
  if (!playing) return;
  const n = ballsOf(playing).length;
  const ask = seg ? ['Delete the whole recording?', `This deletes all ${n} ball${n > 1 ? 's' : ''} from this session. To drop just this ball, tap Not a ball.`]
    : ['Delete this clip?', n ? `All ${n} ball${n > 1 ? 's' : ''} in it go too. It will be removed from this phone.` : 'It will be removed from this phone.'];
  if (!(await confirm(ask[0], ask[1], 'Delete'))) return;
  await clips.remove(playing.id);
  closePlayer();
  const [c] = await clips.all();
  setLastThumb(c?.thumb || '');
  if (current === 'clips') renderClips();
});

/* ---------------- settings ---------------- */
async function renderSettings() {
  $$('[data-defmode]').forEach((b) => b.classList.toggle('is-on', b.dataset.defmode === state.defMode));
  $('#optGuide').checked = !!state.showGuide;
  $('#clipCount').textContent = String((await clips.all()).length);
  const est = await navigator.storage?.estimate?.().catch(() => null);
  $('#spaceUsed').textContent = est && est.usage != null ? (est.usage > 1e9 ? `${(est.usage / 1e9).toFixed(1)} GB` : `${Math.round(est.usage / 1e6)} MB`) : 'Not shown on this phone';
  $('#familyNote').textContent = state.family ? 'Under-18 player ›' : 'Not needed';
}
$$('[data-defmode]').forEach((b) => b.addEventListener('click', () => {
  state = settings.set({ defMode: b.dataset.defmode });
  setMode(b.dataset.defmode);
  renderSettings();
}));
$('#optGuide').addEventListener('change', (e) => (state = settings.set({ showGuide: e.target.checked })));
$('#deleteAll').addEventListener('click', async () => {
  const n = (await clips.all()).length;
  if (!n) return toast('No clips to delete.');
  if (!(await confirm(`Delete all ${n} clips?`, 'Every Crease Cam clip on this phone will be removed. This can’t be undone.', 'Delete all'))) return;
  await clips.clear(); setLastThumb(''); renderSettings();
});
$('#replayIntro').addEventListener('click', startOnboarding);
$('#familyRow').addEventListener('click', () => { startOnboarding(); showStep('age'); });
$('#restore').addEventListener('click', () => toast('Pro arrives with the App Store version.'));

/* ---------------- global clicks ---------------- */
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-goto],[data-pro],[data-close-sheet],[data-soon],[data-setmode]');
  if (!t) return;
  if (t.dataset.goto) go(t.dataset.goto);
  else if ('pro' in t.dataset) openSheet('proSheet');
  else if ('closeSheet' in t.dataset) closeSheets();
  else if ('soon' in t.dataset) { closeSheets(); toast('Pro arrives with the App Store version.'); }
  else if (t.dataset.setmode && !app.classList.contains('recording')) setMode(t.dataset.setmode);
});
$('#scrim').addEventListener('click', closeSheets);

/* ---------------- boot ---------------- */
setMode(state.onboarded ? state.defMode : state.mode);
renderGuides();
async function seedDemo() {
  if (!DEMO || localStorage.getItem('cc.demoSeeded')) return;
  const day = 864e5, now = Date.now();
  const seed = [['bowl', now - day - 3.6e6], ['bat', now - day - 3.5e6], ['bat', now - day - 3.4e6]];
  for (const [mode, t] of seed) await clips.add({ id: 'demo-' + t, created: Math.round(t), mode, ...DEMO_CLIP[mode] });
  try { localStorage.setItem('cc.demoSeeded', '1'); } catch {}
}
seedDemo().then(() => clips.all()).then(([c]) => setLastThumb(c?.thumb || '')).catch(() => {});
if (!state.onboarded) startOnboarding(); else if (DEMO) startCamera();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// Download the coach while there is signal, so it also works at nets with none.
if (!DEMO && navigator.onLine && !localStorage.getItem('cc.coachReady')) {
  setTimeout(async () => { try { if (await prefetchCoach()) localStorage.setItem('cc.coachReady', '1'); } catch {} }, 8000);
}
