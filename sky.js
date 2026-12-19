// The one sky behind every screen. Stars pan as tabs change; a single moon flies to wherever the current screen wants it.
import { moon, fullness } from './story.js';
const still = matchMedia('(prefers-reduced-motion: reduce)'), box = document.querySelector('#sky'), KEYS = ['x', 'y', 'r', 'v', 'o'];
let r = 11; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
box.innerHTML = `<div class="dawn"></div>${[40, 26, 14].map((n, k) => `<svg class="layer" style="--d:${[18, 42, 80][k]}px" viewBox="0 0 700 800" preserveAspectRatio="xMidYMid slice">${Array.from({ length: n }, (_, i) => `<circle cx="${(rnd() * 700).toFixed(0)}" cy="${(rnd() * 800).toFixed(0)}" r="${(.5 + k * .35 + rnd() * .5).toFixed(2)}" style="animation-delay:${-(i % 9) * .6}s"/>`).join('')}</svg>`).join('')}<svg class="moon" viewBox="-110 -110 220 220"><circle class="aura" r="104"/><circle r="90" fill="#2a241f"/><path class="lit"/><g class="sea"><circle cx="30" cy="-34" r="17"/><circle cx="46" cy="18" r="11"/><circle cx="12" cy="42" r="20"/><circle cx="-22" cy="-8" r="13"/><circle cx="-38" cy="34" r="9"/></g></svg>`;
const el = box.querySelector('.moon'), lit = box.querySelector('.lit'), aura = box.querySelector('.aura'), dawn = box.querySelector('.dawn');
let cur = null, tgt = null, anchor = null, raf = 0, last = 0, sy = 0, fixed = false;
const mix = t => `rgb(${[[246, 240], [234, 176], [217, 112]].map(([a, b]) => Math.round(a + (b - a) * t)).join(' ')})`;
function paint() {
  const g = Math.max(0, Math.min(1, (cur.v - 88) / 8)); el.style.transform = `translate(${cur.x - 110}px,${cur.y - 110}px) scale(${cur.r / 90})`; el.style.opacity = cur.o;
  const f = cur.v >= 89.5 ? 1 : Math.min(.95, fullness(cur.v)); lit.setAttribute('d', moon(f, 90)); lit.setAttribute('fill', mix(g)); aura.style.opacity = g * .8;
}
function tick(t) {
  const dt = Math.min(.05, (t - last) / 1000); last = t; if (anchor) aim(); const k = still.matches ? 1 : 1 - Math.exp(-dt * 6.5); let far = 0;
  for (const q of KEYS) { const e = tgt[q] - cur[q]; cur[q] = Math.abs(e) < .02 ? tgt[q] : cur[q] + e * k; far = Math.max(far, Math.abs(e)); } paint(); raf = far > .02 ? requestAnimationFrame(tick) : 0;
}
const wake = () => { cur ??= { ...tgt, y: tgt.y + 60, o: 0 }; if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
function aim() { const b = anchor.getBoundingClientRect(); if (b.width) Object.assign(tgt, { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 }); }
export function to(p) { anchor = null; tgt = { ...(tgt || { x: innerWidth / 2, y: -90, r: 30, v: 80, o: 1 }), o: 1, ...p }; wake(); }
// Sit where this element is. With none on screen, the moon rises out of view.
export function follow(node, v) { if (!node) return to({ y: -120 }); to({ v }); anchor = node; fixed = !!node.closest('.fit'); aim(); }
export const value = v => { if (tgt) { tgt.v = v; wake(); } };
export const pan = i => box.style.setProperty('--i', i), mood = (s = '', d = 0) => { box.dataset.s = s; dawn.style.opacity = d; };
addEventListener('scroll', () => { const d = scrollY - sy; sy = scrollY; if (anchor && cur && !fixed) { cur.y -= d; wake(); } }, { passive: true }); addEventListener('resize', () => { if (anchor) wake(); });
