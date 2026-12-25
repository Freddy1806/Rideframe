// "How long until I am there?": rides the rest of the route ahead of time with the same physics as the ride itself
// (js/physics.js), at the watts the rider really holds. Climbs and descents ahead count, unlike distance / speed.
import { step, defaultParams } from './physics.js';
import { gradeAt } from './track.js';

/** the watts to plan with: the last 5 minutes, a short ride mixed with an endurance guess (65 % FTP) so the first minutes do not jump about */
export function planWatts(hist, ftp = 200) {
  const h = (hist || []).slice(-300), k = Math.min(1, h.length / 180), avg = h.length ? h.reduce((a, b) => a + b, 0) / h.length : 0;
  return Math.max(40, avg * k + ftp * 0.65 * (1 - k));
}

/** seconds from d (metres) to the end of the track, `laps` whole laps on top; v = speed now (m/s) */
export function secondsLeft(track, d, watts, settings, { v = 5, laps = 0 } = {}) {
  const p = defaultParams(settings), L = track.length, ride = (from, v0) => {
    let x = from, u = Math.max(1, v0), t = 0; const dt = L > 40000 ? 4 : 2;
    while (x < L && t < 24 * 3600) { u = Math.max(0.8, step(u, watts, gradeAt(track, x), dt, p)); if (x + u * dt > L) return [t + (L - x) / u, u]; x += u * dt; t += dt; }
    return [t, u];
  };
  let [t, u] = ride(Math.max(0, d), v);
  if (laps > 0) t += ride(0, u)[0] * laps;
  return t;
}

/** "38 min", "1 h 05", "< 1 min": rounded, a forecast is no stopwatch */
export const fmtLeft = s => { const m = Math.round(s / 60); return m < 1 ? '< 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
