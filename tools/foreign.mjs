// One recording, one account (27.12.: signing in as somebody else on a shared browser had copied all rides and strength sessions into
// that account). Ids are random, so a pushed id another account already has is a copy: refused (409, code 'foreign'; js/account.js then stops
// showing it there). An id the account itself has stays writable: whoever holds a copy from before keeps it until it is removed by hand.
// The index is the file names of each account's folder, kept in memory; a folder is read again only when its time changed, so pushes, the
// server's own imports, deleted accounts and a cleanup by hand are all seen without a restart. Only the sync endpoints ask here.
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

const dirs = new Map(); // folder -> { m: its time, at: when read, ids }
async function idsIn(dir) {
  const m = (await stat(dir).catch(() => null))?.mtimeMs; if (m === undefined) { dirs.delete(dir); return null; }
  const c = dirs.get(dir); if (c && c.m === m && c.at - m > 50) return c.ids; // written in the very moment it was read: once more
  const at = Date.now(), ids = new Set((await readdir(dir).catch(() => [])).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)));
  dirs.set(dir, { m, at, ids }); return ids;
}
/** those of `ids` (kind: 'rides' | 'kraft') that are not in account `me` but in another one. users = accounts.json users */
export async function foreignIds(users, userDir, me, kind, ids) {
  if (!ids.length) return [];
  const own = await idsIn(join(userDir(me), kind)); const left = ids.filter(id => !own?.has(id)); const out = [];
  const others = left.length ? (await Promise.all(Object.values(users).filter(u => u.id !== me).map(u => idsIn(join(userDir(u.id), kind))))).filter(Boolean) : [];
  for (const id of left) if (others.some(s => s.has(id))) out.push(id);
  return out;
}
