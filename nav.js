// Ways to travel: a ribbon of nights, and screens that follow the finger. No app data in here, only movement.
import { moon, fullness } from './story.js'; import * as Sky from './sky.js';
const still = matchMedia('(prefers-reduced-motion: reduce)'), EASE = 'cubic-bezier(.22, 1, .36, 1)', $ = s => document.querySelector(s);

/* ---------- the moon ribbon ----------
   One moon per night, oldest on the left. The last one is tonight, still empty. */
const CELL = 44; let sig = '', n = 0, at = -1, pick = () => {}, raf = 0;
const disc = v => v == null ? '<circle r="9" fill="none" stroke="#a39484" stroke-width="1.6" stroke-dasharray="2.6 3"/>' : `<circle r="10" fill="#3a322b"/><path d="${moon(v >= 89.5 ? 1 : Math.min(.95, fullness(v)), 10)}" fill="${v >= 89.5 ? '#f0b070' : '#f6ead9'}"/>`;
export const mini = v => `<svg viewBox="-12 -12 24 24" aria-hidden="true">${disc(v)}</svg>`;
export function ribbon(list, i, onPick) { // list: [{ v, t }]
  const box = $('#ribbon'), key = list.map(x => Math.round(x.v ?? -1)).join() + list.at(-2)?.t; pick = onPick; n = list.length;
  if (key !== sig) { sig = key; at = -1; box.innerHTML = list.map((x, k) => `<button data-i="${k}" tabindex="-1" aria-label="${x.t}${x.v == null ? '' : `, ${Math.round(x.v)}`}">${mini(x.v)}</button>`).join(''); }
  if (i !== at) { const far = Math.abs(i - at) > 8 || at < 0 || still.matches; at = i; if (Math.abs(box.scrollLeft - i * CELL) > 2) { box.scrollTo({ left: i * CELL, behavior: far ? 'instant' : 'smooth' }); aimed = far ? null : i; } }
  size();
}
let aimed = null; // while gliding to a chosen night, don't pick the ones passed on the way
function size() { const box = $('#ribbon'), c = box.scrollLeft / CELL, kids = box.children; for (let k = Math.max(0, Math.floor(c) - 6); k <= Math.min(n - 1, Math.ceil(c) + 6); k++) { const d = Math.min(1, Math.abs(k - c) / 1.6); kids[k].style.setProperty('--k', (1.28 - d * .62).toFixed(3)); kids[k].style.setProperty('--o', (1 - Math.min(1, Math.abs(k - c) / 4.4) * .55).toFixed(2)); } }
$('#ribbon').addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; size(); const i = Math.max(0, Math.min(n - 1, Math.round($('#ribbon').scrollLeft / CELL))); if (aimed != null) { if (i === aimed) aimed = null; return; } if (i !== at && n && !$('#top').inert) { at = i; pick(i); } }); }, { passive: true });
for (const ev of ['touchstart', 'pointerdown', 'wheel']) $('#ribbon').addEventListener(ev, () => { aimed = null; }, { passive: true });
$('#ribbon').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) step(+b.dataset.i - at); });
$('#ribbon').addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); step(d); } });
export function step(d) { const i = Math.max(0, Math.min(n - 1, at + d)); if (i !== at) pick(i); }

/* ---------- moving between screens ----------
   The old screen is copied, the new one is drawn for real, and both move together. */
let ghost = null, done = 0;
const wide = () => Math.min(innerWidth, document.documentElement.clientWidth), view = () => $('#view'), put = (el, x, o = 1) => { el.style.transform = x ? `translateX(${x}px)` : ''; el.style.opacity = o === 1 ? '' : o; };
export function snap() { // a still copy of the current screen, exactly where it is
  drop(); const v = view(), g = v.cloneNode(true), st = v.querySelector('.stage'), box = v.querySelector('.steps2')?.scrollTop, top = st && st.getBoundingClientRect().top - v.querySelector('.story').getBoundingClientRect().top;
  g.removeAttribute('id'); g.className = `${v.className} ghost`; g.classList.remove('enter'); g.inert = true; g.setAttribute('aria-hidden', 'true'); g.style.cssText = `top:${-scrollY}px`; if (st) g.querySelector('.stage').style.cssText = `position:relative;top:${top}px`;
  document.body.append(g); if (box) g.querySelector('.steps2').scrollTop = box; return ghost = g;
}
export function drop() { clearTimeout(done); ghost?.remove(); ghost = null; const v = view(); v.style.transition = v.style.transform = v.style.opacity = ''; Sky.blend(null); }
function settle(to, gone, then, ms = 460) { // let both screens glide to rest
  const v = view(), g = ghost; if (still.matches) { drop(); return then?.(); } void v.offsetWidth; for (const el of [v, g]) if (el) el.style.transition = `transform ${ms}ms ${EASE}, opacity ${ms}ms ${EASE}`;
  put(v, to, to ? .4 : 1); if (g) put(g, gone, gone ? .0 : 1); clearTimeout(done); done = setTimeout(() => { drop(); then?.(); }, ms);
}
export const moving = () => !!ghost;
export function slide(dir, draw) { // a tab was tapped
  if (still.matches) return draw(); snap(); draw(); const W = wide(); put(view(), dir * W * .55, 0); settle(0, -dir * W * .55);
}
export function swipe({ next, show, undo }) {
  let s = null; const free = t => t.closest?.('#view') && !t.closest('svg.ch, input, textarea, .tape, .own');
  addEventListener('touchstart', e => { const t = e.touches[0]; s = e.touches.length === 1 && free(e.target) ? { x: t.clientX, y: t.clientY, t: performance.now(), on: 0, dx: 0 } : null; }, { passive: true });
  addEventListener('touchmove', e => {
    if (!s || s.on < 0) return; const t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (!s.on) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) return void (s.on = -1); if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return; s.dir = dx < 0 ? 1 : -1; s.to = next(s.dir); s.on = 1; s.x = t.clientX; if (s.to) { s.top = scrollY; snap(); s.from = Sky.now(); show(s.to); } return; }
    const W = wide(); s.dx = dx; s.v = (dx - (s.last ?? dx)) / Math.max(1, e.timeStamp - (s.when ?? e.timeStamp - 16)); s.last = dx; s.when = e.timeStamp;
    if (!s.to) return put(view(), dx * .22); const x = s.dir > 0 ? Math.max(-W, Math.min(0, dx)) : Math.min(W, Math.max(0, dx)), p = Math.abs(x) / W; put(ghost, x, 1 - p * .5); put(view(), x + s.dir * W, .5 + p * .5); Sky.blend(s.from, p); Sky.pan(null, p * s.dir);
  }, { passive: true });
  const end = e => {
    const q = s; s = null; if (!q || q.on !== 1) return; if (!q.to) return settle(0, 0, null, 380); const W = wide(), go = e.type === 'touchend' && (Math.abs(q.dx) > W * .32 || (q.v || 0) * -q.dir > .35) && q.dx * -q.dir > 0; Sky.pan(null, go ? 1 * q.dir : 0, true);
    if (go) { Sky.blend(null); settle(0, -q.dir * W); } else { Sky.blend(q.from, 0); settle(q.dir * W, 0, () => undo(q.top)); }
  };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
}
