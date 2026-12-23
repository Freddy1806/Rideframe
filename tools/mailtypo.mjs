// Freddy 23.12.: his father created a second account because the address was mistyped ("t-onlien.de"), so "one email = one
// account" could not catch it. mailTypo(email) -> the address with the provider's real domain when the typed domain is one
// slip away from a well-known one (one letter wrong, missing, extra, or two swapped), else null. Pure, tested in mailtypo-test.mjs.
export const KNOWN = ['gmail.com', 'googlemail.com', 't-online.de', 'web.de', 'gmx.de', 'gmx.net', 'gmx.at', 'gmx.ch', 'gmx.com', 'online.de',
  'outlook.com', 'outlook.de', 'hotmail.com', 'hotmail.de', 'live.com', 'live.de', 'msn.com', 'yahoo.com', 'yahoo.de', 'icloud.com', 'me.com',
  'mac.com', 'freenet.de', 'arcor.de', 'posteo.de', 'mailbox.org', 'mail.de', 'mail.com', 'email.de', 'aol.com', 'aol.de', 'proton.me',
  'protonmail.com', 'kabelmail.de', 'vodafone.de', 'unitybox.de', '1und1.de', 'bluewin.ch', 'horl.com'];
/** Damerau-Levenshtein distance (a swap of two neighbours counts as one) */
export function slips(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
export function mailTypo(email) {
  const e = String(email || '').trim().toLowerCase(), at = e.lastIndexOf('@'); if (at < 1) return null;
  const dom = e.slice(at + 1); if (KNOWN.includes(dom)) return null;
  // long names only: "gmx.de" and "gmx.at", "web.de" and "wem.de" are too close to tell a slip from another provider
  const hit = KNOWN.filter(k => k.length >= 8 && slips(dom, k) === 1);
  return hit.length === 1 ? e.slice(0, at + 1) + hit[0] : null;
}
