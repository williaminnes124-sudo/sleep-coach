// Keeps this app the same on every device, through a hidden folder in the person's own Google Drive that only this app can open.
// Off until it is turned on. Each device writes only its own file, so two devices can never overwrite each other's upload.
// Every entry (one score, one answer, one note) is merged by itself: the newest edit wins, and deletions are remembered.
// Never sent: the AI key, the AI's replies and the Google sign-in.
const KEY = 'sc.sync', API = 'https://www.googleapis.com/', NAME = /^device-[0-9a-f]{16}\.json$/, DAY = /^\d{4}-\d\d-\d\d$/;
export const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const ONE = { usual: null, age: 'adult', wind: { kind: 'rain', min: 20 }, exp: null }, MAPS = ['scores', 'logs', 'plans', 'on'], LISTS = { notes: x => x.id, answers: x => `${x.id}~${x.night}`, off: x => x.id, past: x => `${x.id}~${x.at}` };
const js = v => JSON.stringify(v ?? null), copy = v => v == null ? null : JSON.parse(js(v)), own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const place = (S, kind) => kind === 'on' || kind === 'off' ? S.tried : S;

/* ---------- entries ---------- */
export function flat(S) { // the whole state as { "kind|key|part": value }
  const o = {}, put = (v, ...p) => { if (v != null) o[p.map(encodeURIComponent).join('|')] = v; };
  for (const [k, d] of Object.entries(ONE)) if (js(S[k]) !== js(d)) put(S[k], k);
  for (const [d, v] of Object.entries(S.scores || {})) put(v, 'scores', d);
  for (const [d, l] of Object.entries(S.logs || {})) for (const [f, v] of Object.entries(l || {})) put(v, 'logs', d, f);
  for (const [d, v] of Object.entries(S.plans || {})) put(v, 'plans', d);
  for (const [k, v] of Object.entries(S.tried?.on || {})) put(v, 'on', k);
  for (const [k, id] of Object.entries(LISTS)) for (const x of place(S, k)?.[k] || []) put(x, k, id(x));
  return o;
}
// Notes what changed since last time. The first time, nothing has a known age, so everything counts as old.
export function stamp(reg, S, now, first = false) {
  const f = flat(S), out = { ...reg }; let changed = false, t = first ? 1 : now; if (!first) for (const r of Object.values(reg)) if (r.t >= t) t = r.t + 1;
  for (const [p, v] of Object.entries(f)) if (!own(reg, p) || js(reg[p].v) !== js(v)) { out[p] = { v: copy(v), t }; changed = true; }
  if (!first) for (const p of Object.keys(reg)) if (!own(f, p) && reg[p].v != null) { out[p] = { v: null, t }; changed = true; }
  return changed ? out : reg;
}
// Both sides equally old and different: keep as much of both as makes sense. The order of a and b never matters.
function tie(p, a, b) {
  if (a == null || b == null) return a ?? b; const part = p.split('|');
  if (part[0] === 'logs' && part[2] === 'habits' && Array.isArray(a) && Array.isArray(b)) return [...new Set([...a, ...b])].sort();
  if (part[0] === 'logs' && part[2] === 'note') { a = String(a); b = String(b); return a.includes(b) ? a : b.includes(a) ? b : [a, b].sort().join(' / '); }
  if (part[0] === 'logs' && part[2] === 'wind') return Math.max(a, b);
  if (part[0] === 'exp' && a.start !== b.start) return a.start < b.start ? a : b;
  return js(a) > js(b) ? a : b;
}
export function merge(a, b) {
  const out = { ...a };
  for (const [p, r] of Object.entries(b)) { const q = own(out, p) ? out[p] : null; out[p] = !q || r.t > q.t ? r : r.t < q.t || js(r.v) === js(q.v) ? q : { v: tie(p, q.v, r.v), t: q.t }; }
  return out;
}
const good = (p, r) => { // only entries this app could have written
  const [kind, key, part, more] = p.split('|').map(decodeURIComponent); if (more != null || !r || typeof r.t !== 'number' || !Number.isFinite(r.t)) return false;
  if ([key, part].some(k => ['__proto__', 'constructor', 'prototype'].includes(k))) return false; if (own(ONE, kind)) return key == null; if (!key) return false;
  if (kind === 'logs') return DAY.test(key) && ['feel', 'habits', 'note', 'wind'].includes(part) && (r.v == null || (part === 'habits' ? Array.isArray(r.v) : part === 'note' ? typeof r.v === 'string' : typeof r.v === 'number'));
  if (part != null) return false; if (kind === 'scores') return DAY.test(key) && (r.v == null || (Number.isInteger(r.v) && r.v >= 1 && r.v <= 100));
  if (kind === 'plans') return DAY.test(key); return kind === 'on' ? r.v == null || typeof r.v === 'string' : own(LISTS, kind) && (r.v == null || (typeof r.v === 'object' && LISTS[kind](r.v) === key));
};
export const clean = reg => Object.fromEntries(Object.entries(reg || {}).filter(([p, r]) => { try { return good(p, r); } catch { return false; } }));
// Writes the merged entries into the state. Returns true if anything there changed.
export function apply(S, reg) {
  const f = flat(S), lists = new Set(); let changed = false; S.tried ||= { off: [], on: {} }; S.tried.on ||= {};
  for (const [p, { v }] of Object.entries(reg)) {
    if (js(f[p]) === js(v)) continue; const [kind, key, part] = p.split('|').map(decodeURIComponent), n = copy(v); changed = true;
    if (own(ONE, kind)) S[kind] = n ?? copy(ONE[kind]);
    else if (kind === 'logs') { const l = (S.logs ||= {})[key] ||= {}; if (n == null) delete l[part]; else l[part] = n; if (!Object.keys(l).length) delete S.logs[key]; }
    else if (MAPS.includes(kind)) { const m = place(S, kind)[kind] ||= {}; if (n == null) delete m[key]; else m[key] = n; }
    else { const o = place(S, kind), l = (o[kind] || []).filter(x => LISTS[kind](x) !== key); o[kind] = n == null ? l : [...l, n]; lists.add(kind); }
  }
  const by = (k, d) => (a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * d;
  if (lists.has('notes')) S.notes = S.notes.sort((a, b) => b.id - a.id).slice(0, 60); if (lists.has('answers')) S.answers = S.answers.sort(by('at', 1)).slice(-120);
  if (lists.has('off')) S.tried.off = S.tried.off.sort(by('at', 1)).slice(-60); if (lists.has('past')) S.past = S.past.sort(by('at', -1));
  return changed;
}
// Google gives back 90 days. Older nights exist only where they were kept, so those are shared too. Nothing is replaced.
export const older = S => Object.fromEntries(Object.entries(S.data?.nights || {}).filter(([d]) => S.data.from && d < S.data.from));
export function addNights(S, nights, floor) {
  if (!S.data?.nights || !S.data.from) return false; const add = Object.entries(nights || {}).filter(([d, n]) => DAY.test(d) && d >= floor && d < S.data.from && !own(S.data.nights, d) && n && Number.isFinite(n.start) && Number.isFinite(n.end) && Array.isArray(n.stages));
  if (add.length) S.data.nights = { ...Object.fromEntries(add), ...S.data.nights }; return add.length > 0;
}

/* ---------- what this device remembers ---------- */
let mem = null;
export const state = () => { if (mem) return mem; try { mem = JSON.parse(localStorage.getItem(KEY)); } catch { /* start again */ } return mem ||= { on: false }; };
const keep = () => localStorage.setItem(KEY, JSON.stringify(mem));
export const isOn = () => !!state().on;
export function turnOn(S) { const m = state(); if (!m.id) m.id = [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, '0')).join(''); m.reg = m.reg ? stamp(m.reg, S, Date.now()) : stamp({}, S, 0, true); m.on = true; m.seen = {}; m.sent = null; keep(); }
export function turnOff() { const m = state(); m.on = false; keep(); }
export function forget() { mem = null; } // after everything on this device is erased
export function note(S) { const m = state(); if (!m.on) return; const r = stamp(m.reg, S, Date.now()); if (r !== m.reg) { m.reg = r; keep(); } }
export function restored(S) { const m = state(); if (m.reg) { m.reg = stamp({}, S, 0, true); m.seen = {}; m.sent = null; keep(); } } // a backup adds to the shared copy, it never deletes from it
const mark = reg => { let h = 5381; const s = js(reg); for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return s.length + ':' + h; };
export const waiting = () => { const m = state(); return !!m.on && m.sent !== mark(m.reg); };

/* ---------- Google Drive ---------- */
async function call(tk, path, opt = {}) {
  const r = await fetch(API + path, { ...opt, headers: { Authorization: 'Bearer ' + tk, ...opt.headers } }); if (r.ok) return r;
  const j = await r.json().catch(() => null), e = new Error(j?.error?.message || 'HTTP ' + r.status); e.status = r.status; e.off = /has not been used|is disabled/.test(e.message); throw e;
}
async function files(tk) {
  const out = []; let page = '';
  do { const j = await (await call(tk, 'drive/v3/files?' + new URLSearchParams({ spaces: 'appDataFolder', fields: 'nextPageToken,files(id,name,md5Checksum)', pageSize: '100', ...(page && { pageToken: page }) }))).json(); out.push(...j.files.filter(f => NAME.test(f.name))); page = j.nextPageToken; } while (page);
  return out;
}
// getS is read after the downloads, so anything typed meanwhile is kept. Returns true if this device's entries changed.
export async function run(tk, getS, save, floor) {
  const m = state(), mine = `device-${m.id}.json`, list = await files(tk), seen = { ...m.seen };
  const got = await Promise.all(list.filter(f => f.name !== mine && seen[f.id] !== f.md5Checksum).map(async f => { const j = await (await call(tk, `drive/v3/files/${encodeURIComponent(f.id)}?alt=media`)).json().catch(() => null); seen[f.id] = f.md5Checksum; return j; }));
  if (!m.on) return false; const S = getS(); let reg = stamp(m.reg, S, Date.now()), nights = false;
  for (const j of got) if (j?.v === 1) { reg = merge(reg, clean(j.reg)); nights = addNights(S, j.nights, floor) || nights; }
  const changed = apply(S, reg) || nights; m.reg = stamp(reg, S, Date.now()); if (changed) save(); keep();
  const body = JSON.stringify({ v: 1, reg: m.reg, nights: older(S) }), now = mark(m.reg), at = list.filter(f => f.name === mine), n = Object.keys(older(S)).length;
  if (!at.length || m.sent !== now || m.nights !== n) {
    if (at.length) await call(tk, `upload/drive/v3/files/${encodeURIComponent(at[0].id)}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
    else { const b = 'sleepcoach' + m.id; await call(tk, 'upload/drive/v3/files?uploadType=multipart', { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body: `--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({ name: mine, parents: ['appDataFolder'] })}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--` }); }
  }
  m.sent = now; m.nights = n; m.seen = seen; m.at = Date.now(); keep(); return changed;
}
export async function erase(tk) { for (const f of await files(tk)) await call(tk, `drive/v3/files/${encodeURIComponent(f.id)}`, { method: 'DELETE' }); const m = state(); m.on = false; m.sent = null; m.seen = {}; keep(); }
