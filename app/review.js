// Session review: after "End session" you see every ball from that session,
// pick the ones to keep, coach them, and get a short report. Only the chosen
// balls are saved; the long recording is kept until you say it can go.

const BALL_LEN = 4;
export const sessOf = (c) => c.session || c.id;
export const ballsOf = (c) => (c.balls || []).map((b) => (typeof b === 'number' ? { t: b } : b));

// Short form of a coach result, small enough to keep with each ball.
export function verdictOf(r) {
  if (!r) return null;
  const one = (c) => (!c.good ? 'work' : c.mid ? 'ok' : 'good');
  const v = !r.ok ? 'unsure' : one(r);
  const checks = r.ok ? (r.checks || [r]).map((c) => ({ v: one(c), title: c.title, drill: c.drill || '' })) : [];
  return { v, title: r.title, number: r.number || '', drill: r.drill || '', checks };
}
const LABEL = { good: 'Good', ok: 'OK', work: 'Work on', unsure: "Can't tell" };

// Every ball in a session, in the order it was bowled.
export async function sessionItems(clips, id) {
  const all = (await clips.all()).filter((c) => sessOf(c) === id);
  const items = [];
  for (const c of all) {
    if (c.kind === 'ball') items.push({ key: c.id, clip: c, i: null, at: c.created, thumb: c.thumb, coach: c.coach || null });
    else if (!c.reviewed) ballsOf(c).forEach((b, i) => !b.savedId && items.push({ key: `${c.id}@${b.t.toFixed(2)}`, clip: c, i, t: b.t, at: (c.started || c.created - c.duration * 1000) + b.t * 1000, thumb: b.thumb || c.thumb, coach: b.coach || null }));
  }
  items.sort((a, b) => a.at - b.at);
  items.forEach((it, n) => (it.no = it.i === null && it.clip.no ? it.clip.no : n + 1));
  return { items, parts: all.filter((c) => c.kind !== 'ball'), mode: all[0]?.mode || 'bowl', when: Math.min(...all.map((c) => c.created)) };
}

// The report: which balls were good, which to work on, and the one thing to practise.
export function summary(items, modeName) {
  const done = items.filter((it) => it.coach);
  const by = (v) => done.filter((it) => it.coach.v === v).map((it) => it.no);
  const good = by('good'), ok = by('ok'), work = by('work'), unsure = by('unsure');
  const list = (a) => a.join(', ');
  const lines = [];
  if (!done.length) return null;
  lines.push(`<p class="rv-count">${done.length} of ${items.length} balls checked</p>`);
  lines.push(`<div class="rv-bars">${['good', 'ok', 'work', 'unsure'].map((v) => { const n = by(v).length; return n ? `<span class="rv-bar v-${v}" style="flex:${n}">${n}</span>` : ''; }).join('')}</div>`);
  // Group every finding across the balls: each thing to work on, and each thing done well, with its balls.
  const groups = new Map();
  for (const it of done) for (const c of (it.coach.checks?.length ? it.coach.checks : it.coach.v === 'unsure' ? [] : [it.coach])) {
    if (c.v === 'ok') continue;
    const k = c.v + '|' + c.title;
    if (!groups.has(k)) groups.set(k, { v: c.v, title: c.title, drill: c.drill, balls: [] });
    groups.get(k).balls.push(it.no);
  }
  const gs = [...groups.values()].sort((a, b) => (a.v === b.v ? b.balls.length - a.balls.length : a.v === 'work' ? -1 : 1));
  for (const g of gs) lines.push(`<div class="rv-block v-${g.v}"><b>${g.v === 'work' ? 'To work on' : 'Good'}: ${g.title.toLowerCase()}</b><span>Ball${g.balls.length > 1 ? 's' : ''} ${list(g.balls)}</span>${g.v === 'work' && g.drill ? `<em>${g.drill}</em>` : ''}</div>`);
  if (ok.length) lines.push(`<div class="rv-block v-ok"><b>OK, small things</b><span>Balls ${list(ok)}</span></div>`);
  if (unsure.length) lines.push(`<div class="rv-block v-unsure"><b>Couldn't see clearly</b><span>Balls ${list(unsure)}. Make sure all of you is in the picture.</span></div>`);
  if (!work.length && good.length) lines.push(`<p class="rv-note">Nice session. Keep doing what you did on balls ${list(good)}.</p>`);
  lines.push(`<p class="rv-note">${modeName === 'Bowling' ? 'For bowling the coach checks two things: does your body tip sideways as you let go, and how high your bowling arm is.' : 'For batting the coach checks one thing: does your head move sideways as the ball arrives.'} It can't judge line, length, speed or your shots yet, and it can be wrong.</p>`);
  return lines.join('');
}

export function tileHTML(it) {
  const c = it.coach;
  return `${it.thumb ? `<img src="${it.thumb}" alt="">` : ''}<span class="clip-tag ${it.clip.mode}">BALL ${it.no}</span>`
    + `${c ? `<span class="rv-verdict v-${c.v}">${LABEL[c.v]}</span>` : ''}`
    + `<span class="clip-info"><span>${it.i === null ? 'Saved' : ''}</span><span>0:0${BALL_LEN}</span></span>`;
}
export { BALL_LEN, LABEL };
