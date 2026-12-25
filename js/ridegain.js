// "What this ride did", on the summary of the 3D ride and of the phone's indoor ride: the best watts of this ride next to the
// best of the last 90 days, the week so far and the fitness before and after. rideGain() is pure, gainHTML() draws it.

import { best, CURVE } from './stats.js';
import { isBike, pmcAll, profileOf } from './fitness.js';
import { fmtNum } from './util.js';

const DAY = 864e5, SHOW = [5, 60, 300, 1200];
const watts = a => (a.samples || []).map(s => s[2] || 0);
const monday = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
const secs = a => a.kraft ? a.dur || 0 : a.duration || 0;
/** best average over `sec`; rides without samples (imported) only know their best 5 and 20 minutes */
const bestOf = (a, pw, sec) => pw.length ? Math.round(best(pw, sec)) : Math.round((sec === 300 ? a.best5 : sec === 1200 ? a.best20 : 0) || 0);

/** rec = the ride just finished, acts = everything saved (with or without rec), S = settings.
 *  { bests: [{ label, w, was, tag: 'ever' | '90' | '' }], week: { sec, before, n, usual }, fit: [before, after] | null } */
export function rideGain(rec, acts, S = {}) {
  const at = rec.date || Date.now(), old = (acts || []).filter(a => a.id !== rec.id && a.date && a.date <= at), pw = watts(rec);
  const rides = old.filter(isBike).map(a => ({ a, pw: watts(a) }));
  const bests = pw.some(w => w > 0) ? SHOW.filter(s => pw.length >= s).map(s => {
    const w = Math.round(best(pw, s)); let was = 0, ever = 0;
    for (const r of rides) { const b = bestOf(r.a, r.pw, s); ever = Math.max(ever, b); if (r.a.date > at - 90 * DAY) was = Math.max(was, b); }
    return { label: CURVE.find(c => c[0] === s)[1], w, was, tag: ever && w > ever ? 'ever' : was && w > was ? '90' : '' };
  }).filter(b => b.w > 0) : [];
  const m = monday(at), sum = (from, to) => old.filter(a => a.date >= from && a.date < to).reduce((n, a) => n + secs(a), 0);
  const inWeek = old.filter(a => a.date >= m), before = inWeek.reduce((n, a) => n + secs(a), 0);
  const weeks = [1, 2, 3, 4].map(k => { const d = new Date(m); d.setDate(d.getDate() - 7 * k); const e = new Date(d); e.setDate(e.getDate() + 7); return sum(+d, +e); });
  const week = { before, sec: before + secs(rec), n: inWeek.length + 1, usual: weeks.reduce((a, b) => a + b, 0) / 4 };
  let fit = null; // the fitness number means nothing before two weeks of history
  if (old.some(a => a.date < at - 14 * DAY)) { const P = profileOf(S, [rec, ...old]), last = l => pmcAll(l, P, 2).at(-1)?.ctl || 0; fit = [last(old), last([rec, ...old])]; }
  return { bests, week, fit };
}

export function gainHTML(g) {
  const { bests, week: w, fit } = g, top = Math.max(w.sec, w.usual, 1), hm = s => { const m = Math.round(s / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
  const row = b => { const max = Math.max(b.w, b.was, 1), d = b.w - b.was;
    return `<div class="rg-r${b.tag ? ' up' : ''}"><span>${b.label}</span><i><u style="width:${b.w / max * 100}%"></u>${b.was ? `<s style="left:${b.was / max * 100}%"></s>` : ''}</i><b>${fmtNum(b.w)}<small>W</small></b><em>${b.tag === 'ever' ? 'Best ever' : b.tag ? '90-day best' : b.was ? `${d ? '−' + -d : '±0'} W` : ''}</em></div>`; };
  return `<div class="rgain">${bests.length ? `<div class="label">Best power${bests.some(b => b.was) ? ' · line = 90-day best' : ''}</div>${bests.map(row).join('')}` : ''}
    <div class="rg-2"><div><div class="label">This week</div><b>${hm(w.sec)}<small>h</small></b><i><u class="was" style="width:${w.before / top * 100}%"></u><u style="width:${(w.sec - w.before) / top * 100}%"></u>${w.usual ? `<s style="left:${w.usual / top * 100}%"></s>` : ''}</i><em>${w.n} ${w.n === 1 ? 'session' : 'sessions'}${w.usual ? ` · usually ${hm(w.usual)} h` : ''}</em></div>
    ${fit ? `<div><div class="label">Fitness</div><b>${fmtNum(fit[1], 1)}</b><em>${fit[1] - fit[0] >= .05 ? `+${fmtNum(fit[1] - fit[0], 1)} from this ride` : 'held'}</em></div>` : ''}</div></div>`;
}

/** fill `box` for a finished ride; nothing shows when the history cannot be read */
export async function mountGain(box, rec, S) {
  if (!box || !rec) return;
  const [{ db }, { collapse }] = await Promise.all([import('./db.js'), import('./actimport.js')]);
  const rides = (await db.all('rides')).filter(r => r.routeId !== 'demo' && !r.unsaved && r.date);
  const kraft = ((await db.kvGet('kraft').catch(() => null)) || []).map(k => ({ ...k, kraft: true, date: k.start || k.date }));
  box.innerHTML = gainHTML(rideGain(rec, collapse([...rides, ...kraft]), S)); // a watch session and its Strava copy count once
}
