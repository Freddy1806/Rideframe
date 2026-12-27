// 27.12. (the owner: "can the trainers have other names, so one knows: Papa's, Jan's, mine?"): names for the smart trainers, by their
// Bluetooth name. Kept with the account (tools/watch-api.mjs /api/watch/trainers, users/<id>/trainers.json) and in this browser, so they
// work signed out too; the watch gets them with its config ("tn", js/watchfields.js compact) and reports the trainer it rode with
// ("tr" of an activity). A file of its own, not a key of the watch config: a phone with an older app sends that config back as a whole and
// would drop the names. D = { n: { bt: { k: name ('' = removed), at } }, s: { bt: last seen, ms } }; two copies merge per trainer, the
// newest name wins. The first part is pure (the server and the Node tests use it), the second is the browser's store and the rows.
import { esc } from './util.js';

export const NICK_LEN = 16, NICK_MAX = 8, BT_LEN = 40, SEEN_MAX = 24;
/** a trainer's Bluetooth name the lists can carry: as advertised (it is the key), 1 to 40 characters, no control characters, no < > */
export const btOk = s => typeof s === 'string' && s.trim().length > 0 && s.length <= BT_LEN && !/[\u0000-\u001f\u007f<>]/.test(s) && s !== '__proto__';
/** a name as it is kept: Latin letters, digits and plain signs (what the watch's fonts have), at most 16; '' = none */
export const cleanNick = s => String(s ?? '').replace(/[^\p{Script=Latin}\p{Nd} .,'&+()#/_-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NICK_LEN).trim();
const obj = o => o && typeof o === 'object' && !Array.isArray(o) ? o : {};
const newest = (l, max, at) => Object.fromEntries(l.sort((a, b) => at(b) - at(a)).slice(0, max));
/** two copies (anything may come in) -> one clean one */
export function mergeTrainers(a, b, now = Date.now()) {
  const n = new Map(), s = new Map(), t = v => typeof v === 'number' && v > 0 ? Math.min(Math.round(v), now) : 0;
  for (const D of [obj(a), obj(b)]) {
    for (const [bt, v] of Object.entries(obj(D.n))) { if (!btOk(bt)) continue; const x = { k: cleanNick(obj(v).k), at: t(obj(v).at) }, o = n.get(bt); if (!o || x.at > o.at) n.set(bt, x); }
    for (const [bt, v] of Object.entries(obj(D.s))) if (btOk(bt)) s.set(bt, Math.max(s.get(bt) || 0, t(v)));
  }
  return { n: newest([...n], SEEN_MAX, x => x[1].at), s: newest([...s], SEEN_MAX, x => x[1]) };
}
/** { Bluetooth name: name } for the watch: the NICK_MAX newest */
export const nickMap = D => Object.fromEntries(Object.entries(obj(obj(D).n)).filter(([, v]) => v.k).sort((a, b) => b[1].at - a[1].at).slice(0, NICK_MAX).map(([bt, v]) => [bt, v.k]));
/** every trainer known: [{ bt, k }], the named ones first, then the one seen last */
export function trainerList(D) {
  const N = obj(obj(D).n), S = obj(obj(D).s), all = new Set([...Object.keys(N).filter(k => N[k].k), ...Object.keys(S)]);
  return [...all].map(bt => ({ bt, k: N[bt]?.k || '', at: S[bt] || 0 })).sort((a, b) => !!b.k - !!a.k || b.at - a.at || a.bt.localeCompare(b.bt)).map(({ bt, k }) => ({ bt, k }));
}

/* ---------------- this browser's copy ---------------- */
const KEY = 'rf_trainers';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch { return {}; } };
const write = D => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch {} };
/** the name shown for a trainer: the rider's own, else the Bluetooth name, else fb */
export const trainerName = (bt, fb = 'Trainer') => (bt && obj(read().n)[bt]?.k) || bt || fb;
export const localNicks = () => nickMap(read());
let pushT = 0;
const push = () => { clearTimeout(pushT); if (typeof document !== 'undefined') pushT = setTimeout(() => syncTrainers(), 400); };
/** a trainer connected here (js/trainer.js): it joins the known ones */
export function noteTrainer(bt) { if (!btOk(bt)) return; const D = read(); write({ ...D, ...mergeTrainers(D, { s: { [bt]: Date.now() } }) }); push(); }
/** names trainer bt ('' = its Bluetooth name again); false: NICK_MAX trainers have a name already */
export function setNick(bt, nick) {
  const D = read(), k = cleanNick(nick), m = nickMap(D); if (!btOk(bt)) return false;
  if (k && !m[bt] && Object.keys(m).length >= NICK_MAX) return false;
  write({ ...D, ...mergeTrainers(D, { n: { [bt]: { k: k === bt ? '' : k, at: Math.max(Date.now(), (obj(D.n)[bt]?.at || 0) + 1) } } }, Infinity) }); push(); return true;
}
/** both ways with the account; true when this browser's copy changed. Signed out or offline: nothing. A copy of another account is not
 *  mixed in (D.u = whose it is; one made signed out joins the account that signs in) */
export async function syncTrainers() {
  try {
    const a = (await import('./account.js')).account(); if (!a?.token) return false;
    let D = read(); if (D.u && D.u !== a.name) D = {};
    const r = await fetch('/api/watch/trainers', { method: 'PUT', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-RF-Token': a.token }, body: JSON.stringify({ n: D.n || {}, s: D.s || {} }) });
    if (!r.ok) return false;
    const now = read(), v = mergeTrainers(await r.json(), now.u && now.u !== a.name ? {} : now), was = JSON.stringify([now.n, now.s]); // named meanwhile: the newer one stays
    write({ u: a.name, ...v }); return was !== JSON.stringify([v.n, v.s]);
  } catch { return false; }
}

/* ---------------- the rows: the Devices list (js/ridemenus.js), Settings (js/app.js), the phone's settings (js/handy.js) ---------------- */
let edit = null; // { bt, v, err }: the row being renamed; kept here, so a redraw (the trainer dropped) keeps what was typed
export const renaming = () => !!edit;
export const renameBtn = bt => btOk(bt) && edit?.bt !== bt ? `<button type="button" class="btn ghost small" data-tnr="${esc(bt)}">Rename</button>` : '';
/** the text field of the trainer being renamed, '' when it is another one */
export const renameForm = bt => edit?.bt === bt ? `<form class="tnform" data-tnf="${esc(bt)}"><input type="text" maxlength="${NICK_LEN}" value="${esc(edit.v)}" placeholder="${esc(bt)}" aria-label="Name for ${esc(bt)}" autocomplete="off" spellcheck="false"><button type="submit" class="btn small">Save</button>${edit.err ? `<small role="alert">${edit.err}</small>` : ''}</form>` : '';
/** every known trainer but the connected one (it has its own row), '' when there is none */
export function knownRows(but = '') {
  return trainerList(read()).filter(x => x.bt !== but).map(({ bt, k }) => `<div class="tnrow"><div><b>${esc(k || bt)}</b>${k ? `<small>${esc(bt)}</small>` : ''}</div>${renameBtn(bt)}${renameForm(bt)}</div>`).join('');
}
/** root: where the rows are; redraw(): draws them again (after a tap on Rename, Save, Escape) */
export function wireNames(root, redraw) {
  root.querySelectorAll('[data-tnr]').forEach(b => b.onclick = () => { const bt = b.dataset.tnr; edit = { bt, v: trainerName(bt) === bt ? '' : trainerName(bt), err: '' }; redraw(); });
  root.querySelectorAll('[data-tnf]').forEach(f => {
    const i = f.querySelector('input'); i.oninput = () => { if (edit) edit.v = i.value; };
    i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); edit = null; redraw(); } }; // the ride's and the page's own keys stay out
    f.onsubmit = e => { e.preventDefault(); if (setNick(f.dataset.tnf, i.value)) edit = null; else edit.err = `Up to ${NICK_MAX} names`; redraw(); };
    setTimeout(() => { if (i.isConnected && document.activeElement !== i) { i.focus(); i.select(); } }, 40);
  });
}
/** the list is left: a rename not saved is dropped */
export const endRename = () => { edit = null; };
