// Rain, waves and a low hum, worked out on the phone itself.
const RATE = 22050;
// Sounds are made on the phone, so there's nothing to download and nothing to pay for. `sec` long, with ends that join.
export function make(kind, sec = 48) {
  const n = sec * RATE, x = RATE * 2, a = new Float32Array(n + x); let seed = 9, b = 0, b1 = 0, b2 = 0, lp = 0, drop = 0, ring = 0, ph = 0; const r = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1;
  for (let i = 0; i < a.length; i++) { const w = r(); b = (b + .02 * w) / 1.02;
    if (kind === 'hum') { b1 += .03 * (b * 3.4 - b1); a[i] = b1 * 1.5; }
    else if (kind === 'waves') { const t = i / RATE, s = Math.max(0, Math.sin(2 * Math.PI * t / 12)) ** 1.6, s2 = Math.max(0, Math.sin(2 * Math.PI * t / 16 + 2)) ** 2; lp += (.04 + .25 * s) * (w - lp); a[i] = b * 1.1 * (.35 + .5 * s) + lp * (.05 + .5 * s + .2 * s2); }
    else { lp += .32 * (w - lp); b2 = .985 * b2 + .015 * lp; if (r() > .99925) { drop = .22 + .2 * Math.abs(r()); ring = .10 + .16 * Math.abs(r()); } drop *= .9965; ph += ring; a[i] = (lp - b2) * .34 + b * .4 + Math.sin(ph) * drop * .22; } }
  for (let i = 0; i < x; i++) { const k = i / x; a[i] = a[i] * Math.sqrt(k) + a[n + i] * Math.sqrt(1 - k); } let top = 0; for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(a[i])); const out = a.subarray(0, n); for (let i = 0; i < n; i++) out[i] *= .7 / top; return out;
}
export function wav(d, gain = () => 1) { const v = new DataView(new ArrayBuffer(44 + d.length * 2)), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); v.setUint32(4, 36 + d.length * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, d.length * 2, true); for (let i = 0; i < d.length; i++) v.setInt16(44 + i * 2, d[i] * gain(i / d.length) * 32767, true); return new Blob([v], { type: 'audio/wav' }); }
