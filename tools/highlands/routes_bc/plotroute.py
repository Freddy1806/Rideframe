# quick map of a built route over the OSM roads: python3 plotroute.py <route.json> <osm.json> <out.png> [lat0 lat1 lon0 lon1]
import sys, json, numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from pyproj import Transformer
J = json.load(open(sys.argv[1])); osm = json.load(open(sys.argv[2]))['elements']; e0, n0 = J['start_utm']
tf = Transformer.from_crs('EPSG:4326', 'EPSG:32630', always_xy=True)
nodes = {e['id']: (e['lon'], e['lat']) for e in osm if e['type'] == 'node'}
R = np.array(J['route']); X = R[:, 0] + e0; Y = n0 - R[:, 1]
fig, ax = plt.subplots(figsize=(16, 10))
bb = [X.min() - 800, X.max() + 800, Y.min() - 800, Y.max() + 800]
if len(sys.argv) > 4:
    la0, la1, lo0, lo1 = map(float, sys.argv[4:8]); (x0, x1), (y0, y1) = tf.transform([lo0, lo1], [la0, la1]); bb = [x0, x1, y0, y1]
for e in osm:
    if e['type'] != 'way': continue
    t = e.get('tags', {}); hw = t.get('highway'); c = {'trunk': 'r', 'primary': 'm', 'secondary': 'orange', 'tertiary': 'y', 'residential': '0.6', 'unclassified': '0.4', 'service': '0.85'}.get(hw)
    if t.get('railway') == 'rail': c = 'k'
    if t.get('natural') == 'coastline' or t.get('natural') == 'water': c = 'b'
    if not c: continue
    p = [nodes[i] for i in e['nodes'] if i in nodes]
    if not p: continue
    xs, ys = tf.transform([q[0] for q in p], [q[1] for q in p]); ax.plot(xs, ys, color=c, lw=0.8 if c in ('0.6', '0.85') else 1.4)
ax.plot(X, Y, 'c-', lw=3, alpha=0.5)
for k in range(0, len(X), 100): ax.text(X[k], Y[k], f"{k * J['route_step_m'] / 1000:.0f}", fontsize=8, color='navy')
for p in J['places']:
    k = int((p['from_m'] + p['to_m']) / 2 / J['route_step_m']); k = min(k, len(X) - 1); ax.text(X[k], Y[k] + 150, p['name'], fontsize=10, color='g')
ax.set_xlim(bb[0], bb[1]); ax.set_ylim(bb[2], bb[3]); ax.set_aspect('equal'); fig.tight_layout(); fig.savefig(sys.argv[3], dpi=80)
