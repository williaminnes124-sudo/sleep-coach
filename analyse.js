// From saved nights to everything the screens show, in one place, so every screen and test uses the same numbers.
import * as E from './engine.js'; import * as T from './stages.js'; import * as K from './cases.js'; import * as R from './rank.js';
// Which part of our score an older measure belongs to.
const PART = { duration: 'amount', tts: 'settling', restless: 'unbroken', interrupt: 'unbroken', awakenings: 'unbroken', sound: 'deep' }, STEADY = ['steady', 'steadyWake'];
export function analyse({ data, scores = {}, logs = {}, usual = null, age = 'adult', answers = [], past = [] }) {
  const nights = Object.values(data.nights).sort((a, b) => a.date < b.date ? -1 : 1), model = E.calibrate(nights, scores, usual), base = E.buildRows(data, scores, logs, model), tuned = R.tune(base, age, logs), rows = R.remark(base, age, tuned.w);
  const d = R.recount(E.diagnose(base, model), rows), drivers = E.findDrivers(rows, R.PARTS), no = past.filter(p => p.call !== 'works').map(p => p.id);
  const bit = (p, b) => { const q = R.PARTS.find(x => x.id === p).bits.findIndex(x => x.id === b); return rows.slice(-28).map(n => n.marks.parts.find(x => x.id === p).bits[q].lost); }, third = v => Math.max(0, E.mean(v) - E.mean([...v].sort((a, b) => a - b).slice(0, Math.max(3, Math.floor(v.length / 3)))));
  const full = R.ageOf(age).full, hint = d && { ...d, need: full, gain: { duration: d.asleep < full ? Math.max(d.gain.amount, d.lost.amount * Math.min(1, 45 / (full - d.asleep))) : 0, tts: d.gain.settling, restless: third(bit('unbroken', 'awake')), interrupt: third(bit('unbroken', 'awake')) / 2, awakenings: third(bit('unbroken', 'wakes')), sound: d.gain.deep } };
  if (d) { d.gain.amount = Math.max(d.gain.amount, hint.gain.duration); d.reachable = Math.min(100, d.score + Object.values(d.gain).reduce((a, b) => a + b, 0)); }
  const tips = hint ? [...E.suggestions(rows, model, no, { d: hint, drivers }), ...T.suggestions(rows, no)].map(t => ({ ...t, part: STEADY.includes(t.id) ? 'steady' : PART[t.part] || t.part })).sort((x, y) => y.pri - x.pri) : [];
  const cases = K.price(rows, K.find(rows, (n, x) => R.redo(rows, n, x, age))).map(c => K.applyAnswers(c, answers));
  return { cases, tuned, model, rows, age, d, drivers, pats: E.findPatterns(rows), wc: E.wakeCluster(rows), tips };
}
