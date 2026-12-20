// Encoded polylines (Google's format; Valhalla answers with precision 6 = "polyline6"). Pure, used by the phone
// (js/navguide.js) and the server (tools/nav-providers.mjs). Tests: tools/nav-test.mjs.

/** "…" -> [[lat, lon]]; a string cut in the middle of a point (or holding junk) ends at the last whole point */
export function decodePolyline(s, prec = 6) {
  const f = 10 ** prec, out = [], str = String(s || '');
  let i = 0, lat = 0, lon = 0;
  const next = () => { let r = 0, sh = 0, b; do { if (i >= str.length) return null; b = str.charCodeAt(i++) - 63; if (b < 0 || b > 63) return null; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < str.length) {
    const a = next(); if (a == null) break; const b = next(); if (b == null) break;
    lat += a; lon += b; out.push([lat / f, lon / f]);
  }
  return out;
}
/** [[lat, lon, …]] -> "…" */
export function encodePolyline(pts, prec = 6) {
  const f = 10 ** prec; let o = '', pl = 0, pn = 0;
  const e = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>>= 5; } return s + String.fromCharCode(v + 63); };
  for (const p of pts) { const la = Math.round(p[0] * f), lo = Math.round(p[1] * f); o += e(la - pl) + e(lo - pn); pl = la; pn = lo; }
  return o;
}
