// Where every point between this person's average and 100 goes, and what to do about each. Pure functions.
import * as R from './rank.js'; import * as F from './fixes.js';

// Whole points that still add up to the total: round down, then hand the rest to the largest remainders.
export function whole(values, total) {
  const sum = values.reduce((a, b) => a + b, 0) || 1, v = values.map(x => x / sum * total), o = v.map(Math.floor); let left = total - o.reduce((a, b) => a + b, 0);
  for (const i of v.map((_, i) => i).sort((p, q) => (v[q] - o[q]) - (v[p] - o[p]))) if (left-- > 0) o[i]++; return o;
}
// One night's own missing points. `all` keeps the parts that lost nothing.
export function night(n, all) { const total = 100 - n.value, w = whole(n.marks.parts.map(p => p.lost), total); return { total, list: n.marks.parts.map((p, i) => ({ ...p, n: w[i] })).filter(x => all || x.n).sort((p, q) => q.n - p.n || q.lost - p.lost) }; }
// Seven nights that teach the app most: spread from the worst to the best, recent ones first.
export function pickNights(rows, scores, k = 7) {
  const r = rows.slice(-30).filter(n => scores[n.date] == null).sort((a, b) => a.est - b.est); if (r.length <= k) return r;
  return Array.from({ length: k }, (_, i) => r[Math.round(i / (k - 1) * (r.length - 1))]);
}
/* Every missing point by part, and the cards that win them back. `fixOf` turns a case into its current advice; `tried` holds the ideas already ruled out and the ones picked by hand. */
export function steps(a, fixOf, tried = {}, past = []) {
  const { d, rows } = a; if (!d) return null; const total = 100 - d.score, raw = R.skills(rows, a.age).parts.map(p => ({ id: p.id, label: p.label, pts: d.lost[p.id], win: d.gain[p.id], bits: p.bits || [] })), n = whole(raw.map(x => x.pts), total);
  const list = raw.map((x, i) => { const b = whole(x.bits.map(q => q.lost), n[i]); return { ...x, n: n[i], bits: x.bits.map((q, j) => ({ ...q, n: b[j] })) }; }).filter(x => x.n > 0).sort((p, q) => q.pts - p.pts), plan = F.plan(a, list, fixOf, tried, past);
  return { from: d.score, total, list, ...plan, card: id => plan.cards.find(c => c.parts.some(p => p.id === id)), reach: Math.min(100, Math.round(d.reachable)) };
}
