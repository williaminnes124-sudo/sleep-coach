// Invented sleeper for the sample mode and the tests. Emits Google Health API shaped data.
import { rng, addDays } from './engine.js';
export function sample(today, { nights = 60, seed = 7, effects = true } = {}) {
  const r = rng(seed), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), OFF = -5 * 3600000;
  const sleep = [], logs = {}, steps = {}, exercise = [], hrv = {}, rhr = {}, spo2 = {}, resp = {}, temp = {}, scores = {};
  const iso = ms => new Date(ms - OFF).toISOString(), M = 60000;
  for (let k = nights - 1; k >= 0; k--) {
    const date = addDays(today, -k), day = addDays(date, -1), dow = new Date(date + 'T12:00Z').getUTCDay(), weekend = dow === 0 || dow === 6;
    const alcohol = r() < (weekend ? .6 : .12), caffeine = r() < .35, habits = []; if (alcohol) habits.push('alcohol'); if (caffeine) habits.push('caffeine'); if (r() < .4) habits.push('screens'); if (r() < .2) habits.push('lateMeal'); if (r() < .25) habits.push('stress');
    const e = effects ? 1 : 0, bed = Date.parse(day + 'T23:20:00Z') + (g() * 22 + (weekend ? 35 : 0)) * M, up = Date.parse(date + 'T07:05:00Z') + (g() * 12 + (weekend ? 25 : 0)) * M;
    let t = bed; const stages = [], short = [], push = (type, min) => { const b = Math.min(t + Math.max(1, Math.round(min)) * M, up); if (b > t) stages.push({ type, startTime: iso(t), endTime: iso(b) }); t = b; };
    push('AWAKE', 6 + r() * 9); push('LIGHT', 4 + r() * 4); push('AWAKE', 1 + r() * 2);
    const wake5 = e && r() < .5, five = Date.parse(date + 'T04:50:00Z') + r() * 25 * M; let did = false;
    for (let c = 0; t < up; c++) {
      push('LIGHT', 24 + g() * 5); push('DEEP', Math.max(3, [34, 26, 14, 6, 4][Math.min(c, 4)] + g() * 5));
      if (wake5 && !did && t > five - 45 * M) { if (t < five) push('LIGHT', (five - t) / M); push('AWAKE', 8 + r() * 12); did = true; }
      push('LIGHT', 16 + g() * 5); for (let q = 0; q < (alcohol && e ? 3 : 1); q++) { push('AWAKE', 1 + r() * 2.5); push('LIGHT', 4 + r() * 6); }
      push('REM', Math.max(4, [10, 18, 24, 28, 28][Math.min(c, 4)] - (alcohol && e ? 7 : 0) + g() * 5));
      if (r() < (alcohol && e ? .4 : .07)) push('AWAKE', 6 + r() * 10);
    }
    sleep.push({ sleep: { type: 'STAGES', interval: { startTime: iso(bed), endTime: iso(up), startUtcOffset: '-18000s', endUtcOffset: '-18000s' }, metadata: { mainSleep: true }, stages, shortAwakenings: short } });
    logs[date] = { habits }; steps[day] = Math.round(8200 + g() * 2300); if (r() < .4) { const end = Date.parse(day + 'T18:00:00Z') + g() * 60 * M; exercise.push({ date: day, end, min: 30 + Math.round(r() * 30) }); }
    hrv[date] = 46 + g() * 5 - (alcohol ? 8 : 0); rhr[date] = 57 + g() * 1.5 + (alcohol ? 3 : 0); spo2[date] = 96 + g() * .5; resp[date] = 14.5 + g() * .3; temp[date] = g() * .2;
  }
  return { sleep, logs, scores, extra: { steps, exercise, hrv, rhr, spo2, resp, temp } };
}
// A believable heart for the invented sleeper: it settles through the night, runs lowest in deep sleep and jumps on waking.
export function heartbeats(nights) {
  const r = rng(5); for (const n of Object.values(nights)) { const hr = [], hrv = [], late = r() < .25 ? 7 : 0, off = { A: 9, R: 3, L: 0, D: -3 };
    for (let m = 2; m < n.inBed; m += 5) { const s = n.stages.find(q => m >= q[1] && m < q[2])?.[0] || 'L', u = m / n.inBed; hr.push([m, +(60 + late * (1 - u) + 5 * (1 - u) ** 2 + off[s] + (r() - .5) * 2.4).toFixed(1)]); hrv.push([m, Math.round(44 + 8 * u - late + (r() - .5) * 10)]); }
    n.vit = { pre: +(69 + late + (r() - .5) * 6).toFixed(1), hr, hrv, resp: { D: 14.1, L: 14.6, R: 15.2 } }; } return nights;
}
