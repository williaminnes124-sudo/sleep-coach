// Reads past sleep scores out of a Google Takeout download, on the phone. Nothing is uploaded anywhere.
const u16 = (d, o) => d.getUint16(o, true), u32 = (d, o) => d.getUint32(o, true), view = async b => new DataView(await b.arrayBuffer());
const WANT = /(^|\/)(UserSleepScores|sleep_score)[^/]*$/i;
async function unzip(file) { // reads only the list of contents and the score files, so a huge download is fine
  const tail = await view(file.slice(Math.max(0, file.size - 66000))); let e = tail.byteLength - 22; while (e >= 0 && u32(tail, e) !== 0x06054b50) e--; if (e < 0) throw new Error('That zip file looks incomplete. Try downloading it again.');
  const size = u32(tail, e + 12), at = u32(tail, e + 16); if (at === 0xffffffff) throw new Error('That download is too big to open here. Unzip it, then pick the UserSleepScores file.');
  const dir = await view(file.slice(at, at + size)), out = [];
  for (let p = 0; p + 46 <= dir.byteLength && u32(dir, p) === 0x02014b50;) {
    const n = u16(dir, p + 28), name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, n)), len = u32(dir, p + 20), off = u32(dir, p + 42), how = u16(dir, p + 10); p += 46 + n + u16(dir, p + 30) + u16(dir, p + 32);
    if (!WANT.test(name) || /readme/i.test(name)) continue; const h = await view(file.slice(off, off + 30)), from = off + 30 + u16(h, 26) + u16(h, 28), body = file.slice(from, from + len);
    out.push(how ? await new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : await body.text());
  }
  return out;
}
const cells = l => { const o = []; let c = '', q = false; for (const ch of l) if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(c.trim()); c = ''; } else c += ch; o.push(c.trim()); return o; };
const when = s => Date.parse(String(s).trim().replace(' ', 'T').replace(/ ?UTC$/, 'Z').replace(/([+-]\d\d)(\d\d)$/, '$1:$2').replace(/(T[\d:.]+)$/, '$1Z'));
const PART = /time|offset|\bid\b|source|duration|composition|revital|restless|sound|deep|rem|heart|version|type/;
// One file can hold several scores for a night: Google's old score, its new one, or reworked copies. Keep them all, tagged by where they came from.
export function parse(text) { // -> [{ t, score, kind }]
  const [top, ...rest] = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim()), head = cells(top || '').map(h => h.toLowerCase().replace(/[^a-z]+/g, ' ').trim()), find = f => head.map((h, i) => [h, i]).filter(([h]) => f(h)).map(x => x[1]);
  const cols = find(h => /score/.test(h) && !PART.test(h)), time = ['score time', 'timestamp', 'sleep end'].map(k => head.indexOf(k)).find(i => i >= 0) ?? -1, old = find(h => /composition|revital/.test(h)), src = find(h => /source|version|algorithm/.test(h)); if (!cols.length || time < 0) return [];
  return rest.map(cells).flatMap(c => cols.map(i => ({ t: when(c[time]), score: c[i] === '' ? NaN : Math.round(+c[i]), kind: [head[i], old.some(k => +c[k] > 0) ? 'old' : 'new', ...src.map(k => c[k])].join('|') }))).filter(x => Number.isFinite(x.t) && x.score >= 1 && x.score <= 100);
}
// Every distinct set of scores in the download, the likeliest first: closest to scores already typed in, then to the usual score.
export function options(list, nights, typed = {}, usual = null) {
  const sets = [], seen = new Set(), add = l => { const m = match(l, nights), k = JSON.stringify(Object.entries(m).sort()); if (Object.keys(m).length && !seen.has(k)) { seen.add(k); sets.push(m); } };
  for (const k of new Set(list.map(x => x.kind))) { const l = list.filter(x => x.kind === k); add(l); add([...l].reverse()); } add(list);
  const avg = a => a.reduce((s, x) => s + x, 0) / a.length, off = m => { const both = Object.keys(m).filter(k => typed[k] != null), v = Object.entries(m).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 28).map(x => x[1]); return (both.length ? 10 * avg(both.map(k => Math.abs(m[k] - typed[k]))) : 0) + (usual == null ? 0 : Math.abs(avg(v) - usual)); };
  return sets.sort((a, b) => off(a) - off(b));
}
// Three nights that tell this set apart from the ones still to come: recent, and different where they can be.
export function checks(set, others = []) { const days = Object.keys(set).sort().reverse().slice(0, 21), gap = k => Math.max(0, ...others.map(o => o[k] == null ? 0 : Math.abs(o[k] - set[k]))), hi = Math.max(...days.map(k => set[k])); return days.map((k, i) => [k, gap(k) * 10 + (set[k] === hi ? 5 : 0) - i * .5]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]).sort().reverse(); }
export const columns = text => cells(text.replace(/^\uFEFF/, '').split(/\r?\n/)[0] || '').join(', ').slice(0, 600);
// Each score belongs to the night that ended closest to it. Night times are stored as local time; `off` turns them back.
export function match(list, nights) { const out = {}; for (const x of list) { let best = null, gap = 8 * 36e5; for (const n of nights) { const g = Math.abs(x.t - (n.end - (n.off || 0))); if (g < gap) { gap = g; best = n; } } if (best && (!out[best.date] || gap <= out[best.date].gap)) out[best.date] = { score: x.score, gap }; } return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.score])); }
export async function read(files) { const texts = []; for (const f of files) { const sig = f.size > 4 ? u32(await view(f.slice(0, 4)), 0) : 0; if (sig === 0x04034b50) texts.push(...await unzip(f)); else if (f.size < 2e7) texts.push(await f.text()); } return { list: texts.flatMap(parse), columns: [...new Set(texts.map(columns))].join('\n') }; }
