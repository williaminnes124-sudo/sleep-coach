// What sleep research says, one claim per card, each tied to its source. The AI may cite these by id;
// the app shows the card text and link itself, so a study can't be misquoted or made up.
const doi = x => 'https://doi.org/' + x;
export const SCIENCE = {
  order: { t: 'Deep sleep is highest in the first three hours. REM is highest in the morning hours.', by: 'Sleep lab study, 1991', url: doi('10.1093/sleep/14.4.294') },
  remclock: { t: 'REM follows the body clock. It peaks just after body temperature reaches its lowest point, and is highest when sleep ends around your habitual wake time.', by: 'Dijk and Czeisler, 1995', url: doi('10.1523/jneurosci.15-05-03526.1995') },
  deepfade: { t: 'Deep-sleep brain waves fade as the night goes on and depend only weakly on clock time.', by: 'Dijk and Czeisler, 1995', url: doi('10.1523/jneurosci.15-05-03526.1995') },
  longsleep: { t: 'In very long lab sleeps of up to 15 hours, the last three hours brought more waking and no real increase in deep sleep.', by: 'Sleep lab study, 1991', url: doi('10.1093/sleep/14.4.294') },
  soundsleep: { t: 'Google counts deep, REM and light sleep as “sound” when heart rate is low and steady. Deep and REM minutes aren’t listed as separate parts of the score.', by: 'Google Health help', url: 'https://support.google.com/fitbit/answer/14236513' },
  typical: { t: 'Google says most people average a sleep score between 72 and 83. 80 to 89 is good and 90 or more is excellent.', by: 'Google Health help', url: 'https://support.google.com/fitbit/answer/14236513' },
  tracker: { t: 'Against lab equipment, a Fitbit undercounted deep sleep by about 15 minutes and agreed on the exact stage about 71% of the time. Small differences on one night may not be real.', by: 'Robbins and others, 2024', url: doi('10.3390/s24206532') },
  busymind: { t: 'Half an hour of demanding mental work just before bed made healthy people slower to fall asleep. Their heart rate and deep-sleep brain activity also changed.', by: 'Sleep lab study, 2012', url: doi('10.1016/j.ijpsycho.2011.09.016') },
  exercise: { t: 'Across 4 million nights, hard exercise close to bed went with later, shorter sleep and a higher overnight heart rate. Exercise ending four or more hours before sleep showed no such link.', by: 'Nature Communications, 2025', url: doi('10.1038/s41467-025-58271-x') },
  exerciseok: { t: 'Evening exercise slightly increased deep sleep overall. Hard sessions ending within an hour of bed may still slow falling asleep.', by: 'Review of 23 studies, 2019', url: doi('10.1007/s40279-018-1015-0') },
  bedshift: { t: 'Going to bed even 30 minutes later than usual went with a higher heart rate through the night and into the next day. The rise was small.', by: '255,736 Fitbit nights, 2020', url: doi('10.1038/s41746-020-0250-6') },
  alcohol: { t: 'About two drinks delayed and shortened REM. More alcohol made this worse.', by: 'Review of 27 studies, 2025', url: doi('10.1016/j.smrv.2024.102030') },
  caffeine: { t: 'Caffeine cut deep sleep by about 11 minutes and total sleep by 45 minutes on average across studies.', by: 'Review of 24 studies, 2023', url: doi('10.1016/j.smrv.2023.101764') },
  caffeinedose: { t: 'A 100 mg dose of caffeine had no clear effect four hours before bed. A 400 mg dose could harm sleep even 12 hours before.', by: 'Crossover trial, 2025', url: doi('10.1093/sleep/zsae230') },
  heat: { t: 'With normal bedding, a warm room increases waking and cuts both deep sleep and REM.', by: 'Review, 2012', url: doi('10.1186/1880-6805-31-14') },
  bath: { t: 'A warm shower or bath of at least 10 minutes, one to two hours before bed, helped people fall asleep faster. Heat leaving the hands and feet is the likely reason.', by: 'Review of 17 studies, 2019', url: doi('10.1016/j.smrv.2019.04.008') },
};
