// Stages + e-bike end to end on the outdoor page at phone size (390 x 844), 23.12.: plan Bourg-d'Oisans -> Alpe d'Huez (a
// stop) -> Vaujany with the REAL Valhalla answers of tools/fixtures/nav/ behind the real server (a fake provider host, like
// tools/nav-test.mjs), see two stages and the profile's climb, save, the preview with its stages, the e-bike page (Cube
// Nuroad Hybrid: forecast per mode and Auto, range extender), Use, the preview's e-bike line, Send to watch, and what the
// watch then gets from GET /api/watch/profile (heights, stages, the e-bike plan).
// The map tiles are a grey stand-in (the sandbox reaches no tile host). Starts serve.mjs with a temp data folder.
// Usage: NODE_PATH=$(npm root -g) node tools/ebike-ui.cjs     SHOTS=<dir> saves the pictures
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const http = require('node:http'), net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', FX = path.join(__dirname, 'fixtures', 'nav');
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const BOURG = [45.0553, 6.0312], ALPE = [45.0921, 6.07], VAUJ = [45.2, 6.07];
const PLACES = { alpe: ['Alpe d\'Huez', 'Huez, Isère, France', ALPE], vauj: ['Vaujany', 'Isère, France', VAUJ] };
const photon = l => ({ type: 'FeatureCollection', features: l.map(([name, sub, p]) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p[1], p[0]] }, properties: { name, state: sub.split(',')[0], country: 'France', osm_value: 'village' } })) });
const tile = dark => `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="${dark ? '#1b1c1e' : '#e9e8e4'}"/><path d="M0 80L256 120M90 0L130 256" stroke="${dark ? '#34353a' : '#fff'}" stroke-width="5" fill="none"/></svg>`;

(async () => {
  const sent = [];
  const fake = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; const u = new URL(req.url, 'http://x');
    const j = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
    if (u.pathname === '/route') { const q = JSON.parse(b); sent.push(q); const stop = q.locations.slice(1, -1).some(l => l.type === 'break'); return j(fs.readFileSync(path.join(FX, q.locations.length > 2 || stop ? 'valhalla_stages.json' : 'valhalla_alpe.json'), 'utf8')); }
    if (u.pathname === '/api/') { const q = (u.searchParams.get('q') || '').toLowerCase(); return j(photon(q.startsWith('al') ? [PLACES.alpe] : q.startsWith('va') ? [PLACES.vauj] : [])); }
    if (u.pathname === '/reverse') return j(photon([['Le Bourg-d\'Oisans', 'Isère, France', BOURG]]));
    if (u.pathname === '/trace_route') return j(fs.readFileSync(path.join(FX, 'doc_valhalla_trace.json'), 'utf8'));
    res.writeHead(404); res.end('{}'); }).listen(0, '127.0.0.1'); await new Promise(r => fake.once('listening', r));
  const F = `http://127.0.0.1:${fake.address().port}`;
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-ebike-ui-')), port = await free(), BASE = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '', NAV_VALHALLA: F, NAV_PHOTON: F, NAV_KOMOOT: F }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { await fetch(BASE + '/api/account/ping'); break; } catch { await wait(100); } }
  const reg = await (await fetch(BASE + '/api/account/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'E Rider', email: 'erider@example.org', password: 'secret-pw-1', password2: 'secret-pw-1' }) })).json();
  ok(!!reg.token, 'account');
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block' });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(10000); p.on('dialog', d => d.accept());
  const kill = setTimeout(() => { console.log('FAIL timeout'); srv.kill(); process.exit(1); }, 150e3);
  await p.route(/server\.arcgisonline\.com/, r => r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'Access-Control-Allow-Origin': '*' }, body: tile(/Dark/.test(r.request().url())) }));
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const shot = async n => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
  const noSide = async tag => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.rpage')].every(x => x.scrollWidth <= x.clientWidth + 1)), `no sideways scroll: ${tag}`);
  const within = async (sel, tag) => ok(await p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.offsetParent).every(e => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && e.scrollWidth <= e.clientWidth + 1; }), sel), `${tag}: inside the screen, nothing cut`);

  await p.goto(BASE + '/handy.html');
  await p.evaluate(async tok => { localStorage.setItem('rf_account', JSON.stringify({ name: 'E Rider', token: tok })); localStorage.removeItem('rf_ebike'); const { db } = await import('/js/db.js');
    await db.kvSet('navRoutes', []); await db.kvDel('outdoorDraft'); const st = (await db.kvGet('settings')) || {}; st.riderKg = 80; st.ftp = 250; st.outdoor = { ...(st.outdoor || {}), route: null }; await db.kvSet('settings', st); }, reg.token);
  await p.goto(BASE + '/outdoor.html?demo&feed'); await wait(900);
  await p.evaluate(pt => window.__rfFix({ timestamp: Date.now(), coords: { latitude: pt[0], longitude: pt[1], accuracy: 5, altitude: 720, speed: 0, heading: null } }), BOURG); await wait(300);

  // 1 plan: destination Vaujany, then a stop at Alpe d'Huez through the + row
  await p.click('#oRoute'); await p.waitForSelector('#rPlan'); await p.click('#rPlan'); await p.waitForSelector('.rplan #plF input');
  await p.click('.rplan input[data-i="1"]'); await p.keyboard.type('Vaujany'); await p.waitForSelector('#plSug [data-s]'); await p.click('#plSug [data-s]');
  await p.waitForFunction(() => !document.querySelector('#plSave').disabled); await wait(300);
  ok(sent.length === 1 && sent[0].locations.map(l => l.type).join() === 'break,break', 'A -> B asks for one leg');
  ok(await p.locator('#plStages').isHidden(), 'one stage: no stage list');
  await wait(1100); await p.click('#plAdd'); await p.click('.rplan input[data-i="1"]'); await p.keyboard.type('Alpe'); await p.waitForSelector('#plSug [data-s]'); await p.click('#plSug [data-s]');
  await p.waitForFunction(() => document.querySelectorAll('#plStages .rstage').length === 2); await wait(400);
  ok(sent[sent.length - 1].locations.map(l => l.type).join() === 'break,break,break', 'a place chosen by name in between is a stop (break)');
  const rows = await p.locator('#plStages .rstage').allTextContents(); ok(/Alpe d'Huez/.test(rows[0]) && /13[.,][56] km/.test(rows[0]) && /1[.,]?11\d m/.test(rows[0]) && /Vaujany/.test(rows[1]), 'two stages with name, km and climb: ' + rows.join(' | '));
  const stats = (await p.textContent('#plStats')).replace(/\s+/g, ' '); ok(/48[.,]3\s*km/.test(stats) && /1[.,]?98\d\s*m/.test(stats), 'distance and the profile\'s climb: ' + stats);
  ok(await p.locator('#plProfile line.st').count() === 1, 'the profile marks the stage\'s end');
  ok(await p.locator('.pldot.st').count() === 1 && await p.getAttribute('.pldot.st', 'aria-pressed') === 'true', 'the stop\'s dot is a flag');
  await shot('01_planner_stages'); await noSide('planner with stages'); await within('#plStages .rstage b, #plStats b, #plSave, #plGo', 'planner');
  await wait(1100); await p.click('.pldot.st'); await p.waitForFunction(() => document.querySelector('#plStages').hidden && !document.querySelector('#plSave').disabled); ok(sent[sent.length - 1].locations.map(l => l.type).join() === 'break,through,break', 'a tap on the dot: a shaping point, one stage');
  await wait(1100); await p.click('.pldot.v'); await p.waitForFunction(() => document.querySelectorAll('#plStages .rstage').length === 2); ok(true, 'and a stop again (asked again from the server\'s cache or the service)');
  await p.click('#plSave'); await p.waitForSelector('.rhome .oroute');
  const saved = await p.evaluate(async () => { const { db } = await import('/js/db.js'); return (await db.kvGet('navRoutes'))[0]; });
  ok(saved.legs?.length === 2 && saved.legs[0].name === 'Alpe d\'Huez' && Math.abs(saved.legs[0].at - 13570) < 60 && saved.plan.wps[1].stop === true, 'saved with its stages: ' + JSON.stringify(saved.legs));
  ok(saved.prof?.d.length > 100 && saved.climb > 1975 && saved.climb < 2000 && saved.descent > 1250, `saved with its profile: ${saved.prof?.d.length} points, ${saved.climb} m up, ${saved.descent} m down`);
  ok(/1[.,]?98\d m/.test(await p.textContent('.rhome .oroute .rmeta')), 'the list shows the same climb');

  // 2 the preview: stages, the e-bike row
  await p.click('.rhome .oroute .oinfo b'); await p.waitForSelector('.rprev #pvEb'); await wait(400);
  ok(await p.locator('.rprev .rstage').count() === 2 && await p.locator('.rprev .rprof line.st').count() === 1, 'preview: two stages, the tick on the profile');
  ok((await p.textContent('#pvEb')).replace(/\s+/g, ' ').trim().startsWith('E-bike') && !(await p.textContent('#pvEbT')).trim(), 'preview: one E-bike row, empty while off');
  await shot('02_preview_stages'); await noSide('preview'); ok(await p.evaluate(() => [...document.querySelectorAll('.rprev .rstats > div')].every(t => { const m = t.querySelector('small') || t.querySelector('b'); return m.getBoundingClientRect().right <= t.getBoundingClientRect().right - 4; })), 'preview: every tile holds its number and unit'); await within('.rprev .rstage b, .rprev .rstats b, #pvEb', 'preview');

  // 3 the e-bike page
  await p.click('#pvEb'); await p.waitForSelector('.rebk .ebrow');
  ok(await p.inputValue('#ebBike') === 'cube-nuroad-hybrid-slt' && await p.inputValue('#ebWh') === '400' && await p.inputValue('#ebPw') === '150', 'the Cube Nuroad Hybrid: 400 Wh, your power 60 % of the FTP');
  const tab = async () => (await p.locator('.rebk .ebrow').allTextContents()).map(t => t.replace(/\s+/g, ' ').trim());
  let t = await tab(); ok(t.length === 5 && /^Auto\s*≈ \d+ %\s*5 % left/.test(t[0]) && /^Eco\s*60 %\s*\d+ % left/.test(t[1]) && /^Turbo\s*340 %\s*empty at km 3\d[.,]\d/.test(t[4]), 'forecast: ' + t.join(' | '));
  ok(await p.locator('.ebrow.best').count() === 1 && /Eco/.test(await p.textContent('.ebrow.best')), 'the strongest mode that lasts is marked: Eco');
  ok(await p.getAttribute('.ebrow.auto', 'aria-pressed') === 'true', 'Auto is the start mode');
  ok(!!(await p.getAttribute('.ebinfo', 'title')).match(/estimate/i), 'one info sign: an estimate');
  await shot('03_ebike_nuroad_two_stages'); await noSide('e-bike page'); await within('.rebk .ebrow span, .rebk .ebrow b, .rebk .ebf .ksearch, #ebUse', 'e-bike page');
  await p.check('#ebExt'); await wait(300); t = await tab(); ok(/650 Wh/.test(await p.textContent('.ebfc')) && /left/.test(t[4]) && await p.locator('.ebrow.best').count() === 1, 'with the range extender (650 Wh): ' + t.join(' | '));
  await shot('04_ebike_range_extender');
  await p.uncheck('#ebExt'); await wait(200); await p.fill('#ebPw', '110'); await wait(500); const t2 = await tab(); ok(t2[4] !== t[4] && /^Turbo/.test(t2[4]), 'your power changes the forecast: ' + t2[4]);
  await p.fill('#ebPw', '150'); await wait(500);
  await p.selectOption('#ebBike', 'custom'); await wait(300); ok(await p.locator('#ebSys').count() === 1 && await p.locator('#ebKind').count() === 1 && await p.locator('#ebExt').count() === 0, 'Other: motor and type to choose');
  await shot('05_ebike_other'); await noSide('e-bike page, other'); await p.selectOption('#ebBike', 'cube-nuroad-hybrid-slt'); await wait(300);
  await p.click('.ebrow[data-m="3"]'); ok(await p.getAttribute('.ebrow[data-m="3"]', 'aria-pressed') === 'true', 'a row chosen: the watch starts in Turbo');
  await p.click('#ebUse'); await p.waitForSelector('.rprev #pvEb.on'); await p.waitForFunction(() => /Turbo/.test(document.querySelector('#pvEbT')?.textContent || ''));
  ok(/^Turbo · empty at km 3\d[.,]\d$/.test((await p.textContent('#pvEbT')).trim()), 'preview says: ' + await p.textContent('#pvEbT'));
  await p.click('#pvEb'); await p.waitForSelector('.rebk #ebOff'); ok(await p.getAttribute('.ebrow[data-m="3"]', 'aria-pressed') === 'true', 'opened again: Turbo chosen, Remove e-bike offered');
  await p.click('.ebrow.auto'); await p.click('#ebUse'); await p.waitForFunction(() => /Auto/.test(document.querySelector('#pvEbT')?.textContent || ''));
  ok(/^Auto · arrives with 5 %$/.test((await p.textContent('#pvEbT')).trim()), 'preview says: ' + await p.textContent('#pvEbT'));
  await shot('06_preview_ebike_auto');
  ok(JSON.parse(await p.evaluate(() => localStorage.getItem('rf_ebike'))).id === 'cube-nuroad-hybrid-slt', 'the bike is kept on this phone');

  // 4 send to the watch; what the watch gets
  await p.click('#pvBack'); await p.waitForSelector('.rhome .owsend:not([hidden])'); await p.click('.rhome .owsend'); await p.waitForFunction(() => /On watch/.test(document.querySelector('.rhome .owsend')?.textContent || ''));
  const get = async u => (await fetch(BASE + u, { headers: { 'X-RF-Token': reg.token } })).json();
  const pd = saved.prof.d[saved.prof.d.length - 1], list = (await get('/api/watch/routes')).routes; ok(list.length === 1 && list[0].h === 1 && list[0].eb === 1 && list[0].climb === saved.climb && list[0].dist === pd, 'on the server: heights and e-bike, the same climb: ' + JSON.stringify(list[0]));
  let pr = await get('/api/watch/profile?id=' + saved.id); const d = [0]; pr.dd.forEach((x, i) => d.push(d[i] + x));
  ok(pr.dist === saved.prof.d[saved.prof.d.length - 1] && d[d.length - 1] === pr.dist && pr.st.length === 2 && pr.st[0] === saved.legs[0].at && Math.abs(pr.climb - saved.climb) <= 3, `the watch's profile: ${d.length} points, ${pr.climb} m, stages ${pr.st}`);
  ok(pr.eb && pr.eb.m === -1 && pr.eb.wh === 380 && pr.eb.md.length === 4 && pr.eb.nd.length === 4 && pr.eb.kg === 929 && pr.eb.pw === 150 && /Nuroad/.test(pr.eb.n), 'with the e-bike plan: ' + JSON.stringify({ ...pr.eb, nd: '…' }));
  // the e-bike removed: sent again without the plan
  await p.click('.rhome .oroute .oinfo b'); await p.waitForSelector('.rprev #pvEb.on'); await p.click('#pvEb'); await p.waitForSelector('#ebOff'); await p.click('#ebOff'); await p.waitForSelector('.rprev #pvEb:not(.on)'); await wait(500);
  pr = await get('/api/watch/profile?id=' + saved.id); ok(!pr.eb && (await get('/api/watch/routes')).routes[0].eb === undefined, 'e-bike removed: the watch\'s copy follows');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  clearTimeout(kill); await b.close(); srv.kill(); fake.close(); fs.rmSync(DATA, { recursive: true, force: true });
  console.log(fails ? `\n${fails} FAILED` : '\nall OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL', e); process.exit(1); });
