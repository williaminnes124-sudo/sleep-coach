// Sign-in and download from the Google Health API. The phone talks to Google
// directly: there is no server in between, and the access is read-only.
import { parseSleep, dateKey, addDays } from './engine.js';
const API = 'https://health.googleapis.com/v4/users/me/dataTypes/', S = 'https://www.googleapis.com/auth/googlehealth.';
export const SCOPES = ['sleep.readonly', 'health_metrics_and_measurements.readonly', 'activity_and_fitness.readonly'].map(x => S + x);
export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');

export function signIn(clientId, silent = false) { // silent: Google answers at once, without showing a page
  const state = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
  localStorage.setItem('sc.state', state);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri(), response_type: 'token', scope: SCOPES.join(' '), state, include_granted_scopes: 'true', ...(silent && { prompt: 'none' }) }));
}
export function readRedirect() { // returns null | {error} | {ok}
  const h = new URLSearchParams(location.hash.slice(1)); if (!h.has('state')) return null;
  history.replaceState(null, '', redirectUri());
  const good = h.get('state') === localStorage.getItem('sc.state'); localStorage.removeItem('sc.state');
  if (!good) return { error: 'This sign-in didn’t start here. If you came from the Home Screen app, your iPhone handed you to Safari: connect from this Safari page instead.' };
  if (/_required$/.test(h.get('error') || '')) return { needsTap: true };
  if (h.has('error')) return { error: h.get('error') === 'access_denied' ? 'Google sign-in was cancelled, or your email is not on the test user list.' : 'Google said: ' + h.get('error') };
  if (!h.get('access_token')) return { error: 'Google did not return access. Try again.' };
  if (!(h.get('scope') || '').includes('sleep.readonly')) return { error: 'Sleep access was not ticked. Connect again and tick every box.' };
  localStorage.setItem('sc.token', JSON.stringify({ t: h.get('access_token'), x: Date.now() + (Number(h.get('expires_in')) - 60) * 1000 }));
  return { ok: true };
}
export function token() { try { const k = JSON.parse(localStorage.getItem('sc.token')); return k && k.x > Date.now() ? k.t : null; } catch { return null; } }

async function call(path, tk, body) {
  const r = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tk, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  if (r.ok) return r.json();
  const e = new Error((await r.json().catch(() => null))?.error?.message || 'HTTP ' + r.status); e.status = r.status; throw e;
}
async function all(path, filter, tk, size) {
  const out = []; let page = '';
  for (let i = 0; i < 40; i++) {
    const q = new URLSearchParams({ filter, pageSize: size }); if (page) q.set('pageToken', page);
    const j = await call(path + '?' + q, tk); out.push(...(j.dataPoints || [])); page = j.nextPageToken; if (!page) break;
  }
  return out;
}
const num = x => x == null ? null : Number(x);
const civil = d => ({ date: { year: +d.slice(0, 4), month: +d.slice(5, 7), day: +d.slice(8, 10) } });

export async function download(today, days = 90) {
  const tk = token(), from = addDays(today, -(days - 1)); if (!tk) throw Object.assign(new Error('Sign-in needed'), { status: 401 });
  const daily = (type, field, pick) => all(`${type}/dataPoints`, `${type.replaceAll('-', '_')}.date >= "${from}"`, tk, 1000)
    .then(ps => Object.fromEntries(ps.map(p => p[field]).filter(d => d?.date).map(d => [dateKey(d.date), num(pick(d))]).filter(([, v]) => Number.isFinite(v))));
  // reconcile = one merged stream, so the same night is not counted twice
  const sleep = await all('sleep/dataPoints:reconcile', `sleep.interval.civil_end_time >= "${from}"`, tk, 25);
  const jobs = {
    hrv: daily('daily-heart-rate-variability', 'dailyHeartRateVariability', d => d.averageHeartRateVariabilityMilliseconds),
    rhr: daily('daily-resting-heart-rate', 'dailyRestingHeartRate', d => d.beatsPerMinute),
    spo2: daily('daily-oxygen-saturation', 'dailyOxygenSaturation', d => d.averagePercentage),
    resp: daily('daily-respiratory-rate', 'dailyRespiratoryRate', d => d.breathsPerMinute),
    temp: daily('daily-sleep-temperature-derivations', 'dailySleepTemperatureDerivations', d => d.baselineTemperatureCelsius == null ? null : d.nightlyTemperatureCelsius - d.baselineTemperatureCelsius),
    steps: call('steps/dataPoints:dailyRollUp', tk, { range: { start: civil(from), end: civil(addDays(today, 1)) }, windowSizeDays: 1 })
      .then(j => Object.fromEntries((j.rollupDataPoints || []).filter(p => p.steps?.countSum != null && p.civilStartTime?.date).map(p => [dateKey(p.civilStartTime.date), Number(p.steps.countSum)]))),
    exercise: all('exercise/dataPoints:reconcile', `exercise.interval.civil_start_time >= "${from}"`, tk, 25).then(ps => ps.map(p => p.exercise).filter(e => e?.interval?.endTime).map(e => {
      const o = (parseFloat(e.interval.endUtcOffset ?? e.interval.startUtcOffset) || 0) * 1000, a = Date.parse(e.interval.startTime) + o, b = Date.parse(e.interval.endTime) + o;
      return { date: new Date(a).toISOString().slice(0, 10), end: b, min: (b - a) / 60000 }; })),
  };
  const keys = Object.keys(jobs), res = await Promise.allSettled(Object.values(jobs)), extra = {}, missing = [];
  res.forEach((r, i) => { if (r.status === 'fulfilled') extra[keys[i]] = r.value; else missing.push(keys[i]); });
  return { ...parseSleep(sleep), ...extra, missing, count: sleep.length, from, at: Date.now() };
}
