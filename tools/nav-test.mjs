// Route planning + navigation (20.12.): polyline6, the provider adapters against the REAL sample answers in
// tools/fixtures/nav/ (Valhalla /route + /height, Photon search + reverse; README.txt there) and against fixtures written
// from the documentation (doc_*: trace_route with a roundabout, a Komoot tour, VERIFY), the maneuver model, what the voice
// says and when, the reroute splice, the offline tile corridor, and the server module (tools/nav-api.mjs) against a real
// serve.mjs with a fake provider: sign-in, limits, cache, User-Agent, timeouts, readable errors.
// Usage: node --test tools/nav-test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { decodePolyline, encodePolyline } from '../js/polyline.js';
import { parseValhalla, kindOf, routeBody, traceBody, heightsOnto, parsePhoton, komootLink, komootUrl, parseKomoot, valhallaError, KOMOOT_PRIVATE, searchUrl } from './nav-providers.mjs';
import { NavGuide, alignMan, fromTurns, manText, sayText, distWords, bannerDist, announceAt, rejoinTarget, splice, corridor, corridorPlan, tileOf, cumOf, etaSeconds, usualSpeed, viaSlot, profilePath, pointAt } from '../js/navguide.js';
import { manIcon } from '../js/navicons.js';
import { makeRoute, dist } from '../js/navroute.js';

const FX = new URL('./fixtures/nav/', import.meta.url).pathname, fx = f => JSON.parse(readFileSync(FX + f, 'utf8'));
const REAL_ROUTE = existsSync(FX + 'valhalla_route.json') ? 'valhalla_route.json' : 'valhalla_route_trimmed.json';

// ---------------- polyline ----------------
test('polyline6: Google example at precision 5 and 6, round trip, a cut string ends at the last whole point', () => {
  assert.deepEqual(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
  const pts = [[50.9787, 11.0234], [50.97, 11.04], [-33.86, 151.2], [0, -0.000001]];
  assert.deepEqual(decodePolyline(encodePolyline(pts)).map(p => p.map(v => +v.toFixed(6))), pts);
  const s = encodePolyline(pts); assert.equal(decodePolyline(s.slice(0, s.length - 3)).length, 3, 'a cut point is dropped');
  assert.deepEqual(decodePolyline(''), []); assert.deepEqual(decodePolyline(null), []);
});

// ---------------- Valhalla ----------------
test(`Valhalla /route: the real answer (${REAL_ROUTE}) parses: points, heights from the leg, maneuvers in our kinds`, () => {
  const j = fx(REAL_ROUTE), r = parseValhalla(j);
  assert.ok(r.pts.length > 10, 'points decoded: ' + r.pts.length);
  assert.ok(Math.abs(r.pts[0][0] - 50.9787) < .002 && Math.abs(r.pts[0][1] - 11.0234) < .002, 'starts in Erfurt: ' + r.pts[0]);
  assert.equal(r.len, 25412, 'length from the summary (km -> m)'); assert.equal(r.time, 3889);
  assert.equal(r.pts[0][2], 195.5, 'height of the first point = the leg\'s first elevation value');
  assert.ok(r.pts.slice(0, 20).every(p => p[2] > 185 && p[2] < 205), 'heights interpolated along the leg');
  const ks = r.man.map(m => m.k);
  assert.equal(ks[0], 'depart'); assert.ok(r.man[0].quiet);
  assert.ok(ks.includes('right') && ks.includes('left'), ks.join());
  const dom = r.man.find(m => m.street === 'Domplatz'); assert.ok(dom && dom.k === 'left' && /Turn left onto Domplatz/.test(dom.text), JSON.stringify(dom));
  assert.ok(r.man.find(m => m.text === 'Continue on the cycleway')?.quiet, 'continue is quiet');
  assert.ok(r.man.every((m, i) => !i || m.at >= r.man[i - 1].at), 'in order along the route');
  assert.ok(!r.man.some(m => m.street == null && 'street' in m), 'no empty street on unnamed ways');
  for (const m of r.man) assert.ok(Number.isFinite(m.lat) && Number.isFinite(m.lon));
});
test('Valhalla kinds: every documented type maps to a kind', () => {
  const want = { 1: 'depart', 4: 'arrive', 8: 'straight', 9: 'slight-right', 10: 'right', 11: 'sharp-right', 12: 'uturn', 13: 'uturn', 14: 'sharp-left', 15: 'left', 16: 'slight-left', 22: 'straight', 23: 'keep-right', 24: 'keep-left', 26: 'roundabout' };
  for (const [t, k] of Object.entries(want)) assert.equal(kindOf(+t).k, k, 'type ' + t);
  assert.ok(kindOf(8).quiet && kindOf(7).quiet && !kindOf(22).quiet && kindOf(27).skip);
});
test('Valhalla /trace_route (doc fixture, VERIFY): roundabout with exit number, exit maneuver skipped, arrive at the end', () => {
  const r = parseValhalla(fx('doc_valhalla_trace.json'));
  assert.deepEqual(r.man.map(m => m.k), ['depart', 'roundabout', 'arrive']);
  const rb = r.man[1]; assert.equal(rb.exit, 2); assert.equal(rb.street, 'Ringweg'); assert.ok(Math.abs(rb.at - 400) < 15, 'at ~400 m: ' + rb.at);
  assert.ok(Math.abs(r.man[2].at - r.len) < 20);
  assert.ok(r.pts.every(p => p[2] === null), 'no heights asked, none invented');
});
test('Valhalla errors become words, request bodies are right', () => {
  assert.throws(() => parseValhalla({ error_code: 442, error: 'No path could be found for input', status_code: 400 }), /No route found/);
  assert.match(valhallaError({ error_code: 171 }).message, /too far away from any road/);
  assert.match(valhallaError({ error_code: 154 }).message, /too long/);
  const b = routeBody([[50, 11], [50.1, 11.1], [50.2, 11.2]], 'road', true);
  assert.deepEqual(b.locations.map(l => l.type), ['break', 'through', 'through', 'break']); assert.equal(b.locations[3].lat, 50, 'round trip ends at the start');
  assert.equal(b.costing, 'bicycle'); assert.equal(b.costing_options.bicycle.bicycle_type, 'Road'); assert.equal(b.directions_options.units, 'kilometers'); assert.equal(b.elevation_interval, 30);
  assert.equal(routeBody([[1, 2], [1, 3]], 'gravel').costing_options.bicycle.bicycle_type, 'Cross');
  assert.throws(() => routeBody([[1, 2]]), /Start and destination/);
  const t = traceBody([[50, 11], [50.01, 11.01]]); assert.equal(t.shape_match, 'map_snap'); assert.deepEqual(decodePolyline(t.encoded_polyline), [[50, 11], [50.01, 11.01]]);
});
test('Valhalla /height: the real range_height answer is spread over the points by metres along', () => {
  const h = fx('valhalla_height.json'), pts = [[50.9787, 11.0234, null], [50.9791, 11.1734, null], [50.9795, 11.3235, null]];
  const o = heightsOnto(pts, h); assert.equal(o[0][2], 196); assert.equal(o[2][2], 218); assert.ok(o[1][2] > 200 && o[1][2] < 215, 'middle interpolated: ' + o[1][2]);
  assert.deepEqual(heightsOnto(pts, { height: [1, 2, 3] }).map(p => p[2]), [1, 2, 3]);
});

// ---------------- Photon ----------------
test('Photon search + reverse: the real answers parse to name / sub / position', () => {
  const s = parsePhoton(fx('photon_search.json'));
  assert.ok(s.length >= 3 && s.length <= 6, 'places: ' + s.length);
  assert.equal(s[0].name, 'DNT - Deutsches Nationaltheater und Staatskapelle Weimar'); assert.match(s[0].sub, /Theaterplatz 2.*99423 Weimar.*Germany/);
  assert.ok(Math.abs(s[0].lat - 50.9796) < .001 && Math.abs(s[0].lon - 11.3248) < .001);
  const v = parsePhoton(fx('photon_reverse.json')); assert.equal(v[0].name, 'Andreasstraße 37b'); assert.match(v[0].sub, /99084 Erfurt/);
  assert.deepEqual(parsePhoton({}), []);
  const u = new URL(searchUrl('https://photon.komoot.io', 'Weimar <x>', [50.97812, 11.03])); assert.equal(u.searchParams.get('limit'), '6'); assert.equal(u.searchParams.get('lat'), '50.978'); assert.equal(u.searchParams.get('q'), 'Weimar x');
});

// ---------------- Komoot ----------------
test('Komoot links: .com and .de, language path, share token; anything else is refused', () => {
  assert.deepEqual(komootLink('https://www.komoot.com/tour/1234567890'), { id: '1234567890', token: null });
  assert.deepEqual(komootLink('Look: https://www.komoot.de/de-de/tour/987654?share_token=aBc-123_xyz&ref=wtd nice'), { id: '987654', token: 'aBc-123_xyz' });
  assert.deepEqual(komootLink('https://komoot.com/en-gb/tour/555555/zoom'), { id: '555555', token: null });
  assert.equal(komootLink('https://www.komoot.com/user/123456'), null); assert.equal(komootLink('https://evil.example/komoot.com/tour/1234'), null); assert.equal(komootLink(''), null);
  assert.equal(komootUrl('https://www.komoot.com', { id: '42', token: 'tok' }), 'https://www.komoot.com/api/v007/tours/42?_embedded=coordinates&share_token=tok');
});
test('Komoot answers (doc fixtures, VERIFY): API JSON, the tour page as fallback, private', () => {
  const a = parseKomoot(readFileSync(FX + 'doc_komoot_tour.json', 'utf8')); assert.equal(a.name, 'Saale loop'); assert.equal(a.pts.length, 71); assert.equal(a.pts[0][2], 200);
  const b = parseKomoot(readFileSync(FX + 'doc_komoot_page.html', 'utf8')); assert.equal(b.pts.length, 20); assert.equal(b.name, 'Saale loop');
  assert.throws(() => parseKomoot({ status: 'private' }), e => e.message === KOMOOT_PRIVATE);
  assert.throws(() => parseKomoot('<html>Please sign in</html>'), e => e.message === KOMOOT_PRIVATE);
  assert.throws(() => parseKomoot({ name: 'x', _embedded: { coordinates: { items: [] } } }), /No route/);
});

// ---------------- maneuvers, voice, banner ----------------
// a test route: 1 km east, then right (south) 600 m, then left (east) 400 m, around 50.98 N
const LINE = (() => { const p = [], c = [50.98, 11.03], dLon = 1 / (111320 * Math.cos(50.98 * Math.PI / 180)), dLat = 1 / 111320;
  for (let m = 0; m <= 1000; m += 20) p.push([c[0], c[1] + m * dLon, 200 + m * .02]);
  for (let m = 20; m <= 600; m += 20) p.push([c[0] - m * dLat, c[1] + 1000 * dLon, 220 + m * .05]);
  for (let m = 20; m <= 400; m += 20) p.push([c[0] - 600 * dLat, c[1] + (1000 + m) * dLon, 250]);
  return { p, dLon, dLat, c }; })();
const atM = m => pointAt(LINE.p, cumOf(LINE.p), m).pt;
const MAN = [{ k: 'depart', lat: LINE.c[0], lon: LINE.c[1], quiet: true }, { k: 'right', street: 'Hauptstraße', lat: atM(1000)[0], lon: atM(1000)[1] }, { k: 'left', lat: atM(1600)[0], lon: atM(1600)[1] }, { k: 'arrive', lat: atM(2000)[0], lon: atM(2000)[1] }];

test('maneuvers: aligned onto the line by position, fallback from the shape alone', () => {
  const al = alignMan(LINE.p, MAN); assert.deepEqual(al.map(m => m.k), ['depart', 'right', 'left', 'arrive']);
  assert.ok(Math.abs(al[1].at - 1000) < 3 && Math.abs(al[2].at - 1600) < 3 && Math.abs(al[3].at - 2000) < 3, al.map(m => m.at).join());
  assert.equal(alignMan(LINE.p, [{ k: 'left', lat: 51.5, lon: 11.5 }]).length, 1, 'one far off is dropped, arrive added');
  const g = fromTurns(LINE.p); assert.deepEqual(g.map(m => m.k), ['right', 'left', 'arrive']); assert.ok(g.every(m => m.src === 'geo'));
});
test('words: manText / sayText / distances / banner', () => {
  assert.equal(manText({ k: 'left', street: 'Hauptstraße' }), 'Turn left onto Hauptstraße');
  assert.equal(manText({ k: 'roundabout', exit: 2, street: 'Ring' }), 'At the roundabout take the 2nd exit onto Ring');
  assert.equal(manText({ k: 'roundabout', exit: 3 }, false), 'At the roundabout take the 3rd exit');
  assert.equal(manText({ k: 'slight-right' }), 'Bear right'); assert.equal(manText({ k: 'sharp-left' }), 'Turn sharp left'); assert.equal(manText({ k: 'uturn' }), 'Make a U-turn'); assert.equal(manText({ k: 'keep-left' }), 'Keep left');
  assert.equal(sayText({ k: 'left', street: 'Hauptstraße' }, 312), 'In 300 metres turn left onto Hauptstraße');
  assert.equal(sayText({ k: 'left', street: 'Hauptstraße' }), 'Turn left');
  assert.equal(sayText({ k: 'left' }, null, { k: 'right' }), 'Turn left, then turn right');
  assert.equal(sayText({ k: 'arrive' }), 'You have arrived'); assert.equal(sayText({ k: 'arrive' }, 300), 'In 300 metres the route ends');
  assert.equal(distWords(1500), '1.5 kilometres'); assert.equal(distWords(1000), '1 kilometre'); assert.equal(distWords(47), '50 metres'); assert.equal(distWords(130), '130 metres');
  assert.deepEqual(bannerDist(1234), { v: '1.2', u: 'km' }); assert.deepEqual(bannerDist(287), { v: '300', u: 'm' }); assert.deepEqual(bannerDist(57), { v: '60', u: 'm' }); assert.deepEqual(bannerDist(8), { v: '8', u: 'm' });
});
test('announce distances scale with speed', () => {
  assert.deepEqual(announceAt(8.3), { far: 300, near: 50 });
  assert.deepEqual(announceAt(0), { far: 150, near: 30 });
  assert.deepEqual(announceAt(14), { far: 500, near: 80 });
  assert.ok(announceAt(12).far > announceAt(6).far);
});
test('NavGuide: next maneuver and distance, far + near announcements once each, then-hint, off / on / arrive', () => {
  const r = makeRoute('T', LINE.p); r.man = alignMan(r.pts, MAN);
  const g = new NavGuide(r); let t = 0, said = [];
  const go = (m, v = 8.3) => { const s = g.update(atM(m), t += 1, v); said.push(...s.say); return s; };
  let s = go(0); assert.equal(s.man.k, 'right'); assert.equal(s.man.street, 'Hauptstraße'); assert.ok(Math.abs(s.man.d - 1000) < 5); assert.equal(s.then, null);
  for (let m = 20; m <= 720; m += 20) s = go(m);
  assert.deepEqual(said, ['In 300 metres turn right onto Hauptstraße'], 'far said once: ' + said);
  for (let m = 740; m <= 960; m += 20) s = go(m);
  assert.equal(said.length, 2); assert.equal(said[1], 'Turn right'); assert.ok(s.man.d <= 50);
  said = []; for (let m = 1020; m <= 1580; m += 20) s = go(m); assert.equal(s.man.k, 'left');
  assert.ok(said.some(x => /^In 300 metres turn left$/.test(x)) && said.includes('Turn left'), said.join(' | '));
  // off route: 200 m north of the line for 10 s
  said = []; const off = [atM(1700)[0] + 200 / 111320, atM(1700)[1]];
  for (let i = 0; i < 10; i++) s = g.update(off, t += 1, 5);
  assert.ok(s.off && s.offFor >= 9, 'off'); assert.deepEqual(s.say.length ? s.say : said.concat(), s.say);
  s = g.update(atM(1720), t += 1, 5); assert.ok(!s.off && s.say.includes('Back on route'));
  said = []; for (let m = 1740; m <= 2000; m += 20) s = go(m);
  assert.ok(s.done && said.filter(x => x === 'You have arrived').length === 1, said.join(' | '));
});
test('NavGuide: then-hint when the next one follows within 150 m; quiet ones are skipped; no maneuvers = shape turns', () => {
  const r = makeRoute('T', LINE.p); r.man = alignMan(r.pts, [MAN[0], { k: 'straight', quiet: true, lat: atM(500)[0], lon: atM(500)[1] }, { k: 'right', lat: atM(1000)[0], lon: atM(1000)[1] }, { k: 'left', lat: atM(1100)[0], lon: atM(1100)[1] }, MAN[3]]);
  const g = new NavGuide(r); let s = g.update(atM(0), 1, 5); s = g.update(atM(20), 2, 5);
  assert.equal(s.man.k, 'right', 'the quiet one is skipped'); assert.equal(s.then.k, 'left'); assert.ok(Math.abs(s.then.d - 100) < 5);
  let t = 2, said = []; for (let m = 40; m <= 980; m += 20) said.push(...g.update(atM(m), ++t, 5).say);
  assert.ok(said.includes('Turn right, then turn left'), said.join(' | '));
  const g2 = new NavGuide(makeRoute('T', LINE.p)); assert.ok(g2.geo); const s2 = g2.update(atM(0), 1, 5); g2.update(atM(20), 2, 5); assert.equal(g2.update(atM(40), 3, 5).man.k, 'right');
});

// ---------------- reroute ----------------
test('reroute: the rejoin point lies ahead, the detour and the rest become one route with the maneuvers shifted', () => {
  const r = makeRoute('T', LINE.p); r.man = alignMan(r.pts, MAN); const cum = cumOf(r.pts);
  const pos = [atM(500)[0] + 150 / 111320, atM(500)[1]]; // 150 m north of the line at 500 m
  const j = rejoinTarget(r.pts, cum, 480, pos); assert.ok(j.at > 480 && j.at < 900, 'ahead and not far: ' + j.at);
  const det = { pts: [pos, [pos[0], j.pt[1]], j.pt], man: [{ k: 'depart', lat: pos[0], lon: pos[1] }, { k: 'right', lat: pos[0], lon: j.pt[1], street: 'Feldweg' }, { k: 'arrive', lat: j.pt[0], lon: j.pt[1] }] };
  const n = splice(r, det, j.at); const dl = cumOf(det.pts).at(-1);
  assert.ok(Math.abs(n.len - (dl + r.len - j.at)) < 3, `length = detour + rest: ${n.len}`);
  assert.deepEqual(n.man.map(m => m.k), ['right', 'right', 'left', 'arrive']); assert.equal(n.man[0].street, 'Feldweg');
  assert.ok(Math.abs(n.man[1].at - (1000 - j.at + dl)) < 3, 'the route\'s own turn shifted');
  assert.deepEqual(n.pts[0].slice(0, 2), pos); assert.ok(dist(n.pts.at(-1), r.pts.at(-1)) < 1);
  const g = new NavGuide(n); const s = g.update(pos, 1, 5); assert.ok(!s.off && s.man.street === 'Feldweg');
});

// ---------------- offline tiles ----------------
test('tile corridor: right tiles, every zoom, bounded; a long route drops zoom 16 or is skipped', () => {
  assert.deepEqual(tileOf(50.98, 11.03, 16), [16, 34775, 21945]);
  const t = corridor(LINE.p, [16]); assert.ok(t.length >= 4 && t.length < 40, 'z16 tiles: ' + t.length); assert.ok(t.every(x => x[0] === 16));
  assert.equal(new Set(t.map(x => x.join('/'))).size, t.length, 'no tile twice');
  const p = corridorPlan(LINE.p); assert.deepEqual(p.zooms, [12, 13, 14, 15, 16]); assert.ok(p.n <= 1500);
  const long = []; for (let i = 0; i <= 600; i++) long.push([50 + i * .002, 11 + i * .001]); // ~140 km
  const pl = corridorPlan(long); assert.ok(!pl || pl.n <= 1500, 'never over the cap');
  const huge = []; for (let i = 0; i <= 3000; i++) huge.push([45 + i * .002, 8 + i * .0015]); assert.equal(corridorPlan(huge), null, '~700 km: skipped');
});

// ---------------- numbers ----------------
test('time, usual speed, via slot, profile, icons', () => {
  assert.equal(etaSeconds(25000, 0, 25 / 3.6), 3600); assert.equal(etaSeconds(25000, 1000, 25 / 3.6), 7200);
  assert.equal(usualSpeed([]), null);
  const v = usualSpeed([{ distance: 30000, duration: 3600, date: 1 }, { distance: 50000, duration: 7200, date: 2 }, { distance: 2000, duration: 100, date: 3 }]); assert.ok(Math.abs(v - 80000 / 10800) < 1e-9);
  assert.equal(viaSlot([[50, 11], [50, 12]], [50.01, 11.5]), 1); assert.equal(viaSlot([[50, 11], [50, 11.5], [50, 12]], [50.01, 11.8]), 2);
  const pp = profilePath(LINE.p, 300, 60); assert.ok(pp.d.startsWith('M0,60L') && pp.lo === 200 && pp.hi === 250);
  assert.equal(profilePath([[1, 1, null], [1, 2, null]], 10, 10), null);
  for (const k of ['left', 'right', 'slight-left', 'slight-right', 'sharp-left', 'sharp-right', 'straight', 'uturn', 'keep-left', 'keep-right', 'arrive', 'depart']) assert.match(manIcon(k), /^<svg class="nico" viewBox="0 0 48 48"[^>]*><(path|circle)/);
  assert.match(manIcon('roundabout', 3), />3<\/text>/);
});

// ---------------- the server ----------------
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
let srv, base, DATA, fake, hits = [], ipN = 0;
const call = async (method, p, { body, token } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.12.${ipN >> 8}.${ipN++ & 255}`, ...(token ? { 'X-RF-Token': token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, j: await r.json().catch(() => ({})) };
};
const register = async name => (await call('POST', '/api/account/register', { body: { name, email: name.replace(/\W/g, '') + '@example.org', password: 'secret-pw-1', password2: 'secret-pw-1' } })).j.token;
before(async () => {
  fake = http.createServer(async (req, res) => { // the outside services, faked from the sample answers
    let b = ''; for await (const c of req) b += c; const u = new URL(req.url, 'http://x'); hits.push({ path: u.pathname, ua: req.headers['user-agent'], q: u.search, body: b });
    const j = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
    if (u.pathname === '/route') { const q = JSON.parse(b); if (q.locations[0].lat > 80) return j(400, { error_code: 442, error: 'No path could be found for input', status_code: 400 }); if (q.locations[0].lat < -80) return setTimeout(() => j(200, fx(REAL_ROUTE)), 3000); return j(200, readFileSync(FX + REAL_ROUTE, 'utf8')); }
    if (u.pathname === '/trace_route') return j(200, readFileSync(FX + 'doc_valhalla_trace.json', 'utf8'));
    if (u.pathname === '/api/') return j(200, readFileSync(FX + 'photon_search.json', 'utf8'));
    if (u.pathname === '/reverse') return j(200, readFileSync(FX + 'photon_reverse.json', 'utf8'));
    if (u.pathname === '/api/v007/tours/111111') return j(200, readFileSync(FX + 'doc_komoot_tour.json', 'utf8'));
    if (u.pathname === '/api/v007/tours/222222') return j(403, { error: 'Forbidden' });
    if (u.pathname === '/api/v007/tours/333333') return j(500, 'oops');
    if (u.pathname === '/tour/333333') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(readFileSync(FX + 'doc_komoot_page.html')); }
    j(404, {});
  }).listen(0, '127.0.0.1'); await new Promise(r => fake.once('listening', r));
  const F = `http://127.0.0.1:${fake.address().port}`;
  DATA = await mkdtemp(join(tmpdir(), 'rf-nav-test-')); const port = await free(); base = `http://127.0.0.1:${port}`;
  srv = spawn(process.execPath, ['serve.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '', NAV_VALHALLA: F, NAV_PHOTON: F, NAV_KOMOOT: F, NAV_TIMEOUT_MS: '1000' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/api/account/ping'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
});
after(async () => { srv?.kill(); fake?.close(); if (DATA) await rm(DATA, { recursive: true, force: true }); });
const pause = ms => new Promise(r => setTimeout(r, ms));

test('server: signed in only; route, search, reverse, match, komoot with the right answers; plain User-Agent', async () => {
  assert.equal((await call('GET', '/api/nav/search?q=Weimar')).status, 401);
  assert.equal((await call('POST', '/api/nav/route', { body: { wps: [[50.9787, 11.0234], [50.9795, 11.3235]] } })).status, 401);
  const T = await register('Nav Nina');
  let r = await call('POST', '/api/nav/route', { token: T, body: { wps: [[50.9787, 11.0234], [50.9795, 11.3235]], profile: 'road' } });
  assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.route.len, 25412); assert.ok(r.j.route.man.some(m => m.street === 'Domplatz')); assert.equal(r.j.route.pts[0][2], 195.5);
  const h = hits.find(x => x.path === '/route'); assert.equal(h.ua, 'RIDEFRAME (private app)', 'User-Agent without personal data'); assert.ok(!/Nina|example\.org/.test(h.body + h.q), 'nothing of the account goes out');
  assert.equal(JSON.parse(h.body).costing_options.bicycle.bicycle_type, 'Road');
  await pause(1100); r = await call('GET', '/api/nav/search?q=Theaterplatz&lat=50.98&lon=11.03', { token: T }); assert.equal(r.status, 200); assert.equal(r.j.places[0].name, 'DNT - Deutsches Nationaltheater und Staatskapelle Weimar');
  await pause(1100); r = await call('GET', '/api/nav/reverse?lat=50.9787&lon=11.0233', { token: T }); assert.equal(r.j.place.name, 'Andreasstraße 37b');
  await pause(1100); r = await call('POST', '/api/nav/match', { token: T, body: { line: encodePolyline(LINE.p) } }); assert.equal(r.status, 200); assert.deepEqual(r.j.man.map(m => m.k), ['depart', 'roundabout', 'arrive']);
  await pause(1100); r = await call('POST', '/api/nav/komoot', { token: T, body: { url: 'https://www.komoot.de/tour/111111?share_token=abcd1234' } }); assert.equal(r.status, 200); assert.equal(r.j.name, 'Saale loop'); assert.equal(r.j.pts.length, 71);
  assert.ok(hits.some(x => x.path === '/api/v007/tours/111111' && /share_token=abcd1234/.test(x.q)), 'the share token goes along');
});
test('server: cache, readable errors, timeout, komoot private / fallback, rate limit', async () => {
  const T = await register('Nav Nora'); await pause(1100);
  const n0 = hits.filter(x => x.path === '/route').length;
  let r = await call('POST', '/api/nav/route', { token: T, body: { wps: [[50.97870001, 11.0234], [50.9795, 11.3235]], profile: 'road' } }); assert.equal(r.status, 200);
  assert.equal(hits.filter(x => x.path === '/route').length, n0, 'the same request (rounded) comes from the cache');
  await pause(1100); r = await call('POST', '/api/nav/route', { token: T, body: { wps: [[85, 11], [85.1, 11]] } }); assert.equal(r.status, 422); assert.equal(r.j.error, 'No route found between these points.');
  await pause(1100); r = await call('POST', '/api/nav/route', { token: T, body: { wps: [[-85, 11], [-85.1, 11]] } }); assert.equal(r.status, 504); assert.match(r.j.error, /not answering/);
  await pause(1100); r = await call('POST', '/api/nav/route', { token: T, body: { wps: [[50, 11]] } }); assert.equal(r.status, 400);
  await pause(1100); r = await call('POST', '/api/nav/komoot', { token: T, body: { url: 'https://www.komoot.com/tour/222222' } }); assert.equal(r.status, 403); assert.equal(r.j.error, KOMOOT_PRIVATE);
  await pause(1100); r = await call('POST', '/api/nav/komoot', { token: T, body: { url: 'https://www.komoot.com/tour/333333' } }); assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.pts.length, 20, 'the tour page as fallback');
  await pause(1100); r = await call('POST', '/api/nav/komoot', { token: T, body: { url: 'https://example.org/tour/1' } }); assert.equal(r.status, 400); assert.match(r.j.error, /Komoot tour link/);
  await pause(1100); let codes = []; for (let i = 0; i < 8; i++) codes.push((await call('GET', '/api/nav/search?q=Theater' + i, { token: T })).status);
  assert.ok(codes.slice(0, 5).every(c => c === 200) && codes.includes(429), 'burst of 5, then 429: ' + codes);
});

// ---------------- 23.12.: stops (stages) ----------------
test('a via point marked 1 is a stop: its own leg; legs come back as metres along; the server keeps stop and shaping point apart', async () => {
  const b = routeBody([[45.0553, 6.0312], [45.0921, 6.07, 1], [45.1256, 6.034], [45.2, 6.07]], 'road');
  assert.deepEqual(b.locations.map(l => l.type), ['break', 'break', 'through', 'break']); assert.deepEqual(Object.keys(b.locations[1]).sort(), ['lat', 'lon', 'type']);
  const r = parseValhalla(fx('valhalla_stages.json')); assert.equal(r.legs.length, 2); assert.ok(Math.abs(r.legs[0].at - 13570) < 40 && Math.abs(r.legs[1].at - r.len) < 80, JSON.stringify(r.legs));
  assert.deepEqual(parseValhalla(fx('valhalla_alpe.json')).legs.length, 1);
  const T = await register('Nav Stops'); await pause(1100);
  const n0 = hits.filter(x => x.path === '/route').length, W = [[50.9787, 11.0234], [50.98, 11.1], [50.9795, 11.3235]];
  let q = await call('POST', '/api/nav/route', { token: T, body: { wps: W, profile: 'road' } }); assert.equal(q.status, 200); assert.ok(Array.isArray(q.j.route.legs));
  await pause(1100); q = await call('POST', '/api/nav/route', { token: T, body: { wps: [W[0], [...W[1], 1], W[2]], profile: 'road' } }); assert.equal(q.status, 200);
  const sent = hits.filter(x => x.path === '/route').slice(n0); assert.equal(sent.length, 2, 'the stop is asked for again, not taken from the cache');
  assert.deepEqual(JSON.parse(sent[1].body).locations.map(l => l.type), ['break', 'break', 'break']); assert.deepEqual(JSON.parse(sent[0].body).locations.map(l => l.type), ['break', 'through', 'break']);
});
