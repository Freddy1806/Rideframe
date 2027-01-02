# Repairs the Glen Coe groove in an already-built .bin (route A): glencoe_z14.npz has source columns ~25 % too low over
# the whole tile height. Every grid pixel that came from glencoe_z14 gets (repaired - original) source height added;
# the road corridor (46 m round the route) and water (0) stay untouched.  python3 fix_groove.py <track.json> <track.bin>
import sys, json, numpy as np
from pyproj import Transformer
from scipy.ndimage import distance_transform_edt
J = json.load(open(sys.argv[1])); n = J['n']; PIX = J['pixel_m']; west = J['grid_west_m']; north = J['grid_north_m']
H = np.fromfile(sys.argv[2], '<u2').reshape(n, n).astype(np.float64) / 10
Z = np.load('/home/user/hw/dem/glencoe_z14.npz'); M0 = Z['M'].astype(np.float64); z = int(Z['z']); x0 = int(Z['x0']); y0 = int(Z['y0'])
M1 = M0.copy()
for axis in (1, 0):  # same rule as build_bc.repair
    A = M1 if axis == 1 else M1.T
    for _ in range(3):
        d = np.abs(A[:, 1:-1] - (A[:, :-2] + A[:, 2:]) / 2); bad = np.nonzero(np.mean(d > 10, axis=0) > 0.5)[0] + 1
        if not len(bad): break
        for c in bad:
            a, b = c - 1, c + 1
            while b in bad: b += 1
            while a in bad: a -= 1
            if a < 0 or b >= A.shape[1]: continue
            for k in range(a + 1, b): A[:, k] = A[:, a] + (A[:, b] - A[:, a]) * (k - a) / (b - a)
        print('source line', 'col' if axis == 1 else 'row', bad.tolist())
D = M1 - M0
inv = Transformer.from_crs('EPSG:32630', 'EPSG:4326', always_xy=True)
cols = west + (np.arange(n) + 0.5) * PIX; rows = north - (np.arange(n) + 0.5) * PIX
delta = np.zeros((n, n)); src = np.zeros((n, n))
for r0 in range(0, n, 256):
    ee, nn = np.meshgrid(cols, rows[r0:r0 + 256]); lo, la = inv.transform(ee.ravel(), nn.ravel()); nz = 2 ** z
    X = ((lo + 180) / 360 * nz - x0) * 256 - 0.5; Y = ((1 - np.arcsinh(np.tan(np.radians(la))) / np.pi) / 2 * nz - y0) * 256 - 0.5
    ok = (X >= 0) & (Y >= 0) & (X < M0.shape[1] - 1) & (Y < M0.shape[0] - 1); i = np.floor(Y[ok]).astype(int); j = np.floor(X[ok]).astype(int); fx = X[ok] - j; fy = Y[ok] - i
    bil = lambda M: M[i, j] * (1 - fx) * (1 - fy) + M[i, j + 1] * fx * (1 - fy) + M[i + 1, j] * (1 - fx) * fy + M[i + 1, j + 1] * fx * fy
    dd = np.zeros(lo.shape); ss = np.full(lo.shape, np.nan); dd[ok] = bil(D); ss[ok] = bil(M0)
    delta[r0:r0 + 256] = dd.reshape(-1, n); src[r0:r0 + 256] = ss.reshape(-1, n)
from_gl = np.abs(H - np.clip(src, 0, 6553)) < np.minimum(3, 0.3 * np.abs(delta) + 0.15)  # pixel still has the groove (came from glencoe_z14, not another DEM)
sx, sy = J['start_px']; R = np.array(J['route'])
road = np.zeros((n, n), bool); road[np.round(sy + R[:, 1] / PIX).astype(int), np.round(sx + R[:, 0] / PIX).astype(int)] = True
far = distance_transform_edt(~road) * PIX > 46
apply = from_gl & far & (H > 0) & (np.abs(delta) > 0.05)
print('pixels changed', int(apply.sum()), 'max lift m', round(float(delta[apply].max()) if apply.any() else 0, 1))
H[apply] += delta[apply]
out = sys.argv[3] if len(sys.argv) > 3 else sys.argv[2]
np.round(np.clip(H, 0, 6553) * 10).astype('<u2').tofile(out); print('->', out)
