// Smart trainer over Web Bluetooth.
// 1) FTMS (Fitness Machine Service, KICKR since 2020 firmware, also Tacx/Elite/Saris)
// 2) Fallback: Wahoo legacy trainer characteristic inside the Cycling Power service
// Plus optional heart-rate strap.
// every UUID as a full lowercase 128-bit string: Bluefy on the iPhone cannot parse 16-bit numbers or names like BAT
// and then rejects the whole device search with a bare code (Freddy 16.11.: a white "2")
export const U = n => `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;
const FTMS = U(0x1826), IBD = U(0x2ad2), FTMS_CP = U(0x2ad9), FTMS_STATUS = U(0x2ada);
const CPS = U(0x1818), CPM = U(0x2a63), BAT = U(0x180f), BATL = U(0x2a19);
const WAHOO_CP = 'a026e005-0a7d-4ab3-97fa-f1500f9feb8b';
const HRS = U(0x180d), HRM = U(0x2a37);
import { Rejoin, rememberDevice, forgetDevice } from './rejoin.js';
import { noteTrainer } from './trainernames.js';
const WRITE_MS = 4000; // a control point write gets this long for its answer
const OFF_W = 30, OFF_K = 0.2, OFF_AFTER = 15000, OFF_RETRY = 10000, OFF_TAU = 20000; // ERG not followed: the 20-s averages more than 30 W and 20 % apart for 15 s

/** what to tell people where the browser has no Bluetooth (every iPhone browser except Bluefy; Firefox) */
export const BT_HELP = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  ? 'Apple does not allow Bluetooth in iPhone browsers. Open RIDEFRAME in the free “Bluefy” browser, or in Chrome on a laptop.'
  : 'This browser has no Bluetooth. Please use Chrome or Edge.';
/** the device chooser. Some browsers (Bluefy on the iPhone) reject long filter lists: then show every device nearby instead of failing silently */
export async function pickDevice(o) {
  if (!navigator.bluetooth) throw new Error(BT_HELP);
  try { return await navigator.bluetooth.requestDevice(o); }
  catch (e) { if (o.acceptAllDevices || ['NotFoundError', 'SecurityError', 'AbortError', 'NotAllowedError'].includes(e?.name)) throw btError('Device list', e);
    try { return await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: o.optionalServices || [] }); } catch (e2) { throw btError('Device list', e2); } }
}
/** Bluefy rejects with bare codes like "2" (Freddy 16.11.): say at which step it failed, so the message means something */
export function btError(step, e) {
  if (e?.name === 'NotFoundError') return e; // the chooser was closed: nothing to report
  const raw = e?.message || String(e), bare = !e?.name || /^\d*$/.test(raw); // no proper error: a wrapper browser like Bluefy
  const err = new Error(bare && step === 'Device list' ? `The browser refused the Bluetooth search (code ${raw}). iPhone: Settings → Privacy & Security → Bluetooth → allow Bluefy, switch Bluetooth on, then reopen Bluefy.`
    : `${step} failed (${raw}). Close other apps that use the device, wake it up, then try again.`);
  err.step = step; return err;
}

/** connecting by hand (owner 02.01.2027: "ich konnte den Trainer nicht verbinden"): Chrome's gatt.connect() to a device that sleeps
 *  or that another app holds may never answer, so the page hung without a word. Now a try has an end, and a quick first failure
 *  (common right after the chooser) is tried once more by itself. */
export const OPEN = { connectMs: 15500, setupMs: 15000, pause: 700 };
const within = (p, ms, msg) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(new Error(msg), { name: 'TimeoutError' })), ms); })]).finally(() => clearTimeout(t)); };
const NO_ANSWER = 'no answer';
const letGo = dev => { try { dev?.gatt?.disconnect(); } catch {} };
/** gatt.connect() with an end. The answer may still come later: late() says whether the device is still wanted (the owner then sets
 *  it up), otherwise the line is dropped again, or the device would stay blocked for every other app */
async function gattOpen(dev, late) {
  const p = Promise.resolve(dev.gatt.connect());
  try { return await within(p, OPEN.connectMs, NO_ANSWER); }
  catch (e) { if (e.name === 'TimeoutError') { letGo(dev); p.then(() => { if (!late()) letGo(dev); }, () => {}); } throw e; }
}
/** the chooser closed, or the browser has no Bluetooth to offer: one line on what to do. kind: 'trainer' | 'strap'. '' = say nothing */
export function chooserHint(e, kind = 'trainer') {
  if (e?.name !== 'NotFoundError') return e?.message || String(e);
  if (/adapter|not available|turned off|not enabled/i.test(e.message || '')) return 'Bluetooth is off or the browser may not use it. Switch it on (Mac: System Settings → Privacy & Security → Bluetooth → allow Chrome).';
  return kind === 'trainer' ? 'Trainer not in the list? Pedal a few turns to wake it, and close other apps that hold it (RIDEFRAME on the phone, Zwift, Wahoo).'
    : 'Strap not in the list? Put it on, wet the electrodes, and close other apps that hold it.';
}

export class Trainer extends EventTarget {
  constructor() {
    super();
    this.device = null; this.mode = null; this.cp = null; this._half = false; this.busy = false; this._gen = 0; // _half: opened, not set up yet; busy: connecting by hand; _gen: the newest try counts
    this.data = { power: 0, cadence: 0, speed: 0, hr: 0 };
    this.lastGrade = null; this.lastSend = 0; this.queue = Promise.resolve();
    this._crank = null;
    this.pmOnly = false; // "Power meter only" (Freddy 18.11.): read the watts, never take control of the trainer (another app runs it)
    // one handler each, kept: a reconnect sets the characteristics up again and must never add a second listener
    this._h = { drop: () => this._dropped(), ibd: e => this._onIBD(e.target.value), cpm: e => this._onCPM(e.target.value), cpr: e => this._onCPResponse(e.target.value), nop: () => {} };
    this.rj = new Rejoin({ device: () => this.device, open: () => this._setup(), wanted: () => !!this.device && !this._closing, on: (s, n) => this._link(s, n) });
  }
  static supported() { return !!navigator.bluetooth; }
  /** the line is open AND the trainer is set up: a half opened device never counts as connected */
  get connected() { return !!this.device?.gatt?.connected && !this._half; }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  async connect() {
    const dev = await pickDevice(this.pmOnly ? { filters: [{ services: [CPS] }], optionalServices: [CPS, FTMS, U(0x180a)] } : {
      filters: [{ services: [FTMS] }, { services: [CPS] }, { namePrefix: 'KICKR' }],
      optionalServices: [FTMS, CPS, WAHOO_CP, 'a026ee01-0a7d-4ab3-97fa-f1500f9feb8b', U(0x180a)],
    });
    if (dev === this.device && this.connected) return; // it came back by itself while the list was open
    this.rj.stop(); // a device was picked: the old reconnect loop ends (a closed list leaves it running)
    this._gen++; // and a quiet try still under way (the trainer of last time) no longer counts
    this.busy = true;
    try {
      await new Promise(r => setTimeout(r, 0)); // the stopped loop lets go first
      this._adopt(dev);
      const t0 = performance.now();
      try { await this._setup(); }
      catch (e) { if (this.device !== dev || this._closing || performance.now() - t0 > 8000) throw e; // it had its time
        letGo(dev); await new Promise(r => setTimeout(r, OPEN.pause)); this.rj.stop(); if (this.device !== dev || this._closing) throw e;
        await this._setup(); }
      this.busy = false; this._link('ok', 0);
    } catch (e) { if (this.device === dev) { this._closing = true; this.rj.stop(); this.rejoining = false; this._half = true; letGo(dev); } throw e; } // nothing set up: no loop behind the message, and the trainer is free for other apps
    finally { this.busy = false; }
  }
  /** a device the site may already open (Chrome getDevices after a reload, or a test's fake): no chooser. Tries once, then
   *  keeps trying in the background (max tries, then only when it advertises). Resolves true when it is set up now. */
  async use(dev, max) {
    if (!dev) return false;
    if (this.device === dev && this.connected) return true;
    this._adopt(dev); const g = this._gen + 2; // the try below, then given up by itself
    try { await this._setup(); this._link('ok', 0); return true; } catch { if (this._gen === g && !this.busy && !this._closing) this.rj.start(max); return false; } // somebody connected by hand meanwhile: no loop
  }
  _adopt(dev) {
    if (this.device && this.device !== dev) { this.rj.stop(); try { this.device.removeEventListener('gattserverdisconnected', this._h.drop); } catch {} letGo(this.device); this.cp = null; } // never two trainers at once
    this._half = true; this.device = dev; this._closing = false;
    dev.addEventListener?.('gattserverdisconnected', this._h.drop); // the same function: never twice on one device
  }
  /** the trainer dropped (Freddy 20.11.: mid-workout): keep trying for as long as it is wanted, a user's disconnect ends it */
  _dropped() {
    this._half = true;
    if (!this.device || this._closing || this.busy) return; // busy: connecting by hand, which tries again or says why not
    this.emit('status', 'disconnected'); this.rj.start();
  }
  /** the reconnect state: 'lost' / 'try' while it is gone, 'back' when it is set up again ('ok': connected by hand) */
  _link(s, n) {
    this.rejoining = s === 'lost' || s === 'try'; this.link = s;
    if (s === 'back' || s === 'ok') { this.lostAt = 0; rememberDevice('trainer', this.device, { pm: this.pmOnly }); if (!this.pmOnly) noteTrainer(this.device?.name); } else if (s === 'lost') this.lostAt = Date.now();
    this.emit('link', { state: s, n });
  }
  /** Reconnect button: try now (wakes the loop, or starts one); resolves true when the trainer is back */
  rejoinNow() { return this.device ? this.rj.kick() : Promise.resolve(false); }
  _reconnect() { return this.rejoinNow(); }

  async _setup() {
    this.emit('status', 'connecting');
    let step = 'Connecting';
    const g = ++this._gen, dev = this.device;
    try { const srv = await gattOpen(dev, () => this._late(dev, this._closing)); this._same(g); step = 'Reading the trainer';
      await within(this._setupSteps(srv, g), OPEN.setupMs, NO_ANSWER); }
    catch (e) { if (g === this._gen) this._gen++; throw e?.step ? e : btError(step, e); } // given up: what is still under way stops too
  }
  _late(dev, closing) { if (this.device !== dev || closing) return false; if (!this.busy && !this.connected) this.rj.kick(); return true; }
  /** a newer try (or a disconnect) has taken over: this one ends */
  _same(g) { if (g !== this._gen) throw new Error('replaced by a newer try'); }
  async _setupSteps(server, g) {
    this.ctlRefused = null;
    if (this.pmOnly) return this._listenOnly(server, g);
    let ftms = null;
    try { ftms = await server.getPrimaryService(FTMS); } catch {}
    this._same(g);
    if (ftms) {
      const ibd = await ftms.getCharacteristic(IBD); this._same(g);
      ibd.addEventListener('characteristicvaluechanged', this._h.ibd);
      await ibd.startNotifications(); this._same(g);
      this.mode = 'ftms';
      try { // control is a bonus: without it the trainer still sends watts (some browsers refuse the control point)
        this.cp = await ftms.getCharacteristic(FTMS_CP);
        this.cp.addEventListener('characteristicvaluechanged', this._h.cpr);
        await this.cp.startNotifications();
        await this._write([0x00]);        // request control
        await this._write([0x07]);        // start / resume
      } catch { this._same(g); this.cp = null; this.mode = 'power-only'; }
    } else {
      const cps = await server.getPrimaryService(CPS);
      const m = await cps.getCharacteristic(CPM); this._same(g);
      m.addEventListener('characteristicvaluechanged', this._h.cpm);
      await m.startNotifications(); this._same(g);
      try {
        this.cp = await cps.getCharacteristic(WAHOO_CP);
        this.cp.addEventListener('characteristicvaluechanged', this._h.nop);
        await this.cp.startNotifications();
        await this._write([0x20, 0xee, 0xfc]);  // unlock
        this.mode = 'wahoo';
      } catch { this._same(g); this.mode = 'power-only'; this.cp = null; }
    }
    this._same(g); if (!server.connected && server.connected !== undefined) throw new Error('the trainer hung up');
    this._half = false; this.lastGrade = null;
    if (this.sim) try { await this.setSim(this.sim); } catch {}
    this.emit('status', 'connected');
    if (this.erg != null) { this.ergSent = null; if (!this._pwBusy) this._sendPower(); } // after a reconnect the trainer has forgotten the ERG target: send it again at once
  }

  /** power meter only: the watts (and cadence) from the Cycling Power Service, or a trainer's own data; no control point is
   *  ever opened, so no ERG, no gradient, and another app keeps the trainer */
  async _listenOnly(server, g) {
    let cps = null; try { cps = await server.getPrimaryService(CPS); } catch {}
    if (cps) { const m = await cps.getCharacteristic(CPM); m.addEventListener('characteristicvaluechanged', this._h.cpm); await m.startNotifications(); }
    else { const ibd = await (await server.getPrimaryService(FTMS)).getCharacteristic(IBD); ibd.addEventListener('characteristicvaluechanged', this._h.ibd); await ibd.startNotifications(); }
    this._same(g); this._half = false; this.cp = null; this.mode = 'pm'; this.erg = null; this.lastGrade = null;
    this.emit('status', 'connected');
  }
  /** switch between trainer control and power meter only: never both, so the device connected for the other one is dropped.
   *  Returns true when a device was disconnected. */
  setPmOnly(on) {
    on = !!on; if (on === this.pmOnly) return false;
    const was = !!this.device; if (was) this.disconnect();
    this.pmOnly = on; this.cp = null; this.erg = null; this.lastGrade = null; this.mode = null;
    return was;
  }

  /** a user's disconnect: no reconnecting; forget = also not reopened after the next reload */
  disconnect(forget = false) {
    const d = this.device; this._closing = true; this._gen++; this._half = true; this.rj.stop(); this.device = null; this.rejoining = false;
    try { d?.removeEventListener?.('gattserverdisconnected', this._h.drop); } catch {}
    try { d?.gatt?.disconnect(); } catch {}
    if (forget) forgetDevice('trainer');
    this.emit('status', 'disconnected');
  }

  /** one write to the control point, never open-ended (Freddy 21.11.: a whole 30 / 15 at 164 W while the plan said 340 W: the
   *  trainer got no new target after the warm-up). A Bluetooth write whose answer never comes used to block every later write
   *  for the rest of the ride; now it is given WRITE_MS, counted as a stall, and the line moves on. */
  _write(bytes) {
    this.queue = this.queue.then(() => { const cp = this.cp; if (!cp) return;
      const w = cp.writeValueWithResponse ? cp.writeValueWithResponse(new Uint8Array(bytes)) : cp.writeValue(new Uint8Array(bytes));
      let tm; const late = new Promise(ok => { tm = setTimeout(() => { this.stalls = (this.stalls || 0) + 1; console.warn('trainer write: no answer in', WRITE_MS, 'ms'); ok(); }, WRITE_MS); });
      return Promise.race([Promise.resolve(w).finally(() => clearTimeout(tm)), late]);
    }).catch(err => console.warn('trainer write', err));
    return this.queue;
  }
  /** ERG and the trainer does not follow: averaged over about 20 s the measured power stays far from the target although the
   *  rider pedals (averages, so a 30 / 15 with its jumps is judged like a steady block). Then take control again and send the
   *  target once more (every OFF_RETRY ms while it lasts) and tell the ride ('control' event). Called with every power value. */
  _ergCheck() {
    const now = performance.now(), t = this.erg, p = this.data.power;
    if (this.pmOnly || t == null || !this.cp || !this.connected) { this._av = null; this._offAt = 0; return; }
    const a = this._av ||= { t, p, at: now, since: now }, k = 1 - Math.exp(-Math.min(5000, now - a.at) / OFF_TAU); a.at = now;
    if (!(this.data.cadence >= 40)) { a.since = now; a.t = t; a.p = t; this._offAt = 0; return; } // not pedalling: nothing to judge, start over
    a.t += (t - a.t) * k; a.p += (p - a.p) * k;
    if (now - a.since < OFF_AFTER) return;
    if (Math.abs(a.p - a.t) <= Math.max(OFF_W, a.t * OFF_K)) { if (this._offTold) { this._offTold = false; this.emit('control', { ok: true }); } this._offAt = 0; return; }
    if (!this._offAt) { this._offAt = now; return; }
    if (now - this._offAt < OFF_AFTER || now - (this._offRetry || -1e9) < OFF_RETRY) return;
    this._offRetry = now; this.offRetries = (this.offRetries || 0) + 1;
    if (!this._offTold) { this._offTold = true; this.emit('control', { ok: false, off: true, target: Math.round(a.t), power: Math.round(a.p) }); }
    if (this.mode === 'ftms') { this._write([0x00]); this._write([0x07]); }
    this._pwBusy = false; this._pwNext = false; this.ergSent = null; this._sendPower();
  }
  /** the trainer's answer to a control point command. A refused ERG target (0x05) or a refused "request control" (0x00) used
   *  to be a console line only, so the app showed 340 W while the trainer stayed where it was (Freddy 20.11.). Now: ask for
   *  control again and send the target once more (at most every 3 s), and tell the ride ('control' event) so it can say so. */
  _onCPResponse(dv) {
    if (dv.byteLength < 3 || dv.getUint8(0) !== 0x80) return;
    const op = dv.getUint8(1), res = dv.getUint8(2);
    if (res === 0x01) { if (op === 0x05 && this.ctlRefused) { this.ctlRefused = null; this.emit('control', { ok: true }); } return; }
    console.warn('FTMS op', op, 'result', res);
    if (op !== 0x05 && op !== 0x00) return;
    const first = !this.ctlRefused; this.ctlRefused = { op, res, at: performance.now() };
    if (first) this.emit('control', { ok: false, op, res });
    if (op === 0x05 && this.erg != null && performance.now() - (this._ctlRetry || -1e9) > 3000) { this._ctlRetry = performance.now();
      this._write([0x00]); this._write([0x07]); this.ergSent = null; if (this._pwBusy) this._pwNext = true; else this._sendPower(); }
  }

  _onIBD(dv) {
    const flags = dv.getUint16(0, true); let o = 2;
    const d = this.data;
    if (!(flags & 0x0001)) { d.speed = dv.getUint16(o, true) / 100 / 3.6; o += 2; }
    if (flags & 0x0002) o += 2;
    if (flags & 0x0004) { d.cadence = dv.getUint16(o, true) / 2; o += 2; }
    if (flags & 0x0008) o += 2;
    if (flags & 0x0010) o += 3;
    if (flags & 0x0020) o += 2;
    if (flags & 0x0040) { d.power = dv.getInt16(o, true); o += 2; }
    if (flags & 0x0080) o += 2;
    if (flags & 0x0100) o += 5;
    if (flags & 0x0200) { const hr = dv.getUint8(o); if (hr) d.hr = hr; o += 1; }
    this.lastData = performance.now(); this._ergCheck();
    this.emit('data', d);
  }

  _onCPM(dv) {
    const flags = dv.getUint16(0, true);
    this.data.power = dv.getInt16(2, true);
    let o = 4;
    if (flags & 0x01) o += 1; if (flags & 0x04) o += 2; if (flags & 0x10) o += 6;
    if (flags & 0x20) {
      const revs = dv.getUint16(o, true), time = dv.getUint16(o + 2, true);
      if (this._crank) {
        const dr = (revs - this._crank.revs + 65536) % 65536, dtm = ((time - this._crank.time + 65536) % 65536) / 1024;
        if (dtm > 0) this.data.cadence = Math.round(dr / dtm * 60);
        else if (performance.now() - this._crank.at > 2500) this.data.cadence = 0;
      }
      if (!this._crank || revs !== this._crank.revs) this._crank = { revs, time, at: performance.now() };
    }
    this.lastData = performance.now(); this._ergCheck();
    this.emit('data', this.data);
  }

  async setSim(sim) {
    // sim: { riderKg, bikeKg, crr, cw }
    this.sim = sim;
    if (this.mode === 'wahoo') {
      const w = Math.round((sim.riderKg + sim.bikeKg) * 100), crr = Math.round(sim.crr * 10000), cw = Math.round(sim.cw * 1000);
      await this._write([0x43, w & 255, w >> 8, crr & 255, crr >> 8, cw & 255, cw >> 8]);
    }
  }

  /** ERG mode: the trainer holds this power whatever the cadence (training programs). null = back to road grade. */
  setPower(watts) {
    if (this.pmOnly) { this.erg = null; return; } // power meter only: never a target to the trainer
    if (!this.cp || !this.connected) { this.erg = watts; return; }
    if (watts == null) { if (this.erg != null) { this.erg = null; this.lastGrade = null; } return; }
    watts = Math.max(0, Math.min(2000, Math.round(watts)));
    const now = performance.now();
    if (watts === this.erg && now - this.lastSend < 5000) return;
    this.erg = watts;
    if (this._pwBusy && now - this.lastSend > WRITE_MS + 1000) this._pwBusy = false; // the write under way never came back: do not wait for it
    // Only the newest target counts (Freddy 20.11.: "420 W, and the trainer needs 30 s"): a ramp asks for a new wattage every
    // frame, each write waits for the trainer's answer, so the old queue ran many seconds behind. Now at most one write is
    // under way and one waits; when the one under way is answered, the newest wattage goes out (never an older one).
    if (this._pwBusy) { this._pwNext = true; return; }
    this._sendPower();
  }
  _sendPower() {
    const watts = this.erg; if (watts == null || !this.cp || !this.connected) { this._pwBusy = false; this._pwNext = false; return; }
    this._pwBusy = true; this._pwNext = false; this.lastSend = performance.now(); this.ergSent = watts;
    const done = () => { this._pwBusy = false; if (this._pwNext && this.erg != null && this.erg !== this.ergSent) this._sendPower(); else this._pwNext = false; };
    const p = this.mode === 'ftms' ? this._write([0x05, watts & 255, (watts >> 8) & 255]) : this.mode === 'wahoo' ? this._write([0x42, watts & 255, watts >> 8]) : null;
    if (p?.then) p.then(done, done); else done();
  }

  /** Send road grade in % (already scaled by difficulty). Rate-limited. */
  setGrade(grade, force = false) {
    if (this.pmOnly || !this.cp || !this.connected || this.erg != null) return;
    grade = Math.max(-20, Math.min(20, grade));
    const now = performance.now();
    if (!force && this.lastGrade !== null && Math.abs(grade - this.lastGrade) < 0.1 && now - this.lastSend < 5000) return;
    if (!force && now - this.lastSend < 900) return;
    this.lastGrade = grade; this.lastSend = now;
    if (this.mode === 'ftms') {
      const g = Math.round(grade * 100), crr = Math.round((this.sim?.crr ?? 0.004) * 10000), cw = Math.round((this.sim?.cw ?? 0.51) * 100);
      this._write([0x11, 0, 0, g & 255, (g >> 8) & 255, crr, cw]);
    } else if (this.mode === 'wahoo') {
      const v = Math.round((Math.max(-1, Math.min(1, grade / 100)) + 1) * 65535 / 2);
      this._write([0x46, v & 255, v >> 8]);
    }
  }
}

/** a heart rate is really coming in right now: from the strap, or from the trainer when a strap is paired to it. 0 = none.
 *  "Connected" alone is not enough: a strap in the drawer stays connected for a while and sends nothing. */
export function heartNow(trainer, strap, now = performance.now()) {
  if (strap?.connected && strap.hr > 0 && now - (strap.lastSeen || 0) < 6000) return strap.hr;
  return trainer?.connected && trainer.data?.hr > 0 && now - (trainer.lastData || 0) < 6000 ? trainer.data.hr : 0;
}

export class HeartRate extends EventTarget {
  constructor() {
    super();
    this._h = { drop: () => this._lost(), hrm: e => this._onHR(e.target.value) };
    this.rj = new Rejoin({ device: () => this.device, open: () => this._open(), wanted: () => !!this.device && !this.closing,
      on: s => { this.rejoining = s === 'lost' || s === 'try'; if (s === 'back') { rememberDevice('hr', this.device); this.dispatchEvent(new CustomEvent('reconnected')); } this.dispatchEvent(new Event('change')); } });
  }
  async connect(all = false) {
    this.closing = false;
    // straps only advertise while worn (moist electrodes) and often hide the HR service in their advert: also match common names
    const names = ['HRM', 'Polar', 'TICKR', 'Wahoo', 'Garmin', 'COOSPO', 'Coospo', 'Magene', 'Suunto', 'Decathlon', 'Kalenji', 'XOSS', 'iGPSPORT', 'H10', 'H9', 'Verity', 'Forerunner', 'fenix', 'Apple Watch', 'Whoop', 'WHOOP', 'Amazfit', 'Scosche', 'Rhythm', 'CooSpo', 'Heart'];
    const dev = await pickDevice(all ? { acceptAllDevices: true, optionalServices: [HRS, BAT] }
      : { filters: [{ services: [HRS] }, ...names.map(namePrefix => ({ namePrefix }))], optionalServices: [HRS, BAT] });
    this.rj.stop(); await new Promise(r => setTimeout(r, 0)); // picked: the old loop ends (a closed list leaves it running)
    this._adopt(dev); this.busy = true; this.dispatchEvent(new Event('change'));
    const t0 = performance.now();
    try {
      try { await this._open(); }
      catch (e) { if (this.device !== dev || this.closing || e.step || performance.now() - t0 > 8000) throw e; // step: our own words (not a strap)
        letGo(dev); await new Promise(r => setTimeout(r, OPEN.pause)); this.rj.stop(); await this._open(); }
    } catch (e) { this.closing = true; this.rj.stop(); this.rejoining = false; letGo(dev); throw e.step ? e : btError('Connecting', e); } // the wrong device picked: no loop behind the message
    finally { this.busy = false; this.dispatchEvent(new Event('change')); }
    rememberDevice('hr', dev);
  }
  /** a strap the site may already open (Chrome getDevices after a reload): no chooser; tries once, then in the background */
  async use(dev, max) {
    if (!dev) return false;
    if (this.device === dev && this.connected) return true;
    this.closing = false; this._adopt(dev);
    try { await this._open(); rememberDevice('hr', dev); return true; } catch { if (this.device === dev && !this.busy && !this.closing && !this.connected) this.rj.start(max); return false; }
  }
  _adopt(dev) {
    if (this.device && this.device !== dev) { this.rj.stop(); try { this.device.removeEventListener('gattserverdisconnected', this._h.drop); } catch {} letGo(this.device); }
    this.device = dev; dev.addEventListener?.('gattserverdisconnected', this._h.drop);
  }
  _onHR(dv) {
    const f = dv.getUint8(0);
    this.hr = f & 1 ? dv.getUint16(1, true) : dv.getUint8(1);
    this.lastSeen = performance.now();
    this.dispatchEvent(new CustomEvent('hr', { detail: this.hr }));
  }
  async _open() {
    const dev = this.device, srv = await gattOpen(dev, () => this.device === dev && !this.closing && (this.busy || this.hr || void this.rj.kick(), true));
    let s;
    try { s = await within(srv.getPrimaryService(HRS), OPEN.setupMs, NO_ANSWER); }
    catch (e) { const lost = e?.name === 'NetworkError' || e?.name === 'TimeoutError'; letGo(dev); if (lost) throw e; // the line broke: not the strap's fault
      throw Object.assign(new Error(`“${dev.name || 'Device'}” sends no heart rate (no heart rate service). On a watch, first turn on “broadcast heart rate”.`), { step: 'Service' }); }
    const c = await s.getCharacteristic(HRM);
    c.addEventListener('characteristicvaluechanged', this._h.hrm);
    await c.startNotifications();
    this.battery = null; // battery level, if the strap tells it: an empty battery is the most common reason a strap vanishes
    try { const b = await (await srv.getPrimaryService(BAT)).getCharacteristic(BATL); this.battery = (await b.readValue()).getUint8(0); } catch {}
    this.dispatchEvent(new Event('change'));
  }
  /** strap dropped (out of range, sweat, battery): keep trying until it is back or disconnected by hand (js/rejoin.js) */
  _lost() {
    this.hr = 0; this.dispatchEvent(new Event('change'));
    if (this.closing || !this.device || this.busy) return;
    this.rj.start();
  }
  /** Reconnect button: try now */
  rejoinNow() { return this.device ? this.rj.kick() : Promise.resolve(false); }
  disconnect(forget = false) { this.closing = true; this.rj.stop(); this.rejoining = false; try { this.device?.gatt?.disconnect(); } catch {} if (forget) forgetDevice('hr'); }
  get connected() { return !!this.device?.gatt?.connected; }
}

/** Bluetooth speed/cadence sensor (Cycling Speed and Cadence service, e.g. Garmin, Wahoo RPM, Magene S3+): cadence for
 *  rides outside (outdoor.html). Emits 'cad' (rpm) and 'speed' (m/s, wheel 2.105 m) and 'change'. */
const CSC = U(0x1816), CSCM = U(0x2a5b);
export class CadenceSensor extends EventTarget {
  constructor() {
    super(); this._h = { drop: () => this._lost(), csc: e => this._on(e.target.value) };
    this.rj = new Rejoin({ device: () => this.device, open: () => this._open(), wanted: () => !!this.device && !this.closing, on: () => this.dispatchEvent(new Event('change')) });
  }
  async connect() {
    this.closing = false;
    const dev = await pickDevice({ filters: [{ services: [CSC] }], optionalServices: [CSC, BAT] });
    if (this.device !== dev) { try { this.device?.removeEventListener('gattserverdisconnected', this._h.drop); } catch {} this.device = dev; dev.addEventListener('gattserverdisconnected', this._h.drop); }
    await this._open();
  }
  async _open() {
    const c = await (await (await this.device.gatt.connect()).getPrimaryService(CSC)).getCharacteristic(CSCM);
    c.addEventListener('characteristicvaluechanged', this._h.csc);
    await c.startNotifications(); this.dispatchEvent(new Event('change'));
  }
  _on(dv) {
    const f = dv.getUint8(0); let o = 1; const now = performance.now();
    if (f & 1) { const rev = dv.getUint32(o, true), t = dv.getUint16(o + 4, true); o += 6;
      if (this._w) { const dr = rev - this._w.rev, dt = ((t - this._w.t + 65536) % 65536) / 1024; if (dt > 0 && dr >= 0 && dr < 100) { this.speed = dr * 2.105 / dt; this._wAt = now; this.dispatchEvent(new CustomEvent('speed', { detail: this.speed })); } }
      this._w = { rev, t }; }
    if (f & 2) { const rev = dv.getUint16(o, true), t = dv.getUint16(o + 2, true);
      if (this._c) { const dr = (rev - this._c.rev + 65536) % 65536, dt = ((t - this._c.t + 65536) % 65536) / 1024;
        if (dt > 0 && dr < 20) { this.cad = Math.round(dr / dt * 60); this._cAt = now; this.dispatchEvent(new CustomEvent('cad', { detail: this.cad })); }
        else if (dr === 0 && now - (this._cAt || 0) > 3000) { this.cad = 0; this.dispatchEvent(new CustomEvent('cad', { detail: 0 })); } }
      this._c = { rev, t }; }
  }
  _lost() { this.cad = 0; this.dispatchEvent(new Event('change')); if (!this.closing && this.device) this.rj.start(); }
  rejoinNow() { return this.device ? this.rj.kick() : Promise.resolve(false); }
  disconnect() { this.closing = true; this.rj.stop(); try { this.device?.gatt?.disconnect(); } catch {} }
  get connected() { return !!this.device?.gatt?.connected; }
}
