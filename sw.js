// RIDEFRAME phone app (handy, outdoor, kraft, pure, profil, aktivitaeten, statistik, remote, body): keeps the app shell offline-ready.
// Network first, so every deploy shows up right away; the cache only answers when there is no connection (out on the bike).
// The 3D world (assets/, audio/, videos), the API and coach/workouts.json (host data, js/coachworkouts.js) are never touched here.
const C = 'rf-shell-v44';
const SHELL = ['js/remotepad.js', 'js/qr.js', 'handy.html', 'training.html', 'workouts.html', 'css/workouts.css', 'js/workoutspage.js', 'js/workoutsources.js', 'js/weekplan.js', 'js/updates.js', 'js/runworkouts.js', 'js/vo2lvl.js', 'css/cards.css', 'css/today.css', 'js/cards.js', 'js/cardlib.js', 'js/cardlayout.js', 'js/today.js', 'js/sleepsync.js', 'js/readiness.js', 'js/insights.js', 'js/ridegain.js', 'js/rejoin.js', 'js/trainernames.js', 'js/eta.js', 'js/planlib.js', 'body.html', 'css/body.css', 'js/body.js', 'js/bodylib.js', 'js/bodycard.js', 'js/bodycomp.js', 'js/healthcard.js', 'js/scaleset.js', 'outdoor.html', 'kraft.html', 'pure.html', 'profil.html', 'aktivitaeten.html', 'statistik.html', 'remote.html', 'css/remote.css', 'js/remote.js', 'js/remotelink.js', 'app.webmanifest', 'css/app.css', 'css/pure.css', 'css/kraft.css', 'css/outdoor.css', 'css/handy.css', 'css/profil.css', 'css/feed.css', 'js/native.js',
  'js/handy.js', 'js/live.js', 'js/feed.js', 'js/statpage.js', 'js/nav.js', 'js/profil.js', 'js/fitness.js', 'js/stats.js', 'js/kraftlib.js', 'js/theme.js', 'js/outdoor.js', 'js/segtrack.js', 'js/sensors.js', 'js/wizpoints.js', 'js/kraft.js', 'js/kraftguide.js', 'js/kraftplayer.js', 'js/quick.js', 'js/watchpair.js', 'js/watchcfg.js', 'js/mcplink.js', 'js/watchfields.js', 'js/watchdraw.js', 'js/pure.js', 'js/numbers.js', 'js/numbers-ui.js', 'css/numbers.css', 'js/db.js', 'js/owner.js', 'js/util.js', 'js/account.js', 'js/trainer.js', 'js/stravaup.js', 'js/workoutlaps.js', 'js/watchtitle.js', 'js/tcx.js', 'js/track.js',
  'js/workouts.js', 'js/padnav.js', 'js/controller.js', 'js/myworkouts.js', 'js/myworkouts-store.js', 'js/myworkouts-ui.js', 'js/wbuilder.js', 'js/coachworkouts.js', 'js/routefit.js', 'css/myworkouts.css', 'js/physics.js', 'js/gears.js', 'js/zwiftclick.js', 'js/sports.js', 'js/actimport.js', 'js/actfile.js', 'js/addact.js', 'js/navroute.js', 'js/navguide.js', 'js/navicons.js', 'js/navui.js', 'js/navapi.js', 'js/polyline.js', 'js/maptiles.js', 'js/routespage.js', 'js/planner.js', 'js/elevation.js', 'js/ebike.js', 'js/ebikeui.js', 'css/nav.css', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'fonts/archivo-latin.woff2', 'img/icon-192.png', 'img/icon-180.png', 'img/icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('rf-') && x !== C && x !== 'rf-tiles-2' && x !== 'rf-navtiles-1').map(x => caches.delete(x)))).then(() => self.clients.claim())); });
const shell = p => /^\/(handy|training|workouts|outdoor|kraft|pure|profil|aktivitaeten|statistik|remote|body)\.html$|^\/app\.webmanifest$|^\/(css|js|fonts|img|vendor\/leaflet)\//.test(p) && !p.startsWith('/js/world/');
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.hostname === 'server.arcgisonline.com') { // map tiles: from cache when seen before, so the map of the home roads works without signal;
    // first the tiles loaded ahead along a route (js/navapi.js preloadTiles, cache rf-navtiles-1 = js/maptiles.js NAV_CACHE)
    e.respondWith(caches.open('rf-tiles-2').then(async c => (await caches.open('rf-navtiles-1').then(n => n.match(r.url)).catch(() => null)) || (await c.match(r)) || fetch(r).then(res => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()).then(() => trim(c)); return res; })));
    return;
  }
  if (u.origin !== location.origin || !shell(u.pathname)) return;
  e.respondWith(fetch(r).then(res => { if (res.ok) caches.open(C).then(c => c.put(r, res.clone())); return res; }).catch(() => caches.match(r, { ignoreSearch: true })));
});
let trimming = false;
async function trim(c) { if (trimming) return; trimming = true; try { const k = await c.keys(); if (k.length > 4000) for (const x of k.slice(0, 800)) await c.delete(x); } catch {} trimming = false; }
