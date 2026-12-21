// Sleep analysis engine. Pure functions, no DOM, no network.
// Night dates are WAKE dates: the night of Mon->Tue is stored under Tuesday.

export const COMPONENTS = [
  { id: 'duration', label: 'Sleep duration', weight: 50, unit: 'min' },
  { id: 'sound', label: 'Sound sleep', weight: 16, unit: 'min' },
  { id: 'tts', label: 'Time to sound sleep', weight: 10, unit: 'min' },
  { id: 'restless', label: 'Restlessness', weight: 8, unit: 'min' },
  { id: 'interrupt', label: 'Interruptions', weight: 8, unit: 'min' },
  { id: 'awakenings', label: 'Full awakenings', weight: 8, unit: '' },
];
// Google names these six parts and says duration is the majority. It does NOT
// publish weights or curves. The numbers above and below are starting guesses
// that calibrate() adjusts using the real scores the user types in.
const CURVES = {
  duration: [[180, 0], [240, .3], [300, .48], [360, .67], [420, .83], [450, .9], [480, .95], [510, .98], [540, 1]],
  sound: [[.3, 0], [.5, .3], [.65, .55], [.75, .72], [.85, .88], [.95, 1]], // share of time asleep
  tts: [[8, 1], [15, .9], [25, .65], [40, .3], [60, 0]],
  restless: [[.01, 1], [.03, .85], [.06, .55], [.1, .2], [.14, 0]],       // share of time asleep
  interrupt: [[0, 1], [10, .75], [20, .5], [40, .15], [60, 0]],
  awakenings: [[0, 1], [1, .8], [2, .5], [3, .25], [5, 0]],
};
const MIN = 60000;
export const FULL_WAKE_MIN = 5;

export const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN;
export const median = a => quantile(a, .5);
export function quantile(a, q) {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
}
export function interp(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}
export function rng(seed) { // mulberry32
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function addDays(key, n) {
  const d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
export const dayDiff = (a, b) => Math.round((Date.parse(a + 'T12:00Z') - Date.parse(b + 'T12:00Z')) / 864e5);

/* ---------- 1. Google Health API -> nights ---------- */
const offMs = s => (parseFloat(s) || 0) * 1000;
export const dateKey = d => `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;

function session(dp) {
  const s = dp.sleep; if (!s?.interval?.startTime || !s.interval.endTime) return null;
  const off = offMs(s.interval.endUtcOffset ?? s.interval.startUtcOffset);
  const seg = x => ({ t: x.type, a: Date.parse(x.startTime) + off, b: Date.parse(x.endTime) + off });
  const start = Date.parse(s.interval.startTime) + off, end = Date.parse(s.interval.endTime) + off;
  return { start, end, off, staged: s.type === 'STAGES' || (s.stages || []).some(x => x.type === 'DEEP' || x.type === 'REM'),
    main: !!s.metadata?.mainSleep, nap: !!s.metadata?.nap,
    stages: (s.stages || []).map(seg).filter(x => x.b > x.a).sort((x, y) => x.a - y.a),
    short: (s.shortAwakenings || []).map(seg).filter(x => x.b > x.a),
    date: new Date(end).toISOString().slice(0, 10) };
}

// Returns { nights: {date: night}, naps: {date: minutes} }
export function parseSleep(points) {
  const byDate = {};
  for (const p of points) { const s = session(p); if (s) (byDate[s.date] ||= []).push(s); }
  const nights = {}, naps = {};
  for (const [date, list] of Object.entries(byDate)) {
    const len = s => s.end - s.start;
    const main = [...list].sort((x, y) => (y.main - x.main) || (y.staged - x.staged) || len(y) - len(x))[0];
    if (!main.staged || len(main) < 180 * MIN) { naps[date] = list.reduce((m, s) => m + len(s) / MIN, 0); continue; }
    let group = [main], grew = true;
    while (grew) { // a night split in two is one sleep period; the gap counts as awake
      grew = false;
      for (const s of list) if (!group.includes(s) && s.staged) {
        const a = Math.min(...group.map(g => g.start)), b = Math.max(...group.map(g => g.end));
        const gap = Math.max(s.start - b, a - s.end);
        if (gap >= 0 && gap <= 120 * MIN) { group.push(s); grew = true; }
      }
    }
    group.sort((x, y) => x.start - y.start);
    const stages = [];
    group.forEach((g, i) => { if (i) stages.push({ t: 'AWAKE', a: group[i - 1].end, b: g.start }); stages.push(...g.stages); });
    const night = measure(date, group[0].start, group.at(-1).end, stages, group.flatMap(g => g.short));
    if (night) nights[date] = { ...night, off: main.off };
    const rest = list.filter(s => !group.includes(s) && s.start > main.end);
    if (rest.length) naps[date] = rest.reduce((m, s) => m + len(s) / MIN, 0);
  }
  return { nights, naps };
}

const unionMin = segs => {
  let t = 0, end = -Infinity;
  for (const s of [...segs].sort((x, y) => x.a - y.a)) { if (s.b > end) { t += s.b - Math.max(s.a, end); end = s.b; } }
  return t / MIN;
};
const sinceNoon = ms => { const d = new Date(ms); return (d.getUTCHours() * 60 + d.getUTCMinutes() - 720 + 1440) % 1440; };

export function measure(date, start, end, stages, short = []) {
  // join neighbouring pieces of the same stage
  const st = []; for (const s of stages) { const l = st.at(-1); if (l && l.t === s.t && s.a - l.b < MIN) l.b = Math.max(l.b, s.b); else st.push({ ...s }); }
  const asleepSegs = st.filter(s => s.t !== 'AWAKE'); if (!asleepSegs.length) return null;
  const sum = t => st.filter(s => s.t === t).reduce((m, s) => m + (s.b - s.a) / MIN, 0);
  const first = asleepSegs[0].a, last = asleepSegs.at(-1).b;
  const steady = st.find(s => s.t === 'DEEP' || s.t === 'REM' || (s.t === 'LIGHT' && s.b - s.a >= 10 * MIN));
  const mid = st.filter(s => s.t === 'AWAKE' && s.a >= first && s.b <= last);
  const full = mid.filter(s => s.b - s.a > FULL_WAKE_MIN * MIN);
  const brief = [...mid.filter(s => s.b - s.a <= FULL_WAKE_MIN * MIN), ...short.filter(s => s.b - s.a <= FULL_WAKE_MIN * MIN && s.a >= first && s.b <= last)];
  const asleep = asleepSegs.reduce((m, s) => m + (s.b - s.a) / MIN, 0);
  const sound = sum('DEEP') + sum('REM') + st.filter(s => s.t === 'LIGHT' && s.b - s.a >= 10 * MIN).reduce((m, s) => m + (s.b - s.a) / MIN, 0);
  return { date, start, end, bed: sinceNoon(start), wake: sinceNoon(end), inBed: (end - start) / MIN, asleep,
    deep: sum('DEEP'), rem: sum('REM'), light: sum('LIGHT'), sound: Math.min(sound, asleep),
    tts: ((steady ?? asleepSegs[0]).a - start) / MIN, restless: unionMin(brief),
    interrupt: full.reduce((m, s) => m + (s.b - s.a) / MIN, 0), awakenings: full.length,
    wakes: full.map(s => ({ at: sinceNoon(s.a), into: (s.a - first) / (last - first), min: (s.b - s.a) / MIN })),
    stages: st.map(s => [s.t[0], Math.round((s.a - start) / MIN), Math.round((s.b - start) / MIN)]) };
}

/* ---------- 2. Score model ---------- */
// Google also uses heart rate to judge "sound" sleep. Without it, count deep, REM and
// only the long unbroken runs of light sleep, so this part is an approximation.
export const SOLID_LIGHT_MIN = 20;
export const soundOf = n => n.stages ? n.stages.reduce((m, [t, a, b]) => m + (t === 'D' || t === 'R' || (t === 'L' && b - a >= SOLID_LIGHT_MIN) ? b - a : 0), 0) : n.sound;
export function fractions(n) {
  return { duration: interp(CURVES.duration, n.asleep), sound: interp(CURVES.sound, soundOf(n) / n.asleep),
    tts: interp(CURVES.tts, n.tts), restless: interp(CURVES.restless, n.restless / n.asleep),
    interrupt: interp(CURVES.interrupt, n.interrupt), awakenings: interp(CURVES.awakenings, n.awakenings) };
}
const IDS = COMPONENTS.map(c => c.id), each = f => Object.fromEntries(IDS.map(i => [i, f(i)]));
// `p` is how strict each part is marked: 1 is the starting curve, higher is stricter. Full marks stay full marks, so a perfect night is 100.
export const priorModel = () => ({ w: Object.fromEntries(COMPONENTS.map(c => [c.id, c.weight])), p: each(() => 1), b: 0, n: 0, mae: null });
const marks = (f, p) => each(i => Math.pow(Math.max(0, f[i]), p[i])), predict = (m, f) => { const g = marks(f, m.p); return 100 + m.b - IDS.reduce((s, i) => s + m.w[i] * (1 - g[i]), 0); };

function weights(rows, p) { // ridge toward the starting weights, weights never negative
  const prior = priorModel().w, w = { ...prior }, X = rows.map(r => { const g = marks(r.f, p); return each(i => 1 - g[i]); }), y = rows.map(r => 100 - r.y), res = y.map((v, k) => v - IDS.reduce((s, i) => s + w[i] * X[k][i], 0));
  for (let it = 0; it < 80; it++) for (const i of IDS) {
    const lam = 64 / prior[i] ** 2; let num = lam * prior[i], den = lam; X.forEach((x, k) => { num += (res[k] + w[i] * x[i]) * x[i]; den += x[i] ** 2; });
    const v = Math.max(0, num / den), d = v - w[i]; if (d) { X.forEach((x, k) => { res[k] -= d * x[i]; }); w[i] = v; }
  }
  return { w, res, cost: res.reduce((s, e) => s + e * e, 0) + IDS.reduce((s, i) => s + 64 / prior[i] ** 2 * (w[i] - prior[i]) ** 2, 0) };
}
function fit(rows) {
  let best = null, p0 = 1; const go = p => ({ p, ...weights(rows, p) });
  for (const k of [.4, .6, .8, 1, 1.3, 1.6, 2, 2.5, 3.2, 4, 5]) { const t = go(each(() => k)); if (!best || t.cost < best.cost) { best = t; p0 = k; } }
  if (rows.length >= 20) { const pen = p => 12 * IDS.reduce((s, i) => s + Math.log(p[i] / p0) ** 2, 0); // enough nights to let parts differ
    for (let r = 0; r < 3; r++) for (const i of IDS) for (const k of [.7, 1.4]) { const p = { ...best.p, [i]: Math.min(8, Math.max(.2, best.p[i] * k)) }, t = go(p); if (t.cost + pen(p) < best.cost + pen(best.p) - 1) best = t; } }
  return { w: best.w, p: best.p, b: -best.res.reduce((s, e) => s + e, 0) / (rows.length + 5) };
}
// Before there are enough real scores, mark every part equally more strictly (or gently)
// until the average matches what the person says Google Health usually shows.
export function calibrate(nights, scores, usual = null) {
  const rows = nights.filter(n => scores[n.date] != null).map(n => ({ f: fractions(n), y: scores[n.date] }));
  if (rows.length < 7) {
    const recent = nights.slice(-28).map(fractions), has = usual != null && recent.length, m = priorModel(), at = k => ({ ...m, p: each(() => k) });
    if (!rows.length && !has) return { ...m, anchored: false };
    const gap = k => { const q = at(k), off = rows.map(r => r.y - predict(q, r.f)); if (has) { const o = usual - mean(recent.map(f => predict(q, f))); off.push(o, o, o); } return mean(off); };
    let lo = .1, hi = 8; for (let i = 0; i < 40; i++) { const k = Math.sqrt(lo * hi); gap(k) < 0 ? lo = k : hi = k; } const k = Math.sqrt(lo * hi);
    return { ...at(k), b: Math.abs(gap(k)) < .05 ? 0 : gap(k), n: rows.length, anchored: true };
  }
  const K = Math.min(8, rows.length), errs = []; for (let k = 0; k < K; k++) { const m = fit(rows.filter((_, i) => i % K !== k)); rows.forEach((r, i) => { if (i % K === k) errs.push(Math.abs(r.y - predict(m, r.f))); }); }
  return { ...fit(rows), n: rows.length, mae: mean(errs), anchored: true };
}
export function scoreNight(n, model, actual) {
  const f = fractions(n), g = marks(f, model.p), lost = each(i => model.w[i] * (1 - g[i])), est = Math.max(0, Math.min(100, predict(model, f))), value = actual ?? est;
  // Points the six parts don't account for stay visible as "other" instead of being blamed on a part.
  const total = Object.values(lost).reduce((a, x) => a + x, 0), gap = 100 - value;
  if (total > gap) for (const id in lost) lost[id] *= gap / total;
  // A real score a little below the estimate is ordinary estimating error: share it out. A big miss stays visible.
  else if (actual != null && total) { const k = Math.min(1.35, gap / total); for (const id in lost) lost[id] *= k; }
  lost.other = Math.max(0, gap - IDS.reduce((s, i) => s + lost[i], 0)); if (lost.other < 1e-6) lost.other = 0;
  return { est, value, isActual: actual != null, lost, f };
}

/* ---------- 3. Build one tidy table ---------- */
export const HABITS = [
  { id: 'caffeine', label: 'Caffeine after 2pm' }, { id: 'alcohol', label: 'Alcohol' }, { id: 'lateMeal', label: 'Big meal within 3h of bed' },
  { id: 'screens', label: 'Phone in bed' }, { id: 'stress', label: 'Stressed or wired' }, { id: 'warmRoom', label: 'Room felt warm' },
];
export function buildRows(data, scores, logs, model) {
  const wound = Object.keys(logs).filter(k => logs[k].wind).sort()[0]; // nights before the first wind-down don't count as "without"
  const nights = Object.values(data.nights).sort((a, b) => a.date < b.date ? -1 : 1);
  return nights.map((n, i) => {
    const day = addDays(n.date, -1), prev = nights.slice(Math.max(0, i - 14), i).map(x => x.bed);
    const ex = (data.exercise || []).filter(e => e.date === day), lastEx = ex.length ? Math.max(...ex.map(e => e.end)) : null;
    const v = { bed: n.bed, wake: n.wake, steps: data.steps?.[day] ?? null, exercise: data.exercise ? ex.reduce((s, e) => s + e.min, 0) : null,
      exGap: lastEx != null ? (n.start - lastEx) / 3600000 : null, nap: data.nights ? (data.naps?.[day] ?? 0) : null,
      bedShift: prev.length >= 5 ? Math.abs(n.bed - median(prev)) : null };
    const log = logs[n.date]; for (const h of HABITS) v['h_' + h.id] = log?.habits ? (log.habits.includes(h.id) ? 1 : 0) : null; v.wind = wound && n.date >= wound ? (log?.wind ? 1 : 0) : null;
    return { ...n, ...scoreNight(n, model, scores[n.date]), v, hrv: data.hrv?.[n.date] ?? null, rhr: data.rhr?.[n.date] ?? null,
      spo2: data.spo2?.[n.date] ?? null, resp: data.resp?.[n.date] ?? null, temp: data.temp?.[n.date] ?? null };
  });
}

/* ---------- 4. What moves this person's score ---------- */
export const FACTORS = [
  { id: 'bed', label: 'Bedtime', hi: 'later', lo: 'earlier', fmt: 'clock' }, { id: 'bedShift', label: 'Bedtime shifting around', hi: 'most shifted', lo: 'steadiest', fmt: 'min' },
  { id: 'wake', label: 'Wake time', hi: 'later', lo: 'earlier', fmt: 'clock' }, { id: 'steps', label: 'Steps the day before', hi: 'most active', lo: 'least active', fmt: 'int' },
  { id: 'exercise', label: 'Exercise minutes', hi: 'most exercise', lo: 'least exercise', fmt: 'min' }, { id: 'exGap', label: 'Gap between exercise and bed', hi: 'longest gap', lo: 'shortest gap', fmt: 'hr' },
  { id: 'nap', label: 'Naps', hi: 'longest nap', lo: 'no nap', fmt: 'min' },
  ...HABITS.map(h => ({ id: 'h_' + h.id, label: h.label, binary: true })), { id: 'wind', label: 'Wind-down in the app', binary: true },
];
export const ranks = a => { const s = a.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), r = Array(a.length);
  for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; for (let k = i; k < j; k++) r[s[k][1]] = (i + j - 1) / 2; i = j; } return r; };
export const corr = (x, y) => { const mx = mean(x), my = mean(y); let a = 0, b = 0, c = 0; for (let i = 0; i < x.length; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; } return b && c ? a / Math.sqrt(b * c) : 0; };
const tried = new Map(); // the same comparison gives the same answer, so don't reshuffle it after every tap
function permP(x, y, stat, seed, N = 1500) {
  const key = `${seed}|${N}|${x}|${y}`; if (tried.has(key)) return tried.get(key); if (tried.size > 800) tried.clear();
  const v = shuffleP(x, y, stat, seed, N); tried.set(key, v); return v;
}
function shuffleP(x, y, stat, seed, N) {
  const r = rng(seed), obs = Math.abs(stat(x, y)), z = [...y]; let hit = 0;
  for (let k = 0; k < N; k++) { for (let i = z.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [z[i], z[j]] = [z[j], z[i]]; } if (Math.abs(stat(x, z)) >= obs - 1e-9) hit++; }
  return (hit + 1) / (N + 1);
}
const diff01 = (x, y) => { let a = 0, n = 0, b = 0, m = 0; for (let i = 0; i < x.length; i++) if (x[i]) { a += y[i]; n++; } else { b += y[i]; m++; } return a / n - b / m; };

// Habits travel with late nights (drinks on a Saturday). Remove the straight-line
// effect of bedtime first, so a habit is not blamed for a late night.
function levelBedtime(rows) {
  if (rows.length < 12) return rows;
  const bed = rows.map(r => r.bed), mb = mean(bed), sx = bed.reduce((s, b) => s + (b - mb) ** 2, 0) || 1;
  const flat = get => { const y = rows.map(get), my = mean(y), k = bed.reduce((s, b, i) => s + (b - mb) * (y[i] - my), 0) / sx; return y.map((v, i) => v - k * (bed[i] - mb)); };
  const val = flat(r => r.value), parts = Object.fromEntries(COMPONENTS.map(c => [c.id, flat(r => r.lost[c.id])]));
  return rows.map((r, i) => ({ ...r, value: val[i], lost: Object.fromEntries(COMPONENTS.map(c => [c.id, parts[c.id][i]])) }));
}

export function findDrivers(rows, parts = COMPONENTS) {
  const out = [];
  FACTORS.forEach((F, k) => {
    let r = rows.filter(x => x.v[F.id] != null); if (F.binary) r = levelBedtime(r);
    const x = r.map(q => q.v[F.id]), y = r.map(q => q.value);
    let A, B; // A = "high"/yes nights, B = "low"/no nights
    if (F.binary) { A = r.filter(q => q.v[F.id]); B = r.filter(q => !q.v[F.id]); if (A.length < 4 || B.length < 4 || r.length < 12) return out.push({ ...F, n: r.length, level: 'need', yes: A.length, no: B.length }); }
    else { const distinct = new Set(x.map(q => Math.round(q))).size; if (r.length < 14 || distinct < 5) return out.push({ ...F, n: r.length, level: 'need' });
      const s = [...r].sort((p, q) => p.v[F.id] - q.v[F.id]), t = Math.max(4, Math.floor(r.length / 3)); B = s.slice(0, t); A = s.slice(-t); }
    const p = F.binary ? permP(x, y, diff01, 11 + k) : permP(ranks(x), ranks(y), corr, 11 + k);
    const effect = mean(A.map(q => q.value)) - mean(B.map(q => q.value));
    const part = parts.map(c => ({ id: c.id, label: c.label, d: mean(B.map(q => q.lost[c.id])) - mean(A.map(q => q.lost[c.id])) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
    out.push({ ...F, n: r.length, p, effect, part, avgA: mean(A.map(q => q.value)), avgB: mean(B.map(q => q.value)), xA: mean(A.map(q => q.v[F.id])), xB: mean(B.map(q => q.v[F.id])), nA: A.length, nB: B.length });
  });
  // Testing many factors guarantees flukes, so "solid" needs a Benjamini-Hochberg pass at 5%.
  const t = out.filter(d => d.p != null).sort((a, b) => a.p - b.p); let cut = 0;
  t.forEach((d, i) => { if (d.p <= .05 * (i + 1) / t.length) cut = i + 1; });
  t.forEach((d, i) => { d.level = i < cut && Math.abs(d.effect) >= 1.5 ? 'solid' : d.p < .05 && Math.abs(d.effect) >= 1.5 ? 'maybe' : 'none'; });
  return [...t, ...out.filter(d => d.p == null)];
}

/* ---------- 5. Why not 90, and the way there ---------- */
export function requiredAsleep(target, lostOther, model) { // minutes asleep needed if every other part stays as it is
  const f = 1 - (100 - target - lostOther) / (model.w.duration || 1); if (f > 1) return null;
  for (let m = 240; m <= 540; m += 5) if (interp(CURVES.duration, m) ** model.p.duration >= f) return m;
  return null;
}
export function diagnose(rows, model, target = 90) {
  const r = rows.slice(-28); if (r.length < 5) return null;
  const avg = id => mean(r.map(x => x[id])), score = mean(r.map(x => x.value)), lost = {}, gain = {}, best = {};
  for (const c of COMPONENTS) {
    lost[c.id] = mean(r.map(x => x.lost[c.id]));
    const top = r.map(x => x.lost[c.id]).sort((a, b) => a - b).slice(0, Math.max(3, Math.floor(r.length / 3)));
    gain[c.id] = Math.max(0, lost[c.id] - mean(top)); best[c.id] = mean(top);
  }
  // Sleeping longer is a scheduling choice, so credit up to 45 extra minutes even if never tried.
  const asleep = avg('asleep'), goal = Math.min(Math.max(asleep, 510), asleep + 45);
  gain.duration = Math.max(gain.duration, model.w.duration * (interp(CURVES.duration, goal) ** model.p.duration - interp(CURVES.duration, asleep) ** model.p.duration));
  lost.other = mean(r.map(x => x.lost.other));
  const other = 100 - score - lost.duration;
  const need = requiredAsleep(target, other, model), eff = avg('asleep') / avg('inBed');
  const order = COMPONENTS.map(c => c.id).sort((a, b) => gain[b] - gain[a]);
  let at = score; const path = [];
  for (const id of order) { if (gain[id] < .5) continue; at += gain[id]; path.push({ id, gain: gain[id], at: Math.min(100, at) }); }
  const maxIfPerfectDur = 100 - other;
  return { n: r.length, score, lost, gain, best, order, path, reachable: score + Object.values(gain).reduce((a, b) => a + b, 0), need, eff, other, maxIfPerfectDur,
    asleep, inBed: avg('inBed'), bed: median(r.map(x => x.bed)), wake: median(r.map(x => x.wake)), tts: avg('tts'), restless: avg('restless'), interrupt: avg('interrupt'), awakenings: avg('awakenings'),
    nights90: rows.filter(x => x.value >= 89.5).length, total: rows.length };
}
export function wakeCluster(rows) { // does this person wake at the same clock time again and again?
  const r = rows.slice(-42), w = r.flatMap(n => n.wakes.map(x => ({ ...x, date: n.date }))); if (r.length < 10 || w.length < 5) return null;
  let top = { n: 0 };
  for (let s = 480; s < 1260; s += 15) { const nights = new Set(w.filter(x => x.at >= s && x.at < s + 60).map(x => x.date)).size; if (nights > top.n) top = { n: nights, from: s }; }
  const expected = w.length * 60 / mean(r.map(n => n.inBed)), late = w.filter(x => x.into >= 2 / 3).reduce((s, x) => s + x.min, 0) / w.reduce((s, x) => s + x.min, 0);
  return { ...top, of: r.length, share: top.n / r.length, clustered: top.n >= 5 && top.n / r.length >= .3 && top.n >= 2 * expected, lateShare: late, total: w.length, list: w };
}
export function bedWindows(rows) { // average result by half-hour of bedtime
  const b = {}; for (const r of rows) (b[Math.floor(r.bed / 30) * 30] ||= []).push(r);
  return Object.entries(b).map(([k, v]) => ({ from: +k, n: v.length, score: mean(v.map(x => x.value)), asleep: mean(v.map(x => x.asleep)), tts: mean(v.map(x => x.tts)) })).filter(x => x.n >= 3).sort((a, c) => a.from - c.from);
}
export function bestVsRest(rows) {
  if (rows.length < 16) return null;
  const s = [...rows].sort((a, b) => b.value - a.value), k = Math.max(4, Math.round(rows.length / 4)), A = s.slice(0, k), B = s.slice(k);
  const m = (g, f) => { const v = g.map(f).filter(x => x != null); return v.length >= 3 ? mean(v) : null; };
  const defs = [['Score', x => x.value, 'int'], ['In bed at', x => x.bed, 'clock'], ['Up at', x => x.wake, 'clock'], ['Time asleep', x => x.asleep, 'dur'], ['Time to sound sleep', x => x.tts, 'min'],
    ['Restless', x => x.restless, 'min'], ['Full awakenings', x => x.awakenings, 'dec'], ['Steps the day before', x => x.v.steps, 'int'], ['Heart rate variability', x => x.hrv, 'ms'], ['Resting heart rate', x => x.rhr, 'bpm']];
  return { k, rows: defs.map(([label, f, fmt]) => ({ label, fmt, best: m(A, f), rest: m(B, f) })).filter(x => x.best != null && x.rest != null) };
}
export function healthFlags(rows) {
  const r = rows.slice(-14), out = [], low = r.filter(x => x.spo2 != null && x.spo2 < 93).length;
  if (low >= 3) out.push(`Your average overnight oxygen was under 93% on ${low} of the last ${r.length} nights. Wrist readings can be wrong, but this is worth showing a doctor, especially if you snore or wake up tired. No habit change fixes a breathing problem.`);
  if (r.length >= 10 && mean(r.map(x => x.awakenings)) >= 4) out.push('You have averaged four or more full awakenings a night for two weeks. If you also snore, gasp or feel sleepy in the day, ask a doctor about sleep apnea.');
  return out;
}

/* ---------- 6. Choose one change, then test it ---------- */
export const clock = m => { const t = Math.round((m + 720) % 1440), h = Math.floor(t / 60) % 24, mm = String(t % 60).padStart(2, '0'); return `${h % 12 || 12}:${mm} ${h < 12 ? 'am' : 'pm'}`; };
const r5 = m => Math.round(m / 5) * 5;

/* Links between one factor and one measured part of the night. These use Google's raw
   measurements, so they hold up even while the score itself is still an estimate. */
export const OUTCOMES = [
  { id: 'restless', part: 'restless', label: 'restlessness', unit: 'min/h', get: r => r.restless / r.asleep * 60, up: 'more restless', down: 'calmer', good: -1, min: .4 },
  { id: 'tts', part: 'tts', label: 'time to settle', unit: 'min', get: r => r.tts, up: 'slower to settle', down: 'quicker to settle', good: -1, min: 3 },
  { id: 'awake', part: 'interrupt', label: 'time awake in the night', unit: 'min', get: r => r.interrupt, up: 'more time awake', down: 'less time awake', good: -1, min: 3 },
  { id: 'asleep', part: 'duration', label: 'time asleep', unit: 'dur', get: r => r.asleep, up: 'longer sleep', down: 'shorter sleep', good: 1, min: 15 },
];
const PHRASE = { bed: 'Later bedtimes', wake: 'Later wake-ups', bedShift: 'Bedtimes away from your usual', steps: 'More active days', exercise: 'More exercise', exGap: 'Exercising earlier in the day', nap: 'Longer naps' };
const TIMING = ['bed', 'wake', 'bedShift'];
const flatten = (y, x) => { const mx = mean(x), my = mean(y), v = mean(x.map(q => (q - mx) ** 2)), k = v ? mean(x.map((q, i) => (q - mx) * (y[i] - my))) / v : 0; return y.map((q, i) => q - k * (x[i] - mx)); };
const memo = new WeakMap();
// Compare the highest and lowest third of nights on each factor, for each outcome, then correct for how many links were tried.
export function scan(rows, factors, outcomes, skip, seed) {
  const out = [];
  factors.forEach((F, k) => outcomes.forEach((O, j) => {
    if (skip(F.id, O.id, O)) return;
    const r = rows.filter(q => q.v[F.id] != null && O.get(q) != null); let x = r.map(q => q.v[F.id]), y = r.map(O.get), A, B;
    if (F.binary) { y = flatten(y, r.map(q => q.bed)); A = r.map((_, i) => i).filter(i => x[i]); B = r.map((_, i) => i).filter(i => !x[i]); if (A.length < 5 || B.length < 5 || r.length < 14) return; }
    else { if (r.length < 20 || new Set(x.map(q => Math.round(q))).size < 5) return; const o = r.map((_, i) => i).sort((a, b) => x[a] - x[b]), t = Math.floor(r.length / 3); B = o.slice(0, t); A = o.slice(-t); }
    const at = (a, i) => mean(i.map(q => a[q])), effect = at(y, A) - at(y, B);
    out.push({ id: F.id + '-' + O.id, factor: F.id, outcome: O.id, part: O.part, binary: !!F.binary, n: r.length, effect, yA: at(y, A), yB: at(y, B), xA: at(x, A), xB: at(x, B), fmt: F.fmt, unit: O.unit, good: effect * O.good > 0,
      p: F.binary ? permP(x, y, diff01, seed + k * 7 + j, 4000) : permP(ranks(x), ranks(y), corr, seed + k * 7 + j, 4000), big: Math.abs(effect) >= O.min, title: `${F.phrase || PHRASE[F.id] || F.label}: ${effect > 0 ? O.up : O.down}`, outcomeLabel: O.label });
  }));
  // Many links are tested, so a fixed p < .05 would turn up flukes. Benjamini-Hochberg: 5% for strong, 15% for possible.
  out.sort((a, b) => a.p - b.p); let s = 0, m = 0; out.forEach((d, i) => { if (d.p <= .05 * (i + 1) / out.length) s = i + 1; if (d.p <= .15 * (i + 1) / out.length) m = i + 1; });
  const seen = new Set(); return out.map((d, i) => ({ ...d, level: !d.big ? 'none' : i < s ? 'solid' : i < m ? 'maybe' : 'none' })).filter(d => d.level !== 'none')
    .filter(d => { if (!TIMING.includes(d.factor)) return true; if (seen.has(d.outcome)) return false; return seen.add(d.outcome); }); // bedtime and wake time move together: keep the strongest
}
export function findPatterns(rows) { // a lie-in is longer sleep by definition, so timing is not linked to time asleep
  if (!memo.has(rows)) memo.set(rows, scan(rows, FACTORS, OUTCOMES, (f, o) => o === 'asleep' && TIMING.includes(f), 101)); return memo.get(rows);
}
export const unitLabel = (v, f) => f === 'clock' ? clock(v) : f === 'dur' ? hm(v) : f === 'bpm' ? `${Math.round(v)} bpm` : f === 'hr' ? `${v.toFixed(1)} h` : f === 'int' ? `${Math.round(v / 100) * 100}` : `${Math.round(v)} min`;
export const unitText = (v, u) => u === 'dur' ? hm(v) : u === 'bpm' || u === 'ms' ? `${Math.round(v)} ${u}` : u === '%' ? `${Math.round(v)}%` : u === 'min/h' ? `${v.toFixed(1)} min an hour` : `${Math.round(v)} min`;
export function suggestions(rows, model, done = [], { d = diagnose(rows, model), drivers } = {}) {
  if (!d) return [];
  const pats = findPatterns(rows), wr = pats.find(x => x.factor === 'wake' && x.outcome === 'restless' && x.effect > 0), bt = pats.find(x => x.factor === 'bed' && x.outcome === 'tts' && x.effect < 0);
  const drv = drivers || findDrivers(rows), wc = wakeCluster(rows), S = [], add = (id, part, pri, title, change, why, design = 'paired', normal = 'Do what you normally do.') => S.push({ id, part, pri, title, change, why, design, normal, short: id === 'steadyWake' && wr ? `You’re about ${Math.round(wr.effect / wr.yB * 100)}% more restless on nights you sleep in.` : id === 'notEarly' ? `You settle about ${Math.round(-bt.effect)} minutes quicker on later bedtimes.` : '' });
  const D = id => drv.find(x => x.id === id), g = d.gain, hit = x => x && (x.level === 'solid' || x.level === 'maybe'), boost = x => x.level === 'solid' ? 4 : 1.5;
  // Alcohol is tested as a block, so the app never schedules a drinking night.
  const swaps = { caffeine: ['No caffeine after noon', 'Have your last caffeine before noon.'], alcohol: ['No alcohol', 'Skip alcohol this evening.'], lateMeal: ['Earlier dinner', 'Finish your last big meal at least 3 hours before bed.'], screens: ['Phone out of the bedroom', 'Charge your phone in another room.'], stress: ['Ten-minute brain dump', 'About 2 hours before bed, spend 10 minutes writing down worries and tomorrow\'s plan. Then close the notebook.'], warmRoom: ['Cooler room', 'Set the room about 2°C (4°F) cooler than usual, or drop one layer of bedding.'] };
  for (const h of HABITS) { const x = D('h_' + h.id); if (hit(x) && x.effect < 0) add(h.id, x.part.id, Math.abs(x.effect) + boost(x), swaps[h.id][0], swaps[h.id][1], `Nights when you logged “${h.label.toLowerCase()}” averaged ${x.avgA.toFixed(0)}. Nights without it averaged ${x.avgB.toFixed(0)}, after allowing for bedtime. Most of the gap is ${x.part.label.toLowerCase()}.`, h.id === 'alcohol' ? 'block' : 'paired'); }
  const ttsBed = d.n >= 10 ? corr(ranks(rows.slice(-28).map(x => x.bed)), ranks(rows.slice(-28).map(x => x.tts))) : 0;
  if (g.duration >= 1.5 && d.asleep < 500) {
    const more = Math.min(45, Math.max(15, r5(((d.need ?? 510) - d.asleep) / d.eff))), bed = r5(d.bed - more);
    if (ttsBed < -.45 && d.tts > 20) add('laterWake', 'duration', g.duration + 1, `Stay in bed until ${clock(r5(d.wake + more))}`, `Keep your usual bedtime and move your wake time to ${clock(r5(d.wake + more))}.`, `You average ${hm(d.asleep)} asleep. Going to bed earlier makes you lie awake longer, so add the time in the morning.`, 'block');
    else add('earlier', 'duration', g.duration + 1, `Lights out by ${clock(bed)}`, `Be in bed with lights out by ${clock(bed)}, and keep your normal wake time.`, `You spend ${hm(d.inBed)} in bed and sleep ${hm(d.asleep)} of it. ${more} more minutes in bed is your simplest gain.`, 'block');
  }
  const sh = D('bedShift'); if (hit(sh) && sh.effect < 0) add('steady', sh.part.id, Math.abs(sh.effect) + boost(sh), `Same bedtime, ${clock(r5(d.bed))}`, `Be in bed within 20 minutes of ${clock(r5(d.bed))}, weekends too.`, `Your steadiest nights averaged ${sh.avgB.toFixed(0)}. Your most shifted nights averaged ${sh.avgA.toFixed(0)}.`, 'block');
  const eg = D('exGap'); if (hit(eg) && eg.effect > 0) add('exEarly', eg.part.id, Math.abs(eg.effect) + boost(eg), 'Finish exercise 4 hours before bed', 'If you exercise today, finish at least 4 hours before bed.', `Your score is higher when exercise ends well before bed (${eg.avgA.toFixed(0)} against ${eg.avgB.toFixed(0)}).`);
  if (wc?.clustered) add('sameTime', 'interrupt', g.interrupt + g.awakenings + 2, `Block the ${clock(wc.from + 30)} wake-up`, 'Use blackout curtains or an eye mask, plus earplugs. Check whether heating, pets, deliveries or a partner\'s alarm start around then.', `You woke between ${clock(wc.from)} and ${clock(wc.from + 60)} on ${wc.n} of ${wc.of} nights. A repeating clock time can point to something around you, like light, noise or heating.`);
  else if (g.interrupt + g.awakenings >= 1.5) add('fluids', 'interrupt', g.interrupt + g.awakenings, 'Stop drinking 2½ hours before bed', 'Have your last drink 2½ hours before bed and use the bathroom right before lights out.', `You average ${d.awakenings.toFixed(1)} full awakenings and ${d.interrupt.toFixed(0)} minutes awake in the night, at no fixed time.`);
  if (g.restless + g.sound >= 1) add('cool', 'restless', g.restless + g.sound * .5, 'Cooler room', swaps.warmRoom[1], `You average ${d.restless.toFixed(0)} restless minutes a night. Warmth is a common cause and quick to test.`);
  if (d.tts > 20 && g.tts >= 1) add('windDown', 'tts', g.tts, ttsBed < -.45 ? 'Go to bed only when sleepy' : 'Hot shower 90 minutes before bed', ttsBed < -.45 ? 'Wait until your eyes are heavy before getting in bed. Keep your normal wake time.' : 'Take a 10-minute hot shower about 90 minutes before bed, then keep the lights low.', `You take ${d.tts.toFixed(0)} minutes on average to reach sound sleep.${ttsBed < -.45 ? ' It takes longer on the nights you go to bed early.' : ''}`);
  const w28 = rows.slice(-28).map(x => x.wake), spread = quantile(w28, .9) - quantile(w28, .1);
  if (bt && d.asleep >= 470) { const t = clock(r5(d.bed) + 15); add('notEarly', 'tts', 2.5 + boost(bt) / 2, `Lights out no earlier than ${t}`, `Stay up until at least ${t}, then go to bed once you feel sleepy. Keep your usual wake time.`, `On your earliest nights (around ${clock(bt.xB)}) you take ${bt.yB.toFixed(0)} minutes to settle. On your latest (around ${clock(bt.xA)}) it takes ${bt.yA.toFixed(0)}. You average ${hm(d.asleep)} asleep, so you have a little room to try this.`); }
  if (d.n >= 10 && spread >= 90) add('steadyWake', 'restless', 1 + spread / 120 + (wr ? boost(wr) : 0), `Get up by ${clock(r5(d.wake) + 20)} every day`, `Get up within 20 minutes of ${clock(r5(d.wake))}, weekends too.`, wr ? `Your wake time swings by ${hm(spread)}. When you get up late (around ${clock(wr.xA)}) you stir ${wr.yA.toFixed(1)} minutes an hour, against ${wr.yB.toFixed(1)} when you get up around ${clock(wr.xB)}. Late-morning sleep is naturally lighter, so a test will show whether cutting it helps your score.` : `Your wake time swings by ${hm(spread)} between early and late days. That shifts your body clock, which can make sleep lighter and slower to start.`, 'block');
  if (!S.length) add('cool', 'restless', .5, 'Cooler room', swaps.warmRoom[1], `You average ${d.restless.toFixed(0)} restless minutes a night. Warmth is a common cause and quick to test.`);
  const seen = new Set(); return S.filter(s => !done.includes(s.id)).sort((a, b) => b.pri - a.pri).filter(s => !seen.has(s.id) && seen.add(s.id) && !(s.id === 'cool' && seen.has('warmRoom')));
}
export const hm = m => `${Math.floor(Math.round(m) / 60)}h ${String(Math.round(m) % 60).padStart(2, '0')}m`;

export const PAIRS = 7, BLOCK = 14;
export function newExperiment(s, startDate, seed) {
  const r = rng(seed), plan = [];
  if (s.design === 'paired') for (let i = 0; i < PAIRS; i++) plan.push(...(r() < .5 ? [1, 0] : [0, 1])); else plan.push(...Array(BLOCK).fill(1));
  return { ...s, start: startDate, plan, skipped: [] };
}
export const planFor = (x, date) => { const i = dayDiff(date, x.start); return i >= 0 && i < x.plan.length ? x.plan[i] : null; };

export function verdict(x, rows) {
  const by = Object.fromEntries(rows.map(r => [r.date, r])), ok = i => { const k = addDays(x.start, i); return x.skipped.includes(k) ? null : by[k]; };
  let diff, p, used, total;
  if (x.design === 'paired') {
    const d = []; for (let i = 0; i < x.plan.length; i += 2) { const a = ok(i), b = ok(i + 1); if (a && b) d.push(x.plan[i] ? a.value - b.value : b.value - a.value); }
    used = d.length; total = x.plan.length / 2; if (used < 5) return { ready: false, used, total };
    diff = mean(d); let c = 0; const N = 2 ** used; for (let k = 0; k < N; k++) { let s = 0; for (let i = 0; i < used; i++) s += k >> i & 1 ? d[i] : -d[i]; if (Math.abs(s / used) >= Math.abs(diff) - 1e-9) c++; } p = c / N;
  } else {
    const A = x.plan.map((_, i) => ok(i)).filter(Boolean), B = rows.filter(r => r.date < x.start).slice(-14);
    used = A.length; total = x.plan.length; if (used < 8 || B.length < 8) return { ready: false, used, total };
    const X = [...A.map(() => 1), ...B.map(() => 0)], Y = [...A, ...B].map(r => r.value); diff = diff01(X, Y); p = permP(X, Y, diff01, 5);
  }
  const call = p < .1 && diff >= 1.5 ? 'works' : p < .1 && diff <= -1.5 ? 'worse' : 'unclear';
  return { ready: true, used, total, diff, p, call };
}
