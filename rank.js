// The Moon score: one mark out of 100 for a night, built to be useful rather than flattering or harsh. Pure functions, no DOM.
// One rule sets every mark: the edge of what experts call good earns 70%, the best of the range earns 100%, and marks fall fast below good, because that's where the harm shows up.
// So a night that meets every guideline scores 70, and the last 30 points are the difference between good and the best there is.
// Points lean towards what changes how you feel and what you can act on. A wristband only guesses stages, so they carry less.
// Published cut-offs are used where they exist (Ohayon 2017, Hirshkowitz 2015, Van Dongen 2003). Where none exist (order, steady hours), `own` says so.
// No study says how many points each part deserves. The split is our judgement, then `tune` moves it towards what matches this person's own mornings.
import { interp, corr, ranks, mean, median, quantile, rng, hm, dayDiff } from './engine.js'; import { shape } from './stages.js';
// asleep: minutes asleep to marks. 70% at the recommended minimum; full marks from the middle of the range.
export const GOOD = .7;
export const AGES = [
  { id: 'teen', label: '14 to 17', rec: '8 to 10', full: 540, asleep: [[360, 0], [420, .35], [480, .7], [540, 1], [600, 1], [660, .7], [720, .5]], deep: [[.05, 0], [.2, .7], [.225, 1]], wakes: [[0, 1], [1, .7], [4, .2], [6, 0]] },
  { id: 'adult', label: '18 to 64', rec: '7 to 9', full: 480, asleep: [[300, 0], [360, .3], [420, .7], [480, 1], [540, 1], [600, .7], [660, .5]], deep: [[.05, 0], [.16, .7], [.18, 1]], wakes: [[0, 1], [1, .7], [4, .2], [6, 0]] },
  { id: 'older', label: '65 and over', rec: '7 to 8', full: 450, asleep: [[300, 0], [360, .3], [420, .7], [450, 1], [480, 1], [540, .7], [600, .5]], deep: [[.05, 0], [.16, .7], [.18, 1]], wakes: [[0, 1], [2, .7], [5, .2], [7, 0]] }];
export const ageOf = id => AGES.find(a => a.id === id) || AGES[1];
export const RANKS = [['S', 90], ['A', 80], ['B', 70], ['C', 60], ['D', 45], ['E', 0]], TOP = RANKS[0][1];
export const rankOf = v => v == null || Number.isNaN(v) ? null : RANKS.find(([, at]) => v >= at - 1e-9)[0];
export const nextOf = v => { const i = RANKS.findIndex(([, at]) => v >= at - 1e-9); return i > 0 ? { rank: RANKS[i - 1][0], at: RANKS[i - 1][1], from: RANKS[i][1] } : null; };
const min = x => `${Math.round(x)} min`, pc = x => Math.round(x * 100) + '%', one = x => String(+x.toFixed(1)), times = k => k === 1 ? 'once' : `${k} times`;

// How far bed and wake times sat from this person's own recent nights.
export function drift(rows, i, n = rows[i]) { const p = rows.slice(Math.max(0, i - 14), i).filter(x => dayDiff(n.date, x.date) <= 28); return p.length < 5 ? null : (Math.abs(n.bed - median(p.map(x => x.bed))) + Math.abs(n.wake - median(p.map(x => x.wake)))) / 2; }
/* The order of the night. Deep sleep belongs early and REM late. A cycle is whole if it reaches REM without a wake-up of over five minutes on the way;
   waking straight after REM does no harm (Ficca 2000), so those don't break one. */
const kept = new WeakMap();
export function flow(n) {
  if (kept.has(n)) return kept.get(n); const h = shape(n); if (!h) return null;
  const cut = [h.on, h.on + h.span / 3, h.on + h.span * 2 / 3, h.end], amt = (t, a, b) => n.stages.reduce((s, x) => s + (x[0] === t ? Math.max(0, Math.min(x[2], b) - Math.max(x[1], a)) : 0), 0);
  const thirds = [0, 1, 2].map(k => Object.fromEntries(['D', 'L', 'R', 'A'].map(t => [t, amt(t, cut[k], cut[k + 1])]))), sum = t => thirds.reduce((s, q) => s + q[t], 0);
  const cyc = h.cycles.filter(c => !c.tail), hurt = c => n.stages.some(s => s[0] === 'A' && s[2] - s[1] > 5 && s[1] > c.a + 5 && s[2] < c.b), broken = cyc.filter(hurt).length;
  const r = { thirds, early: sum('D') ? thirds[0].D / sum('D') : 0, late: sum('R') ? thirds[2].R / sum('R') : 0, cycles: cyc.length, broken, whole: cyc.length - broken }; kept.set(n, r); return r;
}
const THIRD = [[1 / 3, 0], [.5, .7], [.6, 1]];
/* A part is worth `w` points, shared between its bits. Each bit: what is measured, its curve, what full marks take, and what a lower mark takes. */
export const PARTS = [
  { id: 'amount', label: 'Time asleep', w: 30, sure: 'Strong', src: ['need8', 'restrict', 'hours'], own: false, bits: [{ id: 'asleep', label: 'Asleep', s: 1, get: n => n.asleep, show: hm, curve: a => a.asleep, full: a => hm(a.full), up: 1, need: x => `sleep at least ${hm(Math.ceil(x / 5 - 1e-9) * 5)}` }],
    why: a => `Experts recommend ${a.rec} hours at ages ${a.label}. The minimum earns 70%, full marks start at ${hm(a.full)}, and marks drop fast below the minimum.${a.id === 'adult' ? ' Studies put most adults’ real need a little over eight hours.' : ''}`, day: 'Two weeks of six hours or less in bed slowed people as much as up to two nights with no sleep. They hardly noticed.' },
  { id: 'unbroken', label: 'Unbroken sleep', w: 30, sure: 'Strong', src: ['broken', 'refreshed', 'good'], own: false, bits: [
    { id: 'awake', label: 'Awake after falling asleep', s: .5, get: n => n.interrupt + n.restless, show: min, curve: () => [[10, 1], [20, .7], [41, .3], [75, 0]], full: () => '10 min or less', up: 0, need: x => `be awake for ${min(Math.floor(x + 1e-6))} or less in all` },
    { id: 'wakes', label: 'Wake-ups over 5 minutes', s: .5, get: n => n.awakenings, show: one, curve: a => a.wakes, full: () => 'none', up: 0, need: x => Math.floor(x + 1e-6) ? `wake for long no more than ${times(Math.floor(x + 1e-6))}` : 'have no long wake-ups' }],
    why: () => 'Experts call up to 20 minutes awake and one long wake-up good, so that earns 70%. From 41 minutes, or four wake-ups, they no longer call it good. Brief stirs count too.', day: 'Being woken through the night cut good mood by 31%, against 12% for going to bed late. Energy fell too.' },
  { id: 'order', label: 'Sleep order', w: 8, sure: 'Early', src: ['cycles', 'order', 'remclock'], own: true, bits: [
    { id: 'early', label: 'Deep sleep in the first third', s: .35, get: n => flow(n)?.early ?? 0, show: pc, curve: () => THIRD, full: () => '60% or more', up: 1, need: x => `get ${pc(x)} of your deep sleep in the first third` },
    { id: 'late', label: 'REM in the last third', s: .35, get: n => flow(n)?.late ?? 0, show: pc, curve: () => THIRD, full: () => '60% or more', up: 1, need: x => `get ${pc(x)} of your REM in the last third` },
    { id: 'whole', label: 'Whole cycles', s: .3, get: n => flow(n)?.whole ?? 0, show: one, curve: () => [[2, 0], [4, .7], [5, 1]], full: () => '5 or more', up: 1, need: x => `finish ${Math.ceil(x - 1e-6)} whole cycles` }],
    why: () => 'In a healthy night most deep sleep comes first and most REM comes last, over four to six cycles. Nobody has published exact cut-offs, so these are ours. A wristband only estimates stages, so this is worth less than your hours.', day: 'When sleep was broken in the middle of cycles, people remembered less the next morning. Waking between cycles did no harm. No study has shown that order alone changes your energy.' },
  { id: 'deep', label: 'Deep sleep', w: 8, sure: 'Fair', src: ['deeplost', 'good', 'tracker'], own: false, bits: [{ id: 'deep', label: 'Share of your sleep', s: 1, get: n => n.asleep ? n.deep / n.asleep : 0, show: pc, curve: a => a.deep, full: a => a.id === 'teen' ? '23% or more' : '18% or more', up: 1, need: x => `spend ${Math.ceil(x * 100 - 1e-6)}% of your sleep in deep sleep` }],
    why: a => a.id === 'teen' ? 'Experts call 20% to 25% good for teenagers and 5% or less poor. The low end of good earns 70%, and full marks start in the middle.' : `Experts call 16% to 20% good for adults and 5% or less poor. The low end of good earns 70%, and full marks start in the middle.${a.id === 'older' ? ' They set no range for over-65s, so this uses the adult one.' : ''} Fitbits tend to miss some deep sleep.`, day: 'After two nights of disturbed deep sleep people felt sleepier. Their performance changed little.' },
  { id: 'rem', label: 'REM sleep', w: 6, sure: 'Fair', src: ['remlife', 'good', 'alcohol'], own: false, bits: [{ id: 'rem', label: 'Share of your sleep', s: 1, get: n => n.asleep ? n.rem / n.asleep : 0, show: pc, curve: () => [[.1, 0], [.21, .7], [.25, 1], [.3, 1], [.41, .3]], full: () => '25% to 30%', up: 1, need: x => `spend ${Math.ceil(x * 100 - 1e-6)}% of your sleep in REM` }],
    why: () => 'Experts call 21% to 30% good for adults, and 41% or more too much. The low end of good earns 70%. Low REM is linked to worse long-term health, so marks fall below that.', day: 'Research ties low REM to long-term health, not to energy the next day.' },
  { id: 'steady', label: 'Steady hours', w: 12, sure: 'Fair', src: ['regular', 'bedshift'], own: true, wait: 5, bits: [{ id: 'drift', label: 'Away from your usual times', s: 1, get: (n, i, rows) => drift(rows, i, n), show: min, curve: () => [[15, 1], [30, .7], [60, .4], [120, 0]], full: () => '15 min or less', up: 0, need: x => `go to bed and get up within ${min(Math.floor(x + 1e-6))} of your usual times` }],
    why: () => 'Steady sleep times predicted how long people lived better than hours of sleep did. A bedtime 30 minutes late already raised heart rate. Within 30 minutes earns 70%. Nobody has published exact cut-offs, so these are ours.', day: 'A later bedtime than usual goes with a higher heart rate that night and into the next day.' },
  { id: 'settling', label: 'Falling asleep', w: 6, sure: 'Fair', src: ['good', 'busymind'], own: false, bits: [{ id: 'tts', label: 'Time to fall asleep', s: 1, get: n => n.tts, show: min, curve: () => [[15, 1], [30, .7], [46, .3], [75, 0]], full: () => '15 min or less', up: 0, need: x => `settle within ${min(Math.floor(x + 1e-6))}` }],
    why: () => 'Experts call up to 30 minutes good, so that earns 70%. Over 45 minutes they call poor.', day: 'This mostly matters because it eats into your time asleep.' },
];
const clip = x => Math.max(0, Math.min(1, x)), on = (c, x) => clip(interp(c, x));
// The measurement where a rising or falling curve reaches mark m.
function reach(c, m, up) { const p = up ? c.slice(0, c.findIndex(q => q[1] === 1) + 1) : [...c].reverse(); for (let i = 1; i < p.length; i++) if (p[i][1] >= m) { const [a, x] = p[i - 1], [b, y] = p[i]; return a + (b - a) * (m - x) / (y - x || 1); } return p.at(-1)[0]; }
const join = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
export const need = (p, m, A) => join(p.bits.map(b => b.need(reach(b.curve(A), m, b.up))));

// One night, part by part. A part that can't be measured yet is left out and its weight shared around, so nobody is marked down for missing data.
export const BASE = Object.fromEntries(PARTS.map(p => [p.id, p.w]));
export function night(rows, i, age, n = rows[i], w8 = BASE) {
  const A = ageOf(age), raw = PARTS.map(q => ({ ...q, w: w8[q.id] })).map(p => { const bits = p.bits.map(b => { const x = b.get(n, i, rows); return { id: b.id, label: b.label, s: b.s, x, m: x == null ? null : on(b.curve(A), x), text: x == null ? '' : b.show(x), full: b.full(A) }; }); return { p, bits, m: bits.some(b => b.m == null) ? null : bits.reduce((t, b) => t + b.s * b.m, 0) }; });
  const W = raw.filter(q => q.m != null).reduce((t, q) => t + q.p.w, 0), parts = raw.map(({ p, bits, m }) => { const w = p.w / W * 100; return { id: p.id, label: p.label, w: p.w, v: m == null ? null : m * 100, lost: m == null ? 0 : (1 - m) * w, rank: m == null ? null : rankOf(m * 100), bits: bits.map(b => ({ ...b, lost: m == null ? 0 : (1 - b.m) * b.s * w })) }; });
  const exact = 100 - parts.reduce((t, p) => t + p.lost, 0), v = Math.floor(exact + 1e-6); return { date: n.date, parts, exact, v, rank: rankOf(v) }; // always rounded down
}
// The whole app reads `value` and `lost`, so this is where our score takes over. Google's number stays on each night as `google`.
export function remark(rows, age, w = BASE) { return rows.map((n, i) => { const m = night(rows, i, age, n, w); return { ...n, google: n.value, real: n.isActual, isActual: true, value: m.v, est: m.exact, plain: w === BASE ? m.exact : night(rows, i, age).exact, lostG: n.lost, lost: Object.fromEntries(m.parts.map(p => [p.id, p.lost])), marks: m }; }); }
export const weights = rows => { const m = rows.at(-1)?.marks; return m ? Object.fromEntries(m.parts.map(p => [p.id, p.w])) : BASE; };
/* Tuning to one person. The parts that rise and fall with how rested they say they feel are worth more to them.
   It starts at 20 rated mornings and is careful: at least one part must clearly beat chance, early answers move little, no part can lose or gain more than about half,
   and it only updates every ten answers, so scores don't wobble daily. */
export const TUNE = 20;
export function tune(rows, age, logs) {
  const q = rows.map((n, i) => ({ i, f: logs[n.date]?.feel })).filter(x => x.f != null), use = Math.floor(q.length / 10) * 10, off = { w: BASE, n: q.length, used: 0, moved: [] }; if (use < TUNE) return off;
  const r = q.slice(0, use).slice(-120).map(x => ({ f: x.f, m: night(rows, x.i, age).parts })), fit = PARTS.map((p, k) => { const z = r.filter(x => x.m[k].v != null); return z.length < TUNE ? null : Math.max(0, corr(ranks(z.map(x => x.m[k].v)), ranks(z.map(x => x.f))) || 0); });
  if (Math.max(...fit) < 2.6 / Math.sqrt(r.length)) return { ...off, used: use }; const sq = fit.map(x => x * x), sum = sq.reduce((a, b) => a + b, 0); // squared, so the strongest links lead
  const pull = Math.min(.4, use / 200), raw = PARTS.map((p, k) => fit[k] == null ? p.w : Math.max(p.w * .6, Math.min(p.w * 1.6, p.w * (1 - pull) + pull * 100 * sq[k] / sum))), t = raw.reduce((a, b) => a + b, 0), v = raw.map(x => x / t * 100), o = v.map(Math.floor); let left = 100 - o.reduce((a, b) => a + b, 0);
  for (const k of v.map((_, k) => k).sort((a, b) => (v[b] - o[b]) - (v[a] - o[a]))) if (left-- > 0) o[k]++;
  return { w: Object.fromEntries(PARTS.map((p, k) => [p.id, o[k]])), n: q.length, used: use, moved: PARTS.map((p, k) => ({ id: p.id, label: p.label, from: p.w, to: o[k] })).filter(x => x.from !== x.to).sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from)) };
}
// The same night with something changed, marked in its place among the others.
export const redo = (rows, n, x, age) => night(rows, rows.findIndex(q => q.date === n.date), age, { ...n, ...x }, weights([n])).exact;
const third = (r, f) => mean(r.map(f).sort((a, b) => a - b).slice(0, Math.max(3, Math.floor(r.length / 3))));
export function recount(d, rows) { // the 28-night averages, in our points
  if (!d) return null; const r = rows.slice(-28), lost = {}, gain = {}; for (const p of PARTS) { const f = n => n.lost[p.id]; lost[p.id] = mean(r.map(f)); gain[p.id] = Math.max(0, lost[p.id] - third(r, f)); }
  const score = Math.floor(mean(r.map(n => n.value)) + 1e-6); return { ...d, google: d.score, score, lost, gain, reachable: Math.min(100, score + Object.values(gain).reduce((a, b) => a + b, 0)) };
}
// Where each skill stands: the average of recent nights, the next rank, and what a night at that rank takes.
export const SPAN = 28, LEAST = 3;
export function skills(rows, age) {
  const A = ageOf(age), sum = v => { const x = nextOf(v); return { v, rank: rankOf(v), next: x, gap: x ? Math.max(1, Math.ceil(x.at - v - 1e-9)) : 0, fill: x ? (v - x.from) / (x.at - x.from) : 1 }; }, r = rows.slice(-SPAN).map(n => n.marks);
  const parts = PARTS.map((p, k) => {
    const q = r.map(x => x.parts[k]).filter(x => x.v != null), o = { id: p.id, label: p.label, w: r.at(-1)?.parts[k].w ?? p.w, own: p.own, sure: p.sure, src: p.src, why: p.why(A), day: p.day, n: q.length }; if (q.length < LEAST) return { ...o, v: null, locked: (p.wait || 0) + LEAST };
    const s = sum(Math.floor(mean(q.map(x => x.v)) + 1e-6)), aim = s.next || { rank: 'S', at: TOP }, bits = p.bits.map((b, j) => ({ id: b.id, label: b.label, full: b.full(A), x: mean(q.map(x => x.bits[j].x)), text: b.show(mean(q.map(x => x.bits[j].x))), lost: mean(q.map(x => x.bits[j].lost)) }));
    return { ...o, ...s, bits, lost: mean(q.map(x => x.lost)), need: need(p, aim.at / 100, A), hits: q.filter(x => x.v >= aim.at - 1e-9).length, aim: aim.rank };
  });
  return { n: r.length, parts, ...(r.length >= LEAST ? sum(Math.floor(mean(r.map(x => x.v)) + 1e-6)) : { v: r.length ? Math.floor(mean(r.map(x => x.v))) : null, rank: null, next: null, gap: 0, fill: 0 }) };
}
/* A made-up night for the what-if and tonight screens. Anything it can't know (deep, REM, order) stays at this person's average mark. */
export const averages = rows => Object.fromEntries(PARTS.map((p, k) => { const q = rows.slice(-28).map(n => n.marks.parts[k].v).filter(v => v != null); return [p.id, q.length ? mean(q) / 100 : null]; }));
export function imagine(avg, s, age, w8 = BASE) {
  const A = ageOf(age), bit = (id, k, x) => on(PARTS.find(p => p.id === id).bits[k].curve(A), x), m = { ...avg, amount: bit('amount', 0, s.asleep), unbroken: .5 * bit('unbroken', 0, s.awake) + .5 * bit('unbroken', 1, s.wakes), settling: bit('settling', 0, s.tts) }; if (s.off != null && m.steady != null) m.steady = Math.min(m.steady, bit('steady', 0, s.off)); // moving the clock costs marks, staying put changes nothing
  const q = PARTS.filter(p => m[p.id] != null); return q.reduce((t, p) => t + w8[p.id] * m[p.id], 0) / q.reduce((t, p) => t + w8[p.id], 0) * 100;
}

/* ---------- which score is better? ----------
   The untuned score is used here. The tuned one has seen these answers, so it would be marking its own homework.
   Neither score gets to mark itself. The judges are how rested the person felt, and how well the body recovered overnight.
   For every pair of nights, did the score put the better one higher? 50% is guessing. */
export const NEED = 20;
function body(rows) { // heart rate variability up and resting heart rate down, each against this person's own last 28 nights
  const z = (k, i) => { const p = rows.slice(Math.max(0, i - 28), i).map(x => x[k]).filter(x => x != null); if (rows[i][k] == null || p.length < 10) return null; const s = (quantile(p, .75) - quantile(p, .25)) / 1.35; return s ? Math.max(-3, Math.min(3, (rows[i][k] - median(p)) / s)) : null; };
  return rows.map((_, i) => { const a = z('hrv', i), b = z('rhr', i); return a == null || b == null ? null : a - b; });
}
const sign = Math.sign;
export function order(x, y, idx = x.map((_, i) => i)) { let hit = 0, n = 0; for (let a = 0; a < idx.length; a++) for (let b = a + 1; b < idx.length; b++) { const i = idx[a], j = idx[b], t = sign(y[i] - y[j]); if (i === j || !t) continue; n++; const s = sign(x[i] - x[j]); hit += !s ? .5 : s === t ? 1 : 0; } return n ? hit / n : .5; }
export function duel(x, y, t, seed = 7) { // ours, theirs, the truth
  const r = rng(seed), n = t.length, d = [], a = order(x, t), b = order(y, t); for (let k = 0; k < 400; k++) { const id = Array.from({ length: n }, () => Math.floor(r() * n)); d.push(order(x, t, id) - order(y, t, id)); }
  const lo = quantile(d, .025), hi = quantile(d, .975); return { n, ours: a, theirs: b, lo, hi, win: lo > 0 ? 'ours' : hi < 0 ? 'theirs' : 'close' };
}
export function judge(rows, logs) {
  const b = body(rows), real = rows.filter(n => n.real).length >= NEED, one = (id, label, get) => {
    const at = rows.map((n, i) => i).filter(i => get(i) != null && (!real || rows[i].real)).slice(-120); if (at.length < NEED) return { id, label, n: at.length, need: NEED };
    return { id, label, need: NEED, ...duel(at.map(i => rows[i].plain), at.map(i => rows[i].google), at.map(get)) };
  };
  return { real, list: [one('feel', 'How rested you felt', i => logs[rows[i].date]?.feel ?? null), one('body', 'How your heart recovered', i => b[i])] };
}

/* Does a part matter for this person? Their best third of nights on it against their worst third, on how rested they felt and how the heart recovered.
   Seven parts are checked at once, so "clear" needs a 99% range that stays on one side of zero. */
export function effect(rows, logs, id, seed = 11) {
  const b = body(rows), run = get => {
    const q = rows.map((n, i) => ({ m: n.marks.parts.find(p => p.id === id).v, y: get(n, i) })).filter(x => x.m != null && x.y != null).slice(-120), n = q.length; if (n < NEED) return { n, need: NEED };
    q.sort((x, y) => x.m - y.m); const k = Math.floor(n / 3), lo = q.slice(0, k).map(x => x.y), hi = q.slice(-k).map(x => x.y); if (q[k - 1].m >= q[n - k].m) return { n, level: 'same' };
    const r = rng(seed), pick = a => mean(a.map(() => a[Math.floor(r() * a.length)])), d = Array.from({ length: 1000 }, () => pick(hi) - pick(lo)), A = quantile(d, .005), B = quantile(d, .995);
    return { n, lo: mean(lo), hi: mean(hi), d: mean(hi) - mean(lo), level: A > 0 ? 'better' : B < 0 ? 'worse' : 'unclear' };
  };
  return { feel: run(n => logs[n.date]?.feel ?? null), body: run((n, i) => b[i]) };
}
