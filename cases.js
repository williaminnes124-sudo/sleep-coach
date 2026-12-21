// The detective work. Finds what is actually costing this person points, names the nights, and replays them to see what would have changed.
import * as E from './engine.js'; import * as T from './stages.js';
const { mean, median, quantile, clock, hm } = E, MIN = 6e4, NAME = { A: 'AWAKE', L: 'LIGHT', D: 'DEEP', R: 'REM' };
export const date = k => new Date(k + 'T12:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '').replace('Sept', 'Sep');
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1), n1 = x => x.toFixed(1), avg = (r, f) => mean(r.map(f)), score = n => Math.round(n.value), plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// The same night, had the person got up at minute m. Uses the app's own score estimate, so compare estimate with estimate.
export function upAt(n, m, mark) { // `mark(night, changes)` gives the score of that night with the changes made
  const st = n.stages.filter(s => s[1] < m).map(([t, a, b]) => ({ t: NAME[t], a: n.start + a * MIN, b: n.start + Math.min(b, m) * MIN })); if (!st.length) return null;
  const x = E.measure(n.date, n.start, n.start + m * MIN, st, []); if (!x) return null;
  x.restless = n.restless * x.asleep / n.asleep; return { ...x, est: mark(n, { ...x, bed: n.bed, wake: n.bed + m }) };
}
const long = n => n.stages.filter(s => s[0] === 'A' && s[2] - s[1] > E.FULL_WAKE_MIN && s[1] > T.shape(n).on && s[2] < T.shape(n).end);

export function find(rows, mark) {
  const out = []; if (rows.length < 14) return out;
  const woke = rows.filter(n => n.awakenings > 0), clean = rows.filter(n => !n.awakenings), usualUp = median(rows.map(n => n.wake)), share = r => r.length / rows.length;

  /* long wake-ups, and the dozing that follows them */
  if (woke.length >= 3 && clean.length >= 5) {
    const gap = avg(clean, n => n.value) - avg(woke, n => n.value), W = woke.flatMap(n => long(n).map(s => ({ n, a: s[1], min: s[2] - s[1], at: n.bed + s[1], left: n.inBed - s[1] }))), late = W.filter(w => w.left <= 100), mins = r => r.reduce((t, w) => t + w.min, 0);
    const re = woke.map(n => { const w = long(n).find(s => n.inBed - s[1] <= 100); if (!w) return null; const x = upAt(n, w[1], mark); return x && { n, at: n.bed + w[1], was: n.est, now: x.est, lost: n.asleep - x.asleep }; }).filter(Boolean), better = re.filter(r => r.now - r.was >= 2).sort((a, b) => (b.now - b.was) - (a.now - a.was)), worst = [...woke].sort((a, b) => b.interrupt - a.interrupt).slice(0, 3);
    if (gap >= 2 && W.length) {
      const doze = late.length / W.length >= .5 && better.length >= 2, L = [
        `${woke.length} of ${rows.length} nights had a wake-up longer than five minutes. They average ${score({ value: avg(woke, n => n.value) })}. The other ${clean.length} average ${score({ value: avg(clean, n => n.value) })}.`,
        `The longest: ${list(worst.map(n => `${Math.round(n.interrupt)} min on ${date(n.date)} (scored ${score(n)})`))}.`,
        `${late.length} of the ${W.length} wake-ups came in the last 100 minutes before you got up, and they hold ${Math.round(mins(late) / mins(W) * 100)}% of the time awake.`,
        ...better.slice(0, 3).map(r => `On ${date(r.n.date)} you woke at ${clock(r.at)}, then stayed in bed until ${clock(r.n.wake)}. Getting up at ${clock(r.at)} would have scored about ${Math.round(r.now)} instead of ${Math.round(r.was)}, with ${Math.round(r.lost)} minutes less sleep.`)];
      if (re.length > better.length) L.push(`It wouldn’t have helped every time: on ${re.length - better.length} of ${re.length} such nights, getting up made little difference or lowered the score.`);
      out.push({ id: 'wakeups', title: doze ? 'Your worst nights fall apart near the end' : 'A few long wake-ups do most of the damage', points: gap * share(woke), cost: gap * share(woke), nights: woke.map(n => n.date), lines: L, chart: 'wakes', science: ['soundsleep'], part: 'interrupt', design: 'block',
        short: doze ? `Nights with a long wake-up score ${Math.round(gap)} lower.` : `Nights with a long wake-up average ${Math.round(gap)} points less.`,
        plan: doze ? { title: 'Get up when you wake', do: `If you wake after ${clock(Math.round((usualUp - 60) / 15) * 15)} and aren’t asleep again within about 10 minutes, get up for the day.` } : { title: 'Find what wakes you', look: true, do: 'Note what you notice on each wake-up: light, noise, heat, the bathroom or your mind racing.' } });
    }
  }
  /* slow to settle: is it new, and what do those nights share? */
  const mid = median(rows.map(n => n.tts)), bar = Math.max(25, mid * 1.8), slow = rows.filter(n => n.tts >= bar), quick = rows.filter(n => n.tts < bar && !n.awakenings);
  if (slow.length >= 3 && quick.length >= 8) {
    const rec = rows.slice(-8), was = rows.slice(0, -8), sr = rec.filter(n => n.tts >= bar).length, sw = was.filter(n => n.tts >= bar).length, fresh = sr >= 3 && sr / rec.length > 2 * sw / was.length, still = slow.filter(n => !n.awakenings), gap = still.length >= 2 ? avg(quick, n => n.value) - avg(still, n => n.value) : 0, cut = median(rows.map(n => n.bed)), E1 = rows.filter(n => n.bed < cut), L1 = rows.filter(n => n.bed >= cut), es = E1.filter(n => n.tts >= bar).length, ls = L1.filter(n => n.tts >= bar).length;
    const L = [`You usually settle in ${Math.round(mid)} minutes. On ${slow.length} nights it took ${Math.round(bar)} or more. The latest: ${list(slow.slice(-4).map(n => `${date(n.date)} (${Math.round(n.tts)} min, bed ${clock(n.bed)})`))}.`];
    if (fresh) L.push(`This is recent: ${sr} of your last ${rec.length} nights, against ${sw} of the ${was.length} before.`);
    L.push(`Slow nights by bedtime: ${es} of ${E1.length} when you went to bed before ${clock(cut)}, ${ls} of ${L1.length} when later.${Math.abs(es - ls) <= 2 ? ' That’s too close to blame bedtime.' : ''}`);
    if (gap >= 1) L.push(`Slow nights without a long wake-up average ${Math.round(avg(still, n => n.value))}. Quick ones average ${Math.round(avg(quick, n => n.value))}.`);
    out.push({ id: 'settling', title: fresh ? 'You’ve started taking longer to fall asleep' : 'Some nights you take twice as long to settle', short: fresh ? `You took ${Math.round(bar)} minutes or more to settle on ${sr} of your last ${rec.length} nights.` : `${slow.length} slow nights, each costing about ${Math.round(Math.max(gap, 1))} points.`, points: Math.max(gap, 0) * share(slow) + (fresh ? 1 : 0), cost: Math.max(gap, 0) * share(slow), nights: slow.map(n => n.date), lines: L, chart: 'settle', bar, science: ['busymind', 'bath'], part: 'tts', design: 'paired',
      plan: { title: 'Empty your head before bed', do: 'An hour before bed, write down what’s on your mind and the first step for tomorrow. Then do something easy until you’re sleepy.' } });
  }
  /* the heart going into the night */
  const K = T.links(rows), h = K.find(x => x.id === 'pre-early' && x.effect > 0), c = K.find(x => x.id === 'pre-calm' && x.effect < 0), b = K.find(x => x.id === 'bed-pre');
  if (h) { const hot = rows.filter(n => T.shape(n).pre >= h.xA - 2), v = rows.filter(n => T.shape(n).pre != null);
    out.push({ id: 'heart', title: 'You take a fast heart to bed', short: `It carries on for hours: ${Math.round(h.yA)} bpm against ${Math.round(h.yB)} in the first third of the night.`, points: .9, nights: hot.map(n => n.date), chart: 'heart', science: ['soundsleep', 'exercise'], part: 'sound', design: 'paired',
      lines: [`When your heart averages ${Math.round(h.xA)} bpm in the hour before bed, it runs at ${Math.round(h.yA)} for the first third of the night. When it averages ${Math.round(h.xB)}, it runs at ${Math.round(h.yB)}.`, ...(c ? [`On the fast nights ${Math.round(c.yA)}% of your light sleep has a low heart rate. On the calm ones it’s ${Math.round(c.yB)}%.`] : []), ...(b && b.effect < 0 ? [`It’s ${Math.round(b.yB)} bpm before bedtimes around ${clock(b.xB)}, and ${Math.round(b.yA)} around ${clock(b.xA)}.`] : []), `The fastest: ${list([...v].sort((p, q) => T.shape(q).pre - T.shape(p).pre).slice(0, 3).map(n => `${Math.round(T.shape(n).pre)} bpm on ${date(n.date)}`))}.`, `Based on the ${v.length} nights you wore the band for at least half an hour before bed.`],
      plan: { title: 'Slow down an hour sooner', do: `From about ${clock(median(rows.slice(-28).map(n => n.bed)) - 60)}, sit down, dim the lights, and stop work, gaming and chores.` } }); }
  /* what a good night looks like now */
  const best = rows.filter(n => !n.awakenings && n.tts <= 15); if (best.length >= 8) { const top = Math.max(...best.map(n => n.value)), parts = best[0].marks.parts.map((q, i) => [q.label.toLowerCase(), avg(best, n => n.marks.parts[i].lost)]).sort((p, q) => q[1] - p[1]);
    out.push({ id: 'ceiling', title: top >= 90 ? 'You can already reach 90' : 'Even your cleanest nights stop short of 90', short: `${best.length} nights with quick settling and no long wake-up average ${score({ value: avg(best, n => n.value) })}.`, points: 0, nights: best.map(n => n.date), chart: 'scores', science: ['restrict', 'hours'], part: 'duration', design: 'none',
      lines: [`On ${best.length} nights you settled within 15 minutes and had no long wake-up. They average ${score({ value: avg(best, n => n.value) })}, and the best reached ${Math.round(top)}.`, `So a calm night isn’t enough on its own. What those nights still lose most on is ${list(parts.slice(0, 2).map(p => `${p[0]} (${n1(p[1])} points)`))}.`], plan: null }); }
  return out.sort((x, y) => y.points - x.points);
}
// One line for last night that names what decided it.
export function lastNight(rows, i = rows.length - 1) {
  const n = rows[i], w = long(n).sort((a, b) => (b[2] - b[1]) - (a[2] - a[1]))[0], p = [...n.marks.parts].sort((a, b) => b.lost - a.lost)[0], c = Math.round(p.lost), cost = `${c} ${c === 1 ? 'point' : 'points'}`, b = p.bits, worst = [...b].sort((x, y) => y.lost - x.lost)[0];
  if (n.value >= 90) return `A top night: ${hm(n.asleep)} asleep and hardly any of it broken.`;
  if (p.id === 'unbroken') return w ? `You were awake for ${Math.round(w[2] - w[1])} minutes from ${clock(n.bed + w[1])}${b[0].x > w[2] - w[1] + 5 ? `, and ${b[0].text} in all` : ''}. Broken sleep cost the most, ${cost}.` : `Short stirs added up to ${b[0].text} awake. That cost the most, ${cost}.`;
  if (p.id === 'amount') return n.asleep > 540 ? `You slept ${hm(n.asleep)}, longer than the healthy range. That cost the most, ${cost}.` : `You slept ${hm(n.asleep)}. Being short of full marks cost the most, ${cost}.`;
  if (p.id === 'order') return `${{ early: `Only ${worst.text} of your deep sleep came in the first third`, late: `Only ${worst.text} of your REM came in the last third`, whole: `You finished ${worst.text} whole cycles` }[worst.id]}. Sleep order cost the most, ${cost}.`;
  if (p.id === 'steady') return `You were ${b[0].text} off your usual times. That cost the most, ${cost}.`;
  if (p.id === 'settling') return `It took ${b[0].text} to fall asleep. That cost the most, ${cost}.`;
  return `${p.label} was ${b[0].text} of the night. That cost the most, ${cost}.`;
}

/* ---------- what only the person knows ----------
   The band can't see why. Each case asks about a recent night, and the answer decides the fix. */
const Q = {
  wakeups: { usual: 'When you wake too early, what’s usually going on?', on: n => { const w = long(n).sort((a, b) => (b[2] - b[1]) - (a[2] - a[1]))[0]; return `What woke you at ${clock(n.bed + w[1])} on ${date(n.date)}?`; }, picks: ['Light', 'Noise', 'Too hot or cold', 'Needed the toilet', 'Mind busy', 'Just woke up', 'Can’t remember'] },
  settling: { usual: 'On slow nights, what’s usually going on?', on: n => `It took ${Math.round(n.tts)} minutes to settle before ${date(n.date)}. What was going on?`, picks: ['Mind busy', 'Phone or gaming', 'Late food', 'Exercise or work late', 'Not sleepy yet', 'Nothing unusual'] },
  heart: { usual: 'What are you usually doing in the hour before bed?', on: n => `Your heart averaged ${Math.round(T.shape(n).pre)} bpm before bed on the night before ${date(n.date)}. What were you doing?`, picks: ['Phone or gaming', 'Exercise', 'Work or study', 'Chores or a shower', 'Food or drink', 'Relaxing'] } };
const FIX = {
  Light: ['Block the light', 'Cover every gap in the curtains tonight, or wear an eye mask from bedtime.'], Noise: ['Cover the noise', 'Wear soft earplugs, and set your phone so only alarms get through.'], 'Too hot or cold': ['Fix the temperature', 'Keep a spare layer within reach, and open a window or turn the heating down an hour before bed.'],
  'Needed the toilet': ['Move your last drink earlier', 'Have your last full drink two hours before bed and go to the toilet just before you get in.'], 'Phone or gaming': ['Give the last hour back', 'Put the phone or game away an hour before bed, outside the bedroom if you can.'],
  'Late food': ['Eat earlier', 'Finish your last proper meal three hours before bed.'], 'Food or drink': ['Eat earlier', 'Finish your last proper meal three hours before bed.'], 'Exercise or work late': ['Finish sooner', 'Stop work or hard exercise at least two hours before bed.'], Exercise: ['Train earlier', 'Finish hard exercise at least two to four hours before bed.'],
  'Work or study': ['Close the day sooner', 'Stop work an hour before bed. Write down the next step so it’s off your mind.'], 'Chores or a shower': ['Move the jobs earlier', 'Finish chores and any hot shower at least an hour before bed, then sit down.'], 'Not sleepy yet': ['Wait until you’re sleepy', 'Go to bed 20 to 30 minutes later, only when you feel sleepy. Keep the same wake time.'],
  'Mind busy': ['Empty your head before bed', 'An hour before bed, write down what’s on your mind and the first step for tomorrow.'] };
export const picks = id => Q[id]?.picks || [];
export function question(c, rows, answers, today) {
  if (!Q[c.id]) return null; const mine = answers.filter(x => x.id === c.id), n = rows.filter(r => c.nights.includes(r.date) && E.dayDiff(today, r.date) <= 3 && !mine.some(x => x.night === r.date)).at(-1);
  return n ? { night: n.date, text: Q[c.id].on(n) } : mine.length ? null : { night: 'usual', text: Q[c.id].usual };
}
export function applyAnswers(c, answers) { // the commonest answer picks the fix
  const mine = answers.filter(x => x.id === c.id); if (!mine.length) return c;
  const n = {}; for (const x of mine) n[x.pick] = (n[x.pick] || 0) + 1; const [top, k] = Object.entries(n).filter(([x]) => FIX[x]).sort((a, b) => b[1] - a[1])[0] || [];
  return { ...c, told: mine.map(x => `${x.night === 'usual' ? 'Usually' : date(x.night)}: ${x.pick.toLowerCase()}`), ...(top ? { pick: top, because: `You said “${top.toLowerCase()}”${k > 1 ? ` ${k} times` : ''}.`, plan: { title: FIX[top][0], do: FIX[top][1] } } : {}) };
}
/* What the average would be with some problems gone: those nights are lifted to this person's own clean-night average.
   A night with two problems gets half the lift from each, so the parts add up and nothing is counted twice. */
export const FIXABLE = { wakeups: 'No long wake-ups', settling: 'Settle as fast as usual' };
export function whatIf(rows, cases, on = [], window = 28) {
  const P = cases.filter(c => FIXABLE[c.id]), bad = n => P.filter(c => c.nights.includes(n.date)).map(c => c.id), ok = rows.filter(n => !bad(n).length), clean = ok.length ? mean(ok.map(n => n.value)) : 0;
  return mean(rows.slice(-window).map(n => { const b = bad(n); return n.value + (b.length ? Math.max(0, clean - n.value) * b.filter(x => on.includes(x)).length / b.length : 0); }));
}
// Each case's cost is that same sum over recent nights, so every screen shows one figure.
export function price(rows, cases) {
  const base = whatIf(rows, cases), out = cases.map(c => ({ ...c, cost: FIXABLE[c.id] ? whatIf(rows, cases, [c.id]) - base : 0 })), top = out.filter(c => c.cost > 0).sort((a, b) => b.cost - a.cost);
  return [...top, ...out.filter(c => !top.includes(c))];
}
// Personal bests, each tied to the night it happened. A run counts recorded nights in a row with no long wake-up.
export function records(rows) {
  const sum = (n, t) => n.stages.reduce((s, q) => s + (q[0] === t ? q[2] - q[1] : 0), 0), top = f => rows.reduce((b, n) => f(n) > f(b) ? n : b, rows[0]); let run = 0, best = { n: 0 };
  for (const n of rows) { run = long(n).length ? 0 : run + 1; if (run >= best.n) best = { n: run, date: n.date }; }
  const s = top(n => n.value), d = top(n => sum(n, 'D')), r = top(n => sum(n, 'R'));
  return [{ t: 'Best night', v: `${Math.round(s.value)}${s.isActual ? '' : ' est.'}`, date: s.date }, { t: 'Most deep sleep', v: hm(sum(d, 'D')), date: d.date }, { t: 'Most REM', v: hm(sum(r, 'R')), date: r.date }, ...(best.n > 1 ? [{ t: 'Longest calm run', v: `${best.n} nights`, date: best.date }] : [])];
}
