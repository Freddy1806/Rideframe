// The navigation arrows (20.12.): one drawn icon per maneuver kind (js/navguide.js KINDS), 48 x 48, thick strokes in
// currentColor so the banner decides the colour. Pure strings, no DOM.
const S = 'fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"';
const head = (x, y, a) => { // arrow head at (x, y) pointing at angle a (deg, 0 = up)
  const r = a * Math.PI / 180, p = (dx, dy) => `${(x + dx * Math.cos(r) - dy * Math.sin(r)).toFixed(1)},${(y + dx * Math.sin(r) + dy * Math.cos(r)).toFixed(1)}`;
  return `<path d="M${p(-8, 8)}L${p(0, 0)}L${p(8, 8)}" ${S}/>`;
};
const P = {
  straight: `<path d="M24 42V8" ${S}/>${head(24, 7, 0)}`,
  left: `<path d="M30 42V24q0-6-6-6H10" ${S}/>${head(9, 18, -90)}`,
  right: `<path d="M18 42V24q0-6 6-6h14" ${S}/>${head(39, 18, 90)}`,
  'slight-left': `<path d="M28 42V27q0-4-3-7L14 9" ${S}/>${head(13, 8, -45)}`,
  'slight-right': `<path d="M20 42V27q0-4 3-7L34 9" ${S}/>${head(35, 8, 45)}`,
  'sharp-left': `<path d="M30 6v20q0 6-6 8L11 40" ${S}/>${head(10, 41, -135)}`,
  'sharp-right': `<path d="M18 6v20q0 6 6 8l13 6" ${S}/>${head(38, 41, 135)}`,
  'keep-left': `<path d="M30 42V28q0-5-4-8L16 12" ${S}/><path d="M32 22V8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".35"/>${head(15, 11, -45)}`,
  'keep-right': `<path d="M18 42V28q0-5 4-8L32 12" ${S}/><path d="M16 22V8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".35"/>${head(33, 11, 45)}`,
  uturn: `<path d="M32 42V18q0-10-9-10t-9 10v12" ${S}/>${head(14, 31, 180)}`,
  arrive: `<path d="M14 44V6" ${S}/><path d="M16 7h20l-5 7 5 7H16" fill="currentColor" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>`,
  depart: `<circle cx="24" cy="34" r="6" ${S}/><path d="M24 26V8" ${S}/>${head(24, 7, 0)}`,
};
/** the roundabout: a ring, the way in from below, the way out at the exit's side; the exit number in the middle */
function ring(exit) {
  const n = Math.max(1, Math.min(8, exit || 2)), a = -Math.min(n - 1, 3) * 90 + (n > 4 ? 30 : 0), r = a * Math.PI / 180; // 1st exit right, 2nd straight on, 3rd left, 4th back
  const ex = 24 + 10 * Math.cos(r), ey = 26 + 10 * Math.sin(r), ox = 24 + 18 * Math.cos(r), oy = 26 + 18 * Math.sin(r);
  return `<circle cx="24" cy="26" r="10" fill="none" stroke="currentColor" stroke-width="4" opacity=".45"/><path d="M24 47V36" ${S}/>`
    + `<path d="M${ex.toFixed(1)} ${ey.toFixed(1)}L${ox.toFixed(1)} ${oy.toFixed(1)}" ${S}/>${head(ox, oy, a + 90)}`
    + (exit ? `<text x="24" y="30.5" text-anchor="middle" font-size="13" font-weight="900" fill="currentColor" stroke="none">${n}</text>` : '');
}
/** svg markup for a maneuver kind */
export function manIcon(k, exit, cls = 'nico') {
  const body = k === 'roundabout' ? ring(exit) : P[k] || P.straight;
  return `<svg class="${cls}" viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
}
