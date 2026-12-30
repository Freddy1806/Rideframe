// The ride goes on while its tab is in the background (Freddy 30.12.: "in einen anderen Tab und dann Fernsehen gucken").
// A browser stops requestAnimationFrame in a hidden tab and slows its timers down (Chrome after 5 minutes to one a minute);
// the timers of a worker keep their beat. So a worker beats, and the ride takes its steps from it whenever no frames come.
export const BEAT = 200, GAP_MAX = 10, STEP_MAX = 0.25;

/** calls fn every BEAT ms, hidden tab or not; returns the function that stops it */
export function heartbeat(fn, ms = BEAT) {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${+ms})`], { type: 'text/javascript' }));
    const w = new Worker(url); let t = 0;
    w.onmessage = () => fn(); w.onerror = () => { t ||= setInterval(fn, ms); }; // no worker: a plain timer, once a second in a hidden tab
    return () => { w.terminate(); URL.revokeObjectURL(url); clearInterval(t); };
  } catch { const t = setInterval(fn, ms); return () => clearInterval(t); }
}

/** the seconds since the last step, cut into steps the physics can take. Longer than GAP_MAX the computer slept: nobody
 *  rode that time, one short step only. A frame's time can lie just before the last beat: no step back. */
export function steps(gap) {
  if (!(gap > 0)) return [];
  if (gap > GAP_MAX) return [STEP_MAX];
  const n = Math.ceil(gap / STEP_MAX - 1e-9); return Array(n).fill(gap / n);
}
