// End to end for the screen configurator on the phone (Settings → Devices, js/watchcfg.js, 1.12.2): the devices (watch, Edge), the
// activities, the screens as swipeable cards (tap a value, the layout chips, + / delete / move, the map screen), Options on their own
// row, swim, the trainer's pages, a workout with a custom exercise, the "more" sports, the Edge's own set; it saves by itself, survives a
// reload, keeps an offline edit and sends it the next time; the preview watch (watch.html) shows the result. SHOTS: the owner's pictures.
// 23.11.: the start page has "Watch · Screens & workouts" only signed in with a paired watch; Settings has its own WATCH section;
// signed out a line says what can be set up there after signing in. No sideways scroll at 320 / 390 px, no page errors. Starts its own serve.mjs on a free port with a temp data folder.
// Usage: NODE_PATH=$(npm root -g) node tools/watchcfg-ui.cjs [shotsDir]
const { chromium } = require('playwright');
const { spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const SHOTS = process.argv[2] || process.env.SHOTS || ''; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };

(async () => {
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-watchcfg-ui-')), port = await free(), BASE = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/api/account/ping'); break; } catch { await wait(100); } }
  const b = await chromium.launch();
  try {
    const api = (m, p, body, token) => fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(token ? { 'X-RF-Token': token } : {}) }, body: body && JSON.stringify(body) }).then(r => r.json());
    const { token, name } = await api('POST', '/api/account/register', { name: 'Watch Wanda', email: 'wanda@example.org', password: 'secret-pw-1', password2: 'secret-pw-1' });
    const phone = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const P = await phone.newPage(); const perr = []; P.on('pageerror', e => perr.push(e.message));
    await P.goto(BASE + '/handy.html');
    // signed out: no editor row, the pairing row asks to sign in
    await P.click('#hSet'); await P.waitForSelector('#wIn'); ok(!(await P.locator('#wcOpen').count()), 'signed out: no watch editor, the sign-in hint instead');
    await P.waitForSelector('#wcSignedOut'); ok(/After signing in.*watch screens \(data fields per sport\) and workouts/.test(await P.textContent('#wcSignedOut')) && await P.isVisible('#wcSignedOut'), 'signed out: one line says the watch screens and workouts are set up here after signing in');
    ok(await P.evaluate(() => { const h = document.querySelector('#tWatchSec'), w = document.querySelector('#tWatch'); return /^watch$/i.test(h?.textContent.trim()) && !!(h.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING); }), 'Settings: its own WATCH heading above the Garmin watch row');
    await P.click('#tOk'); ok(!(await P.locator('#hWcfg').count()), 'signed out: no watch card on the start page');
    await P.evaluate(async ([token, name]) => { localStorage.setItem('rf_account', JSON.stringify({ token, name }));
      const { db } = await import('/js/db.js'); await db.kvSet('kraftEx', [{ k: 'my_thai', n: 'Thai kick on the heavy bag', t: 'w', g: 'Eigene' }]); }, [token, name]);
    await P.reload(); await P.waitForSelector('#hSet');
    await P.waitForResponse(r => /\/api\/watch\/devices$/.test(r.url()), { timeout: 5000 }).catch(() => {}); await P.waitForTimeout(300);
    ok(!(await P.locator('#hWcfg').count()), 'signed in, no watch paired: the start page stays as it is (no watch card)');
    const state = () => P.textContent('#wcState');
    const open = async () => { await P.click('#hSet'); await P.waitForSelector('#wcOpen'); await P.click('#wcOpen'); await P.waitForFunction(() => /Saved|Defaults|Offline/.test(document.querySelector('#wcState')?.textContent || '')); };
    const saved = () => P.waitForFunction(() => /Saved ✓/.test(document.querySelector('#wcState')?.textContent || ''), null, { timeout: 8000 });
    const title = () => P.textContent('#wcTitle');
    const cards = () => P.$$eval('#wcCards canvas', l => l.map(c => c.dataset.fields));
    const curI = () => P.evaluate(() => [...document.querySelectorAll('.wcdots i')].findIndex(i => i.classList.contains('on')));
    const prev = async () => (await cards())[await curI()];
    const toCard = async i => { await P.evaluate(i => { const b = document.querySelector('#wcCards'), c = b.querySelector(`[data-card="${i}"]`); b.scrollLeft = c.offsetLeft - (b.clientWidth - c.offsetWidth) / 2; }, i); await P.waitForFunction(i => [...document.querySelectorAll('.wcdots i')].findIndex(x => x.classList.contains('on')) === i, i, { timeout: 3000 }); };
    const tap = async (fx, fy) => { const i = await curI(), cv = P.locator(`#wcCards canvas[data-i="${i}"]`), bb = await cv.boundingBox(); await P.mouse.click(bb.x + bb.width * fx, bb.y + bb.height * fy); await P.waitForSelector('#wcPick'); };
    const back = () => P.click('#wcBack');
    const sideways = async w => { await P.setViewportSize({ width: w, height: 800 }); await P.waitForTimeout(150); return P.evaluate(() => [document.documentElement.scrollWidth > innerWidth + 1, ...[...document.querySelectorAll('.psheetin')].map(e => e.scrollWidth > e.clientWidth + 1)].some(Boolean)); };
    const shot = async nm => { if (SHOTS) { await P.setViewportSize({ width: 390, height: 844 }); await P.waitForFunction(() => !/Saving/.test(document.querySelector('#wcState')?.textContent || ''), null, { timeout: 5000 }).catch(() => {}); await P.waitForTimeout(250); await P.screenshot({ path: `${SHOTS}/phone_${nm}.png` }); } };
    const noSide = async what => { for (const w of [320, 390]) ok(!(await sideways(w)), `${what}: no sideways scroll at ${w} px`); await P.setViewportSize({ width: 390, height: 844 }); };
    await open(); ok(/Defaults/.test(await state()), 'nothing stored yet: the defaults');
    // 1. the devices: the watch, the bike computer (soon)
    ok(await title() === 'Devices' && await P.locator('[data-dev]').count() === 2, 'Devices: two device cards');
    ok(/Watch · fenix 8/.test(await P.textContent('[data-dev="watch"]')) && /Bike computer · Edge/.test(await P.textContent('[data-dev="edge"]')) && /soon/.test(await P.textContent('[data-dev="edge"]')), 'the watch and the Edge (soon)');
    ok(await P.locator('#wcSheet .wchead h2').count() === 1 && !(await P.locator('#wcSheet .pfoot').count()), 'the title once, Back top left, no footer buttons'); await noSide('devices'); await shot('1_devices');
    // 2. the watch's activities
    await P.click('[data-dev="watch"]'); ok(await title() === 'Watch' && (await P.$$eval('[data-act]', l => l.map(e => e.dataset.act).join())) === 'trainer,ride,run,swim,kraft,other', 'the watch: Indoor trainer, Ride, Run, Swim, Strength, More sports');
    await noSide('activities'); await shot('2_activities');
    // 3. the ride's screens: six cards (the five pages and the map), the add card, the layout chips 1 to 6
    await P.click('[data-act="ride"]'); await P.waitForSelector('#wcCards canvas');
    ok(JSON.stringify(await cards()) === JSON.stringify(['time,power3s,speed,hr,dist', 'lapPower,hrBar,lapTime,cadence', 'grade,elev,climb,dist', 'clock,fuel,kcal,batt,pmBatt', 'lapNo,lapPower,lapTime,lapHrMax,lapHr', 'map']), 'ride: the six screens as cards (preview = the watch\'s drawing)');
    ok(await P.locator('#wcAdd').count() === 1 && (await P.$$eval('[data-lay]', l => l.map(e => e.textContent).join())) === '1,2,3,4,5,6', 'the + card, layouts 1 to 6');
    ok(await P.isVisible('[data-lay="5"].on'), 'screen 1 has 5 fields'); await noSide('screen editor'); await shot('3_ride_screen1');
    // a tap on 3 s power (the big row under the header line): the values, grouped; Speed is on the screen: swaps places
    await tap(.5, .4); ok(/Power 3s/.test(await P.textContent('#wcPick h2')), 'tap the big number: its values open');
    ok((await P.$$eval('#wcPick .wcgh', l => l.map(e => e.textContent).join())) === 'Power,Heart rate,Speed & distance,Time,Lap,Terrain,Body & other,Graphics', 'grouped: Power … Graphics'); await shot('4_values');
    await P.click('#wcPick [data-f="np"]'); ok(await prev() === 'time,np,speed,hr,dist', 'pick NP'); await tap(.5, .1); await P.click('#wcPick [data-f="speed"]'); ok(await prev() === 'speed,np,time,hr,dist', 'a value on the screen swaps places');
    // the layout chips: 6 (numbers only, two more values), back to 4 (the first four)
    await P.click('[data-lay="6"]'); ok((await prev()).split(',').length === 6 && (await prev()).startsWith('speed,np,time,hr,dist,'), '6 fields: one more value'); await shot('5_layout6');
    await tap(.3, .45); ok(!(await P.locator('#wcPick [data-f="hrBar"]').count()) && await P.locator('#wcPick [data-f="map"]').count() === 1, '6 fields: no graphic but the map screen offered'); await P.click('#wcPickX');
    await P.click('[data-lay="4"]'); ok(await prev() === 'speed,np,time,hr', 'layout 4: the first four stay');
    // a graphic on top of a round screen goes down one
    await tap(.5, .15); ok(!(await P.locator('#wcPick [data-f="elev"]').count()) && !(await P.locator('#wcPick [data-f="hrBar"]').count()), 'the top of a round screen: no graphic offered'); await P.click('#wcPickX');
    // the + card: a new screen, then deleted again; moving
    const n0 = (await cards()).length; await toCard(n0); ok(await P.isVisible('#wcAdd') && !(await P.locator('[data-lay]').count()), 'the last card is +'); await shot('6_add');
    await P.click('#wcAdd'); ok((await cards()).length === n0 + 1 && await curI() === n0, 'a new screen, shown'); ok((await prev()).split(',').length === 4, 'with four values');
    await P.click('#wcDel'); ok((await cards()).length === n0, 'deleted');
    await toCard(0); await P.click('[data-mv="1"]'); ok((await cards())[1] === 'speed,np,time,hr' && await curI() === 1, 'moved right');
    await P.click('[data-mv="-1"]'); ok((await cards())[0] === 'speed,np,time,hr', 'and back');
    // the map screen from the values
    await toCard(2); await tap(.5, .5); await P.click('#wcPick [data-f="map"]'); ok(await prev() === 'map' && await P.isVisible('[data-lay="1"].on'), 'Map: the whole screen');
    // Options: on a row of their own
    await P.click('#wcOpts'); ok(await title() === 'Options', 'Options'); await P.uncheck('[data-sw="autoPause"]'); await P.click('[data-up="drink"]');
    ok(/20 min/.test(await P.textContent('[data-o="drink"]')), 'drink reminder 15 -> 20 min'); await noSide('options'); await shot('7_options'); await back(); ok(await title() === 'Ride', 'Back: the screens again');
    await saved(); ok(true, 'saved by itself');
    let S = (await api('GET', '/api/watch/config', null, token)).config;
    ok(S.v === 2 && S.sports.ride.scr[0].f.join() === 'speed,np,time,hr' && S.sports.ride.scr[0].lay === 4 && S.sports.ride.scr[2].f.join() === 'map' && S.sports.ride.autoPause === false && S.sports.ride.drink === 20, 'the server has the screens and options');
    // run: screen 1 down to 3 fields
    await back(); await P.click('[data-act="run"]'); await P.click('[data-lay="3"]'); ok(await prev() === 'pace,dist,time', 'run: layout 3');
    // 4. swim
    await back(); await P.click('[data-act="swim"]'); ok((await cards())[0] === 'time,swDist,pace100,lengths', 'swim: lengths, distance, pace /100 m'); await P.click('#wcOpts'); await P.click('[data-pool="50"]'); await back(); await back();
    // 5. the trainer: Target first and fixed, the others delete and move
    await P.click('[data-act="trainer"]'); ok((await cards()).join() === 'target,wk,body,stats,dist', 'trainer: Target, Workout, Body, Stats, Distance');
    ok(await P.isDisabled('#wcDel'), 'Target cannot be deleted'); await toCard(4); await P.click('#wcDel'); await toCard(3); await P.click('#wcDel'); await toCard(2); await P.click('[data-mv="-1"]'); ok((await cards()).join() === 'target,body,wk', 'distance and stats deleted, body moved up');
    await saved(); ok(JSON.stringify((await api('GET', '/api/watch/config', null, token)).config.trainer) === '{"pages":["body","wk"],"v":2}', 'trainer: the server has the pages in order'); await noSide('trainer');
    await toCard(3); await P.click('#wcAdd'); await P.click('#wcPick [data-f="stats"]'); ok((await cards()).join() === 'target,body,wk,stats', '+ adds a removed one back'); await back();
    // 6. strength: a workout with a custom exercise
    await P.click('[data-act="kraft"]'); await P.click('#wcNewW'); await P.waitForSelector('#wcWork'); await P.fill('#wcWName', 'Push day heavy');
    await P.click('#wcAddEx'); await P.waitForSelector('#wcEx'); await P.fill('#wcQ', 'bench'); ok(await P.locator('#wcEx [data-ex]:visible').count() >= 2, 'search the exercises');
    await P.click('#wcEx [data-ex="bench"]'); await P.waitForSelector('#wcItem');
    await P.fill('#wcItem [data-n="sets"]', '4'); await P.fill('#wcItem [data-n="reps"]', '6'); await P.fill('#wcItem [data-n="kg"]', '82.5'); await P.selectOption('#wcItem [data-n="rest"]', '150'); await P.click('#wcItOk');
    await P.click('#wcAddEx'); ok(await P.locator('#wcEx [data-ex="my_thai"]').count() === 1, 'own exercises are in the list'); await P.click('#wcEx [data-ex="my_thai"]'); await P.click('#wcItOk');
    await P.click('#wcAddEx'); await P.click('#wcEx [data-ex="plank"]'); await P.click('#wcItOk'); await P.click('[data-up="2"]');
    const items = await P.$$eval('#wcWork .wcit b', l => l.map(e => e.textContent)); ok(items.join() === 'Bench press,Plank,Thai kick on the heavy bag', 'three exercises, plank moved up');
    ok(/4 × 6 reps · 82.5 kg · rest 2:30/.test(await P.textContent('#wcWork .wcit small')), 'sets, reps, kg and rest of the first one');
    for (const w of [320, 390]) ok(!(await sideways(w)), `workout editor: no sideways scroll at ${w} px`);
    await P.click('#wcWOk'); ok(/Push day heavy/.test(await P.textContent('#wcBody')), 'the workout is listed');
    await P.click('#wcNewW'); await P.waitForSelector('#wcWork'); ok((await P.locator('[data-w]').count()) === 2, 'a second workout'); // deleted again (after a confirm)
    P.once('dialog', d => d.accept()); await P.click('#wcWDel'); await P.waitForSelector('#wcWork', { state: 'detached' });
    ok((await P.locator('[data-w]').count()) === 1, 'a workout can be deleted'); await back();
    // 7. more sports: their screens (other) and the sports behind their row
    await P.click('[data-act="other"]'); ok((await cards())[0] === 'hr,time,clock,kcal', 'more sports: their screen'); await P.click('[data-lay="6"]'); ok((await prev()).split(',').length === 6, 'other sports: 6 fields too');
    await P.click('#wcSports'); await P.check('[data-sp="Basketball"]'); await P.uncheck('[data-sp="Walk"]'); ok(/4 of/.test(await P.textContent('.wccount')), 'the count follows'); await noSide('sports');
    await back(); await back(); await back();
    // 8. the Edge: the watch's ride screens laid out again until edited; then its own
    await P.click('[data-dev="edge"]'); ok((await P.$$eval('[data-act]', l => l.map(e => e.dataset.act).join())) === 'ride,other', 'the Edge: Ride, More sports');
    await P.click('[data-act="ride"]'); ok(await P.locator('#wcCards canvas.rect').count() >= 5 && (await cards())[0] === 'speed,np,time,hr', 'Edge: rectangular, the watch\'s screens');
    ok((await P.$$eval('[data-lay]', l => l.map(e => e.textContent).join())) === '1,2,3,4,5,6,7,8,9,10', 'Edge layouts 1 to 10');
    await P.click('[data-lay="8"]'); ok((await prev()).split(',').length === 8, 'an Edge screen with 8'); await noSide('Edge editor'); await shot('8_edge');
    await saved(); S = (await api('GET', '/api/watch/config', null, token)).config;
    ok(S.sports.ride.rect && S.sports.ride.rect[0].lay === 8 && S.sports.ride.scr[0].lay === 4, 'its own set now; the watch keeps its 4'); await back(); await back(); await back();
    // reload: everything comes back from the server
    await P.evaluate(async () => { const { db } = await import('/js/db.js'); await db.kvDel('watchCfg'); }); await P.reload(); await P.waitForSelector('#hSet'); await open();
    ok(/Saved ✓/.test(await state()), 'after a reload: loaded from the account');
    await P.click('[data-dev="watch"]'); await P.click('[data-act="run"]'); ok(await prev() === 'pace,dist,time', 'run screen 1 persisted'); await back();
    await P.click('[data-act="ride"]'); await P.click('#wcOpts'); ok(!(await P.isChecked('[data-sw="autoPause"]')), 'options persisted'); await back(); await back();
    await P.click('[data-act="kraft"]'); ok(/Push day heavy.*3 exercises · 10 sets/.test(await P.textContent('#wcBody')), 'workout persisted'); await back();
    await P.click('[data-act="other"]'); await P.click('#wcSports'); ok(await P.isChecked('[data-sp="Basketball"]') && !(await P.isChecked('[data-sp="Walk"]')), 'more sports persisted');
    S = await api('GET', '/api/watch/config', null, token); ok(S.config.workouts[0].items.map(i => i.ex).join() === 'bench,plank,my_thai' && S.config.workouts[0].items[0].kg === 82.5 && S.config.workouts[0].items[0].rest === 150, 'the server has the workout');
    // offline: the change stays on the phone and goes out the next time
    await P.route(/\/api\/watch\/config$/, r => r.request().method() === 'PUT' ? r.abort() : r.continue());
    await P.check('[data-sp="Golf"]'); await P.waitForFunction(() => /Offline/.test(document.querySelector('#wcState')?.textContent || '')); ok(true, 'offline: kept on this phone');
    while (await P.locator('#wcSheet').count()) await back(); await P.unroute(/\/api\/watch\/config$/); await P.reload(); await P.waitForSelector('#hSet'); await open(); await saved();
    ok((await api('GET', '/api/watch/config', null, token)).config.more.includes('Golf'), 'the offline change was sent on the next open');
    await back(); ok(!(await P.locator('#wcSheet').count()), 'Back on Devices closes');

    // the preview watch loads the account's setup (signed in on this browser, no watch paired)
    const W = await phone.newPage(); const werr = []; W.on('pageerror', e => werr.push(e.message));
    await W.setViewportSize({ width: 390, height: 844 }); await W.goto(BASE + '/watch.html'); await W.waitForFunction(() => window.__watch?.cfgFrom === 'account', null, { timeout: 8000 });
    const pg = await W.evaluate(async () => { const m = await import('/js/watchflow.js'), F = __watch.F; __watch.ev('start'); __watch.ev('start'); return { scr: F.scr, pages: m.recPages(F), w: m.workouts(F).map(w => w.n), more: F.cfg.more.map(x => x[1]) }; });
    ok(pg.scr === 'rec' && JSON.stringify(pg.pages) === JSON.stringify([['pace', 'dist', 'time'], ['lapPace', 'lapDist', 'avgPace', 'hrZone'], 'map']), 'preview: the run screens from the phone (3 fields, the map screen)');
    ok(pg.w[0] === 'Push day heavy' && pg.w.includes('One-arm pull-up') && pg.more.includes('Basketball') && pg.more.includes('Golf') && !pg.more.includes('Walk'), 'preview: the workout and the more sports from the phone');
    ok(/your account/.test(await W.textContent('#wCfg')), 'the panel says where the screens come from');
    ok(await W.evaluate(() => document.documentElement.scrollWidth) <= 390, 'watch.html: no sideways scroll at 390 px');
    // a paired watch: the start page has the card, it opens the same editor (23.11.)
    const { code } = await api('POST', '/api/watch/code', {}, token); ok((await api('POST', '/api/watch/pair', { code, label: 'fenix 8 Solar' })).token, 'a watch paired (API)');
    await P.setViewportSize({ width: 390, height: 844 }); await P.reload(); await P.waitForSelector('#hWcfg', { timeout: 6000 }).catch(() => {});
    ok(await P.isVisible('#hWcfg') && /Watch · Screens & workouts/.test(await P.textContent('#hWcfg')) && /fenix 8 Solar/.test(await P.textContent('#hWcfg')), 'paired: "Watch · Screens & workouts" card on the start page, with the watch name');
    ok(await P.evaluate(() => { const c = document.querySelector('#hWcfg'), m = document.querySelector('.hmodes'), w = document.querySelector('#ovGrid'); return !!(m.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) && w.contains(c); }), 'the card sits under Record, in the overview (the Watch card)');
    for (const w of [320, 390]) ok(!(await sideways(w)), `start page with the watch card: no sideways scroll at ${w} px`);
    if (SHOTS) { await P.setViewportSize({ width: 390, height: 844 }); await P.locator('#hWcfg').scrollIntoViewIfNeeded(); await P.screenshot({ path: `${SHOTS}/phone_home_watch_card.png` }); }
    await P.click('#hWcfg'); await P.waitForFunction(() => /Saved|Defaults|Offline/.test(document.querySelector('#wcState')?.textContent || ''));
    ok(await P.isVisible('#wcSheet') && await title() === 'Devices', 'the card opens the devices');
    await back(); ok(!(await P.locator('#wcSheet').count()), 'Back closes it, back on the start page');
    await P.route(/\/api\/watch\/devices$/, r => r.abort()); await P.reload(); await P.waitForSelector('#hSet'); await P.waitForTimeout(300);
    ok(await P.isVisible('#hWcfg'), 'after a reload, server not answering: the card is still there (kept on this phone)'); await P.unroute(/\/api\/watch\/devices$/);
    ok(!werr.length, 'no page errors on watch.html' + (werr.length ? ': ' + werr.join(' | ') : ''));
    ok(!perr.length, 'no page errors on the phone' + (perr.length ? ': ' + perr.join(' | ') : ''));
  } catch (e) { console.log('✗ ' + e.message); fails++; }
  await b.close(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true });
  console.log(fails ? `\n${fails} failed` : '\nWatch setup UI: all good'); process.exit(fails ? 1 : 0);
})();
