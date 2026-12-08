# Highland Crossing: adds what the 3D world needs to the route JSON from build_track.py (run once after every rebuild).
#   python3 tools/highlands/augment.py <track.json> <track.bin> <osm glenfinnan.json> <out.json> [<copernicus dir> [<route cfg.json>]]
# Without a route cfg it builds route A (Highland Crossing) as before. With one (routes B and C, the Loch Leven and Northumberland
# loops), the railway is left out unless cfg "rail" is true, and the stretches, set pieces (lat/lon) and the world settings
# ("world", "hl": see js/world/highlands.js CFG) come from the cfg.
# Adds (all world metres: x east, z south, relative to the route start, like "route"):
#   lakes     inland lochs above sea level (flat DEM plateaus): water surface level + shore polygon
#   sea_fill  flat low lochs (Loch Shiel, 2-3 m) drawn as sea: polygons whose DEM is lowered below 0 at load time
#   rail      the West Highland Railway (OSM, railway=rail, main line) from the west edge to Fort William station,
#             resampled to 5 m: [x, z, top of rail m, flag] flag 0 ground, 1 bridge, 2 viaduct, 3 road crossing
#   stretches names of the open road between the villages (HUD segment names)
#   setpieces fixed spots (castle on the Loch Shiel shore, monument, station, owlery ...): {x, z, y, yaw}
# Stdlib + numpy + scipy + matplotlib + pyproj.
import sys, json, math
import numpy as np
from scipy import ndimage as nd
from pyproj import Transformer
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt

src, binf, osmf, out = sys.argv[1:5]
cop_dir = sys.argv[5] if len(sys.argv) > 5 and sys.argv[5] != '-' else None  # Copernicus GLO-30 tiles (*.npy, see fix_water) -> also writes <out>.bin
CFG = json.load(open(sys.argv[6])) if len(sys.argv) > 6 else None  # routes B, C
J = json.load(open(src)); n = J['n']; PIX = J['pixel_m']
H = np.fromfile(binf, '<u2').reshape(n, n).astype(np.float32) / 10
W, N = J['grid_west_m'], J['grid_north_m']; e0, n0 = J['start_utm']
tf = Transformer.from_crs('EPSG:4326', 'EPSG:326%02d' % (30 if J.get('utm_lon0', 15) == -3 else 33), always_xy=True)
inv = Transformer.from_crs('EPSG:326%02d' % (30 if J.get('utm_lon0', 15) == -3 else 33), 'EPSG:4326', always_xy=True)

# ---------------- water fix ----------------
# The Terrain Tiles (Terrarium, OS Terrain 50 in GB) fill the sea lochs Loch Eil, upper Loch Linnhe and Loch Leven with smooth
# interpolated sheets 40-80 m high behind a staircase shore. Copernicus GLO-30 (AWS open data, Copernicus_DSM_COG_10_N56_00_W00x)
# has the sea at 0: where it says sea, the grid becomes sea; where the tiles overshoot it by > 12 m on low land, its height is used.
# The road corridor (flattened by build_track.py) is never touched.
def fix_water():
    global H
    tiles = {}
    import glob, os
    for f in glob.glob(os.path.join(cop_dir, '*.npy')):
        b = os.path.basename(f); la = int(b[1:3]) * (1 if b[0] == 'N' else -1); lo = int(b[8:11]) * (-1 if b[7] == 'W' else 1)
        tiles[(la, lo)] = np.load(f)
    C = np.full((n, n), np.nan, np.float32)
    cols = W + (np.arange(n) + 0.5) * PIX
    for r0 in range(0, n, 256):
        rows = N - (np.arange(r0, min(n, r0 + 256)) + 0.5) * PIX
        ee, nn = np.meshgrid(cols, rows); lo, la = inv.transform(ee.ravel(), nn.ravel()); out = np.full(lo.shape, np.nan)
        for (tla, tlo), A in tiles.items():
            h, w = A.shape; m = (la >= tla) & (la < tla + 1) & (lo >= tlo) & (lo < tlo + 1)
            if not m.any(): continue
            c = (lo[m] - tlo) * w - 0.5; r = (tla + 1 - la[m]) * h - 0.5
            c = np.clip(c, 0, w - 1.001); r = np.clip(r, 0, h - 1.001); i = r.astype(int); j = c.astype(int); u = c - j; v = r - i
            out[m] = A[i, j] * (1 - u) * (1 - v) + A[i, j + 1] * u * (1 - v) + A[i + 1, j] * (1 - u) * v + A[i + 1, j + 1] * u * v
        C[r0:r0 + 256] = out.reshape(-1, n)
    have = ~np.isnan(C)
    # road corridor: within 25 m of the route (pixel distance)
    mask = np.zeros((n, n), bool)
    rc = ((R[:, 0] + e0 - W) / PIX).astype(int); rr = ((N - (n0 - R[:, 1])) / PIX).astype(int); ok = (rc >= 0) & (rc < n) & (rr >= 0) & (rr < n)
    mask[rr[ok], rc[ok]] = True
    road = nd.distance_transform_edt(~mask) * PIX < 25
    sea = have & (C <= (CFG or {}).get('sea_max', 0.3)) & ~road  # cfg sea_max: upper Loch Leven sits at 0.5 in GLO-30
    sea = nd.binary_opening(sea, iterations=1)
    over = have & ~sea & ~road & (C < 25) & (H - C > 12)
    before = H.copy()
    H = np.where(sea, 0, np.where(over, np.maximum(C, 0.8), H)).astype(np.float32)
    print('water fix: sea', int(sea.sum()), 'px set to 0 (was > 1 m:', int((sea & (before > 1)).sum()), '), overshoot fixed', int(over.sum()), 'px')
def world(lat, lon):
    E, Nn = tf.transform(lon, lat); return E - e0, n0 - Nn
def dem(x, z):  # bilinear, pixel centres
    c = (x + e0 - W) / PIX - 0.5; r = (N - (n0 - z)) / PIX - 0.5
    c = min(max(c, 0), n - 2.001); r = min(max(r, 0), n - 2.001); i, j = int(r), int(c); u, v = c - j, r - i
    return float(H[i, j] * (1 - u) * (1 - v) + H[i, j + 1] * u * (1 - v) + H[i + 1, j] * (1 - u) * v + H[i + 1, j + 1] * u * v)
R = np.array(J['route'], float); cum = np.r_[0, np.cumsum(np.hypot(*np.diff(R, axis=0).T))]; ELE = np.array(J['ele'])
def near_route(x, z):
    d = np.hypot(R[:, 0] - x, R[:, 1] - z); k = int(d.argmin()); return float(cum[k]), float(d[k]), k
if cop_dir: fix_water()
px2w = lambda c, r: ((W + (c + 0.5) * PIX) - e0, n0 - (N - (r + 0.5) * PIX))

# ---------------- lochs: flat plateaus of the DEM ----------------
Hd = (H * 10).astype(np.int32)
flat = (nd.maximum_filter(Hd, 3) == nd.minimum_filter(Hd, 3)) & (Hd > 0)
flat = nd.binary_opening(flat, iterations=1)
lab, k = nd.label(flat); sizes = nd.sum(flat, lab, range(1, k + 1))
lakes, sea_fill = [], []
def simplify(P, tol):  # Douglas-Peucker
    if len(P) < 3: return P
    a, b = np.array(P[0]), np.array(P[-1]); ab = b - a; L = np.hypot(*ab) or 1e-9
    d = [abs(ab[0] * (p[1] - a[1]) - ab[1] * (p[0] - a[0])) / L for p in P[1:-1]]; i = int(np.argmax(d)) + 1
    return simplify(P[:i + 1], tol)[:-1] + simplify(P[i:], tol) if d[i - 1] > tol else [P[0], P[-1]]
for lid in np.argsort(-sizes):
    if sizes[lid] < 250: break
    m = lab == lid + 1; rr, cc = np.nonzero(m); lvl = Hd[rr[0], cc[0]] / 10
    cx, cz = px2w(cc.mean(), rr.mean())
    dmin = min(np.hypot(R[::20, 0] - px2w(c, r)[0], R[::20, 1] - px2w(c, r)[1]).min() for r, c in zip(rr[::max(1, len(rr) // 60)], cc[::max(1, len(cc) // 60)]))
    if dmin > 9000: continue  # out of sight
    r0, r1, c0, c1 = rr.min() - 2, rr.max() + 3, cc.min() - 2, cc.max() + 3
    sub = nd.binary_fill_holes(m[max(0, r0):r1, max(0, c0):c1]).astype(float)
    cs = plt.contour(np.arange(max(0, c0), min(n, c1)), np.arange(max(0, r0), min(n, r1)), sub, levels=[0.5]); plt.close()
    paths = cs.allsegs[0]
    if not paths: continue
    P = max(paths, key=len)
    poly = [list(map(lambda v: round(v, 1), px2w(c, r))) for c, r in P]
    far = max(range(len(poly)), key=lambda i: math.hypot(poly[i][0] - poly[0][0], poly[i][1] - poly[0][1]))  # closed ring: two halves
    poly = simplify(poly[:far + 1], 6.0)[:-1] + simplify(poly[far:] + [poly[0]], 6.0)[:-1]
    if len(poly) < 4: continue
    entry = {'level': round(float(lvl), 1), 'shore': poly, 'area_m2': int(sizes[lid] * PIX * PIX)}
    (sea_fill if lvl <= 3.0 else lakes).append(entry)
if CFG is not None and CFG.get('lakes') is False: lakes = []  # lowland: flat DEM plateaus are fields and quarries, not lochs
print('lakes', [(l['level'], l['area_m2'], len(l['shore'])) for l in lakes]); print('sea_fill', [(l['level'], l['area_m2']) for l in sea_fill])

# ---------------- railway ----------------
rail = None
if CFG is None or CFG.get('rail'):
    osm = json.load(open(osmf))['elements']
    nodes = {e['id']: (e['lat'], e['lon']) for e in osm if e['type'] == 'node'}
    ways = [e for e in osm if e['type'] == 'way' and e.get('tags', {}).get('railway') == 'rail' and not e['tags'].get('service')
            and (e['tags'].get('name') == 'West Highland Line' or e['tags'].get('usage') == 'branch')]
    G = {}
    for w in ways:
        fl = {'viaduct': 2}.get(w['tags'].get('bridge'), 1 if w['tags'].get('bridge') else 0)
        for a, b in zip(w['nodes'], w['nodes'][1:]):
            G.setdefault(a, []).append((b, fl)); G.setdefault(b, []).append((a, fl))
    NW = {i: world(*nodes[i]) for i in G}
    inside = lambda p: -3500 < p[0] < 33000 and -9000 < p[1] < 30000
    start = min((i for i in G if inside(NW[i])), key=lambda i: NW[i][0])  # westmost node in sight (towards Mallaig)
    fw = world(56.8205, -5.1062)  # Fort William station
    goal = min(G, key=lambda i: math.hypot(NW[i][0] - fw[0], NW[i][1] - fw[1]))
    prev = {start: None}; q = [start]
    while q:
        a = q.pop(0)
        if a == goal: break
        for b, fl in G[a]:
            if b not in prev: prev[b] = (a, fl); q.append(b)
    path = []; a = goal
    while a is not None: p = prev[a]; path.append((a, p[1] if p else 0)); a = p[0] if p else None
    path.reverse()
    pts = [(NW[i][0], NW[i][1], fl) for i, fl in path]
    # resample to 5 m
    seg = np.hypot(np.diff([p[0] for p in pts]), np.diff([p[1] for p in pts])); sc = np.r_[0, np.cumsum(seg)]; LR = sc[-1]
    S = np.arange(0, LR, 5.0); xs = np.interp(S, sc, [p[0] for p in pts]); zs = np.interp(S, sc, [p[1] for p in pts])
    k = np.clip(np.searchsorted(sc, S, side='right'), 1, len(pts) - 1); fl = np.array([pts[i][2] for i in k])
    fl = np.array([max(fl[max(0, i - 1):i + 2]) for i in range(len(fl))])  # bridges a sample longer at both ends
    g = np.array([dem(x, z) for x, z in zip(xs, zs)])
    # formation: smoothed ground (median 150 m, then 2x moving average +-60 m), bridges bridged linearly
    gm = nd.median_filter(np.where(fl > 0, np.nan, g), size=31, mode='nearest')
    gm = np.where(np.isnan(gm), g, gm)
    top = gm.copy()
    br = fl > 0; i = 0
    while i < len(top):
        if br[i]:
            j = i
            while j < len(top) and br[j]: j += 1
            a = max(0, i - 3); b = min(len(top) - 1, j + 2); top[a:b + 1] = np.interp(np.arange(a, b + 1), [a, b], [gm[a], gm[b]]); i = j
        else: i += 1
    for _ in range(2): top = nd.uniform_filter1d(top, 25, mode='nearest')
    top = np.maximum(top, 1.2)  # never in the sea
    top += 0.3
    # road crossings: rail within 7 m of the road centre
    for i in range(len(xs)):
        dr, dd, kk = near_route(xs[i], zs[i])
        if dd < 7.5: fl[i] = 3
    rail = [[round(float(x), 1), round(float(z), 1), round(float(y), 2), int(f)] for x, z, y, f in zip(xs, zs, top, fl)]
    vi = [i for i, f in enumerate(fl) if f == 2]
    print('rail', len(rail), 'pts', round(LR), 'm; viaduct', len(vi) * 5, 'm, top', round(float(top[vi].mean()), 1) if vi else '-', 'ground min', round(float(g[vi].min()), 1) if vi else '-')
    print('rail crossings at', [round(near_route(xs[i], zs[i])[0]) for i in range(len(xs)) if fl[i] == 3][::4])

# ---------------- sea side (build_track's own test misses most of Loch Eil / Loch Linnhe) ----------------
# sea within 400 m beside the road (DEM 0 or a low loch drawn as sea): -1 left, 1 right, 0 none or both
side = []
low = lambda x, z: dem(x, z) < (0.5 if not sea_fill else 3.0)
for k in range(len(R)):
    a, b = max(0, k - 3), min(len(R) - 1, k + 3); tx, tz = R[b] - R[a]; l = math.hypot(tx, tz) or 1; tx, tz = tx / l, tz / l
    rx, rz = -tz, tx  # right of travel (x east, z south)
    wet = lambda sg: sum(low(R[k, 0] + sg * rx * o, R[k, 1] + sg * rz * o) for o in (60, 120, 200, 300, 400))
    L_, R_ = wet(-1), wet(1)
    side.append(0 if (L_ < 2 and R_ < 2) or abs(L_ - R_) < 2 else (-1 if L_ > R_ else 1))
side = [int(v) for v in np.round(nd.median_filter(np.array(side, float), size=31, mode='nearest'))]
J['sea_side'] = side; J['sea_side_note'] = 'recomputed by tools/highlands/augment.py: sea within 400 m, -1 left, 1 right, 0 none or both'
print('sea side share', round(sum(v != 0 for v in side) / len(side), 2))

if CFG is not None:  # routes B, C: stretches by road distance, set pieces at their real lat/lon, facing the nearest road point
    stretches = CFG.get('stretches', [])
    sp = {}
    for nm, v in CFG.get('setpieces', {}).items():
        v = v if isinstance(v, dict) else {'lat': v[0], 'lon': v[1]}
        x, z = world(v['lat'], v['lon']); dr, dd, kk = near_route(x, z)
        e = {'x': round(x, 1), 'z': round(z, 1), 'y': round(dem(x, z), 2), 'd': round(dr), 'off_m': round(dd, 1), 'yaw': round(math.atan2(R[kk, 0] - x, R[kk, 1] - z), 3)}
        for k2 in v:
            if k2 not in ('lat', 'lon'): e[k2] = v[k2]
        sp[nm] = e
    print('setpieces', {k: (v['d'], v['off_m']) for k, v in sp.items()})
else:
    # ---------------- names of the open stretches ----------------
    stretches = [
        {'name': 'Loch Shiel and Glenfinnan', 'from_m': 0, 'to_m': 2600},
        {'name': 'Along Loch Eil', 'from_m': 2600, 'to_m': 19000},
        {'name': 'Banavie and the Caledonian Canal', 'from_m': 21000, 'to_m': 25500},
        {'name': 'Loch Linnhe shore', 'from_m': 28000, 'to_m': 40700},
        {'name': 'Corran Narrows to Loch Leven', 'from_m': 42200, 'to_m': 47300},
        {'name': 'Ballachulish Bridge', 'from_m': 47300, 'to_m': 47750},
        {'name': 'Glen Coe', 'from_m': 53800, 'to_m': 64500},
        {'name': 'Pass of Glen Coe', 'from_m': 60500, 'to_m': 64500},
        {'name': 'Rannoch Moor', 'from_m': 64500, 'to_m': 71000},
    ]

    # ---------------- set pieces ----------------
    sp = {}
    vx, vz = world(56.8765, -5.4318); sp['viaduct'] = {'x': round(vx, 1), 'z': round(vz, 1)}
    mx, mz = world(56.8695, -5.4380); sp['monument'] = {'x': round(mx, 1), 'z': round(mz, 1), 'y': round(dem(mx, mz), 2)}
    # castle: a shore promontory on the west side of Loch Shiel, 1.5-3 km SW of the viaduct, seen from the start
    shiel = max(sea_fill, key=lambda l: l['area_m2']) if sea_fill else None
    best = None
    if shiel:
        for (sx, sz) in shiel['shore']:
            dv = math.hypot(sx - vx, sz - vz); ang = math.degrees(math.atan2(sx - vx, -(sz - vz)))  # bearing from north
            if not (1500 < dv < 3200 and 185 < (ang % 360) < 265): continue
            # promontory: water on many sides within 120 m; land behind (west) rising
            wet = sum(dem(sx + 120 * math.cos(a), sz + 120 * math.sin(a)) < 2.6 for a in np.linspace(0, 2 * math.pi, 16, endpoint=False))
            rise = dem(sx - 250, sz) - dem(sx, sz)
            ds = math.hypot(sx, sz)
            score = wet * 2 + min(rise, 60) / 15 - abs(ds - 2400) / 600
            if best is None or score > best[0]: best = (score, sx, sz, wet, rise)
    if best:
        _, cx_, cz_, wet, rise = best
        yaw = math.atan2(-cx_, -cz_)  # local +Z (gate) towards the start of the route across the water
        sp['castle'] = {'x': round(cx_, 1), 'z': round(cz_, 1), 'y': 0.0, 'yaw': round(yaw, 3), 'far_lod_m': 600}
        print('castle', sp['castle'], 'wet', wet, 'rise', round(rise), 'dist to start', round(math.hypot(cx_, cz_)))
    st = world(56.8724, -5.4497); sp['station'] = {'x': round(st[0], 1), 'z': round(st[1], 1)}
    for nm, la, lo in [('glencoe_village', 56.6830, -5.1010), ('kinlocheil', 56.8560, -5.3330), ('kingshouse', 56.6655, -4.8540)]:
        x, z = world(la, lo); sp[nm] = {'x': round(x, 1), 'z': round(z, 1), 'd': round(near_route(x, z)[0])}
J['lakes'] = [{'level': l['level'], 'shore': l['shore']} for l in lakes]
J['sea_fill'] = [l['shore'] for l in sea_fill]
if rail: J['rail'] = rail
J['stretches'] = stretches; J['setpieces'] = sp
if CFG is not None:
    for k2 in ('world', 'hl', 'loop'):
        if k2 in CFG: J[k2] = CFG[k2]
J['augment_note'] = 'lakes, sea_fill, rail, stretches, setpieces: tools/highlands/augment.py (RIDEFRAME); rail © OpenStreetMap contributors (ODbL)'
json.dump(J, open(out, 'w'), separators=(',', ':'), ensure_ascii=False)
if cop_dir:
    # lochs above the sea: bed 1.5 m under the water surface (the lake mesh sits at the level); low flat lochs become sea
    Hw = H.copy()
    import matplotlib.path as mpath
    for L, sink in [(l, 1.5) for l in lakes] + [(l, None) for l in sea_fill]:
        P = np.array(L['shore']); c = (P[:, 0] + e0 - W) / PIX - 0.5; r = (N - (n0 - P[:, 1])) / PIX - 0.5
        c0, c1, r0, r1 = int(max(0, c.min())), int(min(n - 1, c.max() + 1)), int(max(0, r.min())), int(min(n - 1, r.max() + 1))
        cc, rr = np.meshgrid(np.arange(c0, c1 + 1), np.arange(r0, r1 + 1)); inside = mpath.Path(np.c_[c, r]).contains_points(np.c_[cc.ravel(), rr.ravel()]).reshape(cc.shape)
        sub = Hw[r0:r1 + 1, c0:c1 + 1]; flatv = np.abs(sub - L['level']) < 0.35
        sub[inside & flatv] = 0 if sink is None else L['level'] - sink
    (np.round(np.clip(Hw, 0, 6553) * 10).astype('<u2')).tofile(out.replace('.json', '.bin'))
    print('wrote', out.replace('.json', '.bin'))
print('wrote', out)
