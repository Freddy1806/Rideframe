// Sleep from the phone (8.12.) on the Body page and the Today hero, in a phone-size browser, served by Playwright route fulfilment
// (the repo's files from disk, the account API answered here: no server, no real account, no real health data):
//   1. a browser, account with 14 nights of phone sleep: Body tile "Sleep 7:32 h" with deep / REM and its line, Today chip "7:32"
//   2. a browser, no sleep: Body "Sleep: open the RIDEFRAME app", Today chip "connect" opens the same line
//   3. the iPhone app (a fake window.Capacitor with the Health plugin returning iOS-shaped stage samples), not connected:
//      "Connect Apple Health" on Body; tapping it asks, reads, posts the nights (checked against the server's validateNight), redraws
//   4. the Android app, connected, Health Connect without sleep for 14 days: the Garmin Connect path on Body, dismissible
// Usage: NODE_PATH=$(npm root -g) node tools/sleep-ui.cjs [shotsDir]
process.env.TZ = 'Europe/Berlin';
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..'), OUT = process.argv[2] || ''; if (OUT) fs.mkdirSync(OUT, { recursive: true });
const BASE = 'https://rf.test';
let fails = 0; const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const pad = n => String(n).padStart(2, '0'), dk = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const NOW = Date.now(), DAY = 864e5, TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

/** 14 days of watch values (no score) and, with sleep, 14 nights from the phone; the newest night ended today 06:52 */
function healthOf({ sleep, watch = true }) {
  const days = [];
  for (let i = 0; i < 14; i++) {
    const t = NOW - i * DAY, end = new Date(t).setHours(6, 52, 0, 0), sl = i ? 400 + ((i * 37) % 90) : 452, d = { day: dk(t), at: {} };
    if (watch) Object.assign(d, { first: end + 3600e3, last: end + 4 * 3600e3, bb: 55 + ((i * 13) % 35), rhr: 47 + (i % 4) });
    if (sleep) Object.assign(d, { sl, sld: i ? 60 + (i % 3) * 8 : 68, slr: i ? 90 + (i % 4) * 6 : 104, sll: i ? sl - 170 : 280, slw: 22, sls: Math.round((end - (sl + 22) * 60e3) / 1000), sle: Math.round(end / 1000), slsrc: 'apple' });
    if (Object.keys(d).length > 2) days.push(d);
  }
  const latest = {}; for (const r of days) for (const k of ['bb', 'rhr', 'sl', 'sld', 'slr', 'sll', 'slw', 'sls', 'sle', 'slsrc']) if (r[k] != null && !latest[k]) latest[k] = { v: r[k], day: r.day, t: r.last || NOW };
  return { days, latest, keys: {} };
}
/** iOS: one sample per stage interval (Health.swift), Garmin Connect as the source, the last n nights ending at 06:52 */
function iosSamples(n) {
  const out = [], seq = [['light', 80], ['deep', 55], ['light', 60], ['awake', 12], ['rem', 70], ['light', 85], ['deep', 20], ['rem', 50]];
  for (let i = 0; i < n; i++) { let t = new Date(NOW - i * DAY).setHours(6, 52, 0, 0) - seq.reduce((s, x) => s + x[1], 0) * 60e3;
    for (const [st, m] of seq) { const s = new Date(t).toISOString(), e = new Date(t + m * 60e3).toISOString(); t += m * 60e3;
      out.push({ dataType: 'sleep', value: m, unit: 'minute', startDate: s, endDate: e, sourceName: 'Connect', sourceId: 'com.garmin.connect.mobile', sleepState: st, stages: [{ startDate: s, endDate: e, stage: st, durationMinutes: m }], hasStageData: true }); } }
  return out;
}
const body = { list: Array.from({ length: 30 }, (_, i) => ({ id: 'm' + i, t: NOW - (29 - i) * DAY - 3 * 3600e3, kg: Math.round((76.4 - i * 0.04) * 10) / 10, src: 'scale', fatPct: 17.6 - i * 0.02 })), prefs: { follow: false, heightCm: 182 }, prompts: [] };

/** a page with the API answered here; native = null (browser) or { platform, samples, on } for the fake app shell */
async function open(b, { health, native = null }) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
  const posts = [], errs = []; let H = health;
  await ctx.route(BASE + '/**', async route => {
    const u = new URL(route.request().url()), p = decodeURIComponent(u.pathname), m = route.request().method(), json = (o, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (p === '/api/account/health' && m === 'POST') { const j = JSON.parse(route.request().postData()); posts.push(j); H = healthOf({ sleep: true }); return json({ ok: true, stored: j.nights.map(x => x.day) }); }
    if (p === '/api/account/health') return json(H);
    if (p === '/api/account/me') return json({ name: 'Sam Sleep', email: 'sam@example.org' });
    if (p === '/api/body') return json(body);
    if (p === '/api/account/plan') return json({ entries: [] });
    if (p === '/api/account/mcp') return json({ links: [] });
    if (p.startsWith('/api/live')) return json({ friends: [], invites: [], riders: [] });
    if (p.startsWith('/api/')) return json({});
    const f = path.join(ROOT, p === '/' ? 'index.html' : p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  await ctx.addInitScript(([native, st]) => {
    try { localStorage.setItem('rf_account', JSON.stringify({ name: 'Sam Sleep', token: 'tok-sam' })); if (st && !localStorage.getItem('rf-sleep')) localStorage.setItem('rf-sleep', JSON.stringify(st)); } catch {}
    if (!native) return;
    const stub = new Proxy({}, { get: () => async () => ({}) }); window.__asked = 0;
    const Health = { isAvailable: async () => ({ available: true, platform: native.platform }), requestAuthorization: async o => { window.__asked++; return { readAuthorized: o.read, readDenied: [] }; },
      checkAuthorization: async o => ({ readAuthorized: o.read, readDenied: [] }), readSamples: async o => { window.__read = o; return { samples: native.samples }; } };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => native.platform, isPluginAvailable: n => n === 'Health', registerPlugin: n => n === 'Health' ? Health : stub };
  }, [native, native?.st || null]);
  const P = await ctx.newPage(); P.on('pageerror', e => errs.push(e.message + ' @ ' + String(e.stack || '').split('\n')[1]));
  return { P, ctx, posts, errs };
}
const shot = async (P, nm, sel) => { if (!OUT) return; if (sel) await P.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {}); await P.screenshot({ path: path.join(OUT, nm + '.png') }); console.log('  shot ' + nm); };
const tileText = P => P.evaluate(() => [...document.querySelectorAll('.bcc')].filter(e => /^Sleep$/.test(e.querySelector('.label')?.textContent || '') || e.classList.contains('bweb')).map(e => [...e.children].map(k => k.textContent.trim()).filter(Boolean).join(' ')));
const chipText = P => P.evaluate(() => [...document.querySelectorAll('.tdchip')].filter(e => /^Sleep/.test(e.textContent)).map(e => e.textContent));
const noSideways = P => P.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

(async () => {
  const b = await chromium.launch(); let allErrs = [];
  try {
    // 1. browser, with sleep
    let s = await open(b, { health: healthOf({ sleep: true }) });
    await s.P.goto(BASE + '/body.html'); await s.P.waitForSelector('.bcomp', { timeout: 15000 }).catch(() => {}); await wait(600);
    let t = await tileText(s.P); ok(t.length === 1 && /^Sleep 7:32 h deep 1:08 · REM 1:44 today$/.test(t[0]), 'Body: last night 7:32 with deep / REM and its day: ' + t);
    ok(await s.P.locator('.bsleep svg path').count() === 1, 'Body: the sleep line'); ok(!(await s.P.content()).includes('No sleep source yet'), 'Body: the old line is gone'); ok(await noSideways(s.P), 'Body: no sideways scroll');
    await shot(s.P, 'body-sleep', '.bcomp');
    await s.P.goto(BASE + '/handy.html'); await s.P.waitForSelector('.tdhero:not(.tdload)', { timeout: 15000 }).catch(() => {}); await wait(500);
    let c = await chipText(s.P); ok(c.length === 1 && c[0] === 'Sleep7:32', 'Today: the Sleep chip shows 7:32: ' + c);
    ok(!/score/i.test(await s.P.locator('.tdhero').innerText()), 'Today: nothing calls the derived value a score'); ok(await noSideways(s.P), 'Today: no sideways scroll');
    await shot(s.P, 'today-sleep'); allErrs.push(...s.errs); await s.ctx.close();

    // 2. browser, no sleep
    s = await open(b, { health: healthOf({ sleep: false }) });
    await s.P.goto(BASE + '/body.html'); await s.P.waitForSelector('.bcomp', { timeout: 15000 }).catch(() => {}); await wait(600);
    t = await tileText(s.P); ok(t.length === 1 && t[0] === 'Sleep: open the RIDEFRAME app', 'Body in a browser: the one line: ' + t);
    await shot(s.P, 'body-nosleep-browser', '.bcomp');
    await s.P.goto(BASE + '/handy.html'); await s.P.waitForSelector('.tdhero:not(.tdload)', { timeout: 15000 }).catch(() => {}); await wait(500);
    c = await chipText(s.P); ok(c[0] === 'Sleepconnect', 'Today in a browser: "connect"');
    await s.P.click('#tdSleep'); ok(await s.P.locator('#tdSleepTxt').isVisible() && (await s.P.locator('#tdSleepTxt').innerText()) === 'Sleep: open the RIDEFRAME app.', 'Today in a browser: connect shows where sleep comes from');
    await shot(s.P, 'today-nosleep-browser'); allErrs.push(...s.errs); await s.ctx.close();

    // 3. the iPhone app, not connected: connect, read, post, redraw
    s = await open(b, { health: healthOf({ sleep: false }), native: { platform: 'ios', samples: iosSamples(30) } });
    await s.P.goto(BASE + '/body.html'); await s.P.waitForSelector('#bSleepGo', { timeout: 15000 }).catch(() => {}); await wait(400);
    ok((await tileText(s.P))[0] === 'Sleep Connect Apple Health', 'Body in the iPhone app: "Connect Apple Health"');
    ok(await s.P.evaluate(() => window.__asked) === 0 && !s.posts.length, 'nothing is asked or read before the tap');
    await shot(s.P, 'body-nosleep-app-ios', '.bcomp');
    await s.P.click('#bSleepGo'); await s.P.waitForFunction(() => [...document.querySelectorAll('.bcc .label')].some(l => l.textContent === 'Sleep' && /\d:\d\d/.test(l.parentElement.innerText)), null, { timeout: 8000 }).catch(() => {});
    ok(await s.P.evaluate(() => window.__asked) === 1, 'the tap asks once (requestAuthorization read: sleep)');
    const rd = await s.P.evaluate(() => window.__read); ok(rd && rd.dataType === 'sleep' && rd.limit === 5000 && Math.round((Date.parse(rd.endDate) - Date.parse(rd.startDate)) / DAYMS()) === 30, 'first sync reads 30 days: ' + JSON.stringify(rd));
    ok(s.posts.length === 1 && s.posts[0].src === 'apple', 'one upload, src apple');
    process.env.RIDEFRAME_DATA ||= require('node:os').tmpdir() + '/rf-sleep-ui-unused';
    const { validateNight } = await import('./health-api.mjs'), nights = s.posts[0]?.nights || [];
    ok(nights.length >= 28 && nights.length <= 31 && nights.every(n => !validateNight(n, 'apple').error), `${nights.length} nights, each one the server takes`);
    ok(nights.at(-1)?.day === dk(NOW) && nights.at(-1).sl === 420 && nights.at(-1).sld === 75 && nights.at(-1).slw === 12, 'the newest night: today, 7:00 asleep, 1:15 deep, 12 min awake: ' + JSON.stringify(nights.at(-1)));
    t = await tileText(s.P); ok(/^Sleep 7:32 h/.test(t[0] || ''), 'Body redraws with last night after the upload: ' + t);
    const st = await s.P.evaluate(() => JSON.parse(localStorage.getItem('rf-sleep'))); ok(st.on && st.done && st.last > 0 && st.empty === false, 'remembered: on, first sync done, last time');
    await s.P.goto(BASE + '/handy.html'); await s.P.waitForSelector('.tdhero:not(.tdload)', { timeout: 15000 }).catch(() => {}); await wait(800);
    ok(s.posts.length === 1, 'no second upload within 6 h (page show)'); c = await chipText(s.P); ok(c[0] === 'Sleep7:32', 'Today in the app: 7:32');
    await shot(s.P, 'today-sleep-app-ios'); allErrs.push(...s.errs); await s.ctx.close();

    // the iPhone app, not connected, Today: "connect" asks
    s = await open(b, { health: healthOf({ sleep: false }), native: { platform: 'ios', samples: iosSamples(30) } });
    await s.P.goto(BASE + '/handy.html'); await s.P.waitForSelector('.tdhero:not(.tdload)', { timeout: 15000 }).catch(() => {}); await wait(500);
    c = await chipText(s.P); ok(c[0] === 'Sleepconnect', 'Today in the app: "connect"'); await shot(s.P, 'today-nosleep-app-ios');
    await s.P.click('#tdSleep'); await s.P.waitForFunction(() => /Sleep\d:\d\d/.test(document.querySelector('.tdchips')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
    c = await chipText(s.P); ok(await s.P.evaluate(() => window.__asked) === 1 && c[0] === 'Sleep7:32', 'Today: connect asks, syncs, and the chip shows 7:32: ' + c);
    allErrs.push(...s.errs); await s.ctx.close();

    // 4. the Android app, connected, Health Connect without sleep
    s = await open(b, { health: healthOf({ sleep: false }), native: { platform: 'android', samples: [], st: { on: true, done: true, last: NOW - 7 * 3600e3 } } });
    await s.P.goto(BASE + '/body.html'); await s.P.waitForSelector('.bcomp', { timeout: 15000 }).catch(() => {}); await wait(1200);
    ok(s.posts.length === 0, 'nothing to upload'); t = await tileText(s.P);
    ok(t[0] === 'Sleep Garmin Connect > More > Settings > Connected Apps > Health Connect: turn on Sleep ×', 'Body on Android, connected, no sleep: the path: ' + t);
    await shot(s.P, 'body-nosleep-hint-android', '.bcomp');
    await s.P.click('#bSleepX'); t = await tileText(s.P); ok(!t.length, 'dismissed: gone');
    await s.P.reload(); await s.P.waitForSelector('.bcomp', { timeout: 15000 }).catch(() => {}); await wait(600); ok(!(await tileText(s.P)).length, 'and stays gone');
    allErrs.push(...s.errs); await s.ctx.close();
  } finally { await b.close(); }
  allErrs = [...new Set(allErrs)]; ok(!allErrs.length, 'no page errors' + (allErrs.length ? ': ' + allErrs.join(' | ') : ''));
  console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
function DAYMS() { return 864e5; }
