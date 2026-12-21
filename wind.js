// Wind-down: the moon breathes, a sound plays, and everything fades to black when the time is up.
import * as Sky from './sky.js'; import { make, wav } from './sound.js';
const still = matchMedia('(prefers-reduced-motion: reduce)'), IN = 4, OUT = 6;
export const SOUNDS = [['off', 'Silent'], ['rain', 'Rain'], ['waves', 'Waves'], ['hum', 'Low hum']], TIMES = [10, 20, 30, 60];

let live = null;
export const running = () => !!live;
export const html = (kind, min) => `<section class="wind" aria-label="Wind-down"><div class="windtop"><span class="fine" id="wleft"></span><button class="link" data-act="windend">End</button></div><i class="breath" data-breath></i><p class="say" id="wsay" aria-live="off">Breathe in</p><div class="windctl"><div class="chips" role="group" aria-label="Sound">${SOUNDS.map(([k, t]) => `<button class="chip" data-act="sound" data-id="${k}" aria-pressed="${k === kind}">${t}</button>`).join('')}</div><div class="chips" role="group" aria-label="Minutes">${TIMES.map(t => `<button class="chip" data-act="mins" data-id="${t}" aria-pressed="${t === min}">${t} min</button>`).join('')}</div><p class="fine">Leave it. The screen dims, and it stops by itself.</p></div></section>`;
export function begin({ kind, min, value, finish }) {
  stop(); const L = live = { kind: 'off', t0: Date.now(), min, finish, value, audio: new Audio(), touch: Date.now(), raf: 0, lock: null, urls: {} }; L.audio.loop = true; sound(kind);
  navigator.wakeLock?.request('screen').then(w => { if (live === L) L.lock = w; else w.release(); }).catch(() => {});
  const box = document.querySelector('.wind'), seat = box.querySelector('[data-breath]').getBoundingClientRect(), say = box.querySelector('#wsay'), left = box.querySelector('#wleft'); L.poke = () => { L.touch = Date.now(); }; box.addEventListener('pointerdown', L.poke); let was = '';
  const tick = () => { if (live !== L) return; L.raf = requestAnimationFrame(tick); const s = (Date.now() - L.t0) / 1000, t = s % (IN + OUT), up = t < IN, u = up ? t / IN : 1 - (t - IN) / OUT, e = .5 - .5 * Math.cos(Math.PI * u), word = up ? 'Breathe in' : 'Breathe out', over = L.min * 60 - s;
    Sky.hold({ x: seat.left + seat.width / 2, y: seat.top + seat.height / 2, r: still.matches ? 70 : 52 + 40 * e, v: L.value }); if (word !== was) { was = word; say.textContent = word; say.classList.remove('in'); void say.offsetWidth; say.classList.add('in'); } const m = Math.max(0, Math.ceil(over / 60)); if (left.dataset.m !== String(m)) { left.dataset.m = m; left.textContent = `${m} min left`; }
    const idle = Date.now() - L.touch > 12000; document.body.classList.toggle('dim', idle); if (over <= 0) end(true); };
  tick();
}
const url = (L, k, fade) => L.urls[k + fade] ??= URL.createObjectURL(wav(L[k] ??= make(k), fade ? u => (1 - u) ** 2 : undefined));
export function sound(k) { const L = live; if (!L) return; L.kind = k; if (k === 'off') return L.audio.pause(); L.audio.loop = true; L.audio.src = url(L, k, false); L.audio.play().catch(() => {}); }
export function minutes(m) { if (live) { live.min = m; live.t0 = Date.now(); } }
export function end(done) { const L = live; if (!L) return; const spent = Math.round((Date.now() - L.t0) / 60000); stop(done); L.finish(spent, done); }
export function stop(fade) { const L = live; live = null; if (!L) return; cancelAnimationFrame(L.raf); L.lock?.release().catch(() => {}); document.body.classList.remove('dim'); const free = () => { L.audio.pause(); L.audio.removeAttribute('src'); Object.values(L.urls).forEach(u => URL.revokeObjectURL(u)); }; if (fade && L.kind !== 'off') { L.audio.loop = false; L.audio.src = url(L, L.kind, true); L.audio.onended = free; L.audio.play().catch(free); } else free(); }
