// Getting a dropped Bluetooth device back (Freddy 20.11.: the trainer dropped mid-workout, the old loop gave up after five
// tries and the ride was lost). One loop per device that never gives up while the device is wanted: tries with a growing
// pause (capped at 10 s, cheap), and where the browser can (Chrome watchAdvertisements) it tries the moment the device is seen.
// A user's disconnect (wanted() false) or stop() ends it. start() while it runs returns the same loop: never two at once.
// kick() (the Reconnect button) tries right away. Timers are injectable (tools/rejoin-test.mjs).
export const REJOIN = { delays: [1000, 2000, 3000, 5000, 8000, 10000], openMs: 15000 }; // the pause before each try (the last one repeats); how long one try may take

export class Rejoin {
  /** o: { device: () => BluetoothDevice, open: () => Promise (connect + set up), wanted: () => bool, on(state, n): 'lost' |
   *  'try' | 'back' | 'idle', delays?: ms[] (default REJOIN.delays, read at start), max?: tries, wait?: (ms, wake) => Promise } */
  constructor(o) { this.o = o; this.loop = null; this.n = 0; this._wake = null; this._stop = false; }
  get running() { return !!this.loop; }
  /** max: tries before only an advertisement or a kick wakes it (a reopen after a reload: a few tries, then quiet) */
  start(max) {
    if (this.loop) return this._stop ? this.loop.then(() => this.start(max)) : this.loop; // a stopped loop still winding down: a new one right after it
    this._stop = false; this.n = 0; this._max = max ?? this.o.max ?? Infinity;
    return this.loop = this._run().finally(() => { this.loop = null; this._unwatch(); });
  }
  /** try now (a tap on Reconnect, or an advertisement): wakes the waiting loop, or starts one */
  kick() { if (this.loop) { if (this._wake) this._wake(); else this._again = true; return this.loop; } return this.start(); } // mid-try: the next try follows without a pause
  stop() { this._stop = true; this._wake?.(); }
  _ok() { return !this._stop && this.o.wanted(); }
  async _run() {
    const o = this.o, delays = o.delays || REJOIN.delays, max = this._max;
    o.on?.('lost', 0); this._watch();
    while (this._ok()) {
      const ms = this.n < max ? delays[Math.min(this.n, delays.length - 1)] : 6e5; // after max tries: only an advertisement (or a kick) wakes it
      if (this._again) this._again = false; else await this._sleep(ms);
      if (!this._ok()) break;
      this.n++; o.on?.('try', this.n);
      // Chrome's gatt.connect() to a sleeping device never answers (Freddy 27.11.: "Reconnect" did nothing): a try that hangs is given up
      const d0 = o.device(); let tm; const late = new Promise((_, rej) => { tm = setTimeout(() => rej(new Error('timeout')), o.openMs ?? REJOIN.openMs); });
      try { await Promise.race([o.open(), late]); clearTimeout(tm); if (!this._ok()) break; return this._done(); }
      catch { clearTimeout(tm); try { if (!this._stop && d0 === o.device() && d0?.gatt?.connected) d0.gatt.disconnect(); } catch {} } // half set up: start clean next time
    }
    o.on?.('idle', this.n); return false;
  }
  _done() { this.o.on?.('back', this.n); return true; }
  _sleep(ms) {
    if (this.o.wait) return this.o.wait(ms, f => { this._wake = f; });
    return new Promise(r => { const t = setTimeout(r, ms); this._wake = () => { clearTimeout(t); r(); }; }).finally(() => { this._wake = null; });
  }
  /** Chrome (with the new Bluetooth permissions): the device's adverts wake the loop the moment it is switched on again */
  _watch() {
    const dev = this.o.device(); if (!dev?.watchAdvertisements || this._wd) return;
    this._wd = dev; this._adH = () => this._wake?.();
    try { dev.addEventListener('advertisementreceived', this._adH); const p = dev.watchAdvertisements(); p?.catch?.(() => {}); } catch {}
  }
  _unwatch() {
    const dev = this._wd; if (!dev) return; this._wd = null;
    try { dev.removeEventListener('advertisementreceived', this._adH); } catch {}
    try { if (dev.watchingAdvertisements) dev.unwatchAdvertisements?.(); } catch {}
  }
}

/** connect and set up with an end (02.01.2027): Chrome's gatt.connect() to a sleeping device may never answer, so the page hung
 *  without a word. work(server, still) does the set-up; still() is false once the time is up. Out of time: the line is dropped
 *  (also when the answer comes later), so the device is free for other apps, and the error says what to do */
export const OPEN_MS = 20000;
export async function openWithin(dev, work, ms = OPEN_MS) {
  let t, over = false; const still = () => !over, drop = () => { try { dev.gatt.disconnect(); } catch {} };
  const run = (async () => { const srv = await dev.gatt.connect(); if (over) { drop(); throw new Error('too late'); } return work(srv, still); })();
  const late = new Promise((_, no) => { t = setTimeout(() => { over = true; drop(); no(Object.assign(new Error(`“${dev.name || 'The device'}” did not answer. Wake it up, close other apps that use it, then try again.`), { name: 'TimeoutError' })); }, ms); });
  try { return await Promise.race([run, late]); } finally { clearTimeout(t); run.catch(() => {}); }
}

/** Chrome getDevices(): the devices this site may open again without a chooser (after a reload); [] where the browser lacks it */
export async function knownDevices() {
  try { return navigator.bluetooth?.getDevices ? await navigator.bluetooth.getDevices() : []; } catch { return []; }
}
const KEY = 'rf_dev_';
/** remember which device was the trainer / the strap (localStorage; ids are per site and browser profile) */
export function rememberDevice(role, dev, extra = {}) { try { dev?.id && localStorage.setItem(KEY + role, JSON.stringify({ id: dev.id, name: dev.name || '', at: Date.now(), ...extra })); } catch {} }
export function rememberedDevice(role) { try { return JSON.parse(localStorage.getItem(KEY + role) || 'null'); } catch { return null; } }
export function forgetDevice(role) { try { localStorage.removeItem(KEY + role); } catch {} }
