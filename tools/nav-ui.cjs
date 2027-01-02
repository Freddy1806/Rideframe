// Route planner + navigation end to end on the outdoor page at phone size (390 x 844 and 360 x 740): routes home, plan a
// route (place search, route, profile) with the nav server answers mocked (page.route), save, preview, navigate with a
// simulated GPS track (?demo&feed, the clock faked): the banner shows the right maneuver, distance and street, the voice
// says the right things at the right time, the "then" hint, a roundabout, off route with Reroute (spliced in), arrived.
// The map tiles are a stand-in (light grey tiles with a few street lines) because the sandbox reaches no tile host.
// Starts serve.mjs on free ports with a temp data folder (never the real one).
// Usage: NODE_PATH=$(npm root -g) node tools/nav-ui.cjs     SHOTS=<dir> saves the pictures (01_routes … 09_arrived)
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '';
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };

// ---- the test route in Erfurt: 600 m east, right, 100 m south, left, 600 m east, roundabout (2nd exit), 400 m north, arrive
const C0 = [50.9775, 11.0235], kLon = 1 / (111320 * Math.cos(C0[0] * Math.PI / 180)), kLat = 1 / 111320;
const LEGS = [[0, 1, 600], [-1, 0, 100], [0, 1, 600], [1, 0, 400]]; // [dLat sign, dLon sign, metres]
const PTS = [[...C0, 196]]; { let p = C0.slice(), m = 0; for (const [a, b, len] of LEGS) for (let s = 10; s <= len; s += 10) { p = [p[0] + a * 10 * kLat, p[1] + b * 10 * kLon]; m += 10; PTS.push([+p[0].toFixed(6), +p[1].toFixed(6), Math.round((196 + 18 * Math.sin(m / 300)) * 10) / 10]); } }
const at = m => PTS[Math.round(m / 10)]; // a point every 10 m
const MAN = [{ k: 'depart', quiet: true, m: 0, street: 'Domplatz' }, { k: 'right', m: 600, street: 'Augustinerstraße' }, { k: 'left', m: 700, street: 'Johannesstraße' }, { k: 'roundabout', exit: 2, m: 1300, street: 'Juri-Gagarin-Ring' }, { k: 'arrive', m: 1700 }]
  .map(({ m, ...x }) => ({ ...x, at: m, lat: at(m)[0], lon: at(m)[1] }));
const ROUTE = { pts: PTS, man: MAN, len: 1700, time: 300 };
const DEST = at(1700);
const PLACES = [{ name: 'Weimar Hauptbahnhof', sub: '99423 Weimar, Germany', lat: DEST[0], lon: DEST[1] }, { name: 'Theaterplatz', sub: 'Altstadt, 99423 Weimar, Germany', lat: DEST[0], lon: DEST[1] }, { name: 'Weimarische Straße', sub: '99099 Erfurt, Germany', lat: DEST[0], lon: DEST[1] }];

// ---- stand-in map tiles: SVG, grey streets drawn from the tile's numbers (deterministic), names on the label layer
const rnd = s => { let x = s % 2147483647; return () => (x = x * 16807 % 2147483647) / 2147483647; };
function tile(z, x, y, labels, dark) {
  const r = rnd(z * 7919 + x * 104729 + y * 1299709 + 17), bg = dark ? '#1b1c1e' : '#e9e8e4', st = dark ? '#3a3b3e' : '#ffffff', st2 = dark ? '#2b2c2e' : '#d6d5d0';
  if (labels) { const names = ['Anger', 'Marktstraße', 'Löberstraße', 'Krämerbrücke', 'Futterstraße', 'Regierungsstraße', 'Lange Brücke']; let o = '';
    if (r() < .35) o = `<text x="${30 + r() * 120}" y="${40 + r() * 180}" font-family="Arial" font-size="12" font-weight="600" fill="${dark ? '#8d8f93' : '#6c6b66'}" stroke="${dark ? '#1b1c1e' : '#f1f0ec'}" stroke-width="3" paint-order="stroke">${names[Math.floor(r() * names.length)]}</text>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">${o}</svg>`; }
  let l = ''; for (let i = 0; i < 5; i++) { const v = r() < .5, p = 20 + r() * 216, w = r() < .3 ? 9 : 5; l += v ? `<line x1="${p}" y1="0" x2="${p + (r() - .5) * 60}" y2="256" stroke="${st}" stroke-width="${w}"/>` : `<line x1="0" y1="${p}" x2="256" y2="${p + (r() - .5) * 60}" stroke="${st}" stroke-width="${w}"/>`; }
  for (let i = 0; i < 6; i++) l += `<rect x="${r() * 230}" y="${r() * 230}" width="${10 + r() * 30}" height="${10 + r() * 24}" fill="${st2}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="${bg}"/>${l}</svg>`;
}

(async () => {
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-nav-ui-')), port = await free(), BASE = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { await fetch(BASE + '/api/account/ping'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  const reg = await (await fetch(BASE + '/api/account/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Nav Rider', email: 'navrider@example.org', password: 'secret-pw-1', password2: 'secret-pw-1' }) })).json();
  ok(!!reg.token, 'account');
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: false, serviceWorkers: 'block' });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(8000);
  const calls = []; let tileHits = 0; p.on('dialog', d => d.accept());
  await p.route(/server\.arcgisonline\.com/, r => { const m = r.request().url().match(/World_(Dark|Light)_Gray_(Base|Reference)\/MapServer\/tile\/(\d+)\/(\d+)\/(\d+)/);
    if (!m) return r.fulfill({ status: 404 }); tileHits++; r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'Access-Control-Allow-Origin': '*' }, body: tile(+m[3], +m[5], +m[4], m[2] === 'Reference', m[1] === 'Dark') }); });
  await p.route(/\/api\/nav\//, async r => { const u = new URL(r.request().url()), op = u.pathname.split('/').pop(), body = r.request().postDataJSON?.() || null; calls.push({ op, body, q: u.search });
    const j = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (op === 'search') return j({ places: PLACES });
    if (op === 'reverse') return j({ place: { name: 'Michaelisstraße 12', sub: '99084 Erfurt' } });
    if (op === 'match') return j({ man: MAN, len: 1700 });
    if (op === 'komoot') return /999/.test(body.url) ? r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'This tour is private. In Komoot set it to public or export it as GPX.' }) }) : j({ name: 'Gera loop', pts: PTS });
    if (op === 'route') { const w = body.wps; if (Math.abs(w[0][0] - C0[0]) < 1e-4 && Math.abs(w[0][1] - C0[1]) < 1e-4) return j({ route: ROUTE });
      // a reroute: from the position straight to the rejoin point
      return j({ route: { pts: [[...w[0], 200], [w[1][0], w[0][1], 200], [...w[1], 200]], man: [{ k: 'depart', quiet: true, lat: w[0][0], lon: w[0][1] }, { k: 'left', street: 'Kettenstraße', lat: w[1][0], lon: w[0][1] }, { k: 'arrive', lat: w[1][0], lon: w[1][1] }], len: 200, time: 40 } }); }
    r.fulfill({ status: 404, body: '{}' }); });
  await p.addInitScript(() => { window.__said = []; window.__buzz = [];
    window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    Object.defineProperty(window, 'speechSynthesis', { value: { speak: u => { if (u.text.trim()) window.__said.push(u.text); }, cancel() {}, getVoices: () => [] }, configurable: true });
    Object.defineProperty(navigator, 'vibrate', { value: x => { window.__buzz.push(x); return true; }, configurable: true }); });
  const shotDir = SHOTS && fs.mkdirSync(SHOTS, { recursive: true });
  const shot = async n => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
  const noSide = async tag => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.rpage')].every(x => x.scrollWidth <= x.clientWidth + 1)), `no sideways scroll: ${tag}`);
  const within = async (sel, tag) => ok(await p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.offsetParent).every(e => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; }), sel), `${tag} inside the screen`);

  // two routes already on the phone (a Komoot tour, a file) for the list
  await p.goto(BASE + '/handy.html');
  await p.evaluate(async ([tok, pts]) => { localStorage.setItem('rf_account', JSON.stringify({ name: 'Nav Rider', token: tok })); const { db } = await import('/js/db.js'); const { makeRoute } = await import('/js/navroute.js');
    const sh = (dx, dy) => pts.map((q, i) => [q[0] + dy + Math.sin(i / 9) * .002, q[1] + dx + Math.cos(i / 13) * .003, q[2] + i * .1]);
    const a = makeRoute('Saale-Radweg to Jena', sh(.01, .02).concat(sh(.03, .025)), { src: 'komoot' }), c = makeRoute('Thüringer Wald loop', sh(-.02, -.01).reverse(), { src: 'file' }); a.len = 48200; a.climb = 410; c.len = 86400; c.climb = 1240; a.offline = { ok: true, n: 900 };
    await db.kvSet('navRoutes', [a, c]); await db.kvDel('outdoorDraft'); const st = (await db.kvGet('settings')) || {}; st.outdoor = { ...(st.outdoor || {}), route: null }; await db.kvSet('settings', st); }, [reg.token, PTS]);
  await p.clock.install({ time: new Date('2026-12-20T10:00:00Z').getTime() });
  await p.goto(BASE + '/outdoor.html?demo&feed'); await p.clock.runFor(800); await p.waitForFunction(() => window.__rfFix);
  let t = new Date('2026-12-20T10:00:00Z').getTime();
  const fix = async (pt, sp = 7, ms = 1000) => { t += ms; await p.evaluate(([pt, t, sp]) => window.__rfFix({ timestamp: t, coords: { latitude: pt[0], longitude: pt[1], accuracy: 5, altitude: 200, speed: sp, heading: null } }), [pt, t, sp]); await p.clock.runFor(ms); };
  await fix(C0, 0);

  // 1 routes home
  await p.click('#oRoute'); await p.waitForSelector('.rhome .oroute'); await p.clock.runFor(300);
  ok(await p.locator('.rhome .rway').count() >= 3 && /Plan/.test(await p.textContent('#rPlan')), 'routes home: Plan, Komoot, File');
  ok(await p.locator('.rhome .oroute').count() === 2 && /Komoot/.test(await p.textContent('.rhome .oroute')), 'saved routes with source badge');
  ok(await p.locator('.owsend:not([hidden])').count() === 2, 'signed in: Send to watch per route');
  await shot('01_routes_home'); await noSide('routes home'); await within('.rhome .kx, .rhome .owsend', 'list buttons');

  // Komoot link: a private one says why, a public one lands in the list; it gets street maneuvers (match) and the offline map
  const tiles0 = tileHits; await p.click('#rKomoot'); await p.fill('#kUrl', 'https://www.komoot.com/tour/999?share_token=x'); await p.click('#kGo'); await p.waitForFunction(() => /private/.test(document.querySelector('#kMsg')?.textContent || ''));
  ok(true, 'private Komoot tour: ' + await p.textContent('#kMsg'));
  await p.fill('#kUrl', 'https://www.komoot.de/tour/123456?share_token=abc'); await p.click('#kGo'); await p.waitForFunction(() => !document.querySelector('#kUrl')); await p.clock.runFor(1500);
  ok(/Gera loop/.test(await p.textContent('.rhome .oroute')) && calls.some(c => c.op === 'komoot' && /123456/.test(c.body.url)), 'Komoot tour imported on top');
  for (let i = 0; i < 60; i++) { if (await p.evaluate(async () => { const { db } = await import('/js/db.js'); const r = (await db.kvGet('navRoutes'))[0]; return !!(r.man?.length && r.offline); })) break; await p.clock.runFor(250); await new Promise(r => setTimeout(r, 100)); }
  const kr = await p.evaluate(async () => { const { db } = await import('/js/db.js'); return (await db.kvGet('navRoutes'))[0]; });
  ok(kr.src === 'komoot' && kr.man?.length >= 3 && kr.manSrc === 'street' && calls.some(c => c.op === 'match'), 'street maneuvers from the server (map matching): ' + kr.man?.map(m => m.k).join(','));
  ok(kr.offline?.ok && tileHits - tiles0 >= 20 && tileHits - tiles0 <= 1500, `offline map along the route loaded: ${tileHits - tiles0} tiles ${JSON.stringify(kr.offline)}`);
  ok(await p.evaluate(async () => (await (await caches.open('rf-navtiles-1')).keys()).length) >= 20, 'tiles in the offline cache');
  await p.click('.rhome .oroute [data-del]').catch(() => {}); // confirm() answered below
  for (let i = 0; i < 30 && await p.locator('.rhome .oroute').count() !== 2; i++) await new Promise(r => setTimeout(r, 100)); // saved first, then drawn
  ok(await p.locator('.rhome .oroute').count() === 2, 'deleted again');

  // 2 planner empty
  await p.click('#rPlan'); await p.waitForSelector('.rplan #plF input'); await p.clock.runFor(400);
  ok((await p.inputValue('.rplan input[data-i="0"]')) === 'My position', 'start = my position');
  ok(await p.isDisabled('#plGo') && await p.isDisabled('#plSave'), 'Save / Start wait for a route');
  await shot('02_planner_empty'); await noSide('planner empty');
  await p.setViewportSize({ width: 360, height: 740 }); await p.clock.runFor(200); await noSide('planner at 360 px'); await within('.plround, .plbtns button, #plGo', 'planner buttons at 360 px'); await p.setViewportSize({ width: 390, height: 844 }); await p.clock.runFor(200);

  // 3 search suggestions
  await p.click('.rplan input[data-i="1"]'); await p.keyboard.type('Weimar'); await p.clock.runFor(450); await p.waitForSelector('#plSug [data-s]');
  const sq = calls.find(c => c.op === 'search'); ok(sq && /q=Weimar/.test(sq.q) && /lat=50\.97/.test(sq.q), 'search goes to our server with the position: ' + sq?.q);
  ok(await p.locator('#plSug [data-s]').count() === 3, 'three suggestions'); ok(calls.filter(c => c.op === 'search').length === 1, 'typed fast: one search (debounced)');
  await shot('03_planner_search'); await noSide('planner search');

  // 4 route calculated
  await p.click('#plSug [data-s="0"]'); await p.clock.runFor(300); await p.waitForFunction(() => !document.querySelector('#plGo').disabled);
  const rq = calls.filter(c => c.op === 'route').at(-1); ok(rq && rq.body.wps.length === 2 && rq.body.profile, 'route asked: ' + JSON.stringify(rq?.body).slice(0, 120));
  ok((await p.inputValue('.rplan input[data-i="1"]')) === 'Weimar Hauptbahnhof', 'destination named');
  ok(await p.evaluate(() => document.activeElement?.tagName !== 'INPUT'), 'no field focused after the choice (iOS)');
  const stats = await p.textContent('#plStats'); ok(/1\.7\s*km/.test(stats) && /Climb/.test(stats) && /Time/.test(stats), 'distance, climb, time: ' + stats.replace(/\s+/g, ' '));
  ok(await p.locator('#plProfile svg path').count() === 2, 'elevation profile');
  ok(await p.locator('.rplan path[stroke="#ff5a1f"]').count() === 1, 'route drawn in orange');
  await p.click('#plProf [data-p="gravel"]'); await p.clock.runFor(100); ok(calls.filter(c => c.op === 'route').at(-1).body.profile === 'gravel', 'profile Gravel asks again');
  await p.click('#plProf [data-p="road"]'); await p.clock.runFor(300);
  await shot('04_planner_route'); await noSide('planner route');
  // a via point by tapping the map, then undo
  const nR = calls.filter(c => c.op === 'route').length; const mb = await p.locator('#plMap').boundingBox(); await p.mouse.click(mb.x + mb.width * .3, mb.y + mb.height * .45); await p.clock.runFor(300);
  ok(await p.locator('.rplan input[data-i="2"]').count() === 1 && calls.filter(c => c.op === 'route').at(-1).body.wps.length === 3, 'a tap on the map adds a via point');
  await p.click('#plUndo'); await p.clock.runFor(300); ok(await p.locator('.rplan input[data-i="2"]').count() === 0, 'undo takes it away again');
  ok(calls.filter(c => c.op === 'route').length > nR, 'every change asks again');

  // 5 save -> list -> preview
  await p.click('#plSave'); for (let i = 0; i < 30 && await p.locator('.rhome .oroute').count() !== 3; i++) await new Promise(r => setTimeout(r, 100)); await p.clock.runFor(300);
  ok(await p.locator('.rhome .oroute').count() === 3 && /Planned/.test(await p.textContent('.rhome .oroute')), 'saved as Planned on top of the list');
  ok(/My position → Weimar Hauptbahnhof/.test(await p.textContent('.rhome .oroute b')), 'named start → destination');
  await p.click('.rhome .oroute .oinfo b'); await p.waitForSelector('.rprev #pvGo'); await p.clock.runFor(400);
  const pv = await p.textContent('.rprev'); ok(/1\.7/.test(pv) && /Turns/.test(pv) && /Street turns/.test(pv) && /Planned/.test(pv), 'preview: numbers, street turns, source');
  await shot('05_route_preview'); await noSide('preview');
  await p.click('#pvEdit'); await p.waitForSelector('.rplan input[data-i="1"]'); await p.clock.runFor(300);
  ok((await p.inputValue('.rplan input[data-i="1"]')) === 'Weimar Hauptbahnhof' && !(await p.isDisabled('#plGo')), 'Edit: the planner opens with the planned points and the route');
  await p.click('#plBack'); await p.clock.runFor(200); await p.click('.rhome .oroute .oinfo b'); await p.waitForSelector('.rprev #pvGo'); await p.clock.runFor(300);

  // navigate
  await p.click('#pvGo'); await p.waitForSelector('#oStart'); await p.clock.runFor(300);
  ok(!(await p.isVisible('.rpage')), 'Navigate: back on the ride screen');
  ok(await p.isVisible('#oNavB') && /1\.7\s*km left/.test(await p.textContent('#oNavB')), 'strip before the start: ' + (await p.textContent('#oNavB')).replace(/\s+/g, ' '));
  t = await p.evaluate(() => Date.now()); await p.click('#oStart'); await p.clock.runFor(300);
  for (let m = 0; m <= 280; m += 10) await fix(at(m), 8.3, 1000 * 10 / 8.3 | 0);
  let ban = await p.textContent('#oNav'); ok(/Augustinerstraße/.test(ban) && /3[0-2]0\s*m/.test(ban), 'banner: right onto Augustinerstraße in ~300 m: ' + ban.replace(/\s+/g, ' ').trim());
  ok(await p.locator('#oNav .nicw svg').count() === 1, 'arrow icon drawn');
  ok(await p.locator('#oMap path.rt-ahead').count() === 1 && await p.locator('#oMap path.rt-dim').count() === 1, 'route ahead + ridden part on the map');
  for (let m = 290; m <= 340; m += 10) await fix(at(m), 8.3, 1200);
  ok(await p.evaluate(() => window.__said.includes('In 300 metres turn right onto Augustinerstraße')), 'voice at ~300 m: ' + await p.evaluate(() => window.__said.join(' | ')));
  ban = await p.textContent('#oNav'); await shot('06_nav_turn'); await noSide('navigating'); await within('#oNav .nmute, #oNav .nicw', 'banner parts');
  ok(/then/i.test(ban) && /Johannesstraße/.test(ban), 'then-hint: left onto Johannesstraße 100 m after: ' + ban.replace(/\s+/g, ' ').trim());
  const rot = await p.evaluate(() => document.querySelector('#oMapBox').dataset.rot); ok(rot === '90', 'heading-up: the map turned so east is up (rot ' + rot + ')');
  for (let m = 350; m <= 560; m += 10) await fix(at(m), 8.3, 1200);
  ok(await p.evaluate(() => window.__said.includes('Turn right, then turn left')), 'near: "Turn right, then turn left"');
  ok((await p.evaluate(() => window.__buzz.length)) >= 2, 'vibration with the announcements');
  // through the two turns towards the roundabout
  for (let m = 570; m <= 1040; m += 10) await fix(at(m), 8.3, 1200);
  ban = await p.textContent('#oNav'); ok(/Juri-Gagarin-Ring/.test(ban) && /2/.test(await p.textContent('#oNav .nicw')), 'roundabout, 2nd exit: ' + ban.replace(/\s+/g, ' ').trim());
  await shot('07_nav_roundabout');
  // mute / unmute
  await p.click('#oMute'); ok(await p.getAttribute('#oMute', 'aria-pressed') === 'true', 'muted'); await p.click('#oMute'); ok(await p.getAttribute('#oMute', 'aria-pressed') === 'false', 'voice back on');
  // north up toggle
  await p.click('#oNorth'); await p.clock.runFor(100); await fix(at(1050), 8.3, 1200); ok(await p.evaluate(() => document.querySelector('#oMapBox').dataset.rot) === '0', 'north-up'); await p.click('#oNorth'); await fix(at(1060), 8.3, 1200);
  // pan: stops following, recenter comes
  const box = await p.locator('#oMapBox').boundingBox(); await p.mouse.move(box.x + 100, box.y + 100); await p.mouse.down(); await p.mouse.move(box.x + 160, box.y + 140, { steps: 4 }); await p.mouse.up(); await p.clock.runFor(100);
  ok(await p.isVisible('#oFollow'), 'after panning: recenter button'); await p.click('#oFollow'); ok(!(await p.isVisible('#oFollow')), 'recentred');

  // 8 off route: 120 m south of the road for 25 s
  const off = (q, d = 120) => [q[0] - d * kLat, q[1]]; let said0 = await p.evaluate(() => window.__said.length);
  for (let i = 0; i < 13; i++) await fix(off(at(1070 + i * 2), Math.min(120, 15 * (i + 1))), 4, 1000);
  ban = await p.textContent('#oNav'); ok(await p.isVisible('#oNav.off') && /Off route · \d+ m/.test(ban), 'off route banner: ' + ban.replace(/\s+/g, ' ').trim());
  ok(await p.isVisible('#oReroute'), 'Reroute offered (online, signed in)'); ok(await p.evaluate(n => window.__said.slice(n).includes('You have left the route'), said0), 'voice: You have left the route');
  ok(await p.evaluate(() => document.querySelector('#oPause').getBoundingClientRect().bottom <= innerHeight + 1), 'off route: the recorder buttons stay on screen'); await shot('08_off_route'); await noSide('off route'); await within('#oReroute, #oMute', 'off route buttons');
  for (let i = 13; i < 30; i++) await fix(off(at(1070 + i * 2)), 3, 1000);
  await p.clock.runFor(500);
  const rr = calls.filter(c => c.op === 'route').at(-1); ok(rr && Math.abs(rr.body.wps[0][0] - off(at(1110))[0]) < 6e-4 && rr.body.wps[0][1] > at(1080)[1], 'after 20 s off route: rerouted automatically from the position');
  ok(rr && rr.body.wps[1][1] > at(1070)[1], 'the way back joins the route AHEAD');
  ban = await p.textContent('#oNav'); ok(!(await p.isVisible('#oNav.off')) || /Kettenstraße/.test(ban), 'banner follows the way back: ' + ban.replace(/\s+/g, ' ').trim());
  // ride the detour back and on to the end
  const det = rr.body.wps; await fix([det[1][0], det[0][1]], 6); await fix([det[1][0] + 0.00001, (det[0][1] + det[1][1]) / 2], 6);
  let m = Math.round((det[1][1] - C0[1]) / kLon / 10) * 10; // back on the road east of the rejoin longitude
  m = Math.max(1100, Math.min(1300, 1300 - (det[1][1] < at(1300)[1] ? Math.round((at(1300)[1] - det[1][1]) / kLon) : 0)));
  for (; m <= 1680; m += 10) await fix(at(m), 8, 1250);
  for (let i = 0; i < 3; i++) await fix(at(1700), 4);
  ban = await p.textContent('#oNav'); ok(await p.isVisible('#oNav.done') && /arrived/i.test(ban), 'arrived: ' + ban.replace(/\s+/g, ' ').trim());
  ok(await p.evaluate(() => window.__said.includes('You have arrived')), 'voice: You have arrived');
  await shot('09_arrived');
  ok(await p.isVisible('#oPause'), 'the recording goes on (unchanged recorder)');
  // 360 x 740: the same screen fits
  await p.setViewportSize({ width: 360, height: 740 }); await p.clock.runFor(300); await noSide('arrived at 360 px'); ok(await p.evaluate(() => document.querySelector('#oPause').getBoundingClientRect().bottom <= innerHeight + 1), '360 x 740: the recorder buttons stay on screen'); await shot('10_arrived_360'); await within('#oNav .nmute', 'banner at 360 px');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  // the light theme: the same approach to the first turn
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(async () => { const { db } = await import('/js/db.js'); const st = (await db.kvGet('settings')) || {}; st.theme = 'light'; await db.kvSet('settings', st); await db.kvDel('outdoorDraft'); });
  await p.goto(BASE + '/outdoor.html?demo&feed'); await p.clock.runFor(800); if (await p.isVisible('#rDrop')) await p.click('#rDrop');
  t = await p.evaluate(() => Date.now()); await fix(C0, 0); await p.click('#oStart'); await p.clock.runFor(300);
  for (let m = 0; m <= 350; m += 10) await fix(at(m), 8.3, 1200);
  ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'light' && /Augustinerstraße/.test(await p.textContent('#oNav')), 'light theme: banner the same');
  await shot('06b_nav_turn_light');
  console.log('said:', await p.evaluate(() => window.__said.join(' | ')));
  await b.close(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true });
  console.log(fails ? `\n${fails} FAILED` : '\nall OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
