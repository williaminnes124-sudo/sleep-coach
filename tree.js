// The sky map: one path from tonight's score to a full moon, read from top to bottom like the levels of a game.
// Skills already up to standard come first, lit in gold. Then the one to work on now, then the ones after it, then 100. Every screen sits in one index underneath.
// It draws what it is given and knows nothing about sleep.
import * as Sky from './sky.js'; import { drop } from './nav.js';
const still = matchMedia('(prefers-reduced-motion: reduce)'), $ = s => document.querySelector(s);
const ICON = { fixes: 'M14.500 5.500a4 4 0 0 0-5 5L4 16l4 4 5.500-5.500a4 4 0 0 0 5-5L16 12l-4-4z', energy: 'M13 3L5 14h6l-1 7 8-11h-6z', home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', tonight: 'M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z', checkin: 'M5 12.500l4.500 4.500L19 7', lab: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 5.500v5M9 13.500v5', score: 'M4 17l5-6 4 3 7-8', replay: 'M8 5l11 7-11 7z', compare: 'M9 5v14M15 5v14M4 9h5M15 15h5', causes: 'M12 4v5M12 9l-6 6M12 9l6 6M6 15v4M18 15v4', times: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2', week: 'M4 6h16v13H4zM4 10.500h16M8.500 4v4M15.500 4v4', wind: 'M3 9h11a2.500 2.500 0 1 0-2.500-2.500M3 13h15a2.500 2.500 0 1 1-2.500 2.500M3 17h7', test: 'M10 4v6l-5 8a1.500 1.500 0 0 0 1.300 2h11.400a1.500 1.500 0 0 0 1.300-2l-5-8V4M8.500 4h7', stages: 'M4 19v-5h4V8h4v7h4V5h4', cycles: 'M3 12c2.500-8 5-8 7 0s5 8 11-1', body: 'M3 12h4l2.500-6 4 12 2.500-6h5', points: 'M3 19h4v-4h5v-5h5V5h4', sky: 'M6 8a3 3 0 1 0 .1 0M17 5a2 2 0 1 0 .1 0M16 14a3.500 3.500 0 1 0 .1 0', notes: 'M6 4h12v16H6zM9 9h6M9 13h4', settings: 'M4 7h16M4 12h16M4 17h16' }, LOCK = 'M7 11h10v8H7zM9 11V8.500a3 3 0 0 1 6 0V11';
const svg = (d, c = '') => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ring = (f, r = 38) => `<svg class="ring" viewBox="-44 -44 88 88" aria-hidden="true"><circle r="${r}"/><circle class="got" r="${r}" pathLength="100" style="--f:${100 - Math.max(0, Math.min(1, f)) * 100}" transform="rotate(-90)"/></svg>`;
export const medal = (rank, f = 0, locked) => `<i class="medal r${rank || 'x'}">${ring(f)}<b>${locked ? svg(LOCK) : rank || '–'}</b></i>`;
export const mapped = () => !$('#map').hidden;

let watch = null, timer = 0, last = null, start = 0;
/* tree: { here, value, rank, line, sub, now, stops: [{ id, kind: 'done' | 'now' | 'later', label, rank, fill, title, sub, tag, lock, tools }], goal: { rank, fill, label, sub, done }, groups: [[title, [id]]], screens: { id: { label, sub, lock } } } */
function html(t) {
  const sign = (text, cls = '') => `<p class="sign ${cls}"><span>${text}</span></p>`, done = t.stops.filter(s => s.kind === 'done'), later = t.stops.filter(s => s.kind === 'later'); let k = 0;
  const tool = id => { const s = t.screens[id]; return !s ? '' : `<button class="tool ${s.lock ? 'lock' : ''}" data-star="${id}" ${s.lock ? `data-lock="${s.lock}"` : ''}><i>${svg(s.lock ? LOCK : ICON[id])}</i>${s.label}</button>`; };
  const stop = s => `<section class="stop ${s.kind === 'now' ? 'next' : s.kind} ${k++ % 2 ? 'right' : 'left'} ${s.lock ? 'lock' : ''}" data-stop="${s.id}"><button class="face" data-star="${s.id}" ${s.lock ? `data-lock="${s.lock}"` : ''}>${medal(s.rank, s.fill, s.lock)}<span class="words">${s.tag ? `<em>${s.tag}</em>` : ''}<b>${s.title}</b>${s.sub ? `<small>${s.sub}</small>` : ''}</span></button>${s.tools?.length ? `<div class="tools">${s.tools.map(tool).join('')}</div>` : ''}</section>`;
  return `<header><h1>Your sky</h1><button class="rankp" data-star="core" aria-label="${t.line}"><b>${t.rank || '–'}</b>${t.rank ? Math.floor(t.value + 1e-6) : ''}</button></header><div class="world">
  <svg class="paths" aria-hidden="true"></svg><div class="sparks" aria-hidden="true"></div>
  <section class="stop core" data-stop="core"><button class="face" data-star="core"><i class="root"></i><span class="words"><b>${t.line}</b><small>${t.sub}</small></span></button></section>
  ${done.length ? sign(`${done.length} of ${t.stops.length} at rank A or S`) + done.map(stop).join('') : ''}
  ${t.stops.filter(s => s.kind === 'now').map(s => sign('Do this next', 'hotsign') + stop(s)).join('')}
  ${later.length ? sign(t.stops.some(s => s.kind === 'now') ? 'After that' : 'Still to come') + later.map(stop).join('') : ''}
  ${sign('Where it leads')}<section class="stop end" data-stop="goal"><button class="face" data-star="goal"><i class="medal goalm ${t.goal.done ? 'rS' : ''}">${ring(t.goal.fill)}<b>${t.goal.rank}</b></i><span class="words"><b>${t.goal.label}</b><small>${t.goal.sub}</small></span></button></section>
  <div class="index"><h2>Every screen</h2>${t.groups.map(([name, ids]) => `<h3>${name}</h3><div class="grid">${ids.filter(id => t.screens[id]).map(id => { const s = t.screens[id]; return `<button class="tile ${s.lock ? 'lock' : ''} ${id === t.here ? 'here' : ''}" data-star="${id}" ${s.lock ? `data-lock="${s.lock}"` : ''} ${id === t.here ? 'aria-current="page"' : ''}><i>${svg(s.lock ? LOCK : ICON[id])}</i><span>${s.label}<small>${id === t.here ? 'You’re here' : s.sub}</small></span></button>`; }).join('')}</div>`).join('')}</div></div>`;
}
// The path is drawn after layout, through the middle of each medal, so it always meets them whatever the text size.
function draw(t) {
  const w = $('#map .world'), box = w.getBoundingClientRect(), stops = [...w.querySelectorAll('.stop')], at = stops.map((e, i) => { if (!i) { const c = e.querySelector('.words').getBoundingClientRect(); return [c.left - box.left + c.width / 2, c.bottom - box.top + 10]; } const b = e.querySelector('i').getBoundingClientRect(); return [(b.left - box.left + b.width / 2), (b.top - box.top + b.height / 2)]; }), n = stops.findIndex(e => e.classList.contains('next')), end = n < 0 ? (t.goal.done ? stops.length - 1 : stops.length - 2) : n, scale = w.offsetWidth / (box.width || 1), P = at.map(q => q.map(v => v * scale));
  const way = i => { const [x, y] = P[i - 1], [u, v] = P[i], m = (y + v) / 2; return `M${x.toFixed(1)} ${y.toFixed(1)}C${x.toFixed(1)} ${m.toFixed(1)} ${u.toFixed(1)} ${m.toFixed(1)} ${u.toFixed(1)} ${v.toFixed(1)}`; }, ids = stops.map(e => e.dataset.stop);
  const svgEl = $('#map .paths'); svgEl.setAttribute('viewBox', `0 0 ${w.offsetWidth} ${w.offsetHeight}`); svgEl.setAttribute('width', w.offsetWidth); svgEl.setAttribute('height', w.offsetHeight);
  svgEl.innerHTML = ids.slice(1).map((id, j) => { const i = j + 1, d = way(i); return `<g data-to="${id}">${i <= end ? `<path class="lit glow" pathLength="100" d="${d}"/><path class="lit" pathLength="100" d="${d}"/>` : `<path class="ahead" d="${d}"/>`}</g>`; }).join('');
  $('#map .sparks').innerHTML = still.matches ? '' : ids.slice(1, end + 1).map((id, j) => `<b class="spark" data-to="${id}" style="offset-path:path('${way(j + 1)}');--d:${(j * .55).toFixed(2)}s;--t:${(end * .55 + 1.6).toFixed(2)}s"></b>`).join('');
}
function light() { // stops and their path wake up as they scroll into view
  const m = $('#map'), all = [...m.querySelectorAll('.stop, .index')], on = e => { e.classList.add('in'); for (const q of m.querySelectorAll(`[data-to="${e.dataset.stop}"]`)) q.classList.add('in'); }; watch?.disconnect(); if (still.matches) return all.forEach(on);
  let n = 0, t0 = 0; watch = new IntersectionObserver(es => { const now = performance.now(); if (now - t0 > 200) n = 0; t0 = now; for (const e of es.filter(x => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)) { const w = `${n++ * 80}ms`; e.target.style.setProperty('--wait', w); for (const q of m.querySelectorAll(`[data-to="${e.target.dataset.stop}"]`)) q.style.setProperty('--wait', w); on(e.target); watch.unobserve(e.target); } }, { root: m, rootMargin: '0px 0px -6% 0px', threshold: .12 });
  all.forEach(e => watch.observe(e));
}
const find = id => $(`#map .index [data-star="${id}"]`) || $(`#map [data-stop="${id}"]`) || $('#map .core'), middle = id => { const b = find(id).querySelector('i').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, b.width / 2]; };
const origin = id => { const m = $('#map'), b = m.getBoundingClientRect(), [x, y] = middle(id), k = Math.max(0, Math.min(innerHeight, y)); m.style.transformOrigin = `${x - b.left}px ${k - b.top}px`; $('#view').style.transformOrigin = `50% ${scrollY + k}px`; };
const seek = e => { const m = $('#map'); return Math.max(0, e.offsetTop - m.clientHeight * .3); };
function seat(t) { const r = $('#map .root'); if (!r) return; r.innerHTML = t.value == null ? '' : Sky.drawn(t.value); Sky.hide(true); }
export function openMap(t) { // opens on the thing to do next
  const m = $('#map'), v = $('#view'); drop(); clearTimeout(timer); last = t; m.innerHTML = html(t); m.hidden = false; m.className = ''; m.style.transform = 'none'; draw(t); const go = $('#map .next') || $('#map .core'); m.scrollTop = go.matches('.core') ? 0 : seek(go); start = m.scrollTop; Sky.drift(start);
  origin(go.dataset.stop); const [x, y, r] = middle('core'); m.style.transform = ''; v.inert = $('#top').inert = true; void m.offsetWidth; m.className = start > 150 ? 'on deep' : 'on'; document.body.classList.add('mapped'); Sky.to({ x, y, r, v: t.value ?? 60 });
  light(); go.querySelector('.face').focus({ preventScroll: true, focusVisible: false }); timer = setTimeout(() => seat(t), still.matches ? 0 : 620);
}
export function freshMap(t) { const m = $('#map'), y = m.scrollTop; last = t; m.innerHTML = html(t); m.classList.add('calm'); draw(t); m.scrollTop = y; for (const e of m.querySelectorAll('.stop, .index, [data-to]')) e.classList.add('in'); seat(t); } // same place, new numbers
export function closeMap(to) { // fly into a screen, or back to where you were
  const m = $('#map'), v = $('#view'); if (m.hidden || m.className === 'gone') return; clearTimeout(timer); watch?.disconnect(); const [x, y, r] = middle('core'), k = middle(to)[1]; if (k < 0 || k > innerHeight) m.style.transformOrigin = '50% 50%'; else origin(to);
  Sky.hide(false); Sky.start({ x, y, r, o: 1, v: last.value ?? 60 }); m.className = 'gone'; document.body.classList.remove('mapped'); v.inert = false; Sky.drift(0);
  timer = setTimeout(() => { if (m.className === 'gone') { m.hidden = true; m.innerHTML = ''; } v.style.transformOrigin = ''; }, still.matches ? 0 : 420);
}
/* ---------- the satisfying part ---------- */
export function burst(el, big) { // a node answers the tap: it dips, and sparks leave it
  if (still.matches || !el?.closest('#map')) return; el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); const i = el.querySelector('i'); if (!i) return; const n = big ? 18 : 9, b = document.createElement('div'); b.className = `burst ${big ? 'bigb' : ''}`;
  b.innerHTML = '<s></s>' + Array.from({ length: n }, (_, k) => `<u style="--a:${k * 360 / n + (k % 2) * 9}deg;--l:${(big ? 74 : 44) + (k % 3) * 12}px"></u>`).join(''); i.append(b); setTimeout(() => b.remove(), 900);
}
export function shake(el) { el.classList.remove('no'); void el.offsetWidth; el.classList.add('no'); }
export function rankUp(ids) { // scroll to each medal that went up and celebrate it
  ids.forEach((id, k) => setTimeout(() => { const el = $(`#map [data-stop="${id}"]`); if (!el || !mapped()) return; $('#map').scrollTo({ top: seek(el), behavior: still.matches ? 'instant' : 'smooth' }); setTimeout(() => { el.classList.add('up'); burst(el.querySelector('.face'), true); }, still.matches ? 0 : 520); }, 900 + k * 1700));
}
$('#map').addEventListener('scroll', e => { const m = e.currentTarget; if (m.classList.contains('on')) { if (!$('#map .root')?.firstChild && Math.abs(m.scrollTop - start) > 4) { clearTimeout(timer); seat(last); } Sky.drift(m.scrollTop); m.classList.toggle('deep', m.scrollTop > 150); } }, { passive: true });
let wide = 0; addEventListener('resize', () => { if (mapped() && last && innerWidth !== wide) { wide = innerWidth; draw(last); for (const q of document.querySelectorAll('#map [data-to]')) q.classList.add('in'); } });
