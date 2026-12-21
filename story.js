// The night as a journey: scrolling moves time, the path dips as sleep gets deeper, the dot beats at the real heart rate.
import * as E from './engine.js'; import * as T from './stages.js';
const LANE = { A: .13, R: .37, L: .61, D: .86 }, NAME = { A: 'Awake', R: 'REM sleep', L: 'Light sleep', D: 'Deep sleep' }, COL = { D: '#f0b070', L: '#7d5228', R: '#c97a30', A: '#f6ead9' }, LONG = 2600, PX = 3;
const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), min = x => `${Math.round(x)} min`;
const real = n => n.stages.filter(s => s[0] in LANE), stageAt = (st, m) => (st.find(s => m >= s[1] && m < s[2]) || st.filter(s => s[1] <= m).at(-1) || ['A'])[0];

// How full a moon a score earns: 90 is a full one.
export const fullness = v => clamp((v - 10) / 80, .05); // 90 fills the moon
export function moon(f, r) { return f >= .995 ? `M0,${-r}A${r},${r} 0 1 1 0,${r}A${r},${r} 0 1 1 0,${-r}Z` : `M0,${-r}A${r},${r} 0 0 1 0,${r}A${(r * Math.abs(1 - 2 * f)).toFixed(2)},${r} 0 0 ${f > .5 ? 1 : 0} 0,${-r}Z`; }

// The smoothed depth of the night, minute by minute, from 0 (top) to 1.
function curve(n) { const st = real(n), N = Math.ceil(n.inBed), raw = Array.from({ length: N + 1 }, (_, m) => LANE[stageAt(st, m)]); return raw.map((_, m) => { let a = 0, b = 0; for (let k = -4; k <= 4; k++) { const v = raw[clamp(m + k, 0, N)], w = 5 - Math.abs(k); a += v * w; b += w; } return a / b; }); }
// The whole night as one horizon line, for the home screen.
const PTS = 130, shapes = new WeakMap(); // every night drawn with the same number of points, so one can melt into another
export function heights(n) { if (!shapes.has(n)) { const c = curve(n); shapes.set(n, Float32Array.from({ length: PTS + 1 }, (_, i) => c[Math.round(i / PTS * (c.length - 1))])); } return shapes.get(n); }
const trace = (h, W, H) => Array.from(h, (v, i) => `${(i / PTS * W).toFixed(1)},${(v * (H - 8)).toFixed(1)}`).join(' ');
let was = null, melt = 0;
export function settleLine(svg, n, H = 84) { // melt the last landscape into this one
  if (!n) return void (was = null); const to = heights(n), from = was; was = to; cancelAnimationFrame(melt); if (!svg || !from || from === to || still.matches) return; const fill = svg.querySelector('polygon'), line = svg.querySelector('polyline'), t0 = performance.now();
  const f = t => { if (!svg.isConnected) return; const u = Math.min(1, Math.max(0, (t - t0) / 420)), e = 1 - (1 - u) ** 3, h = to.map((v, i) => from[i] + (v - from[i]) * e), p = trace(h, 390, H); line.setAttribute('points', p); fill.setAttribute('points', `0,${H} ${p} 390,${H}`); if (u < 1) { was = h; melt = requestAnimationFrame(f); } else was = to; }; f(t0);
}
export function skyline(n, H = 84) { const W = 390, pts = [trace(heights(n), W, H)]; return `<svg class="line390" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="hz" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c97a30" stop-opacity=".34"/><stop offset="1" stop-color="#c97a30" stop-opacity="0"/></linearGradient></defs><polygon class="rise" points="0,${H} ${pts.join(' ')} ${W},${H}" fill="url(#hz)"/><polyline class="draw" pathLength="1" points="${pts.join(' ')}"/></svg>`; }

// The points of this night worth stopping for, in order. `at` is minutes after getting into bed.
export function moments(n) {
  const s = T.shape(n), o = [{ at: 0, t: `Into bed at ${E.clock(n.bed)}` }]; if (!s) return o;
  o.push({ at: s.on, t: `Asleep after ${min(n.tts)}` });
  const top = r => [...r].sort((x, y) => y.min - x.min)[0], D = top(s.D), R = top(s.R), w = real(n).filter(q => q[0] === 'A' && q[1] > s.on && q[2] - q[1] > 5 && q[2] <= s.end).sort((x, y) => (y[2] - y[1]) - (x[2] - x[1]))[0];
  if (s.D[0]) o.push({ at: s.D[0].a, t: s.D[0] === D ? `Your longest deep sleep: ${min(D.min)}` : `First deep sleep: ${min(s.D[0].min)}` }); if (D && D !== s.D[0]) o.push({ at: D.a, t: `Your longest deep sleep: ${min(D.min)}` });
  if (s.R[0]) o.push({ at: s.R[0].a, t: `First REM, ${E.hm(s.remLat)} after falling asleep` }); if (R && R !== s.R[0]) o.push({ at: R.a, t: `Your longest REM: ${min(R.min)}` });
  if (w) o.push({ at: w[1], t: `Awake for ${min(w[2] - w[1])}` }); if (s.low) o.push({ at: s.low.at, t: `Your heart at its slowest: ${Math.round(s.low.v)} bpm` });
  o.push({ at: n.inBed, t: `Up at ${E.clock(n.wake)}. ${n.isActual ? 'Score' : 'Estimated score'} ${Math.round(n.value)}` });
  return o.sort((x, y) => x.at - y.at);
}

export function html(n, top) {
  return `<section class="story" style="--long:${LONG}px" aria-label="Replay of the night"><div class="stage">${top}
  <div class="now"><b class="clk"></b><span><b class="st"></b><small class="bpm"></small></span></div><svg class="scene" aria-hidden="true"></svg><p class="cap" aria-live="off"></p>
  <div class="tally">${['D', 'R', 'L', 'A'].map(k => `<div><i style="background:${COL[k]}"></i><span>${{ D: 'Deep', R: 'REM', L: 'Light', A: 'Awake' }[k]}</span><b data-k="${k}"></b></div>`).join('')}</div>
  <div class="ctl"><button class="pill" data-play>Play</button><span class="tape"><span class="cyc">${real(n).map(q => `<i style="flex:${q[2] - q[1]};background:${COL[q[0]]}"></i>`).join('')}</span><input type="range" min="0" max="1000" value="0" aria-label="Move through the night"></span></div></div></section>`;
}

let stop = () => {};
export function unmount() { stop(); stop = () => {}; }
export function mount(root, n, sky) {
  unmount(); const q = s => root.querySelector(s), stage = q('.stage'), svg = q('.scene'), range = q('input'), btn = q('[data-play]'), st = real(n), ms = moments(n), hr = (n.vit?.hr || []).filter(h => h[0] <= n.inBed), N = Math.ceil(n.inBed);
  const soft = curve(n);
  let W = 0, H = 0, el = {}, shown = null, play = null, frame = 0, last = 0, beat = 0, cap = null, dead = false;
  const depth = m => { const i = Math.floor(clamp(m, 0, N)), f = clamp(m, 0, N) - i; return (soft[i] + (soft[Math.min(N, i + 1)] - soft[i]) * f) * H; };
  function build() { // redrawn only when the size changes
    W = svg.clientWidth; H = svg.clientHeight; if (!W || !H) return; const L = 260, pts = [`${-L},${depth(0)}`]; for (let m = 0; m < n.inBed; m++) pts.push(`${m * PX},${depth(m).toFixed(1)}`); for (const x of [0, L]) pts.push(`${n.inBed * PX + x},${depth(n.inBed).toFixed(1)}`);
    const line = pts.join(' '), far = n.inBed * PX + L;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `<defs><linearGradient id="gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c97a30" stop-opacity=".3"/><stop offset="1" stop-color="#c97a30" stop-opacity="0"/></linearGradient><clipPath id="cp"><rect x="${-L}" y="0" width="0" height="${H}"/></clipPath></defs>
    ${Object.entries(LANE).map(([k, v]) => `<line x1="0" x2="${W}" y1="${v * H}" y2="${v * H}" stroke="#3a322b" stroke-dasharray="2 6"/>`).join('')}
    <g class="world"><polygon points="${-L},${H} ${line} ${far},${H}" fill="url(#gd)" clip-path="url(#cp)"/><polyline points="${line}" stroke="#4a4038" stroke-width="2"/><polyline points="${line}" stroke="#f0b070" stroke-width="3" clip-path="url(#cp)"/>${ms.map(x => `<circle class="mk" cx="${x.at * PX}" cy="${depth(x.at).toFixed(1)}" r="4"/>`).join('')}</g>${Object.entries(LANE).map(([k, v]) => `<text x="18" y="${v * H - 7}">${{ A: 'Awake', R: 'REM', L: 'Light', D: 'Deep' }[k]}</text>`).join('')}<circle class="halo" r="9"/><circle class="dot" r="7"/>`;
    const g = s => svg.querySelector(s); el = { world: g('.world'), halo: g('.halo'), dot: g('.dot'), clip: g('#cp rect'), L }; const p = shown; shown = null; draw(p ?? goal());
  }
  const base = () => root.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(stage).top), goal = () => clamp((scrollY - base()) / LONG), jump = p => scrollTo(0, base() + p * LONG);
  function draw(p) {
    if (!W) return; shown = p; const t = p * n.inBed, k = p >= 1 ? 'A' : stageAt(st, t), cx = W * .45, y = depth(t), x = t * PX;
    el.world.style.transform = `translateX(${cx - x}px)`; el.clip.setAttribute('width', x + el.L); const box = svg.getBoundingClientRect(); sky.to({ x: box.left - sky.shift() + W * (.2 + .66 * p), y: box.top + H * (.3 - .18 * Math.sin(Math.PI * p)), r: 18, v: n.value }); sky.mood(k, clamp((p - .8) / .2)); el.dot.style.transform = `translate(${cx}px,${y}px)`; el.halo.dataset.at = `${cx}px,${y}px`;
    stage.dataset.s = k; q('.clk').textContent = E.clock(n.bed + t); q('.st').textContent = p >= 1 ? 'Up' : NAME[k]; const h = heart(t); q('.bpm').textContent = h ? `Heart ${Math.round(h)} bpm` : '';
    for (const b of root.querySelectorAll('[data-k]')) b.textContent = E.hm(st.reduce((a, s) => a + (s[0] === b.dataset.k ? clamp(t - s[1], 0, s[2] - s[1]) : 0), 0));
    const c = ms.filter(m => m.at <= t + .5).at(-1), say = c && (t - c.at < 45 || p >= 1) ? c.t : ''; if (say !== cap) { cap = say; const e = q('.cap'); e.textContent = say; e.classList.remove('in'); void e.offsetWidth; e.classList.add('in'); }
    root.querySelectorAll('.mk').forEach((m, i) => m.classList.toggle('on', ms[i].at <= t + .5)); if (document.activeElement !== range || play) range.value = p * 1000; range.setAttribute('aria-valuetext', `${E.clock(n.bed + t)}, ${NAME[k]}`);
  }
  function heart(t) { let b = null; for (const h of hr) if (Math.abs(h[0] - t) <= 8 && (!b || Math.abs(h[0] - t) < Math.abs(b[0] - t))) b = h; return b?.[1]; }
  const setPlay = on => { play = on ? { y: scrollY } : null; btn.textContent = on ? 'Pause' : 'Play'; };
  function tick(now) {
    if (dead) return; frame = requestAnimationFrame(tick); const dt = Math.min(.05, (now - last) / 1000); last = now; if (!W) return;
    if (play) { play.y += LONG / 32 * dt; scrollTo(0, play.y); if (goal() >= 1) setPlay(false); }
    const g = goal(); if (shown == null || Math.abs(g - shown) > .00005) draw(still.matches || shown == null ? g : Math.abs(g - shown) < .0004 ? g : shown + (g - shown) * (1 - Math.exp(-dt * 9)));
    if (still.matches) { el.halo.style.opacity = 0; return; } const h = heart(shown * n.inBed); if (h) beat = (beat + dt * h / 60) % 1; el.halo.style.transform = `translate(${el.halo.dataset.at}) scale(${1 + beat * 1.6})`; el.halo.style.opacity = h ? (1 - beat) * .6 : 0;
  }
  const halt = () => { if (play) setPlay(false); }; btn.onclick = () => { if (!play && goal() >= .995) jump(0); setPlay(!play); }; range.oninput = () => { halt(); jump(range.value / 1000); };
  addEventListener('wheel', halt, { passive: true }); addEventListener('touchmove', halt, { passive: true }); const ro = new ResizeObserver(build); ro.observe(svg);
  stop = () => { dead = true; cancelAnimationFrame(frame); ro.disconnect(); removeEventListener('wheel', halt); removeEventListener('touchmove', halt); };
  build(); frame = requestAnimationFrame(tick);
}
