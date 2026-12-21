// One night as a picture to keep or send: the moon, the landscape and four numbers.
import * as E from './engine.js'; import * as Y from './story.js';
export function draw(n, title) {
  const W = 1080, H = 1350, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d'), serif = 'ui-serif, "New York", Georgia, serif', sans = '-apple-system, system-ui, sans-serif', say = (t, x, y, f, col, al = 'left') => { g.font = f; g.fillStyle = col; g.textAlign = al; g.fillText(t, x, y); };
  g.fillStyle = '#14110f'; g.fillRect(0, 0, W, H); let s = 11; const r = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 150; i++) { g.globalAlpha = .15 + r() * .6; g.fillStyle = '#f6ead9'; g.beginPath(); g.arc(r() * W, r() * 900, .8 + r() * 2, 0, 7); g.fill(); } g.globalAlpha = 1;
  const full = n.value >= 89.5, R = 190; g.save(); g.translate(W - 300, 350); g.fillStyle = '#2a241f'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill(); g.fillStyle = full ? '#f0b070' : '#f6ead9'; g.fill(new Path2D(Y.moon(full ? 1 : Math.min(.95, Y.fullness(n.value)), R))); g.fillStyle = '#14110f'; g.globalAlpha = .07; for (const [x, y, q] of [[30, -34, 17], [46, 18, 11], [12, 42, 20], [-22, -8, 13], [-38, 34, 9]]) { g.beginPath(); g.arc(x * R / 90, y * R / 90, q * R / 90, 0, 7); g.fill(); } g.restore();
  say(title, 80, 130, `500 38px ${sans}`, '#c4b5a3'); say(String(Math.round(n.value)), 66, 430, `400 320px ${serif}`, '#f6ead9'); say(`Moon score, rank ${n.marks.rank}`, 80, 536, `400 34px ${sans}`, '#c4b5a3');
  const h = Y.heights(n), top = 640, tall = 330, x = i => i / (h.length - 1) * W, y = v => top + v * tall, path = () => { g.beginPath(); h.forEach((v, i) => i ? g.lineTo(x(i), y(v)) : g.moveTo(0, y(v))); }, fill = g.createLinearGradient(0, top, 0, top + tall + 60); fill.addColorStop(0, 'rgba(201,122,48,.42)'); fill.addColorStop(1, 'rgba(201,122,48,0)'); path(); g.lineTo(W, top + tall + 60); g.lineTo(0, top + tall + 60); g.fillStyle = fill; g.fill(); path(); g.lineWidth = 7; g.lineJoin = 'round'; g.strokeStyle = '#f0b070'; g.stroke();
  say(E.clock(n.bed), 80, top + tall + 110, `400 32px ${sans}`, '#a39484'); say(E.clock(n.wake), W - 80, top + tall + 110, `400 32px ${sans}`, '#a39484', 'right');
  [['Asleep', E.hm(n.asleep)], ['Deep', E.hm(n.deep)], ['REM', E.hm(n.rem)], ['Wake-ups', String(n.awakenings)]].forEach(([t, v], i) => { const X = 80 + i * 240; say(t, X, 1200, `400 32px ${sans}`, '#a39484'); say(v, X, 1262, `400 52px ${serif}`, '#f6ead9'); }); return c;
}
export async function share(n, title) {
  const blob = await new Promise(f => draw(n, title).toBlob(f, 'image/png')), file = new File([blob], `night-${n.date}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') throw e; } return; }
  const u = URL.createObjectURL(blob); Object.assign(document.createElement('a'), { href: u, download: file.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
