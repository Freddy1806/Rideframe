// Whose data is it, on a browser several accounts use (27.12.: a ride of one account must never reach or be shown to another one).
// The page belongs to the account it was opened with; js/db.js asks here which rides that account sees and in which slot its settings,
// strength sessions, wallet … are kept. '' = signed out; what is stored signed out goes to the next account that signs in (db.claim).
// Rides and strength sessions from before 27.12. have no mark: the host knows whose they are (askForeign, js/db.js sortOld); until it has
// answered they are shown to no account. The other old data (settings, wallet …) stays with the account signed in at the first start of this
// version (rf_legacy), it was that account's on the host already.
// No DOM, no imports: the Node tests and reset.html use it too.
const KEY = 'rf_account', LEGACY = 'rf_legacy', LOOSE = 'rf_loose', UNSORTED = 'rf_unsorted';
const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
const json = k => { try { return JSON.parse(get(k) || 'null'); } catch { return null; } };
const low = a => String(a?.name || '').toLowerCase();

let acc = json(KEY), who = low(acc);
/** the signed-in account of this page { token, name, email }, or null */
export const me = () => acc;
/** the owner this page reads and writes for; stays when the sign-in runs out, until the page is loaded again */
export const owner = () => who;
/** signed in (v) or out / run out (null). Another tab may be signed in as somebody else by now: only this page's own sign-in is removed */
export function setMe(v) {
  if (v) { acc = v; who = low(v); set(KEY, JSON.stringify(v)); return; }
  const t = acc?.token; acc = null; if (!t || json(KEY)?.token === t) set(KEY, null);
}
/** new details of the same sign-in (the email) */
export function keepMe() { if (acc && json(KEY)?.token === acc.token) set(KEY, JSON.stringify(acc)); }

/** which of these ids another account has (tools/foreign.mjs): never pushed, never shown to this one. Throws without an answer */
export async function askForeign({ rides = [], kraft = [] }) {
  if (!rides.length && !kraft.length) return { rides: new Set(), kraft: new Set() };
  const r = await fetch('/api/account/whose', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-RF-Token': acc?.token || '' }, body: JSON.stringify({ rides, kraft }), signal: AbortSignal.timeout?.(8000) });
  if (!r.ok) throw new Error('whose ' + r.status); const { foreign: f } = await r.json(); return { rides: new Set(f.rides), kraft: new Set(f.kraft) };
}

/* ---------- data without an owner ---------- */
// 'name' = that account's · '' = nobody was ever signed in here: free for the next account · '?' = somebody was, nobody knows who: shown
// signed out, never given to an account · '-' = js/db.js still has to look for traces
if (get(LEGACY) == null) set(UNSORTED, '1'), set(LEGACY, who || (['rf_trainers', 'rf-home-empty', 'rf-watch-paired'].some(k => json(k)?.u) || get('rf_myworkouts_acc') ? '?' : '-'));
export const legacy = () => get(LEGACY) || '';
export function settleLegacy(traces) { if (legacy() === '-') { set(LEGACY, traces ? '?' : ''); set(LOOSE, '1'); } }
/** something was stored signed out and no account has taken it yet */
export const loose = () => get(LOOSE) === '1';
export const setLoose = on => { if (on !== loose()) set(LOOSE, on ? '1' : null); };

/** old rides without a mark may still be here */
export const unsorted = () => get(UNSORTED) === '1';
export const sorted = () => set(UNSORTED, null);

/* ---------- rides: a mark on each ---------- */
// own = the accounts a stored ride belongs to ('' = made signed out, [] = somebody's, but nobody's who was here); none = from before 27.12.
export const sees = (r, w = who, leg = legacy()) => Array.isArray(r.own) ? r.own.includes(w) : w === '' && (leg === '' || leg === '?');
/** the marks after w stored (or was found to own) this ride */
export const withOwner = (old, w = who) => [...new Set([...(old?.own || []), w])];
export const withoutOwner = (old, w = who) => (old.own || []).filter(x => x !== w);
/** the marks after an account signed in: what was stored signed out is its now; null = nothing changes */
export const claimed = (r, w = who) => r.own?.includes('') ? [...new Set(r.own.map(x => x || w))] : null;

/* ---------- everything else in kv: a slot per account ---------- */
const DRAFTS = ['rideDraft', 'pureDraft', 'outdoorDraft', 'runDraft', 'kraftDraft', 'kraftGuideDraft'];
/** kv keys that belong to a person; all others are the device's (sensors, music, shared ghosts, photos by ride id) */
export const PERSONAL_KV = ['settings', 'settingsAt', 'kraft', 'kraftGone', 'kraftEx', 'kraftTpl', 'story', 'rideFix', 'ridePush', 'stravaGone', 'stravaImport', 'watchCfg', 'navRoutes', 'profilePic', 'updates', ...DRAFTS];
/** where w's copy of a key is. The account the old data belongs to keeps the plain key, so nothing has to be moved */
export const slot = (key, w = who, leg = legacy()) => w === leg || (w === '' && leg === '?') ? key : `${key}@${w}`;
export const kvKey = (key, w = who, leg = legacy()) => PERSONAL_KV.includes(key) ? slot(key, w, leg) : key;

/** settings of the browser, not of a person: they stay when an account signs out */
const DEVICE = ['accountAsked', 'theme', 'oneColor', 'accent', 'muteVideo', 'improveEle', 'gfx', 'light', 'worldMode', 'view3d', 'lensMm', 'cockpit', 'showFps', 'hud', 'eagle', 'poseCam', 'ueBridge',
  'shiftMode', 'chainrings', 'cassette', 'wheel', 'realGear', 'cadence', 'difficulty', 'downhill', 'powerSource'];
export const devicePart = s => Object.fromEntries(DEVICE.filter(k => s?.[k] !== undefined).map(k => [k, s[k]]));

const joined = (a, b, id) => { const have = new Set(a.map(id)); return [...a, ...b.filter(x => !have.has(id(x)))]; };
/** what the account gets of a slot filled signed out: { mine: its new value, rest: what stays there }; null = nothing.
 *  Strength sessions of somebody else among them go again when the host is asked. wallet = mergeWallet (js/wizpoints.js) */
export function claimSlot(key, mine, free, { leg = legacy(), wallet = null } = {}) {
  const A = v => Array.isArray(v) ? v : [];
  if (free == null) return null;
  if (key === 'kraft') return { mine: joined(A(mine), A(free), w => w.id).sort((a, b) => b.date - a.date) };
  if (leg === '?') return null; // may still be the unknown account's
  if (key === 'settings') { const rest = devicePart(free); return mine ? { mine, rest } : { mine: free, rest }; }
  if (key === 'kraftEx') return { mine: joined(A(mine), A(free), e => e?.k) };
  if (key === 'kraftTpl' || key === 'navRoutes') return { mine: joined(A(mine), A(free), e => e?.id ?? e?.name) };
  if (key === 'stravaGone') return { mine: [...new Set([...A(mine), ...A(free)])] };
  if (key === 'story') return !mine ? { mine: free } : wallet ? { mine: { ...mine, wp: wallet(mine.wp, free.wp) } } : null;
  if (key === 'profilePic' || DRAFTS.includes(key)) return mine == null ? { mine: free } : null;
  if (key === 'settingsAt' || key === 'kraftGone' || key === 'ridePush' || key === 'rideFix' || key === 'updates') return { mine }; // no time: the account's own settings win
  return null;
}

// another account signed in or out in another tab, or this page comes back from the browser's memory: load it again, so it never goes on
// showing the one before. Not in a ride: the pages that must not be left say so in 'beforeunload', as for a real reload.
if (typeof window !== 'undefined' && window.addEventListener) {
  const check = () => { if (low(json(KEY)) === who) return; const e = new Event('beforeunload', { cancelable: true }); if (window.dispatchEvent(e)) location.reload(); };
  window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) check(); });
  window.addEventListener('pageshow', e => { if (e.persisted) check(); });
}
