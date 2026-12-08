import sys, json, numpy as np
from scipy.spatial import cKDTree
J = json.load(open(sys.argv[1])); R = np.array(J['route']); st = J['route_step_m']; n = len(R); T = cKDTree(R)
hits = []
for i in range(n):
    for j in T.query_ball_point(R[i], 12):
        dd = abs(i - j) * st; dd = min(dd, n * st - dd) if J.get('loop') else dd
        if dd > 300: hits.append(i); break
runs = []
for i in hits:
    if runs and i - runs[-1][1] <= 2: runs[-1][1] = i
    else: runs.append([i, i])
print('self-overlap runs (m):', [(round(a * st), round(b * st)) for a, b in runs])
# turns sharper than 120 deg within 30 m
h = np.arctan2(np.diff(R[:, 0]), np.diff(R[:, 1])); bad = []
for i in range(3, len(h) - 3):
    d = np.degrees(np.arctan2(np.sin(h[i + 3] - h[i - 3]), np.cos(h[i + 3] - h[i - 3])))
    if abs(d) > 120: bad.append(round(i * st))
print('hairpins >120deg/60 m at', bad[:40])
