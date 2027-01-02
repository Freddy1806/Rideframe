# Build a RIDEFRAME real-track JSON (+ DEM .bin) for routes B and C. Same pipeline and format as build_track.py (route A),
# generalised: OSM files, DEMs, places, road costs and waypoints come from a config file; loops are closed (route end = start,
# elevation smoothed with wrap-around so the lap seam has no step).
#   python3 build_bc.py <cfg.json> <outdir>
# cfg: { id, name, osm: [..], dems: [..], waypoints: [[lat, lon], ...], loop: bool, pixel_m, places: [{name, type, lat, lon, r}],
#        cost: {highway: factor}, avoid_ways: [osm way id ...] }
import sys, json, math, os
import numpy as np, networkx as nx
from scipy.spatial import cKDTree
from scipy.ndimage import median_filter, distance_transform_edt
from pyproj import Transformer
sys.path.insert(0, '/home/user/hw/scripts')
from route import hav, DEM

cfg = json.load(open(sys.argv[1])); OUT = sys.argv[2]; os.makedirs(OUT, exist_ok=True)
ID, NAME, PIX, LOOP = cfg['id'], cfg['name'], float(cfg.get('pixel_m', 10)), bool(cfg.get('loop'))
OK = {'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'trunk', 'primary_link', 'secondary_link', 'trunk_link', 'tertiary_link'}
COST = {'residential': 3, 'unclassified': 1.6, 'tertiary': 1.15, **cfg.get('cost', {})}
AVOID = set(cfg.get('avoid_ways', []))

# ---------------- graph (cost-weighted: main roads preferred, housing-estate streets expensive) ----------------
nodes = {}; ways = []
for fn in cfg['osm']:
    for e in json.load(open(fn))['elements']:
        if e['type'] == 'node': nodes[e['id']] = (e['lat'], e['lon'])
        elif e['type'] == 'way' and e.get('tags', {}).get('highway') in OK and e['id'] not in AVOID: ways.append(e)
G = nx.Graph(); seen = set()
for w in ways:
    if w['id'] in seen: continue
    seen.add(w['id']); t = w['tags']
    if t.get('access') in ('private', 'no') or t.get('bicycle') == 'no': continue
    k = COST.get(t['highway'], 1.0) * cfg.get('ref_cost', {}).get(t.get('ref', ''), 1.0)
    for a, b in zip(w['nodes'], w['nodes'][1:]):
        if a in nodes and b in nodes:
            L = hav(nodes[a], nodes[b])
            G.add_edge(a, b, length=L, cost=L * k, wid=w['id'], name=t.get('name', ''), ref=t.get('ref', ''), bridge='bridge' in t and t['bridge'] != 'no',
                       tunnel='tunnel' in t and t['tunnel'] != 'no', hw=t['highway'], bname=t.get('bridge:name', ''))
G = G.subgraph(max(nx.connected_components(G), key=len)).copy()
ids = [i for i in G.nodes if any(G[i][j]['hw'] != 'residential' for j in G[i])]  # waypoints snap to main roads only
lat0 = cfg['waypoints'][0][0]
tree = cKDTree([(nodes[i][0], nodes[i][1] * math.cos(math.radians(lat0))) for i in ids])
snap = [ids[tree.query((la, lo * math.cos(math.radians(lat0))))[1]] for la, lo in cfg['waypoints']]
path = [snap[0]]
for a, b in zip(snap, snap[1:]): path += nx.shortest_path(G, a, b, weight='cost')[1:]
# report re-used edges (out-and-back spurs) and housing-estate share
used = {}
for a, b in zip(path, path[1:]): used[frozenset((a, b))] = used.get(frozenset((a, b)), 0) + 1
rep = sum(G[a][b]['length'] for e, c in used.items() if c > 1 for a, b in [tuple(e)])
res = sum(G[a][b]['length'] for a, b in zip(path, path[1:]) if G[a][b]['hw'] == 'residential')
print('re-used road m', round(rep), ' residential m', round(res))

# ---------------- resample to 10 m ----------------
pts = [nodes[p] for p in path]; d = [0]
for a, b in zip(path, path[1:]): d.append(d[-1] + G[a][b]['length'])
L = d[-1]; step = 10.0
if LOOP: step = L / round(L / 10)  # an exact number of 10 m-ish steps: the last point is the first again
out = []; fl = []; k = 0
for s in np.arange(0, L + 1e-6, step):
    while k < len(d) - 2 and d[k + 1] < s: k += 1
    t = min(1, (s - d[k]) / max(1e-9, d[k + 1] - d[k])); a, b = pts[k], pts[k + 1]
    out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)); e = G[path[k]][path[k + 1]]
    fl.append((e['bridge'], e['tunnel'], e['ref'] or e['name'], e['name'], e['bname'], e['hw']))
if LOOP: out[-1] = out[0]
pts = out; NP = len(pts)
dems = [DEM(p) for p in cfg['dems']]
def repair(D):
    # broken source columns / rows (glencoe_z14 has two columns at x 3953-3954, ~25 % too low over the whole tile height: a 150 m
    # groove across Glen Coe and the hills south of Loch Leven): a column that differs from its neighbours by > 10 m on most rows
    # is replaced by interpolating across it (runs of up to 3 columns)
    M = D.M; fixed = []
    for axis in (1, 0):
        A = M if axis == 1 else M.T
        for _ in range(3):
            d = np.abs(A[:, 1:-1] - (A[:, :-2] + A[:, 2:]) / 2); frac = np.nanmean(d > 10, axis=0)
            bad = np.nonzero(frac > 0.5)[0] + 1
            if not len(bad): break
            for c in bad:
                a, b = c - 1, c + 1
                while b in bad: b += 1
                while a in bad: a -= 1
                if a < 0 or b >= A.shape[1]: continue
                for k in range(a + 1, b): A[:, k] = A[:, a] + (A[:, b] - A[:, a]) * (k - a) / (b - a)
                fixed.append(('col' if axis == 1 else 'row', int(c)))
    if fixed: print('repaired source DEM lines', fixed)
for D in dems: repair(D)

# ---------------- elevation profile ----------------
ele = []
for la, lo in pts:
    v = None
    for D in dems:
        v = D.h(la, lo)
        if v is not None: break
    ele.append(np.nan if v is None else v)
ele = np.array(ele, float); raw = ele.copy()
br = np.array([f[0] or f[1] for f in fl]); ele[br] = np.nan
idx = np.arange(NP); good = ~np.isnan(ele); ele = np.interp(idx, idx[good], ele[good])
mode = 'wrap' if LOOP else 'nearest'
if LOOP: ele = ele[:-1]  # the seam point twice would weigh double
ele = median_filter(ele, size=31, mode=mode)
for _ in range(2):
    kk = 21; ele = np.convolve(np.pad(ele, kk // 2, mode='wrap' if LOOP else 'edge'), np.ones(kk) / kk, 'valid')
if LOOP: ele = np.r_[ele, ele[0]]
ele = np.maximum(ele, 1.0)

# ---------------- grid ----------------
tf = Transformer.from_crs('EPSG:4326', 'EPSG:32630', always_xy=True); inv = Transformer.from_crs('EPSG:32630', 'EPSG:4326', always_xy=True)
E, N = tf.transform([q[1] for q in pts], [q[0] for q in pts]); E = np.array(E); N = np.array(N)
e0, n0 = float(E[0]), float(N[0])
n = 4096; size = n * PIX; cx = (E.min() + E.max()) / 2; cy = (N.min() + N.max()) / 2
assert E.max() - E.min() < size - 2000 and N.max() - N.min() < size - 2000, 'route does not fit grid'
west = cx - size / 2; north = cy + size / 2
cols = west + (np.arange(n) + 0.5) * PIX; rows = north - (np.arange(n) + 0.5) * PIX
H = np.zeros((n, n), np.float32)
for r0 in range(0, n, 256):
    ee, nn = np.meshgrid(cols, rows[r0:r0 + 256]); lo, la = inv.transform(ee.ravel(), nn.ravel())
    o = np.full(la.shape, np.nan)
    for D in dems:
        m = np.isnan(o)
        if not m.any(): break
        nz = 2 ** D.z; X = ((lo[m] + 180) / 360 * nz - D.x0) * 256 - 0.5; Y = ((1 - np.arcsinh(np.tan(np.radians(la[m]))) / np.pi) / 2 * nz - D.y0) * 256 - 0.5
        ok = (X >= 0) & (Y >= 0) & (X < D.M.shape[1] - 1) & (Y < D.M.shape[0] - 1); i = np.floor(Y[ok]).astype(int); j = np.floor(X[ok]).astype(int); fx = X[ok] - j; fy = Y[ok] - i
        v = D.M[i, j] * (1 - fx) * (1 - fy) + D.M[i, j + 1] * fx * (1 - fy) + D.M[i + 1, j] * (1 - fx) * fy + D.M[i + 1, j + 1] * fx * fy
        tmp = o[m]; tmp[ok] = v; o[m] = tmp
    H[r0:r0 + 256] = np.nan_to_num(o, nan=0).reshape(-1, n)
H = np.clip(H, 0, 6553); H[H < 0.8] = 0
# road corridor: DEM flattened to the smoothed road profile (cut / fill), not on bridges and tunnels
rc = ((E - west) / PIX).astype(int); rr = ((north - N) / PIX).astype(int)
mask = np.zeros((n, n), bool); tgt = np.zeros((n, n), np.float32)
for k in range(NP):
    if br[k]: continue
    mask[rr[k], rc[k]] = True; tgt[rr[k], rc[k]] = ele[k]
dist, (ir, ic) = distance_transform_edt(~mask, return_indices=True)
w = np.clip(1 - (dist * PIX - 6) / 40, 0, 1)
H = np.where(w > 0, H * (1 - w) + tgt[ir, ic] * w, H)
(np.round(H * 10).astype('<u2')).tofile(f'{OUT}/{ID}.bin')

# ---------------- lists ----------------
def ranges(mask):
    o = []; s = None
    for k, v in enumerate(mask):
        if v and s is None: s = k
        if not v and s is not None: o.append([round(s * step), round(k * step)]); s = None
    if s is not None: o.append([round(s * step), round(len(mask) * step)])
    return o
bridges = [r for r in ranges([f[0] for f in fl]) if r[1] - r[0] >= 20]; tunnels = ranges([f[1] for f in fl])
names = []
for (a, b) in bridges:
    k = int((a + b) / 2 / step); f = fl[k]; names.append(f[4] or (f[3] if 'ridge' in (f[3] or '') else '') or 'Bridge')
roads = []
for k, f in enumerate(fl):
    if roads and roads[-1]['name'] == f[2]: roads[-1]['to_m'] = round(k * step)
    else: roads.append({'ref': '', 'name': f[2], 'from_m': round(k * step), 'to_m': round(k * step)})
places = []
for pl in cfg['places']:
    dd = np.array([hav((pl['lat'], pl['lon']), q) for q in pts]); r = pl.get('r', 450)
    # every separate pass within 700 m (a loop passes its start village at the start and again at the finish)
    near = dd < 700; k = 0; passes = []
    while k < NP:
        if not near[k]: k += 1; continue
        j = k
        while j < NP and near[j]: j += 1
        passes.append(k + int(np.argmin(dd[k:j]))); k = j
    best = min(passes, key=lambda c: dd[c]) if passes else None
    for c in passes:  # every close pass (a loop passes its start village at the start and again at the finish); a far one only if it is the only one
        if c != best and dd[c] > 450: continue
        places.append({'name': pl['name'], 'type': pl['type'], 'from_m': max(0, round(c * step) - r), 'to_m': min(int(L), round(c * step) + r), 'closest_m': int(dd[c])})
places.sort(key=lambda p: p['from_m'])
# merge overlaps of the same place (start + finish of a loop stay apart: they are kilometres apart along the road)
def st_(ele):
    dz = np.diff(ele); g200 = (ele[20:] - ele[:-20]) / (20 * step) * 100
    return dict(ascent_m=int(dz[dz > 0].sum()), descent_m=int(-dz[dz < 0].sum()), max_grade=round(float(g200.max()), 1), min_grade=round(float(g200.min()), 1))
st = st_(ele); g10 = np.abs(np.diff(ele)) / step * 100
J = {'name': NAME, 'file': f'{ID}.bin', 'n': n, 'pixel_m': PIX, 'size_m': size, 'crs': 'EPSG:32630 (UTM 30N)', 'utm_lon0': -3,
     'grid_west_m': round(west, 1), 'grid_north_m': round(north, 1),
     'format': 'Uint16 little-endian, decimetres, sea = 0, row 0 = north, column 0 = west; pixel (c,r) centre = (grid_west_m+(c+0.5)*pixel_m, grid_north_m-(r+0.5)*pixel_m)',
     'start_px': [round((e0 - west) / PIX - 0.5, 2), round((north - n0) / PIX - 0.5, 2)], 'start_utm': [round(e0, 1), round(n0, 1)],
     'start_lonlat': [round(pts[0][1], 6), round(pts[0][0], 6)], 'end_lonlat': [round(pts[-1][1], 6), round(pts[-1][0], 6)], 'route_step_m': round(step, 4),
     **({'loop': True} if LOOP else {}),
     'route': [[round(float(x - e0), 1), round(float(n0 - y), 1)] for x, y in zip(E, N)], 'ele': [round(float(v), 1) for v in ele],
     'ele_note': 'Terrain Tiles (Terrarium z14) sampled on the OSM road line, bridges/tunnels interpolated, median 300 m + 2x moving average +-100 m' + (' (wrapped round the loop)' if LOOP else '') + '; DEM corridor flattened to the road profile',
     'places': places, 'roads': roads, 'sea_side': [0] * NP, 'tunnels': tunnels, 'bridges': bridges, 'bridge_names': names,
     'stats': {'length_m': int(L), 'ascent_m': st['ascent_m'], 'descent_m': st['descent_m'], 'max_grade_pct_200m': st['max_grade'], 'min_grade_pct_200m': st['min_grade'],
               'max_grade_pct_10m': round(float(g10.max()), 2), 'ele_min_m': int(ele.min()), 'ele_max_m': int(ele.max())},
     'attribution': ['Road geometry © OpenStreetMap contributors (ODbL 1.0), https://www.openstreetmap.org/copyright', 'Elevation: Mapzen Terrain Tiles via AWS Open Data (SRTM, Ordnance Survey OS Terrain 50 and others), https://github.com/tilezen/joerd/blob/master/docs/attribution.md']}
json.dump(J, open(f'{OUT}/{ID}.json', 'w'), separators=(',', ':'), ensure_ascii=False)
np.save(f'{OUT}/{ID}_raw.npy', raw)
hw = {}
for f in fl: hw[f[5]] = hw.get(f[5], 0) + step
print(ID, J['stats'], len(bridges), 'bridges', list(zip(bridges, names)))
print('places', [(p['name'], p['from_m'], p['closest_m']) for p in places])
print('highways m', {k: round(v) for k, v in sorted(hw.items(), key=lambda x: -x[1])})
seq = []
for r in roads:
    if r['name'] and (not seq or seq[-1] != r['name']): seq.append(r['name'])
print('roads', ' > '.join(seq))
