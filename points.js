// Where every point between this person's average and 100 goes, and what to do about each. Pure functions.
import * as E from './engine.js';
const GROUPS = [['restless', 'Restlessness', ['restless']], ['duration', 'Time asleep', ['duration']], ['sound', 'Sound sleep', ['sound']], ['tts', 'Falling asleep', ['tts']], ['wake', 'Wake-ups', ['interrupt', 'awakenings']], ['other', 'Not placed yet', ['other']]];
const min = x => `${Math.round(x)} min`;

// Whole points that still add up to the total: round down, then hand the rest to the largest remainders.
export function whole(values, total) {
  const sum = values.reduce((a, b) => a + b, 0) || 1, v = values.map(x => x / sum * total), o = v.map(Math.floor); let left = total - o.reduce((a, b) => a + b, 0);
  for (const i of v.map((_, i) => i).sort((p, q) => (v[q] - o[q]) - (v[p] - o[p]))) if (left-- > 0) o[i]++; return o;
}
// One night's own missing points, grouped the same way.
export function night(n) { const total = 100 - Math.round(n.value), v = GROUPS.map(([, , parts]) => parts.reduce((s, p) => s + Math.max(0, n.lost[p] || 0), 0)), w = whole(v, total); return { total, list: GROUPS.map(([id, label], i) => ({ id, label, n: w[i] })).filter(x => x.n).sort((p, q) => (p.id === 'other') - (q.id === 'other') || q.n - p.n) }; }
// Seven nights that teach the app most: spread from the worst to the best, recent ones first.
export function pickNights(rows, scores, k = 7) {
  const r = rows.slice(-30).filter(n => scores[n.date] == null).sort((a, b) => a.est - b.est); if (r.length <= k) return r;
  return Array.from({ length: k }, (_, i) => r[Math.round(i / (k - 1) * (r.length - 1))]);
}
// `fixOf` turns a case into its current advice, so an answer or the AI's view carries through.
export function steps(a, fixOf) {
  const { d, rows, model } = a; if (!d) return null; const r = rows.slice(-28), avg = f => E.mean(r.map(f)), used = new Set(), total = 100 - Math.round(d.score);
  const now = { duration: `You sleep ${E.hm(d.asleep)}. Full marks starts at about 9 hours.`, sound: `${Math.round(avg(n => E.soundOf(n) / n.asleep) * 100)}% of your sleep is sound. Full marks needs about 95%.`, tts: `You take ${min(d.tts)} to settle. Full marks needs 8 or less.`, restless: `You stir for ${min(d.restless)} a night. Full marks needs almost none.`,
    wake: `You’re awake ${min(d.interrupt)} a night. Full marks needs none.`, other: model.n >= 7 ? 'These are left over after matching your real Google scores.' : 'Google marks you lower than the parts this app can measure. It can’t yet tell which part Google is stricter on.' };
  const solve = id => {
    if (id === 'other') return model.n >= 7 ? { title: 'Nothing to fix here yet', do: 'More scores will shrink this.', quiet: true } : { title: 'Add 7 Google scores', do: 'The app compares them with your nights to find where these points go.', scores: true };
    if (id === 'duration' && d.asleep >= 495) return { title: 'Leave this one', do: 'You already sleep plenty. More time in bed could make you more restless.', quiet: true };
    if (id === 'tts' && d.tts <= 12) return { title: 'Leave this one', do: 'You already settle quickly.', quiet: true };
    const c = a.cases.find(c => c.design !== 'none' && !used.has('case-' + c.id) && { wakeups: 'wake', settling: 'tts', heart: 'sound' }[c.id] === id), w = c && fixOf(c); if (w) { used.add('case-' + c.id); return { ...w, sheet: 'case', id: c.id, why: c.because || c.short }; }
    const parts = GROUPS.find(g => g[0] === id)[2], own = a.tips.filter(t => parts.includes(t.part) && !used.has(t.id)), t = id === 'duration' ? own.find(t => /^(earlier|laterWake)$/.test(t.id)) || own[0] : own[0]; if (t) { used.add(t.id); return { title: t.title, do: t.change, sheet: 'tip', id: t.id, why: t.short || '' }; }
    return { title: 'No clear cause yet', do: 'Do the morning check-in each day. It’s how the app finds one.', quiet: true, checkin: true };
  };
  const raw = GROUPS.map(([id, label, parts]) => ({ id, label, pts: parts.reduce((s, p) => s + (d.lost[p] || 0), 0), win: parts.reduce((s, p) => s + (d.gain[p] || 0), 0) })), n = whole(raw.map(x => x.pts), total);
  const list = raw.map((x, i) => ({ ...x, n: n[i], now: now[x.id] })).filter(x => x.n > 0 || x.pts >= .5).sort((p, q) => (p.id === 'other') - (q.id === 'other') || q.pts - p.pts).map(x => ({ ...x, fix: solve(x.id) }));
  return { from: Math.round(d.score), total, list, reach: Math.min(100, Math.round(d.reachable)) };
}
