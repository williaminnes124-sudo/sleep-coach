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
export function parse(text) { // -> [{ t, score }]
  const [top, ...rest] = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim()), head = cells(top || '').map(h => h.toLowerCase().replace(/[^a-z]+/g, ' ').trim()), score = head.findIndex(h => h === 'overall score'), time = ['score time', 'timestamp', 'sleep end'].map(k => head.indexOf(k)).find(i => i >= 0) ?? -1;
  if (score < 0 || time < 0) return []; return rest.map(cells).map(c => ({ t: when(c[time]), score: Math.round(+c[score]) })).filter(x => Number.isFinite(x.t) && x.score >= 1 && x.score <= 100);
}
// Each score belongs to the night that ended closest to it. Night times are stored as local time; `off` turns them back.
export function match(list, nights) { const out = {}; for (const x of list) { let best = null, gap = 8 * 36e5; for (const n of nights) { const g = Math.abs(x.t - (n.end - (n.off || 0))); if (g < gap) { gap = g; best = n; } } if (best && (!out[best.date] || gap <= out[best.date].gap)) out[best.date] = { score: x.score, gap }; } return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.score])); }
export async function read(files) { const texts = []; for (const f of files) { const sig = f.size > 4 ? u32(await view(f.slice(0, 4)), 0) : 0; if (sig === 0x04034b50) texts.push(...await unzip(f)); else if (f.size < 2e7) texts.push(await f.text()); } return texts.flatMap(parse); }
