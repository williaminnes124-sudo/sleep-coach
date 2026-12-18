// The structure of the night: what order the stages came in, how the cycles ran, and what the heart did. Pure functions.
import * as E from './engine.js';
const { mean, median, quantile, clock, hm } = E, M = x => `${Math.round(x)} min`, bpm = x => `${Math.round(x)} bpm`, ok = x => x != null && !Number.isNaN(x);
const seen = new WeakMap(), NAMES = { D: 'deep', L: 'light', R: 'REM', A: 'awake' };

// n.stages is [type, from, to] in minutes after getting into bed. n.vit, if synced, holds heart readings on the same clock.
export function shape(n) {
  if (seen.has(n)) return seen.get(n);
  const st = n.stages, as = st.filter(s => s[0] !== 'A'); if (!as.length) return null;
  const on = as[0][1], end = as.at(-1)[2], span = end - on, amt = (t, a, b) => st.reduce((s, x) => s + (x[0] === t ? Math.max(0, Math.min(x[2], b) - Math.max(x[1], a)) : 0), 0);
  // One period of REM or deep can be broken by a brief stir: join pieces under 15 min apart, ignore scraps under 5 min.
  const runs = t => { const o = []; for (const x of st) if (x[0] === t) { const l = o.at(-1); if (l && x[1] - l.b <= 15) { l.b = x[2]; l.min += x[2] - x[1]; } else o.push({ a: x[1], b: x[2], min: x[2] - x[1] }); } return o.filter(x => x.min >= 5); };
  const R = runs('R'), D = runs('D'), hr = (n.vit?.hr || []).filter(x => x[0] >= on && x[0] < end), hv = (n.vit?.hrv || []).filter(x => x[0] >= on && x[0] < end), heart = (a, b) => { const v = hr.filter(x => x[0] >= a && x[0] < b); return v.length ? mean(v.map(x => x[1])) : null; };
  const cut = [...R.map(r => r.b)]; if (end - (cut.at(-1) ?? on) >= 20 || !cut.length) cut.push(end); else cut[cut.length - 1] = end; // a cycle ends when its REM ends
  let a = on; const cycles = cut.map((b, i) => { const c = { a, b, D: amt('D', a, b), L: amt('L', a, b), R: amt('R', a, b), A: amt('A', a, b), hr: heart(a, b), tail: i >= R.length }; a = b; return c; });
  const full = hr.length >= span / 5 * .7, third = span / 3, hvT = hv.filter(x => x[0] < on + third);
  let low = null; if (full && hr.length > 5) hr.forEach((x, i) => { const v = mean(hr.slice(Math.max(0, i - 2), i + 3).map(q => q[1])); if (!low || v < low.v) low = { v, at: x[0] }; });
  const r = { on, end, span, R, D, cycles, full, hr, deepFirst: amt('D', on, on + 180), remFirst: amt('R', on, on + 180), remLast: amt('R', end - 180, end), remLat: R[0] ? R[0].a - on : null, longR: R.length ? Math.max(...R.map(x => x.min)) : 0, longD: D.length ? Math.max(...D.map(x => x.min)) : 0,
    changes: (as.length - 1) / span * 60, pre: n.vit?.pre ?? null, early: full ? heart(on, on + third) : null, late: full ? heart(end - third, end) : null, low, hrvEarly: hvT.length >= 8 ? mean(hvT.map(x => x[1])) : null,
    lightHr: hr.filter(x => st.some(s => s[0] === 'L' && x[0] + 2.5 >= s[1] && x[0] + 2.5 < s[2])).map(x => x[1]) };
  seen.set(n, r); return r;
}
export const FEATURES = {
  deep: ['Deep sleep', n => n.deep, M], rem: ['REM', n => n.rem, M], light: ['Light sleep', n => n.light, hm], deepFirst: ['Deep sleep in the first three hours', n => shape(n).deepFirst, M], remLat: ['Time from falling asleep to the first REM', n => shape(n).remLat, M],
  remLast: ['REM in the last three hours', n => shape(n).remLast, M], longR: ['Longest stretch of REM', n => shape(n).longR, M], changes: ['Stage changes', n => shape(n).changes, x => `${x.toFixed(1)} an hour`],
  pre: ['Heart rate in the hour before bed', n => shape(n).pre, bpm], early: ['Heart rate in the first third of the night', n => shape(n).early, bpm], late: ['Heart rate in the last third', n => shape(n).late, bpm], low: ['Lowest heart rate', n => shape(n).low?.v, bpm], hrvEarly: ['Heart variability in the first third of the night', n => shape(n).hrvEarly, x => `${Math.round(x)} ms`],
};
// Where a night sits against the 28 before it. "Usual" is the middle 80% of nights.
export function against(rows, i, id) {
  const [label, get, f] = FEATURES[id], v = get(rows[i]), past = rows.slice(Math.max(0, i - 28), i).map(get).filter(ok); if (!ok(v)) return null;
  if (past.length < 10) return { label, v, f, text: f(v), state: 'new' };
  const lo = quantile(past, .1), hi = quantile(past, .9); return { label, v, f, lo, hi, mid: median(past), text: f(v), state: v < lo ? 'low' : v > hi ? 'high' : 'usual' };
}
// Share of light sleep with the heart at or under this person's normal sleeping level. Google's cut-off isn't public.
const calm = rows => { const all = rows.flatMap(n => shape(n)?.full ? shape(n).hr.map(x => x[1]) : []); if (all.length < 300) return () => null; const base = median(all); return n => { const h = shape(n).lightHr; return shape(n).full && h.length > 10 ? h.filter(x => x <= base).length / h.length * 100 : null; }; };

const OUT = [
  { id: 'deep', label: 'deep sleep', unit: 'min', get: n => n.deep, up: 'more deep sleep', down: 'less deep sleep', good: 1, min: 7 }, { id: 'rem', label: 'REM', unit: 'min', get: n => n.rem, up: 'more REM', down: 'less REM', good: 1, min: 9 },
  { id: 'deepFirst', label: 'deep sleep in the first three hours', unit: 'min', get: n => shape(n).deepFirst, up: 'more early deep sleep', down: 'less early deep sleep', good: 1, min: 7 },
  { id: 'early', label: 'heart rate in the first third of the night', unit: 'bpm', get: n => shape(n).early, up: 'higher heart rate early in the night', down: 'lower heart rate early in the night', good: -1, min: 2 },
  { id: 'pre', label: 'heart rate in the hour before bed', unit: 'bpm', get: n => shape(n).pre, up: 'higher heart rate at bedtime', down: 'lower heart rate at bedtime', good: -1, min: 3 },
  { id: 'calm', label: 'light sleep with a low heart rate', unit: '%', get: null, up: 'more light sleep with a low heart rate', down: 'less light sleep with a low heart rate', good: 1, min: 8 },
];
const EXTRA = [{ id: 'asleep', label: 'Time asleep', fmt: 'dur', phrase: 'Longer nights' }, { id: 'pre', label: 'Heart rate at bedtime', fmt: 'bpm', phrase: 'Higher heart rate at bedtime' }, { id: 'awake', label: 'Hours awake before bed', fmt: 'hr', phrase: 'Longer days awake' }];
const skip = (f, o) => f === o || f === 'asleep' && !['rem', 'deep'].includes(o) || f === 'wake' && ['rem', 'deep', 'pre', 'early', 'calm'].includes(o); // lying in is longer sleep; waking late can't change the evening before
const memo = new WeakMap();
export function links(rows) {
  if (memo.has(rows)) return memo.get(rows); if (!rows.length) return [];
  const get = calm(rows), q = rows.filter(n => shape(n)).map((n, i, a) => { const p = a[i - 1]; return { ...n, v: { ...n.v, asleep: n.asleep, pre: shape(n).pre, awake: p && E.dayDiff(n.date, p.date) === 1 ? (n.start - p.end) / 36e5 : null } }; });
  // A late bedtime shortens the night, and a short night has less REM. Judge deep and REM for the length of the night, or every habit just rediscovers that.
  const ma = mean(q.map(n => n.asleep)), va = q.reduce((t, n) => t + (n.asleep - ma) ** 2, 0) || 1, level = f => { const m = mean(q.map(f)), k = q.reduce((t, n) => t + (n.asleep - ma) * (f(n) - m), 0) / va; return n => f(n) - k * (n.asleep - ma); };
  const len = EXTRA.filter(f => f.id === 'asleep'), rest = [...E.FACTORS, ...EXTRA.filter(f => f.id !== 'asleep')], sized = ['deep', 'rem', 'deepFirst'], outs = OUT.map(o => o.id === 'calm' ? { ...o, get } : o);
  const r = E.scan(q, [...len, ...rest], outs.flatMap(o => sized.includes(o.id) ? [{ ...o, raw: true }, { ...o, get: level(o.get) }] : [o]), (f, o, O) => skip(f, o) || (sized.includes(o) && !!O.raw !== (f === 'asleep')), 501); memo.set(rows, r); return r;
}

const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
export const cycleText = (n, c) => `${clock(n.bed + c.a)} to ${clock(n.bed + c.b)}: ${list([['D', c.D], ['L', c.L], ['R', c.R], ['A', c.A]].filter(x => x[1] >= 1).map(([t, v]) => `${Math.round(v)} min ${NAMES[t]}`))}`;
/* Facts about last night's structure and this person's own patterns, worded for the screen. */
export function facts(rows) {
  const F = [], add = (id, text) => F.push({ id, text }), i = rows.length - 1, n = rows[i], s = n && shape(n); if (!s || rows.length < 11) return F;
  const say = id => { const x = against(rows, i, id); if (x?.mid == null) return; add('s_' + id, `${x.label}: ${x.text} last night. Usually ${x.f(x.lo)} to ${x.f(x.hi)}, so ${x.state === 'usual' ? 'this was ordinary' : `this was ${x.state === 'low' ? 'low' : 'high'} for you`}.`); };
  s.cycles.forEach((c, k) => add('cycle_' + (k + 1), `${c.tail ? 'After the last REM' : `Cycle ${k + 1}`}, ${cycleText(n, c)}${c.hr ? `, heart ${bpm(c.hr)}` : ''}.`));
  ['deep', 'rem', 'light', 'deepFirst', 'remLat', 'remLast', 'longR', 'pre', 'early', 'late', 'hrvEarly'].forEach(say);
  if (s.low) { const at = rows.slice(-29, -1).map(x => shape(x)?.low && (shape(x).low.at - shape(x).on) / shape(x).span).filter(ok); add('s_low', `Your heart was slowest, ${bpm(s.low.v)}, around ${clock(n.bed + s.low.at)}, ${Math.round((s.low.at - s.on) / s.span * 100)}% of the way through the night.${at.length > 9 ? ` Usually ${Math.round(median(at) * 100)}%.` : ''}`); }
  const r = rows.map(shape), deep = rows.map(x => x.deep), L = links(rows), d1 = mean(r.map(x => x.deepFirst)) / mean(deep);
  add('p_order', `On an average night ${Math.round(d1 * 100)}% of your deep sleep comes in the first three hours, and ${Math.round(mean(r.map(x => x.remLast)) / mean(rows.map(x => x.rem)) * 100)}% of your REM in the last three.`);
  if (rows.length >= 30 && !L.some(x => x.outcome === 'deep')) add('p_deep_steady', `Your deep sleep stays between ${M(quantile(deep, .1))} and ${M(quantile(deep, .9))} on most nights. Nothing the app has checked clearly moves it.`);
  const miss = rows.filter((x, k) => r[k].remLat > 120), rest = rows.filter((x, k) => r[k].remLat != null && r[k].remLat <= 120); if (miss.length >= 3 && rest.length >= 5) add('p_late_rem', `On ${miss.length} of ${rows.length} nights the tracker saw no REM in the first two hours. Those nights averaged ${M(mean(miss.map(x => x.rem)))} of REM, the others ${M(mean(rest.map(x => x.rem)))}.`);
  const from = {}; rows.forEach(x => x.stages.forEach((q, k) => { const p = x.stages[k - 1]; if (q[0] === 'A' && q[2] - q[1] > 5 && p && x.stages[k + 1]) from[p[0]] = (from[p[0]] || 0) + 1; })); const tot = Object.values(from).reduce((a, b) => a + b, 0); if (tot >= 8) add('p_wake_from', `Of your ${tot} full wake-ups, ${from.L || 0} came out of light sleep, ${from.R || 0} out of REM and ${from.D || 0} out of deep sleep.`);
  const b = n.vit?.resp; if (b?.R && b?.D) add('s_breath', `Breathing last night: ${b.D.toFixed(1)} a minute in deep sleep, ${b.R.toFixed(1)} in REM.`);
  const worn = rows.filter((x, k) => r[k].pre != null).length, synced = rows.filter(x => x.vit).length; if (synced >= 10 && worn < synced * .8) add('p_band', `The band was on for at least half an hour before bed on only ${worn} of ${synced} nights. Wearing it all evening would show how you wind down.`);
  for (const x of L) add('p_' + x.id, linkText(x));
  return F;
}
export const linkText = x => { const k = (v, yes) => x.binary ? (yes ? 'With it' : 'Without it') : `Around ${E.unitLabel(v, x.fmt)}`; return `${x.title}. ${k(x.xB, 0)}: ${E.unitText(x.yB, x.unit)}. ${k(x.xA, 1)}: ${E.unitText(x.yA, x.unit)}. ${x.level === 'solid' ? 'Strong pattern' : 'Could be chance'}, ${x.n} nights.`; };

/* Plain summary for when the AI is off, and for older nights. */
export function story(rows, i) {
  const n = rows[i], s = shape(n), odd = ['deep', 'rem', 'remLat', 'early'].map(k => [k, against(rows, i, k)]).filter(([, x]) => x && ['low', 'high'].includes(x.state));
  if (!odd.length) return against(rows, i, 'deep')?.mid == null ? `${s.R.length} sleep cycles. Deep sleep came mostly early and REM mostly late.` : 'The order and amounts were ordinary for you.';
  const [k, x] = odd[0]; return { deep: `Deep sleep was ${x.state} for you, at ${x.text}.`, rem: `REM was ${x.state} for you, at ${x.text}.`, remLat: `Your first REM came ${x.state === 'high' ? 'late' : 'early'}, ${x.text} after falling asleep.`, early: `Your heart ran ${x.state === 'high' ? 'faster' : 'slower'} than usual early in the night, at ${x.text}.` }[k];
}
export function suggestions(rows, done = []) {
  const y = links(rows).find(q => q.id === 'pre-early'); if (!y || y.effect < 0 || done.includes('quietHour')) return [];
  return [{ id: 'quietHour', part: 'sound', pri: 3.5, title: 'A quiet last hour before bed', change: 'For the hour before bed, sit down, dim the lights and stop work, gaming, problem-solving and exercise.', why: `When your heart is around ${bpm(y.xA)} before bed, it’s still at ${bpm(y.yA)} through the first third of the night. When it’s around ${bpm(y.xB)}, it runs at ${bpm(y.yB)}. Google only counts light sleep as sound when your heart is low and steady.`, short: 'A fast heart at bedtime stays fast for hours.', design: 'paired', normal: 'Do what you normally do.' }];
}
