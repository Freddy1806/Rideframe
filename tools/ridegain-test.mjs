// js/ridegain.js: what a ride did (best watts, week, fitness). node tools/ridegain-test.mjs
import { rideGain, gainHTML } from '../js/ridegain.js';
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', n, x); };
const DAY = 864e5, now = new Date(2026, 11, 25, 12).getTime(); // a Friday
const ride = (id, days, w, min = 30) => ({ id, routeId: 'x', date: now - days * DAY, duration: min * 60, distance: 15000, samples: Array.from({ length: min * 60 }, (_, i) => [i, i * 8, w, 30, 90, 140]) });
const S = { ftp: 200, riderKg: 75, hrMax: 185 }, me = ride('me', 0, 200);
let g = rideGain(me, [], S);
ok('first ride: watts, no comparison, no fitness', g.bests.length === 4 && g.bests.every(b => !b.was && !b.tag) && g.fit === null && g.week.n === 1 && g.week.sec === 1800);
ok('first ride: no "best ever" claim', !/Best ever|90-day/.test(gainHTML(g)));
g = rideGain(me, [me, ride('a', 2, 180), ride('b', 200, 220)], S);
ok('better than 90 days, not ever', g.bests.every(b => b.tag === '90' && b.was === 180)); ok('itself does not count as history', g.week.n === 2 && g.week.before === 1800);
g = rideGain(me, [ride('a', 2, 180), ride('b', 200, 190)], S); ok('best ever', g.bests.every(b => b.tag === 'ever'));
g = rideGain(me, [ride('a', 2, 230)], S); ok('below: no tag, the gap', g.bests.every(b => !b.tag) && /−30 W/.test(gainHTML(g)));
g = rideGain(me, [ride('a', 2, 200)], S); ok('equal is no record', g.bests.every(b => !b.tag) && /±0 W/.test(gainHTML(g)));
ok('short ride: only what it holds', rideGain(ride('s', 0, 200, 4), [], S).bests.map(b => b.label).join() === '5 s,1 min');
ok('no watts: no bests', rideGain({ ...me, samples: me.samples.map(s => [s[0], s[1], 0]) }, [], S).bests.length === 0);
ok('imported ride without samples counts with its best 5 min', rideGain(me, [{ id: 'i', routeId: 'outdoor', date: now - 3 * DAY, duration: 3600, distance: 3e4, best5: 260 }], S).bests.find(b => b.label === '5 min').was === 260);
ok('a run does not set watt records', rideGain(me, [{ ...ride('r', 3, 300), routeId: 'run' }], S).bests.every(b => !b.was));
ok('later rides are not history', rideGain({ ...me, date: now - 5 * DAY }, [ride('n', 1, 400)], S).bests.every(b => !b.was));
g = rideGain(me, [7, 14, 21, 28].map((d, i) => ride('w' + i, d, 150, 60)), S); ok('usual week = mean of the last four', g.week.usual === 3600 && /usually 1:00 h/.test(gainHTML(g)));
g = rideGain({ ...me, date: Date.now() }, [20, 10, 3].map((d, i) => ({ ...ride('f' + i, 0, 150, 60), date: Date.now() - d * DAY })), S); ok('fitness goes up', g.fit && g.fit[1] > g.fit[0], g.fit?.map(x => x.toFixed(2)).join(' → '));
console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
