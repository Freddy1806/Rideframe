// IndexedDB storage: routes (incl. video files), rides, settings. Rides and personal kv entries are only those of this page's account
// (js/owner.js): every read and write goes through here, so no page has to know about owners.
import { me, owner, legacy, settleLegacy, loose, setLoose, unsorted, sorted, askForeign, sees, withOwner, withoutOwner, claimed, kvKey, devicePart, claimSlot, PERSONAL_KV } from './owner.js';

const DB_NAME = 'rideframe';
const DB_VERSION = 1;
let dbPromise, ready;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('routes')) db.createObjectStore('routes', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('rides')) {
        const s = db.createObjectStore('rides', { keyPath: 'id' });
        s.createIndex('routeId', 'routeId');
      }
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/** open, and before anything is read: whose the old data is, and what was stored signed out goes to the account now signed in */
const open = () => (ready ||= openDb().then(async d => {
  try { // no change without it: the data stays where it is
    await settle(); if (owner() && loose()) await claim(); if (me() && unsorted()) await sortOld();
  } catch (e) { console.warn('owners:', e); }
  return d;
}));

const tx = (...a) => open().then(() => rawTx(...a));
function rawTx(store, mode, fn) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then(r => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

const req2p = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

const rideKeys = s => req2p(s.getAllKeys());
async function settle() {
  if (legacy() !== '-') return;
  const kv = await rawTx('kv', 'readonly', s => Promise.all([req2p(s.get('rideFix')), req2p(s.get('stravaImport'))]));
  const traces = !!kv[0] || !!kv[1]?.who || (await rawTx('rides', 'readonly', rideKeys)).some(k => String(k).startsWith('watch-')); // only an account brings these
  settleLegacy(traces);
}
/** rides from before the marks: this account's unless the host has them in another one (then nobody's here, until their account signs in).
 *  Without an answer they wait, hidden, for the next page */
async function sortOld() {
  const old = (await rawTx('rides', 'readonly', s => req2p(s.getAll()))).filter(r => !r.own).map(r => r.id), kraft = (await rawTx('kv', 'readonly', s => req2p(s.get(kvKey('kraft'))))) || [];
  const f = await askForeign({ rides: old, kraft: kraft.map(w => w.id) }), who = owner();
  await rawTx('rides', 'readwrite', async s => { for (const id of old) { const r = await req2p(s.get(id)); if (r && !r.own) s.put({ ...r, own: f.rides.has(id) ? [] : [who] }); } });
  if (f.kraft.size) await rawTx('kv', 'readwrite', async s => { const k = kvKey('kraft'); s.put(((await req2p(s.get(k))) || []).filter(w => !f.kraft.has(w.id)), k); });
  sorted();
}
/** what was stored signed out becomes this account's, once; { fresh } = the account's settings were never here */
async function claim() {
  const who = owner(), leg = legacy(); if (!who) return { fresh: false };
  const fresh = (await rawTx('kv', 'readonly', s => req2p(s.get(kvKey('settingsAt'))))) === undefined;
  if (!loose()) return { fresh };
  const wallet = await import('./wizpoints.js').then(m => m.mergeWallet, () => null);
  await rawTx('rides', 'readwrite', async s => { for (const r of await req2p(s.getAll())) { const own = claimed(r, who); if (own) s.put({ ...r, own }); } });
  await rawTx('kv', 'readwrite', async s => {
    for (const key of PERSONAL_KV) {
      const from = kvKey(key, '', leg), to = kvKey(key, who, leg); if (from === to) continue;
      const [free, mine] = await Promise.all([req2p(s.get(from)), req2p(s.get(to))]), c = claimSlot(key, mine, free, { leg, wallet }); if (!c) continue;
      if (c.mine !== undefined && c.mine !== mine) s.put(c.mine, to);
      if (c.rest !== undefined) s.put(c.rest, from); else s.delete(from);
    }
  });
  setLoose(false); return { fresh };
}
const strip = r => { if (r) delete r.own; return r; };
const mine = l => l.filter(r => sees(r)).map(strip);
const signedOutWrite = () => { if (!owner()) setLoose(true); };

export const db = {
  async put(store, value) {
    if (store !== 'rides') return tx(store, 'readwrite', s => req2p(s.put(value)));
    const r = await tx(store, 'readwrite', async s => req2p(s.put({ ...value, own: withOwner(await req2p(s.get(value.id))) }))); signedOutWrite(); return r;
  },
  async get(store, key) { const r = await tx(store, 'readonly', s => req2p(s.get(key))); return store !== 'rides' ? r : r && sees(r) ? strip(r) : undefined; },
  async all(store) { const l = await tx(store, 'readonly', s => req2p(s.getAll())); return store === 'rides' ? mine(l) : l; },
  /** a ride several accounts have goes for this one only */
  async del(store, key) {
    if (store !== 'rides') return tx(store, 'readwrite', s => req2p(s.delete(key)));
    return tx(store, 'readwrite', async s => {
      const r = await req2p(s.get(key)); if (!r || !sees(r)) return;
      const own = withoutOwner(r); return req2p(own.length ? s.put({ ...r, own }) : s.delete(key));
    });
  },
  async ridesFor(routeId) {
    return mine(await tx('rides', 'readonly', s => req2p(s.index('routeId').getAll(routeId))));
  },
  /** the host says these are another account's: not this one's any more; they stay on the device for whoever they belong to */
  async disown(ids) { return tx('rides', 'readwrite', async s => { for (const id of ids) { const r = await req2p(s.get(id)); if (r) s.put({ ...r, own: withoutOwner(r) }); } }); },
  /** a ride stored here for somebody else that is on this account's server list too: marked as this account's as well. false = not here */
  async ownRide(id) {
    return tx('rides', 'readwrite', async s => { const r = await req2p(s.get(id)); if (!r) return false; if (!sees(r)) await req2p(s.put({ ...r, own: withOwner(r) })); return true; });
  },
  async kvGet(key) { return tx('kv', 'readonly', s => req2p(s.get(kvKey(key)))); },
  async kvSet(key, value) { const r = await tx('kv', 'readwrite', s => req2p(s.put(value, kvKey(key)))); if (PERSONAL_KV.includes(key)) signedOutWrite(); return r; },
  async kvDel(key) { return tx('kv', 'readwrite', s => req2p(s.delete(kvKey(key)))); },
  /** right after signing in on this page */
  async claim() { await open(); const r = await claim(); if (unsorted()) await sortOld().catch(() => {}); return r; },
  /** signing out: the browser keeps the look and the gears, not the person's numbers */
  async leave() { return tx('kv', 'readwrite', async s => { const to = kvKey('settings', ''); s.put({ ...(await req2p(s.get(to))), ...devicePart(await req2p(s.get(kvKey('settings')))), accountAsked: true }, to); }); },
  /** the account was deleted: everything of it on this device */
  async forget() { for (const r of await this.all('rides')) await this.del('rides', r.id); for (const k of PERSONAL_KV) await this.kvDel(k); },
  async deleteRoute(id) {
    const route = await this.get('routes', id);
    if (route) for (const p of route.parts) await this.del('videos', p.videoId);
    const rides = await this.ridesFor(id);
    for (const r of rides) await this.del('rides', r.id);
    await this.del('routes', id);
  },
  async persist() {
    try { return await navigator.storage?.persist?.(); } catch { return false; }
  },
  async usage() {
    try { return await navigator.storage.estimate(); } catch { return null; }
  },
};

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
