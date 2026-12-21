// What-if, comparing nights, body signals and tonight's forecast. Pure functions: numbers in, numbers out.
import * as E from './engine.js'; import * as R from './rank.js';
const mean = E.mean, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- what if ----------
   One made-up night, starting from this person's own averages and marked the same way as a real one. Deep, REM and order can't be known ahead, so they stay at this person's average. */
export function base(a) {
  const { d, rows } = a, r = rows.slice(-28), third = f => mean(r.map(f).sort((x, y) => x - y).slice(0, Math.max(3, Math.floor(r.length / 3))));
  const each = d.awakenings ? d.interrupt / d.awakenings : 10, s = { bed: d.bed, wake: d.wake, tts: d.tts, wakes: d.awakenings, restless: d.restless };
  return { s, each, rest: s.wake - s.bed - s.tts - s.wakes * each - s.restless - d.asleep, mid: R.averages(rows), age: a.age, w: R.weights(rows), avg: d.score, best: { tts: third(n => n.tts), wakes: third(n => n.awakenings), restless: third(n => n.restless) } };
}
export const asleep = (b, s) => Math.max(0, s.wake - s.bed - s.tts - s.wakes * b.each - s.restless - b.rest);
const raw = (a, b, s) => { const t = asleep(b, s); return t < 60 ? 0 : R.imagine(b.mid, { asleep: t, awake: s.wakes * b.each + s.restless, wakes: s.wakes, tts: s.tts, off: (Math.abs(s.bed - b.s.bed) + Math.abs(s.wake - b.s.wake)) / 2 }, b.age, b.w); };
// The score of an average night isn't the average score, so the points lost are scaled to make "no change" equal the real average.
export function score(a, b, s) { const k = (100 - b.avg) / Math.max(.5, 100 - raw(a, b, b.s)); return clamp(100 - (100 - raw(a, b, s)) * k, 0, 100); }
// The least change that reaches the target, never asking for more than this person's own best third of nights.
export function easiest(a, b, target = 90) {
  const s = { ...b.s }, can = { bed: [-5, b.s.bed - 90, 1], tts: [-2, Math.min(b.s.tts, b.best.tts), 1], wakes: [-.25, Math.min(b.s.wakes, b.best.wakes), 1.4], restless: [-2, Math.min(b.s.restless, b.best.restless), 1.4] }; let v = score(a, b, s);
  for (let i = 0; i < 160 && v < target; i++) { let top = null; for (const [k, [d, end, effort]] of Object.entries(can)) { if (s[k] + d < end - 1e-6) continue; const q = { ...s, [k]: s[k] + d }, g = (score(a, b, q) - v) / effort; if (!top || g > top.g) top = { g, q }; } if (!top || top.g <= .001) break; Object.assign(s, top.q); v = score(a, b, s); }
  return { s, v, ok: v >= target - .05 };
}

/* ---------- tonight ---------- */
export const nowMin = (d = new Date()) => (d.getHours() * 60 + d.getMinutes() + 720) % 1440; // minutes since noon, like every bedtime in the app
export const until = (bed, d = new Date()) => { const h = d.getHours(); return bed - nowMin(d) + (h >= 4 && h < 12 ? 1440 : 0); };
// A clock time written in the advice, as minutes since noon.
export function timeIn(text = '') { const m = /\b(\d{1,2}):(\d\d) ?(am|pm)\b/i.exec(text); return m ? ((+m[1] % 12 + (m[3].toLowerCase() === 'pm' ? 12 : 0)) * 60 + +m[2] + 720) % 1440 : null; }
export function tonight(a, aim) { const b = base(a), five = x => Math.round(x / 5) * 5, lo = five(Math.min(aim ?? 1e9, b.s.bed) - 90), hi = five(b.s.bed + 120), pts = []; for (let m = lo; m <= hi; m += 5) pts.push({ m, v: score(a, b, { ...b.s, bed: m }), asleep: asleep(b, { ...b.s, bed: m }) }); return { b, lo, hi, pts, wake: b.s.wake, usual: five(b.s.bed) }; }

/* ---------- two nights side by side ---------- */
export function rival(rows, i, kind) {
  if (kind === 'before') return i > 0 ? i - 1 : null; const from = Math.max(0, rows.length - 60), o = rows.map((n, k) => k).filter(k => k !== i && k >= from); if (!o.length) return null;
  return o.reduce((b, k) => (kind === 'worst' ? rows[k].value < rows[b].value : rows[k].value > rows[b].value) ? k : b);
}
const part = (n, k) => n.marks.parts[k], show = p => p.v == null ? '–' : p.id === 'order' ? `${Math.floor(p.v + 1e-6)} of 100` : p.bits[0].text;
export const versus = (x, y) => R.PARTS.map(({ id, label }, k) => ({ id, label, a: show(part(x, k)), b: show(part(y, k)), pts: y.lost[id] - x.lost[id] })).sort((p, q) => Math.abs(q.pts) - Math.abs(p.pts));

/* ---------- body ---------- */
export const BODY = {
  rhr: ['Resting heart rate', x => `${Math.round(x)} bpm`, 'Your heart rate at full rest. Alcohol, illness, heat or a hard day can push it up.'],
  hrv: ['Heart variability', x => `${Math.round(x)} ms`, 'How much the gap between heartbeats varies. Higher than usual often means well rested, lower often means strain.'],
  resp: ['Breathing', x => `${x.toFixed(1)} a min`, 'Breaths a minute while asleep. It barely moves from night to night, so a jump is worth noticing.'],
  spo2: ['Oxygen', x => `${x.toFixed(1)}%`, 'Average oxygen in your blood overnight. A wrist reading is rough.'],
  temp: ['Skin temperature', x => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}°C`, 'Compared with your own baseline. The room, bedding, alcohol or a fever can shift it.'] };
export function body(rows, i) {
  return Object.entries(BODY).map(([id, [label, f]]) => { const v = rows[i][id]; if (v == null) return null; const past = rows.slice(Math.max(0, i - 28), i).map(n => n[id]).filter(x => x != null); if (past.length < 10) return { id, label, v, text: f(v), state: 'new', past };
    const lo = E.quantile(past, .1), hi = E.quantile(past, .9), pad = (hi - lo) * .12; return { id, label, v, text: f(v), lo, hi, past, state: v < lo - pad ? 'low' : v > hi + pad ? 'high' : 'usual' }; }).filter(Boolean);
}

/* ---------- the week ---------- */
export function week(a) {
  const { rows } = a, r = rows.slice(-7), p = rows.slice(-14, -7); if (rows.length < 14) return null;
  const avg = mean(r.map(n => n.value)), was = mean(p.map(n => n.value)), best = r.reduce((b, n) => n.value > b.value ? n : b), worst = r.reduce((b, n) => n.value < b.value ? n : b), sum = t => r.reduce((s, n) => s + n[t], 0);
  const beds = r.map(n => n.bed), why = (x, sign) => R.PARTS.map(({ id, label }, k) => ({ label, show: show(part(x, k)), d: sign * (mean(r.map(n => n.lost[id])) - x.lost[id]) })).sort((q, z) => z.d - q.d)[0];
  return { r, avg, was, best, worst, good: why(best, 1), bad: why(worst, -1), deep: sum('deep'), rem: sum('rem'), asleep: sum('asleep'), swing: Math.max(...beds) - Math.min(...beds), full: r.filter(n => n.value >= 89.5).length };
}
// How far weekend sleep slides from weekday sleep, measured at the middle of the night.
export function weekend(rows) { const mid = n => n.bed + n.inBed / 2, wd = n => [0, 6].includes(new Date(`${n.date}T12:00`).getDay()), r = rows.slice(-56), A = r.filter(wd).map(mid), B = r.filter(n => !wd(n)).map(mid); return A.length < 4 || B.length < 8 ? null : E.median(A) - E.median(B); }
