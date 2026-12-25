#!/usr/bin/env python3
"""Bakes the cumulus atlas for the 3D world (js/world/clouds.js): img/clouds_a.webp + img/clouds_b.webp.

Each cloud is a real 3D density volume (sphere heaps on a flat base, eroded with billowy Worley noise). Light is
marched through it from the six axis directions, so the game can relight the card for any sun position with two
texture lookups ("six-way lighting") instead of marching anything itself.
  a: R = lit from the right, G = from above, B = from the viewer, A = opacity
  b: R = lit from the left,  G = from below, B = from behind (silver lining)
Atlas: 2 columns x 4 rows of 512x256. Run: python3 tools/clouds-bake.py   (needs numpy, scipy, pillow; ~1 min on 4 cores)
"""
import os
from multiprocessing import Pool
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from scipy.spatial import cKDTree
from PIL import Image

W, H, D = 512, 256, 192
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'img')

def worley(n, cells, rng):
    """tiling inverted Worley noise n^3: 1 at the feature points, 0 far away (round billows)"""
    g = np.stack(np.meshgrid(*[np.arange(cells)] * 3, indexing='ij'), -1).reshape(-1, 3)
    p = (g + rng.random(g.shape)) / cells
    q = np.stack(np.meshgrid(*[(np.arange(n) + .5) / n] * 3, indexing='ij'), -1).reshape(-1, 3)
    d, _ = cKDTree(p % 1., boxsize=1.).query(q, workers=-1)
    return np.clip(1 - d.reshape(n, n, n).astype(np.float32) * cells / 1.05, 0, 1)

def sample(vol, step, off):
    n = vol.shape[0]
    ix = [((np.arange(s) * step + o) % n).astype(int) for s, o in zip((D, H, W), off)]
    return vol[np.ix_(*ix)]

def cloud(k, billow):
    rng = np.random.default_rng(900 + k)
    z, y, x = np.ogrid[0:D, 0:H, 0:W]
    z = (z - D / 2).astype(np.float32); y = (H - 1 - y).astype(np.float32); x = x.astype(np.float32)  # y up, base at 34
    base, sdf = 34., np.full((D, H, W), -1e3, np.float32)
    def ball(cx, cy, cz, r, sq=1.):
        nonlocal sdf
        d = r - np.sqrt((x - cx) ** 2 + ((y - cy) / sq) ** 2 + (z - cz) ** 2)
        h = np.clip(.5 + .5 * (d - sdf) / 14., 0, 1)  # smooth union
        sdf = sdf * (1 - h) + d * h + 14. * h * (1 - h)
    c0 = W * rng.uniform(.42, .58); half = W * rng.uniform(.31, .38); top = [120, 165, 100, 185, 140, 90, 175, 125][k]
    prof = lambda u: np.clip(1 - abs(u) ** 1.6, 0, 1)  # heap outline: high in the middle, thin at the ends
    for i in range(9):  # overlapping foot
        u = (i + .5) / 4.5 - 1 + rng.uniform(-.08, .08); q = prof(u)
        ball(c0 + u * half, base + 6 + 10 * q, rng.uniform(-20, 20), 20 + 24 * q + rng.uniform(-5, 5), .75)
    for _ in range(26):  # heaps on heaps: the higher, the closer to the peak and the smaller
        v = rng.random() ** .8; peak = .28 * np.sin(k * 2.4); u = peak * v + rng.uniform(-1, 1) * .82 * (1 - v) ** .75
        ball(c0 + u * half, base + 14 + v * top * (.75 + .25 * prof(u)) * .8, rng.uniform(-30, 30) * (1 - .4 * v), (40 - 17 * v) * rng.uniform(.7, 1.12) * (.6 + .4 * prof(u)))
    o = lambda: rng.integers(0, 128, 3)
    n1 = sample(billow[0], .8, o()); n2 = sample(billow[1], 1., o()); n3 = sample(billow[1], 2., o())
    rag = np.clip((base + 40 - y) / 50., 0, 1)  # wispier towards the base
    sdf += 22 * (n1 - .52) + 11 * (n2 - .5) + (4 + 4 * rag) * (n3 - .5)
    dens = np.clip(sdf / 11., 0, 1) * np.clip((y - base + 22 * (n1 - .5) + 10 * (n2 - .5)) / 22., 0, 1)  # soft shell, flat base
    dens *= .55 + .45 * np.clip(sdf / 40., 0, 1)
    # keep the borders of the tile empty
    dens *= np.clip(np.minimum(x, W - 1 - x) / 14., 0, 1) * np.clip((H - 1 - y) / 10., 0, 1)
    ext = dens * .11
    view = np.exp(-np.cumsum(ext[::-1], 0))[::-1]  # transmittance towards the viewer (+z)
    tv = np.concatenate([view[1:], np.ones_like(view[:1])])
    wgt = tv * (1 - np.exp(-ext)); alpha = wgt.sum(0); norm = np.maximum(alpha, 1e-4)
    def lit(axis, flip):
        e = np.flip(ext, axis) if flip else ext
        tau = np.cumsum(e, axis) - e * .5
        if flip: tau = np.flip(tau, axis)
        for a in range(3):
            if a != axis: tau = gaussian_filter1d(tau, 2.2, a)  # the light softens inside the cloud
        l = .62 * np.exp(-tau) + .26 * np.exp(-tau * .28) + .12 * np.exp(-tau * .07)  # single + multiple scattering
        return (l * wgt).sum(0) / norm
    # axis 0 = z (viewer at the high end), axis 1 = y downwards, axis 2 = x
    r = dict(right=lit(2, True), left=lit(2, False), top=lit(1, False), bottom=lit(1, True), front=lit(0, True), back=lit(0, False))
    # bleed the light values outwards, so filtering at the rim never pulls in black
    m = gaussian_filter(alpha, 5) + 1e-4
    for q in r: r[q] = np.where(alpha > .02, r[q], gaussian_filter(r[q] * alpha, 5) / m)
    return r, alpha

def main():
    rng = np.random.default_rng(5)
    billow = [worley(128, 4, rng), worley(128, 9, rng)]
    A = np.zeros((H * 4, W * 2, 4), np.uint8); B = np.zeros((H * 4, W * 2, 3), np.uint8)
    u8 = lambda v: (np.clip(v, 0, 1) * 255 + .5).astype(np.uint8)
    with Pool(4) as pool: clouds = pool.starmap(cloud, [(k, billow) for k in range(8)], chunksize=1)
    for k, (r, a) in enumerate(clouds):
        s = np.s_[(k // 2) * H:(k // 2 + 1) * H, (k % 2) * W:(k % 2 + 1) * W]
        A[s] = np.dstack([u8(r['right']), u8(r['top']), u8(r['front']), u8(a)])
        B[s] = np.dstack([u8(r['left']), u8(r['bottom']), u8(r['back'])]); print('cloud', k, 'max alpha %.2f' % a.max(), flush=True)
    Image.fromarray(A, 'RGBA').save(os.path.join(OUT, 'clouds_a.webp'), quality=88, alpha_quality=92, method=6, exact=True)
    Image.fromarray(B, 'RGB').save(os.path.join(OUT, 'clouds_b.webp'), quality=82, method=6)

if __name__ == '__main__': main()
