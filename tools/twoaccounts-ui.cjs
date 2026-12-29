// Two people, one browser (27.12.): what one account recorded never reaches or is shown to the other one. Real host, real sign-in dialog,
// on the phone page and the laptop; then the data of an older version, which has no owner yet.
// NODE_PATH=$(npm root -g) node tools/twoaccounts-ui.cjs
const { chromium } = require('playwright'), { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..'), PW = 'secret123';
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let bad = 0; const errs = [], ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${!c && x !== '' ? ' · ' + JSON.stringify(x) : ''}`); };
const eq = (n, a, b) => ok(n, JSON.stringify(a) === JSON.stringify(b), a);
(async () => {
  const PORT = await freePort(), BASE = `http://localhost:${PORT}`, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-2a-'));
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), UE_PORT: String(await freePort()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  const browser = await chromium.launch(), tok = {};
  const api = async (name, p, o = {}) => (await fetch(`${BASE}/api/account/${p}`, { ...o, headers: { 'Content-Type': 'application/json', 'X-RF-Token': tok[name] || '', 'X-Forwarded-For': '10.0.0.2' } })).json(); // an address of its own: five new accounts per address and hour
  const signUp = async name => { const j = await api('', 'register', { method: 'POST', body: JSON.stringify({ name, email: name.toLowerCase() + '@example.com', password: PW, password2: PW }) }); if (!j.token) throw new Error('register ' + name + ': ' + j.error); tok[name] = j.token; };
  /** what the host has of an account */
  const host = async name => { if (!tok[name] || (await api(name, 'me')).error) tok[name] = (await api('', 'login', { method: 'POST', body: JSON.stringify({ name, password: PW }) })).token;
    const me = await api(name, 'me'); return { rides: (await api(name, 'rides')).ids.sort(), kraft: (await api(name, 'kraft')).ids.sort(), ftp: me.settings?.ftp ?? null, kg: me.settings?.riderKg ?? null, earned: (await api(name, 'story')).wallet?.earned || 0 }; };
  const make = async o => { const c = await browser.newContext({ serviceWorkers: 'block', ...o }), p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => errs.push(e.message)); await c.addInitScript(() => { navigator.getGamepads = undefined; }); return p; };
  const load = async (p, page) => { await p.goto(`${BASE}/${page}`); await p.waitForLoadState('load'); await p.waitForTimeout(700); };
  /** what this browser shows whoever is signed in */
  const here = p => p.evaluate(async () => { const { db } = await import('/js/db.js'), S = await db.kvGet('settings') || {}, L = await (await import('/js/story.js')).loadLedger();
    const R = await db.all('rides'); return { rides: R.map(r => r.id).sort(), kraft: (await db.kvGet('kraft') || []).map(w => w.id).sort(), ftp: S.ftp ?? null, kg: S.riderKg ?? null, earned: L.wp.earned, own: R.some(r => 'own' in r) }; });
  const record = (p, id, num) => p.evaluate(async ([id, num]) => { const { db } = await import('/js/db.js'), a = await import('/js/account.js');
    const r = { id, routeId: 'demo', date: Date.now(), duration: 600, distance: 5000, gain: 10, avgPower: 150, samples: [[0, 0, 150, 30, 90, 120], [1, 8, 150, 30, 90, 120]] }, w = { id: 'k' + id, date: Date.now(), name: 'Push', duration: 600, ex: [{ k: 'x', n: 'X', t: 'w', sets: [{ kg: 50, reps: 5 }] }] };
    await db.put('rides', r); await a.pushRide(r); await db.kvSet('kraft', [w, ...(await db.kvGet('kraft') || [])]); await a.pushKraft(w); if (num) await a.saveNumbers(num); }, [id, num]);
  const PH = p => /handy\.html|profil\.html/.test(p.url()), dialog = async p => { if (!PH(p)) return p.click('#accPill'); if (await p.$('#hAcc')) return p.click('#hAcc'); if (!await p.$('#fAcc')) await p.goto(BASE + '/profil.html'); await p.waitForSelector('#fAcc'); await p.click('#fAcc'); }; // 29.12.: signed in, the account window hangs on the Profile
  const settled = async (p, on) => { await p.waitForFunction(on => !!localStorage.getItem('rf_account') === on && !document.querySelector('.modal'), on); await p.waitForLoadState('load'); await p.waitForTimeout(1200); };
  const signIn = async (p, name, neu) => { if (!await p.$('#aGo')) await dialog(p); await p.waitForSelector('#aGo'); if (neu) await p.click('#aSwitch'); await p.fill('#aName', name); if (neu) await p.fill('#aMailIn', name.toLowerCase() + '@example.com');
    await p.fill('#aPw', PW); if (neu) await p.fill('#aPw2', PW); const nav = p.waitForEvent('load'); await p.click('#aGo'); await nav; await settled(p, true); };
  const signOut = async p => { await dialog(p); const nav = p.waitForEvent('load'); await p.click('#aOut'); await nav; await p.waitForTimeout(1200); };
  /** the browser of an older version: everything under the plain keys, no owner */
  const old = async (p, name, ids, extra = {}) => { await p.goto(BASE + '/version.json'); await p.evaluate(async ([acc, ids, extra]) => {
    if (acc) localStorage.setItem('rf_account', JSON.stringify(acc)); if (extra.trace) localStorage.setItem('rf-watch-paired', JSON.stringify({ u: 'x', l: [] }));
    await new Promise((res, rej) => { const q = indexedDB.open('rideframe', 1); q.onerror = rej; q.onupgradeneeded = () => { const d = q.result; for (const s of ['routes', 'videos']) d.createObjectStore(s, { keyPath: 'id' }); d.createObjectStore('rides', { keyPath: 'id' }).createIndex('routeId', 'routeId'); d.createObjectStore('kv'); };
      q.onsuccess = () => { const d = q.result, t = d.transaction(['rides', 'kv'], 'readwrite'); for (const id of ids) t.objectStore('rides').put({ id, routeId: 'demo', date: Date.now(), duration: 600, distance: 5000, gain: 10, avgPower: 150, samples: [[0, 0, 150, 30, 90, 120]] });
        t.objectStore('kv').put(ids.map(id => ({ id: 'k' + id, date: Date.now(), name: 'Push', duration: 600, ex: [] })), 'kraft'); t.objectStore('kv').put({ ftp: 333, riderKg: 99, accountAsked: true, profileDone: true, numAt: { ftp: Date.now(), kg: Date.now() } }, 'settings'); t.objectStore('kv').put(Date.now(), 'settingsAt');
        t.oncomplete = () => { d.close(); res(); }; }; }); }, [name && { name, token: tok[name] }, ids, extra]); };
  const K = l => l.map(x => 'k' + x);
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/index.html`); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    { // the phone page, a browser nobody used yet
      const p = await make({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await load(p, 'handy.html');
      await record(p, 's0', { ftp: 211 }); await signIn(p, 'Anna', true);
      let h = await host('Anna'); eq('ridden signed out: the first account that signs in gets it, with the FTP', [h.rides, h.kraft, h.ftp], [['s0'], K(['s0']), 211]);
      await record(p, 'a1', { ftp: 300, riderKg: 91 }); await p.evaluate(async () => { const s = await import('/js/story.js'), L = await s.loadLedger(); L.wp.earned = 5000; await s.saveLedger(L); }); await p.waitForTimeout(500);
      await signOut(p); let v = await here(p); eq('signed out: nothing of Anna is shown', [v.rides, v.kraft, v.ftp, v.kg, v.earned], [[], [], null, null, 0]);
      await load(p, 'aktivitaeten.html'); ok('the activities are empty', !(await p.$('[data-act]'))); await load(p, 'handy.html');
      await record(p, 'u1'); await signIn(p, 'Bert', true);
      h = await host('Bert'); eq('Bert\'s account: only the ride made signed out', [h.rides, h.kraft], [['u1'], K(['u1'])]); ok('no FTP, weight or points of Anna in it', h.ftp !== 300 && h.kg !== 91 && h.earned < 1000, h);
      v = await here(p); eq('Bert sees only that', [v.rides, v.kraft, v.own], [['u1'], K(['u1']), false]); ok('… and not Anna\'s numbers', v.ftp !== 300 && v.kg !== 91 && v.earned < 1000, v);
      await record(p, 'b1', { ftp: 180, riderKg: 70 }); await load(p, 'aktivitaeten.html'); eq('two activities on the page', await p.$$eval('[data-act]', l => l.length), 4); await load(p, 'handy.html');
      await signOut(p); await signIn(p, 'Anna'); v = await here(p); eq('Anna again: everything is there', [v.rides, v.kraft, v.ftp, v.kg], [['a1', 's0'], K(['a1', 's0']), 300, 91]); ok('… the points too', v.earned >= 5000, v.earned);
      h = await host('Anna'); eq('her account has nothing of Bert', [h.rides, h.kraft, h.ftp, h.kg], [['a1', 's0'], K(['a1', 's0']), 300, 91]);
      h = await host('Bert'); eq('his account is as it was', [h.rides, h.ftp, h.kg], [['b1', 'u1'], 180, 70]);
      // a second tab still open as Anna while Bert signs in
      const q = await p.context().newPage(); await load(q, 'handy.html'); await signOut(p); await signIn(p, 'Bert'); await q.waitForTimeout(800); eq('the other tab follows', (await here(q)).rides, ['b1', 'u1']);
      // the sign-in runs out: the rides stay Bert's
      await p.evaluate(() => fetch('/api/account/logout', { method: 'POST', headers: { 'X-RF-Token': JSON.parse(localStorage.rf_account).token } })); await load(p, 'handy.html'); await load(p, 'handy.html'); eq('sign-in run out: signed out, nothing shown', (await here(p)).rides, []);
      await signIn(p, 'Anna'); h = await host('Anna'); eq('… and nothing goes to the next one', h.rides, ['a1', 's0']); await p.context().close();
    }
    { // the laptop
      const p = await make({ viewport: { width: 1280, height: 800 } }); await load(p, 'index.html?noprofile'); await signIn(p, 'Carl', true); await p.evaluate(async () => { const { state, saveSettings } = await import('/js/app.js'); state.settings.ftp = 320; state.settings.riderKg = 95; state.settings.theme = 'light'; await saveSettings(); }); await record(p, 'c1'); await signOut(p);
      let h = await host('Carl'); eq('laptop: the last change was sent before signing out', [h.ftp, h.kg], [320, 95]);
      const S = () => p.evaluate(async () => { const { state } = await import('/js/app.js'); return [state.settings.ftp, state.settings.riderKg, state.rides.map(r => r.id)]; }); eq('laptop signed out: the start values, no rides', await S(), [250, 75, []]);
      await signIn(p, 'Dora', true); await p.waitForTimeout(1800); h = await host('Dora'); ok('laptop: Dora starts with nothing of Carl', !h.rides.length && !h.kraft.length && h.ftp !== 320 && h.kg !== 95, h);
      await signOut(p); await signIn(p, 'Carl'); eq('laptop: Carl again', await S(), [320, 95, ['c1']]); await p.context().close();
    }
    const P = { viewport: { width: 390, height: 844 } };
    { // an older version's data, Emil signed in at the first start; l2 never reached the host
      await signUp('Emil'); await signUp('Fred'); await signUp('Gina'); const p = await make(P); await old(p, 'Emil', ['l1', 'l2']); await load(p, 'handy.html'); eq('old data: Emil still sees it', (await here(p)).rides, ['l1', 'l2']);
      await signOut(p); eq('old data, signed out: not shown', (await here(p)).rides, []); await signIn(p, 'Fred'); let h = await host('Fred'); ok('old data: nothing for Fred', !h.rides.length && !h.kraft.length && h.ftp !== 333, h); const v = await here(p); ok('… and not shown', !v.rides.length && !v.kraft.length && v.ftp !== 333, v);
      await signOut(p); await signIn(p, 'Emil'); h = await host('Emil'); eq('old data: Emil\'s account gets it', [h.rides, h.kraft, h.ftp], [['l1', 'l2'], K(['l1', 'l2']), 333]); await p.context().close();
    }
    { // signed out at the first start, somebody was signed in before
      await host('Fred'); await api('Fred', 'rides/m1', { method: 'PUT', body: JSON.stringify({ id: 'm1', routeId: 'demo', date: Date.now(), duration: 600, distance: 5000, gain: 10, avgPower: 150, samples: [[0, 0, 150, 30, 90, 120]] }) });
      const p = await make(P); await old(p, null, ['l1', 'm1'], { trace: true }); await load(p, 'handy.html'); eq('unknown owner: shown signed out', (await here(p)).rides, ['l1', 'm1']); await record(p, 'm3');
      await signIn(p, 'Fred'); const h = await host('Fred'), v = await here(p); eq('unknown owner: what no other account has is Fred\'s now, the one Emil has is not', [h.rides, v.rides, h.kraft, v.kraft], [['m1', 'm3'], ['m1', 'm3'], K(['m1', 'm3']), K(['m1', 'm3'])]); ok('… nor the numbers', h.ftp !== 333, h.ftp);
      await signOut(p); eq('… and signed out nothing of it is shown any more', (await here(p)).rides, []); await p.context().close();
    }
    { // the owner's case: Emil's data was copied into Hugo's account, the copies were removed there by hand; the browser is still signed in as Hugo
      await signUp('Hugo'); const id = JSON.parse(fs.readFileSync(path.join(DATA, 'accounts.json'))).users.hugo.id, dir = k => path.join(DATA, 'users', id, k);
      const put = (n, k, i) => api(n, `${k}/${i}`, { method: 'PUT', body: JSON.stringify({ id: i, date: Date.now(), routeId: 'demo', duration: 60, distance: 10, samples: [], ex: [] }) }); await host('Emil');
      eq('host: a ride and a session another account has are refused', [(await put('Hugo', 'rides', 'l1')).code, (await put('Hugo', 'kraft', 'kl1')).code], ['foreign', 'foreign']); eq('… their owner can still change them, new ones go through', [(await put('Emil', 'rides', 'l1')).ok, (await put('Hugo', 'rides', 'h1')).ok], [true, true]);
      const p = await make(P); await old(p, 'Hugo', ['l1', 'l2', 'h1', 'h2']); fs.mkdirSync(dir('kraft'), { recursive: true });
      for (const i of ['l1', 'l2']) { fs.writeFileSync(path.join(dir('rides'), i + '.json'), JSON.stringify({ id: i, date: 1 })); fs.writeFileSync(path.join(dir('kraft'), 'k' + i + '.json'), JSON.stringify({ id: 'k' + i, date: 1 })); }
      eq('host: a copy from before stays writable', (await put('Hugo', 'rides', 'l2')).ok, true); for (const i of ['l1', 'l2']) { fs.unlinkSync(path.join(dir('rides'), i + '.json')); fs.unlinkSync(path.join(dir('kraft'), 'k' + i + '.json')); }
      await load(p, 'index.html?noprofile'); await p.waitForTimeout(1500); let h = await host('Hugo'), v = await here(p); eq('cleaned up by hand: nothing of Emil goes back to Hugo, his own stays', [h.rides, h.kraft], [['h1', 'h2'], K(['h1', 'h2'])]); eq('… and Hugo does not see it', [v.rides, v.kraft], [['h1', 'h2'], K(['h1', 'h2'])]);
      await signOut(p); await signIn(p, 'Emil'); v = await here(p); h = await host('Emil'); eq('Emil on that browser: all there', [v.rides, v.kraft, h.rides], [['l1', 'l2'], K(['l1', 'l2']), ['l1', 'l2']]); await p.context().close();
      // the new version ran before the cleanup: the copies carry Hugo's mark
      await host('Hugo'); const q = await make(P); await old(q, 'Hugo', ['l1', 'l2', 'h1']); for (const i of ['l1', 'l2']) { fs.writeFileSync(path.join(dir('rides'), i + '.json'), JSON.stringify({ id: i, date: 1 })); fs.writeFileSync(path.join(dir('kraft'), 'k' + i + '.json'), JSON.stringify({ id: 'k' + i, date: 1 })); }
      await load(q, 'index.html?noprofile'); eq('before the cleanup: still there', (await here(q)).rides, ['h1', 'h2', 'l1', 'l2']); for (const i of ['l1', 'l2']) { fs.unlinkSync(path.join(dir('rides'), i + '.json')); fs.unlinkSync(path.join(dir('kraft'), 'k' + i + '.json')); }
      await load(q, 'index.html?noprofile'); await q.waitForTimeout(1500); h = await host('Hugo'); v = await here(q); eq('after it: gone from the page, not pushed back', [h.rides, h.kraft, v.rides, v.kraft], [['h1', 'h2'], K(['h1', 'h2']), ['h1', 'h2'], K(['h1', 'h2'])]);
      await signOut(q); await signIn(q, 'Emil'); eq('Emil there: all there', (await here(q)).rides, ['l1', 'l2']); await q.context().close();
    }
    { // signed out, never an account: as before
      const p = await make(P); await old(p, null, ['n1']); await load(p, 'handy.html'); await signIn(p, 'Gina'); const h = await host('Gina'); eq('never an account: the first one gets the old data', [h.rides, h.kraft], [['n1'], K(['n1'])]);
      await signOut(p); await record(p, 'n2'); await signIn(p, 'Emil'); await record(p, 'n3'); await signOut(p); await signIn(p, 'Gina'); await dialog(p); await p.click('#aDel'); await p.fill('#aDelPw', PW); const nav = p.waitForEvent('load'); await p.click('#aDel'); await nav; await p.waitForTimeout(1000);
      const raw = await p.evaluate(() => new Promise(r => { const q = indexedDB.open('rideframe'); q.onsuccess = () => { const g = q.result.transaction('rides').objectStore('rides').getAllKeys(); g.onsuccess = () => r(g.result.sort()); }; })); ok('account deleted: its rides are gone from the device, the other account\'s stay', !raw.includes('n1') && raw.includes('n3') && raw.includes('n2'), raw); await p.context().close();
    }
    ok('no page errors', !errs.length, errs.slice(0, 5));
  } catch (e) { bad++; console.log('FAIL', e.message.slice(0, 900), e.stack.split('\n').find(l => /twoaccounts/.test(l))); }
  finally { await browser.close(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); }
  console.log(bad ? `${bad} failed` : 'all ok'); process.exit(bad ? 1 : 0);
})();
