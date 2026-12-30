// A heart rate strap for the Playwright tests, on top of the fake Bluetooth of tools/indoortest-ui.cjs (same page, addInitScript):
// __strap.bpm = 0 is a strap that is connected but not worn (no beats); __strap.off() drops the link and it does not come back.
function fakeStrap() {
  const L = n => `0000${n.toString(16)}-0000-1000-8000-00805f9b34fb`, s = window.__strap = { bpm: 0, gone: false }, dev = new EventTarget(); dev.id = 'hr1'; dev.name = 'TICKR FAKE';
  const chr = new EventTarget(); chr.startNotifications = async () => chr;
  dev.gatt = { connected: false, async connect() { if (s.gone) throw new DOMException('gone', 'NetworkError'); this.connected = true; return this; }, disconnect() { if (!this.connected) return; this.connected = false; dev.dispatchEvent(new Event('gattserverdisconnected')); },
    async getPrimaryService(u) { if (!String(u).includes('180d') && u !== 0x180d && u !== 'heart_rate') throw new DOMException('no', 'NotFoundError'); return { getCharacteristic: async () => chr }; } };
  s.off = () => { s.gone = true; dev.gatt.disconnect(); }; s.asked = 0;
  setInterval(() => { if (!dev.gatt.connected || !s.bpm) return; chr.value = new DataView(Uint8Array.of(0, s.bpm).buffer); chr.dispatchEvent(new Event('characteristicvaluechanged')); }, 500);
  const bt = navigator.bluetooth, old = bt.requestDevice.bind(bt);
  bt.requestDevice = async o => { const t = JSON.stringify(o); if (/180d|heart_rate|"HRM"|TICKR/.test(t) || (o.filters || []).some(f => (f.services || []).includes(0x180d))) { s.asked++; s.gone = false; return dev; } return old(o); };
}
module.exports = `(${fakeStrap})();`;
