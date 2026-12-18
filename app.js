import * as E from './engine.js'; import * as G from './google.js'; import * as C from './coach.js'; import { sample } from './sample.js';
const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const localKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => localKey(), tonight = () => new Date().getHours() < 4 ? today() : E.addDays(today(), 1);
const blank = () => ({ data: null, scores: {}, logs: {}, exp: null, past: [], clientId: '', usual: null, aiKey: '', briefs: {}, chat: [] });
const load = () => { try { return { ...blank(), ...JSON.parse(localStorage.getItem('sc.v1') || '{}') }; } catch { return blank(); } };
let S = load(), demo = false, tab = 'today', view = 'score', page = null, busy = false, A = null, at = null, sheet = null, thinking = false, briefBusy = false, usual = 82;
const save = () => { A = null; if (demo) return; try { localStorage.setItem('sc.v1', JSON.stringify(S)); } catch { toast('This phone is out of storage space for the app. Export a backup.'); } };
function analysis() {
  if (A) return A; if (!S.data) return null;
  const nights = Object.values(S.data.nights).sort((a, b) => a.date < b.date ? -1 : 1), model = E.calibrate(nights, S.scores, S.usual), rows = E.buildRows(S.data, S.scores, S.logs, model);
  return A = { model, rows, d: E.diagnose(rows, model), drivers: E.findDrivers(rows), pats: E.findPatterns(rows), wc: E.wakeCluster(rows), tips: E.suggestions(rows, model, S.past.filter(p => p.call !== 'works').map(p => p.id)) };
}
const day = (k, o = { weekday: 'short', month: 'short', day: 'numeric' }) => new Date(k + 'T12:00').toLocaleDateString(undefined, o);
const fmt = { clock: E.clock, dur: E.hm, min: x => `${Math.round(x)} min`, int: x => Math.round(x).toLocaleString(), hr: x => `${x.toFixed(1)} h` }, cap = s => s[0].toUpperCase() + s.slice(1), label = id => E.COMPONENTS.find(c => c.id === id).label;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), Math.max(4000, t.length * 70)); }
const I = { prev: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', sync: 'M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4', more: 'M4 7h16M4 12h16M4 17h16', close: 'M6 6l12 12M18 6L6 18' };
const ico = (n, act, name, extra = '') => `<button class="ico ${extra.includes('spin') ? 'spin' : ''}" data-act="${act}" aria-label="${name}" ${extra.replace('spin', 'disabled')}><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${I[n]}"/></svg></button>`;

/* ---------- plain-language help for each part ---------- */
const PART = {
  duration: { short: 'Asleep', val: n => E.hm(n.asleep), get: n => n.asleep, f: 'dur', what: 'Total time asleep. It counts for more than any other part.', good: 'Scores keep rising up to about 8½ to 9 hours.' },
  sound: { short: 'Sound sleep', val: n => Math.round(E.soundOf(n) / n.asleep * 100) + '%', get: n => E.soundOf(n) / n.asleep * 100, f: 'pct', what: 'Share of the night in deep, REM or long unbroken light sleep.', good: 'Higher is better. Google also uses heart rate here, so this is the app’s closest match.' },
  tts: { short: 'Settling', val: n => fmt.min(n.tts), get: n => n.tts, f: 'min', what: 'Time from getting into bed to steady sleep.', good: 'Under about 15 minutes costs little.' },
  restless: { short: 'Restless', val: n => fmt.min(n.restless), get: n => n.restless, f: 'min', what: 'Short stirs of under five minutes. You usually won’t remember them.', good: 'Everyone has some. Lower is better.' },
  interrupt: { short: 'Awake', val: n => fmt.min(n.interrupt), get: n => n.interrupt, f: 'min', what: 'Minutes spent fully awake in the middle of the night.', good: 'Zero is ideal.' },
  awakenings: { short: 'Wake-ups', val: n => String(n.awakenings), get: n => n.awakenings, f: 'one', what: 'Times you woke for longer than five minutes.', good: 'Google calls fewer than two good, and zero ideal.' },
};
fmt.pct = x => Math.round(x) + '%'; fmt.one = x => x.toFixed(1);
const cost = l => l < .5 ? 'Full marks' : `−${Math.round(l)} ${Math.round(l) === 1 ? 'point' : 'points'}`, frac = n => E.fractions(n);
const band = v => v >= 89.5 ? 'Excellent' : v >= 79.5 ? 'Good' : v >= 59.5 ? 'Fair' : 'Poor';
const calib = m => m.n >= 7 ? `Matched to ${m.n} of your real scores. Estimates are typically off by ${m.mae.toFixed(1)} points.` : `A rough split. Add ${7 - m.n} more real scores so the app can match Google’s scoring to you.`;

/* ---------- charts ---------- */
function ring(v) { const R = 54, c = 2 * Math.PI * R, a = (.9 * 360 - 90) * Math.PI / 180; return `<div class="ring" role="img" aria-label="Score ${Math.round(v)} out of 100, target 90"><svg viewBox="0 0 124 124"><circle cx="62" cy="62" r="${R}" fill="none" stroke="#3d2c1d" stroke-width="9"/><circle cx="62" cy="62" r="${R}" fill="none" stroke="#c97a30" stroke-width="9" stroke-linecap="round" stroke-dasharray="${c * v / 100} ${c}" transform="rotate(-90 62 62)"/><line x1="${62 + 46 * Math.cos(a)}" y1="${62 + 46 * Math.sin(a)}" x2="${62 + 62 * Math.cos(a)}" y2="${62 + 62 * Math.sin(a)}" stroke="#f6ead9" stroke-width="2.5"/></svg><b>${Math.round(v)}</b></div>`; }
function lineChart(vals, dates, { H = 150, target, f = x => Math.round(x), id = 'score' } = {}) {
  const W = 350, L = 34, Rr = 10, all = target != null ? [...vals, target] : vals; let lo = Math.min(...all), hi = Math.max(...all); if (id === 'score') { lo = Math.min(60, Math.floor(lo / 10) * 10); hi = 100; } else { const p = (hi - lo || 1) * .12; lo = Math.max(0, lo - p); hi += p; }
  const y = v => 10 + (hi - v) / (hi - lo) * (H - 32), x = i => L + (vals.length < 2 ? 0 : i / (vals.length - 1) * (W - L - Rr)), t = id === 'score' ? [60, 70, 80, 100].filter(v => v >= lo) : [lo + (hi - lo) * .1, hi - (hi - lo) * .1];
  return `<svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="Last ${vals.length} nights" data-scrub="${id}">${t.map(v => `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" stroke="#3a322b"/><text x="0" y="${y(v) + 4}">${f(v)}</text>`).join('')}${target != null ? `<line x1="${L}" x2="${W - Rr}" y1="${y(target)}" y2="${y(target)}" stroke="#c4b5a3" stroke-width="1.5" stroke-dasharray="6 4"/><text class="strong" x="0" y="${y(target) + 4}">${f(target)}</text>` : ''}<polyline points="${vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="#c97a30" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(vals.length - 1)}" cy="${y(vals.at(-1))}" r="5" fill="#c97a30" stroke="#14110f" stroke-width="2"/><text x="${L}" y="${H - 3}">${day(dates[0], { month: 'short', day: 'numeric' })}</text><text x="${W - Rr}" y="${H - 3}" text-anchor="end">${day(dates.at(-1), { month: 'short', day: 'numeric' })}</text></svg>`;
}
function schedule(rows) {
  const r = rows.slice(-14), W = 350, H = 250, L = 42, lo = Math.floor(Math.min(...r.map(n => n.bed)) / 60) * 60, hi = Math.ceil(Math.max(...r.map(n => n.bed + n.inBed)) / 60) * 60, y = m => 8 + (m - lo) / (hi - lo) * (H - 34), bw = (W - L) / r.length, w = Math.min(16, bw - 4), step = hi - lo > 720 ? 180 : 120, t = []; for (let m = Math.ceil(lo / step) * step; m <= hi; m += step) t.push(m);
  const bed = E.median(r.map(n => n.bed)), up = E.median(r.map(n => n.bed + n.inBed));
  return `<svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="When you slept on the last ${r.length} nights">${t.map(m => `<line x1="${L}" x2="${W}" y1="${y(m)}" y2="${y(m)}" stroke="#3a322b"/><text x="0" y="${y(m) + 4}">${E.clock(m).replace(':00', '')}</text>`).join('')}${[bed, up].map(m => `<line x1="${L}" x2="${W}" y1="${y(m)}" y2="${y(m)}" stroke="#c4b5a3" stroke-width="1.5" stroke-dasharray="6 4"/>`).join('')}${r.map((n, i) => { const X = L + i * bw + (bw - w) / 2; return `<rect x="${X}" y="${y(n.bed)}" width="${w}" height="${y(n.bed + n.inBed) - y(n.bed)}" rx="4" fill="#c97a30"/>${n.wakes.map(q => `<rect x="${X}" y="${y(q.at)}" width="${w}" height="${Math.max(3, y(q.at + q.min) - y(q.at))}" fill="#f6ead9"/>`).join('')}<text x="${X + w / 2}" y="${H - 4}" text-anchor="middle">${day(n.date, { weekday: 'narrow' })}</text><rect x="${L + i * bw}" y="0" width="${bw}" height="${H}" fill="transparent" data-tip="${esc(`${day(n.date)}: ${E.clock(n.bed)} to ${E.clock(n.wake)}, ${E.hm(n.asleep)} asleep, score ${Math.round(n.value)}${n.isActual ? '' : ' est.'}`)}"/>`; }).join('')}</svg><p class="read">Pale marks are wake-ups. Tap a night.</p>`;
}
function stages(n) {
  const lanes = { A: 0, R: 1, L: 2, D: 3 }, x = m => 48 + m / n.inBed * 300;
  return `<svg class="ch" viewBox="0 0 350 128" role="img" aria-label="Sleep stages through the night">${['Awake', 'REM', 'Light', 'Deep'].map((t, i) => `<text x="0" y="${18 + i * 26}">${t}</text><line x1="48" x2="348" y1="${14 + i * 26}" y2="${14 + i * 26}" stroke="#4a4038"/>`).join('')}${n.stages.filter(s => s[0] in lanes).map(([t, a, b]) => `<rect x="${x(a).toFixed(1)}" y="${7 + lanes[t] * 26}" width="${Math.max(1.5, x(b) - x(a) - .5).toFixed(1)}" height="14" rx="2" fill="${t === 'A' ? '#f6ead9' : '#c97a30'}"/>`).join('')}<text x="48" y="124">${E.clock(n.bed)}</text><text x="348" y="124" text-anchor="end">${E.clock(n.wake)}</text></svg>`;
}

/* ---------- tabs ---------- */
const cur = () => { const r = analysis().rows, i = at ? r.findIndex(n => n.date === at) : -1; return i < 0 ? r.length - 1 : i; };
function rule(n, a) { // the summary line when the AI coach is off
  const k = E.COMPONENTS.map(c => c.id).sort((x, y) => n.lost[y] - n.lost[x])[0], avg = a.d ? a.d.score : n.value, gap = n.value - avg;
  return `${Math.abs(gap) < 2 ? 'About your usual night.' : gap > 0 ? 'Better than your usual night.' : 'Below your usual night.'} ${n.lost[k] >= 1 ? `${label(k)} cost you the most.` : 'No single part stands out.'}`;
}
const usualOf = (a, id) => { const v = E.mean(a.rows.slice(-28).map(PART[id].get)); return id === 'duration' ? E.hm(v) : id === 'sound' ? Math.round(v) + '%' : id === 'awakenings' ? v.toFixed(1) : Math.round(v) + ' min'; };
function Today() {
  const a = analysis(), i = cur(), n = a.rows[i], last = i === a.rows.length - 1, b = S.briefs[n.date], x = S.exp, pl = x && E.planFor(x, tonight()), tip = a.tips[0], done = S.scores[n.date] != null && S.logs[n.date]?.habits, f = frac(n), few = a.model.n < 7;
  const plan = x ? (pl == null ? (tonight() < x.start ? ['Your test starts soon', ''] : ['Your test is finished', 'Tap to see the result.']) : [pl ? x.change : x.normal, pl ? `Testing: ${x.title}` : 'Comparison night. Skip the change tonight.']) : b && last ? [b.tonight, 'From your coach'] : tip ? [tip.change, tip.why] : ['Still learning your sleep', 'Suggestions start after five nights.'];
  return `<div class="bar">${ico('prev', 'prev', 'Previous night', i ? '' : 'disabled')}<span class="day">${n.date === today() ? 'Last night' : day(n.date)}</span><span style="display:flex">${last ? (demo ? '' : ico('sync', 'sync', 'Sync', busy ? 'spin' : '')) : ico('next', 'next', 'Next night')}${ico('more', 'settings', 'Settings')}</span></div>
  <div class="hero"><button data-sheet="night" aria-label="Open night details">${ring(n.value)}</button><div><h2>${band(n.value)}${n.isActual ? '' : ' <span class="fine">estimate</span>'}</h2><p class="sub">${briefBusy && last ? 'Your coach is reading last night…' : esc(b ? b.headline : rule(n, a))}</p>${n.value < 89.5 ? `<p class="fine">${90 - Math.round(n.value)} short of 90</p>` : ''}</div></div>
  <div class="parts">${E.COMPONENTS.map(c => `<button class="part" data-sheet="part" data-id="${c.id}"><span class="k">${PART[c.id].short}</span><span class="v">${PART[c.id].val(n)}</span><span class="meter"><i style="width:${f[c.id] * 100}%"></i></span><span class="s">${a.rows.length > 5 ? `usually ${usualOf(a, c.id)}` : cost(n.lost[c.id])}</span></button>`).join('')}</div>
  <button class="card" ${x && pl == null && tonight() >= x.start ? 'data-tab="test"' : `data-sheet="${x ? 'plan' : b && last ? 'brief' : 'tip'}"`}><p class="fine">Tonight</p><h2>${esc(plan[0])}</h2>${!x && !(b && last) && a.tips[0]?.short ? `<p class="sub">${a.tips[0].short}</p>` : ''}</button>
  <span class="grow"></span>
  ${few && !demo ? `<button class="btn" data-sheet="scores">Add your Google scores (${a.model.n} of 7)</button>` : ''}<button class="btn ${few && !demo || done ? 'alt' : ''}" data-sheet="checkin">${done ? 'Edit check-in' : last && n.date === today() ? 'Morning check-in' : 'Check in for this night'}</button>`;
}
function Trends() {
  const a = analysis(), { d, rows } = a, seg = `<div class="seg">${[['score', 'Score'], ['times', 'Times'], ['causes', 'Causes']].map(([k, t]) => `<button data-view="${k}" aria-pressed="${k === view}">${t}</button>`).join('')}</div>`;
  if (!d) return `<div class="bar"><h1>Trends</h1></div><p class="sub">This needs at least five nights. You have ${rows.length}.</p>`;
  const flags = E.healthFlags(rows), flag = flags.length ? `<button class="card" data-sheet="health"><h3>Worth a doctor’s opinion</h3><p class="fine">Tap to read why.</p></button>` : '';
  if (view === 'score') { const r = rows.slice(-30), ids = E.COMPONENTS.map(c => c.id).sort((x, y) => d.lost[y] - d.lost[x]), o = d.lost.other || 0, m = Math.max(o, ...ids.map(k => d.lost[k]), 1);
    return `${seg}<h1>${d.score >= 89.5 ? `You average ${Math.round(d.score)}. You’re there.` : o > d.lost[ids[0]] ? `You average ${Math.round(d.score)}. Most of the gap isn’t explained yet.` : `You average ${Math.round(d.score)}. ${label(ids[0])} costs you the most.`}</h1>${lineChart(r.map(n => n.value), r.map(n => n.date), { target: 90 })}<p class="read" id="read">Drag across the chart to read a night.</p>
    <div><h3>Points lost on an average night</h3>${ids.map(k => `<button class="line" data-sheet="part" data-id="${k}"><span>${label(k)}</span><span class="t"><i style="width:${d.lost[k] / m * 100}%"></i></span><span>${d.lost[k].toFixed(1)}</span></button>`).join('')}${o >= .5 ? `<button class="line" data-sheet="other"><span>Not explained yet</span><span class="t other"><i style="width:${o / m * 100}%"></i></span><span>${o.toFixed(1)}</span></button>` : ''}</div>${flag}`; }
  if (view === 'times') { const r = rows.slice(-28), w = r.map(n => n.wake), b = r.map(n => n.bed), sw = E.quantile(w, .9) - E.quantile(w, .1), sb = E.quantile(b, .9) - E.quantile(b, .1), big = Math.max(sw, sb);
    return `${seg}<h1>${big < 60 ? 'Your sleep times are steady.' : `Your ${sw >= sb ? 'wake time' : 'bedtime'} swings by ${E.hm(big)}.`}</h1><p class="sub">Dashed lines show your usual bedtime and wake time.</p>${schedule(rows)}<div class="tiles"><div><span>Usual bedtime</span><b>${E.clock(d.bed)}</b></div><div><span>Usual wake</span><b>${E.clock(d.wake)}</b></div><div><span>Asleep</span><b>${E.hm(d.asleep)}</b></div></div>${flag}`; }
  const hit = x => x.level === 'solid' || x.level === 'maybe', f = a.drivers.filter(hit), none = a.drivers.filter(x => x.level === 'none' && !a.pats.some(q => q.factor === x.id)), need = a.drivers.filter(x => x.level === 'need' && !a.pats.some(q => q.factor === x.id));
  const strength = x => x.level === 'solid' ? 'Strong pattern' : 'Possible, could be chance', list = [...a.pats.map(x => `<button class="row" data-sheet="pattern" data-id="${x.id}"><span>${x.title}<small>${strength(x)}</small></span><span class="n">${x.effect > 0 ? '+' : '−'}${x.unit === 'min/h' ? Math.round(Math.abs(x.effect / x.yB) * 100) + '%' : Math.round(Math.abs(x.effect)) + ' min'}</span></button>`), ...f.map(x => `<button class="row" data-sheet="driver" data-id="${x.id}"><span>${x.binary ? x.label : `${cap(x.hi)}: ${x.label.toLowerCase()}`}<small>${strength(x)}</small></span><span class="n">${x.effect > 0 ? '+' : '−'}${Math.abs(x.effect).toFixed(0)} pts</span></button>`)].slice(0, 5);
  return `${seg}<h1>${list.length ? 'What changes your sleep' : 'Nothing stands out yet'}</h1>${list.length ? `<div>${list.join('')}</div>` : '<p class="sub">Nothing it has checked stands out from chance so far. Daily check-ins give it more to work with.</p>'}
  ${a.wc?.clustered ? `<div class="card"><h3>You often wake around ${E.clock(a.wc.from + 30)}</h3><p class="sub">On ${a.wc.n} of ${a.wc.of} nights, between ${E.clock(a.wc.from)} and ${E.clock(a.wc.from + 60)}.</p></div>` : ''}
  <button class="row" data-sheet="best"><span>Your best nights<small>What was different about them</small></span><span class="sub">Compare</span></button>${none.length ? `<button class="row" data-sheet="none"><span>No clear link<small>${none.length} ${none.length === 1 ? 'thing' : 'things'} checked so far</small></span><span class="sub">See</span></button>` : ''}${need.length ? `<p class="fine">Needs more nights: ${need.map(x => x.label.toLowerCase()).join(', ')}.</p>` : ''}<span class="grow"></span><p class="fine">A pattern isn’t proof of a cause. Use a test to find out.</p>`;
}
const ASK = ['Why am I stuck in the 80s?', 'What was different about my best nights?', 'What should I test next?', 'How was my week?'];
function Coach() {
  if (demo) return `<div class="bar"><h1>Coach</h1></div><p class="sub">The coach works with your own data. Exit the sample data to set it up.</p>`;
  if (!S.aiKey) return `<div class="bar"><h1>Turn on your coach</h1></div><p class="sub">Claude reads your nights each morning, says what mattered, and answers your questions.</p>
    <div class="card"><h3>What gets sent</h3><p class="sub">Your last 60 nights: sleep, heart rate, oxygen, breathing, skin temperature, steps, exercise, habits, scores and tests. It goes from this phone to Anthropic. Your name and email are never included.</p></div>
    <ol class="steps"><li>Sign in at <a href="https://platform.claude.com/settings/billing" target="_blank" rel="noopener">Anthropic Console</a> and add a small credit. Leave auto-reload off so it can’t spend more.</li><li>Create a key under <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">API keys</a>.</li><li>Paste it here. Don’t share it with anyone.</li></ol>
    <label class="stack">Anthropic API key<input type="password" id="key" autocomplete="off" placeholder="sk-ant-…"></label><button class="btn" data-act="key">Agree and turn on</button><p class="fine">The key is saved only on this phone. A morning briefing costs a fraction of a penny.</p>`;
  return `<div class="bar"><h1>Coach</h1>${S.chat.length ? '<button class="link" data-act="clearchat">Clear</button>' : ''}</div><div class="chat" id="chat">${S.chat.length ? S.chat.map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'ai'}">${esc(m.content)}</div>`).join('') : '<p class="sub">Ask anything about your own sleep. Answers come from your data, not generic tips.</p>'}${thinking ? '<div class="msg ai" id="live">Looking through your nights…</div>' : ''}</div>
  <div class="sc">${ASK.map(q => `<button class="chip" data-act="ask" data-q="${esc(q)}" ${thinking ? 'disabled' : ''}>${q}</button>`).join('')}</div><form class="ask" id="ask"><input type="text" id="q" maxlength="500" aria-label="Your question" placeholder="Ask your coach" autocomplete="off"><button class="btn" ${thinking ? 'disabled' : ''}>Ask</button></form>`;
}
function Test() {
  const a = analysis(), x = S.exp;
  if (x) { const v = E.verdict(x, a.rows), over = tonight() > E.addDays(x.start, x.plan.length - 1), unit = x.design === 'paired' ? 'night pairs' : 'nights';
    return `<div class="bar"><h1>Your test</h1><button class="link" data-act="stop">Stop</button></div><div class="card"><h2>${esc(x.title)}</h2>${x.change === x.title ? '' : `<p class="sub">${esc(x.change)}</p>`}</div><div class="days">${x.plan.map((p, i) => `<span class="${p ? 'on' : ''} ${E.addDays(x.start, i) === tonight() ? 'now' : ''}">${i + 1}<br>${p ? 'do' : 'skip'}</span>`).join('')}</div>
    ${over ? (v.ready ? `<div class="card"><h2>${{ works: `It works: ${v.diff.toFixed(1)} points higher`, worse: `It made things worse: ${Math.abs(v.diff).toFixed(1)} points lower`, unclear: `No clear effect (${v.diff >= 0 ? '+' : '−'}${Math.abs(v.diff).toFixed(1)} points)` }[v.call]}</h2><p class="fine">Luck alone would do this about ${Math.max(1, Math.round(v.p * 100))}% of the time.</p></div><button class="btn" data-act="finish">Save and choose the next test</button>` : `<p>Only ${v.used} of ${v.total} ${unit} have data. That’s too few for a fair answer.</p><button class="btn" data-act="start" data-id="again">Run it again</button>`) : `<p class="sub">${v.used} of ${v.total} ${unit} done. The result stays hidden until the end so it can’t sway you.</p>`}<p class="fine">${x.design === 'paired' ? 'The order is random so weekends and weather can’t fake a result.' : 'Every night counts. These nights are compared with the 14 before them.'}</p>`; }
  return `<div class="bar"><h1>Test one change</h1></div><p class="sub">Change one thing for 14 nights. Keep it only if your own score moves.</p><div>${a.tips.slice(0, 4).map(t => `<button class="row" data-sheet="tip" data-id="${t.id}"><span>${esc(t.title)}<small>Aims at ${label(t.part).toLowerCase()}</small></span><span class="sub">See why</span></button>`).join('') || '<p class="sub">Suggestions start after five nights.</p>'}</div><button class="btn alt" data-sheet="own">Test my own idea</button>${S.past.length ? `<div><h3>What you’ve learned</h3>${S.past.slice(0, 4).map(p => `<div class="row"><span>${esc(p.title)}<small>${{ works: 'Works for you. Keep it.', worse: 'Makes it worse. Drop it.', unclear: 'No clear effect.' }[p.call]}</small></span><span class="n">${p.diff >= 0 ? '+' : '−'}${Math.abs(p.diff).toFixed(1)}</span></div>`).join('')}</div>` : ''}`;
}

/* ---------- pop-up panels ---------- */
const head = t => `<div class="dh"><h2>${t}</h2>${ico('close', 'close', 'Close')}</div>`;
const tipBody = t => `${head(esc(t.title))}<p>${esc(t.change)}</p><div class="card"><h3>Why this one</h3><p class="sub">${esc(t.why)}</p></div>${S.exp ? '' : `<button class="btn" data-act="start" data-id="${t.id}">Test it for 14 nights</button>`}`;
const SHEETS = {
  part({ id }) { const a = analysis(), n = a.rows[cur()], p = PART[id], r = a.rows.slice(-30), avg = E.mean(a.rows.slice(-28).map(p.get)), g = a.d?.gain[id] || 0;
    return `${head(label(id))}<div class="tiles"><div><span>This night</span><b>${p.val(n)}</b></div><div><span>Your average</span><b>${fmt[p.f](avg)}</b></div><div><span>Cost</span><b>${n.lost[id] < .05 ? '0' : '−' + n.lost[id].toFixed(1)}</b></div></div><p>${p.what} ${p.good}</p>${lineChart(r.map(p.get), r.map(x => x.date), { f: fmt[p.f], id: 'p' })}${g >= .5 ? `<p class="sub">${id === 'duration' ? 'A little more sleep' : 'Matching your own better nights'} could add about ${g.toFixed(1)} points.</p>` : '<p class="sub">There’s little left to gain here.</p>'}<p class="fine">${calib(a.model)}</p>`; },
  night() { const a = analysis(), n = a.rows[cur()], b = S.briefs[n.date], t = [['Deep', E.hm(n.deep)], ['REM', E.hm(n.rem)], ['Light', E.hm(n.light)], ['Resting heart', n.rhr && Math.round(n.rhr) + ' bpm'], ['Heart variability', n.hrv && Math.round(n.hrv) + ' ms'], ['Oxygen', n.spo2 && n.spo2.toFixed(1) + '%']].filter(x => x[1]);
    return `${head(day(n.date))}${b ? `<p>${esc(b.why)}</p>` : ''}${stages(n)}<div class="tiles">${t.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`; },
  brief() { const b = S.briefs[analysis().rows[cur()].date], t = analysis().tips[0]; return `${head('From your coach')}<h3>${esc(b.headline)}</h3><p>${esc(b.why)}</p><div class="card"><h3>Tonight</h3><p>${esc(b.tonight)}</p></div>${t ? `<button class="btn alt" data-sheet="tip">See what’s worth testing</button>` : ''}<p class="fine">Written by AI from your data. It can make mistakes.</p>`; },
  tip({ id }) { const t = analysis().tips, x = id ? t.find(q => q.id === id) : t[0]; return x ? tipBody(x) : `${head('Still learning')}<p>Suggestions start after five nights.</p>`; },
  plan() { const x = S.exp, pl = E.planFor(x, tonight()); return `${head(esc(x.title))}<p>${pl ? esc(x.change) : pl == null ? `Starts on the night before ${day(x.start)}.` : 'This is a comparison night. Behave as you normally would, without the change, so there is something to compare with.'}</p><button class="btn alt" data-tab="test">Open the test</button>`; },
  driver({ id }) { const x = analysis().drivers.find(q => q.id === id), t = analysis().tips.find(q => 'h_' + q.id === id || { bedShift: 'steady', exGap: 'exEarly', bed: 'earlier' }[id] === q.id); return `${head(x.label)}<div class="tiles" style="grid-template-columns:1fr 1fr"><div><span>${x.binary ? 'With it' : `${cap(x.hi)} (about ${fmt[x.fmt](x.xA)})`}</span><b>${x.avgA.toFixed(0)} average</b></div><div><span>${x.binary ? 'Without it' : `${cap(x.lo)} (about ${fmt[x.fmt](x.xB)})`}</span><b>${x.avgB.toFixed(0)} average</b></div></div><p>The difference shows up mostly in ${x.part.label.toLowerCase()}. ${x.level === 'solid' ? 'This is a strong pattern' : 'This could still be chance'}, based on ${x.n} nights.</p><p class="fine">Two things happening together doesn’t prove one causes the other.</p>${t && !S.exp ? `<button class="btn" data-sheet="tip" data-id="${t.id}">Test a change</button>` : ''}`; },
  pattern({ id }) { const x = analysis().pats.find(q => q.id === id), t = analysis().tips.find(q => ({ 'wake-restless': 'steadyWake', 'bed-tts': 'notEarly' }[id] || x.factor.replace('h_', '')) === q.id), k = (v, b) => x.binary ? (b ? 'With it' : 'Without it') : `Around ${fmt[x.fmt](v)}`; return `${head(x.title)}<div class="tiles" style="grid-template-columns:1fr 1fr"><div><span>${k(x.xB, 0)}</span><b>${E.unitText(x.yB, x.unit)}</b></div><div><span>${k(x.xA, 1)}</span><b>${E.unitText(x.yA, x.unit)}</b></div></div><p>Average ${x.outcomeLabel}, from ${x.n} nights. ${x.level === 'solid' ? 'This is a strong pattern.' : 'This could still be chance.'}</p><p class="fine">${id === 'wake-restless' ? 'Late-morning sleep is naturally lighter, so some of this is normal. ' : ''}Two things happening together doesn’t prove one causes the other.</p>${t && !S.exp ? `<button class="btn" data-sheet="tip" data-id="${t.id}">Test a change</button>` : ''}`; },
  none() { return `${head('No clear link')}<p class="sub">None of these has a clear effect on your score so far.</p><div>${analysis().drivers.filter(x => x.level === 'none').map(x => `<div class="row"><span>${x.label}</span><span class="sub">${x.n} nights</span></div>`).join('')}</div>`; },
  best() { const b = E.bestVsRest(analysis().rows), f = { ...fmt, dec: fmt.one, ms: x => Math.round(x) + ' ms', bpm: x => Math.round(x) + ' bpm' }; return b ? `${head(`Your best ${b.k} nights`)}<div class="row fine"><span></span><span class="num">Best, then the rest</span></div><div>${b.rows.map(r => `<div class="row"><span>${r.label}</span><span class="n">${f[r.fmt](r.best)} <span class="sub" style="font-weight:400">/ ${f[r.fmt](r.rest)}</span></span></div>`).join('')}</div>` : `${head('Your best nights')}<p>This needs 16 nights.</p>`; },
  other() { const m = analysis().model; return `${head('Not explained yet')}<p>Google doesn’t publish how it weighs each part, so the app can’t place all the points you lose.</p><p class="sub">${m.n >= 7 ? 'This is what’s left after matching your real scores. More scores will shrink the guesswork.' : 'Add at least seven real scores and it can work out more of it.'}</p><button class="btn" data-sheet="scores">Add scores</button>`; },
  health() { return `${head('Worth a doctor’s opinion')}${E.healthFlags(analysis().rows).map(t => `<p>${t}</p>`).join('')}`; },
  checkin() { const n = analysis().rows[cur()], l = S.logs[n.date] || {}, x = S.exp; return `${head('Check-in')}<label class="field"><span>Score in Google Health</span><input type="number" inputmode="numeric" min="1" max="100" data-score="${n.date}" value="${S.scores[n.date] ?? ''}" placeholder="82"></label><p>What was true the evening before?</p><div class="chips">${E.HABITS.map(h => `<button class="chip" data-act="habit" data-id="${h.id}" data-date="${n.date}" aria-pressed="${!!l.habits?.includes(h.id)}">${h.label}</button>`).join('')}<button class="chip" data-act="none" data-date="${n.date}" aria-pressed="${!!l.habits && !l.habits.length}">None of these</button></div>${x && E.planFor(x, n.date) === 1 ? `<button class="chip" data-act="skip" data-date="${n.date}" aria-pressed="${x.skipped.includes(n.date)}">I didn’t follow the test</button>` : ''}<button class="btn" data-act="close">Done</button>`; },
  scores() { return `${head('Your Google scores')}<p class="sub">Open Google Health, tap Sleep, then step back through the days. A mix of good and bad nights helps most.</p><div>${[...analysis().rows].reverse().slice(0, 21).map(n => `<label class="field"><span>${day(n.date)}</span><input type="number" inputmode="numeric" min="1" max="100" data-score="${n.date}" value="${S.scores[n.date] ?? ''}" placeholder="–"></label>`).join('')}</div><button class="btn" data-act="close">Done</button>`; },
  own() { return `${head('Test my own idea')}<label class="stack">What will you change?<input type="text" id="own" maxlength="80" placeholder="Read a book instead of scrolling"></label><button class="btn" data-act="own">Start 14-night test</button>`; },
  settings() { const r = analysis()?.rows.length || 0; return `${head('Settings')}${S.data?.at && !demo ? `<p class="fine">Last sync ${new Date(S.data.at).toLocaleString()}. ${r} nights.${S.data.missing?.length ? ` Google didn’t return: ${S.data.missing.join(', ')}.` : ''}</p>` : ''}<button class="btn alt" data-sheet="scores">Google scores</button>${demo ? '' : `<button class="btn alt" data-act="setup">Google connection</button>${S.aiKey ? '<button class="btn alt" data-act="keyoff">Turn off coach and remove key</button>' : ''}<button class="btn alt" data-act="export">Export backup</button><label class="btn alt">Restore backup<input type="file" id="restore" accept="application/json,.json" hidden></label><button class="link" data-act="wipe">Erase everything on this phone</button>`}<p class="fine">Your data stays on this phone. It is only sent out if you turn on the coach, and then only to Anthropic. This isn’t medical advice.</p>`; },
};
function open(name, args = {}) { sheet = { name, args }; const d = $('#sheet'); d.innerHTML = SHEETS[name](args); if (!d.open) d.showModal(); d.scrollTop = 0; }
function shut() { sheet = null; if ($('#sheet').open) $('#sheet').close(); }

/* ---------- first run ---------- */
const Empty = () => `<div class="bar"><h1>No nights yet</h1></div><p class="sub">Open Google Health so your Fitbit syncs, then sync here. Naps and nights without sleep stages aren’t scored.</p><button class="btn" data-act="sync" ${busy ? 'disabled' : ''}>${busy ? 'Syncing…' : 'Sync now'}</button><button class="btn alt" data-act="setup">Google connection</button><label class="btn alt">Restore backup<input type="file" id="restore" accept="application/json,.json" hidden></label>`;
const Welcome = () => `<span class="grow"></span><h1>Find out what’s holding your sleep score under 90</h1><p class="sub">See where each point goes, then test one fix at a time on yourself.</p><button class="btn" data-act="setup">Connect my Fitbit data</button><button class="btn alt" data-act="demo">Look around with sample data</button><span class="grow"></span>`;
const Usual = () => `<span class="grow"></span><h1>What does Google Health usually score you?</h1><p class="sub">Google doesn’t share the score with other apps. A rough average is enough to start.</p><div class="step"><button data-act="less" aria-label="Lower">−</button><b aria-live="polite">${usual}</b><button data-act="more1" aria-label="Higher">+</button></div><button class="btn" data-act="usual">Continue</button><span class="grow"></span>`;
const gl = (p, t) => `<a href="https://console.cloud.google.com/${p}" target="_blank" rel="noopener">${t}</a>`;
const Setup = () => `<div class="bar"><button class="link" data-act="back">Back</button></div><h1>Connect your Fitbit data</h1><label class="stack">Client ID<input type="text" id="cid" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(load().clientId)}" placeholder="1234-abc.apps.googleusercontent.com"></label><button class="btn" data-act="connect">Connect to Google</button><p class="fine">Google will warn that the app isn’t verified. That’s expected for your own private app. Continue and tick every box. Never paste a client secret here.</p>
  <details><summary class="link">I don’t have a client ID yet</summary><ol class="steps"><li>${gl('projectcreate', 'Create a Google Cloud project')}.</li><li>${gl('apis/library/health.googleapis.com', 'Turn on the Google Health API')}.</li><li>${gl('auth/overview', 'Set up sign-in')} and choose <b>External</b>.</li><li>Under ${gl('auth/audience', 'Audience')}, add your Gmail address as a <b>test user</b>.</li><li>Under ${gl('auth/scopes', 'Data Access')}, add:<br>${G.SCOPES.map(s => `<code>${s}</code>`).join('<br>')}</li><li>Under ${gl('auth/clients', 'Clients')}, create a <b>Web application</b>. Under <b>Authorised redirect URIs</b>, add:<br><code>${esc(G.redirectUri())}</code></li></ol></details><p class="fine">This page’s redirect address: <code>${esc(G.redirectUri())}</code></p>`;

function render() {
  const has = !!S.data, ok = has && analysis().rows.length, ask = ok && !analysis().model.anchored && !demo;
  $('#view').className = tab === 'coach' && ok && !page && S.aiKey && !demo ? 'fixed' : '';
  $('#view').innerHTML = page === 'setup' ? Setup() : !has ? (S.clientId ? Empty() : Welcome()) : !ok ? Empty() : ask ? Usual() : (demo ? `<div class="demo"><span>Sample data, not yours</span><button class="link" data-act="undemo">Exit</button></div>` : '') + { today: Today, trends: Trends, coach: Coach, test: Test }[tab]();
  $('#tabs').innerHTML = ok && !page && !ask ? [['today', 'Today'], ['trends', 'Trends'], ['coach', 'Coach'], ['test', 'Test']].map(([k, t]) => `<button data-tab="${k}" ${k === tab ? 'aria-current="page"' : ''}>${t}</button>`).join('') : '';
  const c = $('#chat'); if (c) c.scrollTop = c.scrollHeight;
}
const go = t => { tab = t; shut(); render(); scrollTo(0, 0); };

/* ---------- actions ---------- */
async function sync() {
  if (busy) return; if (!S.clientId) { page = 'setup'; return render(); }
  if (!G.token()) return G.signIn(S.clientId);
  busy = true; render();
  try {
    const n = await G.download(today()), prev = S.data, old = Object.fromEntries(Object.entries(prev?.nights || {}).filter(([k]) => k < n.from && k >= E.addDays(today(), -180)));
    S.data = { ...n, nights: { ...old, ...n.nights } }; for (const k of n.missing) if (prev?.[k]) S.data[k] = prev[k];
    at = null; save(); toast(n.count ? 'Up to date' : 'Connected, but Google has no sleep data for this account yet.');
  } catch (e) {
    if (e.status === 401) { localStorage.removeItem('sc.token'); toast('Google sign-in ran out. Tap sync to sign in again.'); }
    else toast(e.status === 403 ? 'Google refused: ' + e.message.slice(0, 160) : navigator.onLine ? 'Sync failed: ' + e.message.slice(0, 140) : 'You’re offline. Your saved nights are still here.');
  }
  busy = false; render(); brief();
}
async function brief() { // one briefing per night, kept so it is never paid for twice
  const a = analysis(), n = a?.rows.at(-1); if (demo || briefBusy || !S.aiKey || !n || !a.model.anchored || S.briefs[n.date]) return;
  briefBusy = true; render();
  try { const b = await C.briefing(S.aiKey, C.context(S, a, tonight())); if (!demo) { S.briefs = Object.fromEntries([...Object.entries(S.briefs), [n.date, b]].sort().slice(-30)); save(); } } catch (e) { toast(C.explain(e)); }
  briefBusy = false; if (!$('#q')?.value) render();
}
async function ask(q) {
  q = q.trim(); if (!q || thinking) return; const turns = [...S.chat, { role: 'user', content: q }]; S.chat = turns; thinking = true; render();
  try { let h = turns.slice(-12); if (h[0].role !== 'user') h = h.slice(1);
    const t = await C.chat(S.aiKey, C.context(S, analysis(), tonight()), h, x => { const l = $('#live'), c = $('#chat'); if (l) { l.textContent = x; c.scrollTop = c.scrollHeight; } });
    if (S.chat === turns) { S.chat = [...turns, { role: 'assistant', content: t }].slice(-30); save(); }
  } catch (e) { if (S.chat === turns) S.chat = turns.slice(0, -1); toast(C.explain(e)); }
  thinking = false; render();
}
const startExp = s => { S.exp = E.newExperiment(s, tonight(), Math.floor(Math.random() * 1e9)); save(); go('test'); };
const redo = () => { save(); render(); if (sheet) { const d = $('#sheet'), y = d.scrollTop; d.innerHTML = SHEETS[sheet.name](sheet.args); d.scrollTop = y; } };
const acts = {
  sync, close: () => { shut(); render(); }, settings: () => open('settings'), setup() { shut(); page = 'setup'; render(); }, back() { page = null; render(); },
  prev() { at = analysis().rows[cur() - 1].date; render(); }, next() { at = analysis().rows[cur() + 1].date; render(); },
  less() { usual = Math.max(30, usual - 1); render(); }, more1() { usual = Math.min(99, usual + 1); render(); }, usual() { S.usual = usual; save(); render(); brief(); },
  demo() { demo = true; tab = 'today'; at = null; const s = sample(today()); S = { ...blank(), usual: 82, data: { ...E.parseSleep(s.sleep), ...s.extra }, logs: s.logs }; A = null; render(); },
  undemo() { demo = false; S = load(); A = null; at = null; go('today'); },
  connect() { const id = $('#cid').value.trim(); if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) return toast('That doesn’t look like a client ID. It ends in .apps.googleusercontent.com'); if (demo) acts.undemo(); S.clientId = id; page = null; save(); localStorage.removeItem('sc.token'); sync(); },
  key() { const k = $('#key').value.trim(); if (!/^sk-ant-[\w-]{20,}$/.test(k)) return toast('That doesn’t look like an Anthropic key. It starts with sk-ant-'); S.aiKey = k; save(); render(); brief(); },
  keyoff() { S.aiKey = ''; S.chat = []; save(); shut(); render(); toast('Coach turned off. You can also delete the key in the Anthropic Console.'); }, clearchat() { S.chat = []; save(); render(); }, ask: b => ask(b.dataset.q),
  habit(b) { const l = S.logs[b.dataset.date] ||= {}, h = new Set(l.habits || []); h.has(b.dataset.id) ? h.delete(b.dataset.id) : h.add(b.dataset.id); l.habits = [...h]; redo(); },
  none(b) { S.logs[b.dataset.date] = { habits: [] }; redo(); }, skip(b) { const s = S.exp.skipped, k = b.dataset.date; s.includes(k) ? s.splice(s.indexOf(k), 1) : s.push(k); redo(); },
  start(b) { if (b.dataset.id === 'again') return startExp(S.exp); const t = analysis().tips.find(x => x.id === b.dataset.id); if (t) startExp(t); },
  own() { const t = $('#own').value.trim(); if (!t) return toast('Type the change you want to test.'); startExp({ id: 'own-' + Date.now(), title: t, change: t, why: 'Your own idea.', design: 'paired', normal: 'Do what you normally do.' }); },
  stop() { if (confirm('Stop this test? Its progress is lost.')) { S.exp = null; save(); render(); } },
  finish() { const v = E.verdict(S.exp, analysis().rows); S.past.unshift({ id: S.exp.id, title: S.exp.title, call: v.call, diff: v.diff, at: today() }); S.exp = null; save(); render(); },
  export() { const { aiKey, ...safe } = S, u = URL.createObjectURL(new Blob([JSON.stringify(safe)], { type: 'application/json' })), a = Object.assign(document.createElement('a'), { href: u, download: `sleep-coach-${today()}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); },
  wipe() { if (confirm('Erase all nights, scores and tests from this phone? This can’t be undone.')) { Object.keys(localStorage).filter(k => k.startsWith('sc.')).forEach(k => localStorage.removeItem(k)); S = blank(); A = null; go('today'); } },
};
document.addEventListener('click', e => {
  if (e.target === $('#sheet')) return acts.close();
  const b = e.target.closest('[data-tab],[data-view],[data-act],[data-sheet]');
  if (b && !b.disabled) { const d = b.dataset; return d.tab ? go(d.tab) : d.view ? (view = d.view, render()) : d.act ? acts[d.act](b) : open(d.sheet, { id: d.id }); }
  const tip = e.target.closest('[data-tip]'); if (tip) tip.closest('svg').nextElementSibling.textContent = tip.dataset.tip;
});
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'ask') ask($('#q').value); });
$('#sheet').addEventListener('cancel', e => { e.preventDefault(); acts.close(); });
document.addEventListener('change', async e => {
  if (e.target.dataset.score) { const v = Math.round(+e.target.value), k = e.target.dataset.score; if (e.target.value === '') delete S.scores[k]; else if (v >= 1 && v <= 100) S.scores[k] = v; else return toast('Scores run from 1 to 100.'); save(); }
  if (e.target.id === 'restore') { try { const j = JSON.parse(await e.target.files[0].text()); if (!j || typeof j.scores !== 'object' || typeof j.logs !== 'object') throw 0; S = { ...blank(), ...j, aiKey: S.aiKey }; save(); shut(); render(); toast('Backup restored'); } catch { toast('That file isn’t a Sleep Coach backup.'); } }
});
function scrub(e) { const s = e.target.closest?.('[data-scrub=score]'); if (!s) return; const r = analysis().rows.slice(-30), b = s.getBoundingClientRect(), i = Math.max(0, Math.min(r.length - 1, Math.round(((e.clientX - b.left) / b.width * 350 - 34) / 306 * (r.length - 1)))), p = s.querySelector('polyline').points[i], d = s.querySelector('circle'); d.setAttribute('cx', p.x); d.setAttribute('cy', p.y); $('#read').textContent = `${day(r[i].date)}: ${Math.round(r[i].value)}${r[i].isActual ? '' : ' (estimate)'}, ${E.hm(r[i].asleep)} asleep`; }
document.addEventListener('pointermove', scrub); document.addEventListener('pointerdown', scrub);

// Last night isn't here yet: fetch it, renewing Google access without a tap when Google allows it.
function auto() {
  if (demo || busy || document.hidden || !S.clientId || !S.data?.nights || S.data.nights[today()] || !navigator.onLine) return false;
  if (G.token()) { if (Date.now() - (S.data.at || 0) < 120000) return false; sync(); return true; }
  if (Date.now() - Number(localStorage.getItem('sc.silent') || 0) < 3600000) return false;
  localStorage.setItem('sc.silent', Date.now()); G.signIn(S.clientId, true); return true;
}
const back = G.readRedirect(); render();
if (back?.error) toast(back.error); else if (back?.needsTap) { localStorage.setItem('sc.silent', Date.now() + 12 * 3600000); toast('Tap the sync button to sign in to Google.'); brief(); } else if (back?.ok) sync(); else if (!auto()) brief();
let seen = today(); document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (seen !== today()) { seen = today(); at = null; render(); } auto(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
