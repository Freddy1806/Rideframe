# burg_northumberland: a large medieval sandstone castle of the Northumbrian border type (keep-and-bailey): an irregular curtain
# wall with square and D-shaped mural towers, a barbican with two octagonal gate turrets and a projecting gate passage, and in
# the middle a shell keep (a ring of half-round towers round a small court) with a tall square tower and its own gateway.
# Battlements everywhere; carved stone figures on some merlons (a Northumbrian custom); pointed (Gothic) windows on the keep,
# arrow slits on the curtain. Warm buff sandstone ashlar with darker weathering, rubble batter at the foot, lead flats.
# Generic own design after the typology (Alnwick, Warkworth, Bamburgh): no copy of a real plan, nothing from any film.
# Forward (barbican gate) = -Y. Origin = ground level, footprint centre. Walls reach 4 m below ground (slopes).
import sys; sys.path.insert(0, '/home/user/hw/out/routes_bc/scripts'); from blx import *; import texlib as T
import numpy as np
from PIL import Image
reset(); rng = np.random.default_rng(1309)
ZB = -4.0

# ---------------- textures ----------------
def sandstone(name, n=1024, rows=6, cols=2, col=(0.60, 0.55, 0.46), mortar=(0.52, 0.47, 0.39), seed=1, streak=1.0, soot=0.5):
    """sandstone ashlar: courses of squared blocks, each block its own tint (buff, pinkish, grey-yellow, iron-stained),
    tooled surface, worn arrises, recessed lime joints, vertical rain streaks and soot, lichen dots"""
    r = np.random.default_rng(seed); y, x = np.mgrid[0:n, 0:n] / n
    row = np.floor(y * rows); off = ((row * 0.37) % 1) / cols; cx = np.floor(((x + off) % 1) * cols)
    bid = (row * 97 + cx * 31).astype(int) % 997; bt = r.random(1000)[bid]; bt2 = r.random(1000)[(bid * 7) % 997]
    fy = (y * rows) % 1; fx = (((x + off) % 1) * cols) % 1
    ey = np.minimum(fy, 1 - fy) / rows; ex = np.minimum(fx, 1 - fx) / cols; e = np.minimum(ey, ex)
    nz = T.fbm(n, 6, seed, 8); fine = T.fbm(n, 5, seed + 3, 48)
    joint = e < 0.0045 + 0.002 * nz
    worn = np.clip(e / 0.012, 0, 1) ** 0.6
    h = 0.55 + 0.25 * worn + 0.12 * fine + 0.08 * T.fbm(n, 4, seed + 4, 16); h[joint] = 0.1
    hues = np.array([[1.0, 0.95, 0.86], [0.98, 0.92, 0.84], [0.93, 0.92, 0.88], [1.0, 0.90, 0.78], [0.96, 0.94, 0.89], [0.90, 0.88, 0.84]])
    hue = hues[(bt * len(hues)).astype(int) % len(hues)]
    rgb = np.array(col)[None, None, :] / 0.8 * hue * (0.86 + 0.18 * bt2[..., None]) * (0.86 + 0.22 * nz[..., None]) * (0.9 + 0.15 * fine[..., None])
    rgb *= (0.82 + 0.18 * worn[..., None])
    rgb[joint] = np.array(mortar) * (0.85 + 0.3 * nz[joint, None])
    # rain streaks (stretched vertical noise) and soot
    sv = np.asarray(Image.fromarray((T.fbm(n, 4, seed + 7, 32) * 255).astype(np.uint8)).resize((n, n // 16)).resize((n, n), Image.BICUBIC), float) / 255
    st = np.clip((sv - 0.55) * 3, 0, 1) * streak
    rgb = rgb * (1 - 0.35 * st[..., None]) + np.array([0.22, 0.21, 0.19]) * 0.35 * st[..., None]
    so = np.clip((T.fbm(n, 4, seed + 9, 3) - 0.5) * 2.5, 0, 1) * soot
    rgb = rgb * (1 - 0.4 * so[..., None])
    li = np.clip((T.fbm(n, 5, seed + 11, 24) - 0.7) * 6, 0, 1)
    rgb = rgb * (1 - 0.5 * li[..., None]) + np.array([0.74, 0.76, 0.62]) * 0.5 * li[..., None]
    return T.save(name + '_col', np.clip(rgb, 0, 1)), T.save(name + '_nrm', T.normal_from_height(h, 3.5)), 0.88
ash = mat('nb_quader', jpg(sandstone('nb_quader', 1024, seed=71)))
ash2 = mat('nb_quader_dunkel', jpg(sandstone('nb_quader_dunkel', 1024, col=(0.51, 0.47, 0.40), seed=72, streak=1.4, soot=0.9)))
dress = mat('nb_haustein', jpg(sandstone('nb_haustein', 512, rows=2, cols=1, col=(0.70, 0.62, 0.50), mortar=(0.60, 0.55, 0.46), seed=73, streak=0.6, soot=0.3)))
rubble = mat('nb_bruchstein', jpg(T.rubble('nb_bruchstein', 1024, cells=8, col=(0.55, 0.47, 0.37), mortar=(0.45, 0.41, 0.35), seed=74, moss=0.7)))
lead = mat('nb_blei', T.painted_metal('nb_blei', (0.30, 0.31, 0.32), 256, grime=0.5), rough=0.55, metal=0.25)
glass = mat('nb_glas', T.painted_metal('nb_glas', (0.04, 0.05, 0.06), 128, grime=0.15), rough=0.12, metal=0.4)
wood = mat('nb_holz', T.wood('nb_holz', (0.25, 0.16, 0.09), seed=75))
iron = mat('nb_eisen', T.painted_metal('nb_eisen', (0.07, 0.07, 0.07), 256, grime=0.6), metal=0.6)
lawn = mat('nb_rasen', T.cloth('nb_rasen', (0.22, 0.29, 0.13), 256))
gravel = mat('nb_kies', T.rubble('nb_kies', 512, cells=22, col=(0.58, 0.53, 0.45), mortar=(0.42, 0.38, 0.32), seed=76, moss=0.3))
parts = []
def P(o): parts.append(o); return o

# ---------------- helpers ----------------
def seg_box(name, a, b, th, z0, z1, m, inset=0.0):
    """a wall slab along a->b (2D), thickness th centred, from z0 to z1"""
    ax, ay = a; bx, by = b; L = math.hypot(bx - ax, by - ay); ang = math.atan2(by - ay, bx - ax)
    return P(box(name, (L + inset, th, z1 - z0), ((ax + bx) / 2, (ay + by) / 2, (z0 + z1) / 2), m, rot=(0, 0, ang)))
def merlons_line(a, b, z, side_off, m=dress, pitch=1.75, w=0.95, d=0.62, hgt=1.05, statues=0):
    """parapet (continuous, 1.0 m) + merlons along a->b on the outer face; returns merlon centres"""
    ax, ay = a; bx, by = b; L = math.hypot(bx - ax, by - ay); ux, uy = (bx - ax) / L, (by - ay) / L; nx, ny = uy, -ux
    ang = math.atan2(uy, ux); cx, cy = (ax + bx) / 2 + nx * side_off, (ay + by) / 2 + ny * side_off
    P(bev(box('parapet', (L, d, 1.0), (cx, cy, z + 0.5), ash, rot=(0, 0, ang)), 0.03, 1))
    P(bev(box('parapet_cope', (L, d + 0.1, 0.14), (cx, cy, z + 1.07), dress, rot=(0, 0, ang)), 0.02, 1))
    n = max(1, int(L / pitch)); out = []
    for k in range(n):
        t = (k + 0.5) / n; px, py = ax + (bx - ax) * t + nx * side_off, ay + (by - ay) * t + ny * side_off
        P(bev(box('merlon', (w, d + 0.04, hgt), (px, py, z + 1.14 + hgt / 2), m, rot=(0, 0, ang)), 0.04, 1)); out.append((px, py, z + 1.14 + hgt, ang))
    return out
def merlons_ring(cx, cy, r, z, n=None, m=dress, statues=0):
    n = n or max(8, int(2 * math.pi * r / 1.8))
    P(smooth(cyl('ring_parapet', r, 1.0, (cx, cy, z + 0.5), ash, verts=max(24, n * 2), cap=False)))
    P(smooth(cyl('ring_cope', r + 0.06, 0.14, (cx, cy, z + 1.07), dress, verts=max(24, n * 2))))
    out = []
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n; px, py = cx + math.cos(a) * (r - 0.3), cy + math.sin(a) * (r - 0.3)
        P(bev(box('merlon', (0.62, 0.95, 1.05), (px, py, z + 1.14 + 0.52), m, rot=(0, 0, a)), 0.04, 1)); out.append((px, py, z + 2.19, a))
    return out
def statue(x, y, z, a):
    """a carved stone figure standing on a merlon (a weathered guard with a raised stone)"""
    s = rng.uniform(0.9, 1.1); c, sn = math.cos(a), math.sin(a)
    P(smooth(cyl('st_body', 0.24 * s, 1.0 * s, (x, y, z + 0.5 * s), dress, verts=10, r2=0.17 * s)))
    P(smooth(sph('st_head', 0.15 * s, (x, y, z + 1.13 * s), dress, seg=10)))
    P(bev(box('st_plinth', (0.5, 0.5, 0.12), (x, y, z + 0.06), dress, rot=(0, 0, a)), 0.02, 1))
    lift = rng.random() < 0.5
    for sd in (-1, 1):
        ex, ey = x - sn * sd * 0.27 * s, y + c * sd * 0.27 * s
        up = lift and sd > 0
        P(smooth(cyl('st_arm', 0.07 * s, 0.6 * s, (ex, ey, z + (1.15 if up else 0.72) * s), dress, verts=6, rot=(0.0 if up else 0.25 * sd, 0, a))))
        if up: P(smooth(sph('st_stone', 0.13 * s, (ex, ey, z + 1.5 * s), dress, seg=8)))
def window_flat(x, y, z, a, w, h, deep=0.12, pointed=True, mull=True):
    """pointed-arch window on a wall whose outward normal has angle a: glass panel, dressed jambs, sill and hood"""
    c, s = math.cos(a), math.sin(a); tx, ty = -s, c   # along the wall
    def L(u, n, zz): return (x + tx * u + c * n, y + ty * u + s * n, zz)
    k = 7; pts = [(-w / 2, 0), (w / 2, 0), (w / 2, h * 0.68)]
    if pointed:
        for i in range(1, k): t = i / k; pts.append((w / 2 * math.cos(t * math.pi / 2) ** 1.0 * (1 - t * 0.0), h * 0.68 + (h * 0.32) * math.sin(t * math.pi / 2)))
        pts = pts[:3] + [(w / 2 * (1 - i / k), h * 0.68 + h * 0.32 * (i / k) ** 0.6) for i in range(1, k)] + [(0, h)] + [(-w / 2 * (i / k), h * 0.68 + h * 0.32 * (1 - i / k) ** 0.6) for i in range(k - 1, 0, -1)]
    pts += [(-w / 2, h * 0.68)]
    v = [L(u, 0.03, z + zz) for u, zz in pts] + [L(u, 0.06, z + zz) for u, zz in pts]; n = len(pts)
    P(mesh('glas', v, [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], glass))
    m = 0.2
    for sd in (-1, 1): P(box('jamb', (m, 0.16, h * 0.7), L(sd * (w / 2 + m / 2), deep / 2, z + h * 0.35), dress, rot=(0, 0, a + math.pi / 2)))
    P(bev(box('sill', (w + 2 * m + 0.12, 0.26, 0.14), L(0, 0.1, z - 0.07), dress, rot=(0, 0, a + math.pi / 2)), 0.02, 1))
    P(bev(box('hood', (w + 2 * m + 0.2, 0.2, 0.18), L(0, 0.1, z + h + 0.12), dress, rot=(0, 0, a + math.pi / 2)), 0.02, 1))
    if mull and w > 0.8: P(box('mullion', (0.09, 0.09, h * 0.92), L(0, 0.08, z + h * 0.46), dress, rot=(0, 0, a + math.pi / 2)))
    if h > 1.6: P(box('transom', (w, 0.09, 0.09), L(0, 0.08, z + h * 0.45), dress, rot=(0, 0, a + math.pi / 2)))
def slit(x, y, z, a, h=1.3):
    c, s = math.cos(a), math.sin(a)
    P(box('slit', (0.06, 0.12, h), (x + c * 0.02, y + s * 0.02, z), glass, rot=(0, 0, a)))
    P(box('slit_marg', (0.05, 0.5, h + 0.3), (x, y, z), dress, rot=(0, 0, a)))
    P(box('slit_cross', (0.05, 0.42, 0.08), (x + c * 0.01, y + s * 0.01, z + 0.1), glass, rot=(0, 0, a)))
def batter(poly_center, r, z1, m=rubble, verts=24):
    pass

# ---------------- curtain wall ----------------
WALL_T = 2.4; WALL_H = 10.5
C = [(-40, -21), (-17, -31), (17, -31), (40, -19), (43, 13), (22, 31), (-21, 32), (-43, 11)]   # outer line, clockwise from the front left
GATE_W = 9.0
all_merl = []
for i in range(len(C)):
    a, b = C[i], C[(i + 1) % len(C)]
    if i == 1:  # front: wall left and right of the barbican
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        for (p, q) in ((a, (mid[0] - GATE_W / 2 - 2.5, mid[1])), ((mid[0] + GATE_W / 2 + 2.5, mid[1]), b)):
            seg_box('curtain', p, q, WALL_T, ZB, WALL_H, ash); all_merl += merlons_line(p, q, WALL_H, WALL_T / 2 - 0.31)
            seg_box('batter', p, q, WALL_T + 1.6, ZB, 1.4, rubble)
        continue
    seg_box('curtain', a, b, WALL_T, ZB, WALL_H, ash if i % 2 else ash2); all_merl += merlons_line(a, b, WALL_H, WALL_T / 2 - 0.31)
    seg_box('batter', a, b, WALL_T + 1.6, ZB, 1.4, rubble)
    seg_box('string', a, b, WALL_T + 0.18, WALL_H - 0.35, WALL_H - 0.1, dress)  # string course under the parapet
    L = math.hypot(b[0] - a[0], b[1] - a[1]); ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L; na = math.atan2(-ux, uy)  # outward normal angle (clockwise ring: right of travel)
    for k in range(1, int(L / 9)):
        t = k / int(L / 9); x, y = a[0] + (b[0] - a[0]) * t + math.cos(na) * WALL_T / 2, a[1] + (b[1] - a[1]) * t + math.sin(na) * WALL_T / 2
        slit(x, y, 5.5 + rng.uniform(-0.5, 0.5), na)
# mural towers at the corners: square or D-shaped (half-round front), taller than the wall
for i, (x, y) in enumerate(C):
    if i in (1, 2): continue  # the barbican sits between them; these get octagonal corner turrets below
    TH = 15.5 + rng.uniform(-1, 1.5); out = math.atan2(y, x)
    if i % 2 == 0:  # square
        s = 8.0; P(box('tower_sq', (s, s, TH - ZB), (x, y, (TH + ZB) / 2), ash2 if i % 3 else ash, rot=(0, 0, out)))
        P(box('tower_batter', (s + 1.6, s + 1.6, 1.4 - ZB), (x, y, (1.4 + ZB) / 2), rubble, rot=(0, 0, out)))
        c, sn = math.cos(out), math.sin(out); corners = [(x + c * dx - sn * dy, y + sn * dx + c * dy) for dx, dy in ((s / 2, -s / 2), (s / 2, s / 2), (-s / 2, s / 2), (-s / 2, -s / 2))]
        for k in range(4): all_merl += merlons_line(corners[k], corners[(k + 1) % 4], TH, -0.31)
        P(box('tower_roof', (s - 0.6, s - 0.6, 0.2), (x, y, TH - 0.1), lead, rot=(0, 0, out)))
        for zz in (6.0, 10.5): window_flat(x + c * s / 2, y + sn * s / 2, zz, out, 0.75, 1.5)
        slit(x - sn * s / 2, y + c * s / 2, 4.0, out + math.pi / 2); slit(x + sn * s / 2, y - c * s / 2, 4.0, out - math.pi / 2)
    else:  # D-shaped: a round tower
        r = 5.2; P(smooth(cyl('tower_d', r, TH - ZB, (x, y, (TH + ZB) / 2), ash, verts=36)))
        P(smooth(cyl('tower_d_batter', r + 0.9, 1.4 - ZB, (x, y, (1.4 + ZB) / 2), rubble, verts=36, r2=r + 0.2)))
        P(smooth(cyl('tower_d_string', r + 0.1, 0.25, (x, y, TH - 0.25), dress, verts=36)))
        all_merl += merlons_ring(x, y, r, TH)
        P(cyl('tower_d_roof', r - 0.6, 0.2, (x, y, TH - 0.1), lead, verts=24))
        for k, zz in ((0, 5.0), (1, 9.0), (2, 12.0)):
            aa = out + (k - 1) * 0.6; slit(x + math.cos(aa) * r, y + math.sin(aa) * r, zz, aa)

# ---------------- barbican with octagonal gate turrets ----------------
GY = -31.0; FY = GY - 13.0
for sd in (-1, 1):
    x = sd * (GATE_W / 2 + 3.2); TH = 17.0
    P(cyl('gate_turret', 4.1, TH - ZB, (x, GY, (TH + ZB) / 2), ash, verts=8, rot=(0, 0, math.pi / 8)))
    P(cyl('gate_turret_batter', 5.0, 1.6 - ZB, (x, GY, (1.6 + ZB) / 2), rubble, verts=8, rot=(0, 0, math.pi / 8), r2=4.3))
    P(cyl('gate_turret_string', 4.25, 0.3, (x, GY, TH - 0.3), dress, verts=8, rot=(0, 0, math.pi / 8)))
    m = merlons_ring(x, GY, 4.0, TH, n=12); all_merl += m
    for j, (px, py, pz, aa) in enumerate(m):
        if j % 3 == 1: statue(px, py, pz, aa)
    P(cyl('gate_turret_roof', 3.5, 0.2, (x, GY, TH - 0.1), lead, verts=8, rot=(0, 0, math.pi / 8)))
    for zz in (7.0, 11.5): window_flat(x + sd * 0.0, GY - 4.0, zz, -math.pi / 2, 0.8, 1.8)
    slit(x + sd * 3.8, GY - 1.5, 4.5, sd * 0.0 if sd > 0 else math.pi)
# gate block between the turrets, with the arch cut by boolean
gb = P(box('gate_block', (GATE_W + 2.0, 8.0, 14.0 - ZB), (0, GY, (14.0 + ZB) / 2), ash2))
gm = merlons_line((-GATE_W / 2 - 1, GY - 4.0), (GATE_W / 2 + 1, GY - 4.0), 14.0, -0.31, statues=0); all_merl += gm
for j, (px, py, pz, aa) in enumerate(gm):
    if j % 2 == 0: statue(px, py, pz, aa - math.pi / 2)
# barbican passage walls projecting forward, and its front arch with two small turrets
for sd in (-1, 1):
    seg_box('barb_wall', (sd * 4.6, GY - 4.0), (sd * 4.6, FY), 1.8, ZB, 9.0, ash)
    seg_box('barb_batter', (sd * 4.6, GY - 4.0), (sd * 4.6, FY), 2.8, ZB, 1.2, rubble)
    all_merl += merlons_line((sd * 4.6, FY), (sd * 4.6, GY - 4.0), 9.0, -sd * 0.6 if sd > 0 else 0.6)
    P(cyl('barb_turret', 1.9, 12.0 - ZB, (sd * 5.0, FY, (12.0 + ZB) / 2), ash2, verts=8, rot=(0, 0, math.pi / 8)))
    all_merl += merlons_ring(sd * 5.0, FY, 1.9, 12.0, n=7)
    slit(sd * 5.0, FY - 1.9, 5.0, -math.pi / 2, 1.1)
fa = P(box('barb_front', (8.0, 2.2, 10.0 - ZB), (0, FY, (10.0 + ZB) / 2), ash))
for j, (px, py, pz, aa) in enumerate(merlons_line((-4.0, FY - 1.1), (4.0, FY - 1.1), 10.0, 0.0)):
    if j in (0, 3): statue(px, py, pz, -math.pi / 2)
def arch_cutter(cx, y0, y1, w, spring, name='cut'):
    pts = [(-w / 2, ZB - 1)] + [(math.cos(math.pi - i * math.pi / 16) * w / 2, spring + math.sin(math.pi - i * math.pi / 16) * w / 2 * 1.25) for i in range(17)] + [(w / 2, ZB - 1)]
    n = len(pts); v = [(cx + u, y0, z) for u, z in pts] + [(cx + u, y1, z) for u, z in pts]
    o = mesh(name, v, [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)])
    bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    return o
for blk, y0, y1 in ((gb, GY - 6, GY + 6), (fa, FY - 3, FY + 3)):
    cu = arch_cutter(0, y0, y1, 4.2, 3.4)
    md = blk.modifiers.new('b', 'BOOLEAN'); md.object = cu; md.operation = 'DIFFERENCE'; md.solver = 'EXACT'
    bpy.context.view_layer.objects.active = blk; bpy.ops.object.modifier_apply(modifier='b'); bpy.data.objects.remove(cu)
# voussoirs round both arches, gate leaves set back, a portcullis half raised
for yy in (GY - 4.02, FY - 1.12):
    for i in range(15):
        a0 = math.pi - i * math.pi / 15; a1 = math.pi - (i + 1) * math.pi / 15; r0, r1 = 2.1, 2.75
        pts = [(math.cos(a0) * r0, 3.4 + math.sin(a0) * r0 * 1.25), (math.cos(a1) * r0, 3.4 + math.sin(a1) * r0 * 1.25), (math.cos(a1) * r1, 3.4 + math.sin(a1) * r1 * 1.2), (math.cos(a0) * r1, 3.4 + math.sin(a0) * r1 * 1.2)]
        v = [(u, yy - 0.06, z) for u, z in pts] + [(u, yy + 0.04, z) for u, z in pts]
        P(mesh('vous', v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], dress))
    for sd in (-1, 1): P(box('arch_jamb', (0.55, 0.12, 3.4 - 0.0), (sd * 2.35, yy - 0.02, 1.7), dress))
leaf = [(-2.08, 0.0)] + [(math.cos(math.pi - i * math.pi / 16) * 2.08, 3.4 + math.sin(math.pi - i * math.pi / 16) * 2.6) for i in range(17)] + [(2.08, 0.0)]
n = len(leaf); gv = [(u, GY + 1.2, z) for u, z in leaf] + [(u, GY + 1.35, z) for u, z in leaf]
P(mesh('gate_leaves', gv, [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], wood))
for z in (0.7, 1.9, 3.1): P(box('gate_strap', (4.0, 0.05, 0.1), (0, GY + 1.17, z), iron))
P(box('gate_split', (0.05, 0.06, 5.9), (0, GY + 1.16, 2.95), iron))
for k in range(7): P(box('portc_v', (0.09, 0.09, 2.6), (-1.8 + k * 0.6, GY - 2.6, 4.4), iron))
for k in range(4): P(box('portc_h', (4.0, 0.08, 0.08), (0, GY - 2.6, 3.4 + k * 0.7), iron))
P(box('pend_floor', (4.4, 32.0, 0.1), (0, GY - 6.0, 0.02), gravel))

# ---------------- the shell keep: half-round towers round a small court, a tall square tower, its own gateway ----------------
KX, KY = 2.0, 7.0; KR = 13.5; KH = 17.0
P(cyl('keep_core', KR, KH - ZB, (KX, KY, (KH + ZB) / 2), ash2, verts=9))
P(cyl('keep_batter', KR + 1.0, 1.4 - ZB, (KX, KY, (1.4 + ZB) / 2), rubble, verts=9, r2=KR + 0.2))
for k in range(9):
    a0 = 2 * math.pi * k / 9; a1 = 2 * math.pi * (k + 1) / 9
    all_merl += merlons_line((KX + math.cos(a0) * KR, KY + math.sin(a0) * KR), (KX + math.cos(a1) * KR, KY + math.sin(a1) * KR), KH, -0.31)
P(cyl('keep_roof', KR - 0.7, 0.25, (KX, KY, KH - 0.1), lead, verts=9))
for k in range(7):  # half-round towers on the ring
    a = 2 * math.pi * (k + 0.5) / 7 + 0.25; tx, ty = KX + math.cos(a) * (KR - 0.5), KY + math.sin(a) * (KR - 0.5); th = KH + 2.2 + rng.uniform(-0.5, 1.2)
    P(smooth(cyl('keep_tower', 4.6, th - ZB, (tx, ty, (th + ZB) / 2), ash if k % 2 else ash2, verts=28)))
    P(smooth(cyl('keep_tower_string', 4.72, 0.25, (tx, ty, th - 0.25), dress, verts=28)))
    m = merlons_ring(tx, ty, 4.6, th); all_merl += m
    for j, (px, py, pz, aa) in enumerate(m):
        if j % 5 == 2 and rng.random() < 0.6: statue(px, py, pz, aa)
    P(cyl('keep_tower_roof', 4.0, 0.2, (tx, ty, th - 0.1), lead, verts=16))
    for zz in (6.5, 11.5):  # pointed windows on the outer face, sash-era sizes
        window_flat(tx + math.cos(a) * 4.62, ty + math.sin(a) * 4.62, zz, a, 1.1, 2.2)
    slit(tx + math.cos(a + 0.7) * 4.6, ty + math.sin(a + 0.7) * 4.6, 3.5, a + 0.7)
# the tall square tower at the back of the keep
SX, SY, SS, SH = KX + 2.0, KY + 12.0, 10.0, 25.0
P(box('great_tower', (SS, SS, SH - ZB), (SX, SY, (SH + ZB) / 2), ash))
P(bev(box('great_tower_string', (SS + 0.2, SS + 0.2, 0.3), (SX, SY, SH - 0.3), dress), 0.03, 1))
cs = [(SX - SS / 2, SY - SS / 2), (SX + SS / 2, SY - SS / 2), (SX + SS / 2, SY + SS / 2), (SX - SS / 2, SY + SS / 2)]
for k in range(4): all_merl += merlons_line(cs[k], cs[(k + 1) % 4], SH, -0.31)
P(box('great_tower_roof', (SS - 0.6, SS - 0.6, 0.2), (SX, SY, SH - 0.1), lead))
for (cx, cy) in cs:  # corner bartizans on corbels
    P(cyl('bartizan', 1.3, 3.2, (cx, cy, SH + 1.2), ash2, verts=16)); P(cyl('bartizan_corbel', 1.25, 1.2, (cx, cy, SH - 0.9), dress, verts=16, r2=0.5))
    all_merl += merlons_ring(cx, cy, 1.3, SH + 2.8, n=6)
for zz in (8.0, 13.0, 18.0):
    for (fx, fy, fa_) in ((SX, SY + SS / 2, math.pi / 2), (SX + SS / 2, SY, 0.0), (SX - SS / 2, SY, math.pi)):
        window_flat(fx, fy, zz, fa_, 1.0, 2.0)
P(cyl('flagpole', 0.09, 6.0, (SX, SY, SH + 3.0), iron, verts=8))
# the keep gateway towards the barbican: two octagonal turrets and an arch (blind: the court lies behind)
for sd in (-1, 1):
    x = KX + sd * 4.2; y = KY - KR - 0.5
    P(cyl('keep_gate_turret', 2.6, KH + 3.0 - ZB, (x, y, (KH + 3.0 + ZB) / 2), ash, verts=8, rot=(0, 0, math.pi / 8)))
    m = merlons_ring(x, y, 2.6, KH + 3.0, n=8); all_merl += m
    statue(*m[6][:3], m[6][3])
    for zz in (7.0, 12.0): window_flat(x, y - 2.45, zz, -math.pi / 2, 0.7, 1.5, mull=False)
P(box('keep_gate', (6.0, 3.0, 4.6), (KX, KY - KR - 0.4, 2.3), wood))
for i in range(13):
    a0 = math.pi - i * math.pi / 13; a1 = math.pi - (i + 1) * math.pi / 13; r0, r1 = 3.1, 3.7
    pts = [(math.cos(a0) * r0, 4.6 + math.sin(a0) * r0 * 0.6), (math.cos(a1) * r0, 4.6 + math.sin(a1) * r0 * 0.6), (math.cos(a1) * r1, 4.6 + math.sin(a1) * r1 * 0.6), (math.cos(a0) * r1, 4.6 + math.sin(a0) * r1 * 0.6)]
    yy = KY - KR - 1.95; v = [(KX + u, yy - 0.06, z) for u, z in pts] + [(KX + u, yy + 0.1, z) for u, z in pts]
    P(mesh('keep_vous', v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], dress))
P(box('keep_gate_head', (6.6, 0.4, 1.0), (KX, KY - KR - 1.9, 5.3), dress))

# ---------------- the bailey: lawn, gravel path from gate to keep, a few low ranges against the wall ----------------
P(box('bailey_lawn', (82, 60, 0.1), (0, 0, -0.02), lawn))
P(box('bailey_path', (5.0, 22.0, 0.12), (1.0, -19.0, 0.0), gravel))
for (a, b, d_) in (((-36, -16), (-38, 8), 7.0), ((36, -14), (38, 10), 7.0)):
    ax, ay = a; bx, by = b; L = math.hypot(bx - ax, by - ay); ang = math.atan2(by - ay, bx - ax); sgn = 1 if ax < 0 else -1
    cx, cy = (ax + bx) / 2 + sgn * (WALL_T / 2 + d_ / 2) * math.cos(ang - math.pi / 2) * -1, (ay + by) / 2 + sgn * (WALL_T / 2 + d_ / 2) * math.sin(ang - math.pi / 2) * -1
    P(box('range', (L, d_, 7.5 - ZB), (cx, cy, (7.5 + ZB) / 2), ash2, rot=(0, 0, ang)))
    rise = 3.0; pr = [(-d_ / 2 - 0.3, 7.3), (d_ / 2 + 0.3, 7.3), (0, 7.3 + rise)]
    v = []; f_ = []
    c, s = math.cos(ang), math.sin(ang)
    for k, w in enumerate((-L / 2, L / 2)): v += [(cx + c * w - s * u, cy + s * w + c * u, z) for u, z in pr]
    P(mesh('range_roof', v, [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], lead))
    for k in range(4):
        w = -L / 2 + (k + 0.5) * L / 4; ia = ang + math.pi / 2 * (1 if ax < 0 else -1)
        window_flat(cx + c * w + math.cos(ia) * d_ / 2, cy + s * w + math.sin(ia) * d_ / 2, 3.0, ia, 0.9, 1.6)

# ---------------- finish ----------------
apply_all()
sc = {'nb_quader': 1 / 2.6, 'nb_quader_dunkel': 1 / 2.6, 'nb_haustein': 1 / 0.9, 'nb_bruchstein': 1 / 3.5, 'nb_blei': 1 / 2, 'nb_glas': 1, 'nb_holz': 1 / 2.0,
      'nb_eisen': 1, 'nb_rasen': 1 / 6, 'nb_kies': 1 / 3}
for o in parts:
    if o.data.materials: uvbox(o, sc[o.data.materials[0].name])
bym = {}
for o in parts:
    if o.data.materials: bym.setdefault(o.data.materials[0].name, []).append(o)
objs = [join(v_, k_) for k_, v_ in bym.items()]
for o in objs:
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    smooth(o, 35); o.select_set(False)
root = bpy.data.objects.new('burg_northumberland', None); bpy.context.scene.collection.objects.link(root)
for o in objs: o.parent = root
tris = stats(); export('burg_northumberland'); bl.glbinfo(OUT + '/glb/burg_northumberland.glb')
mn, mx, sz = bbox(); print('BBOX', mn, mx)
manifest_add('burg_northumberland.glb', 'building', (sz.x, sz.z, sz.y), (), 'Grosse mittelalterliche Sandsteinburg (Northumberland-Typ): Ringmauer mit eckigen und runden Mauertuermen, Barbakane mit zwei achteckigen Tortuermen und Torgang, Shell-Keep aus Halbrundtuermen mit hohem Viereckturm und eigenem Tor, Zinnen ueberall, Steinfiguren auf den Zinnen, Spitzbogenfenster, Schiessscharten; Tor zeigt nach vorn; Mauern reichen 4 m unter Gelaende')
gm = mat('_gras', T.cloth('_gras', (0.20, 0.27, 0.12), 256)); ground_plane(-0.03, 600, gm)
preview('burg_northumberland', (55, -110, 14), (0, 0, 9), lens=32, samples=20)
preview('burg_northumberland', (14, -62, 1.6), (0, -31, 7), lens=28, samples=20, extra='_tor')
preview('burg_northumberland', (-95, 70, 30), (0, 5, 8), lens=30, samples=16, extra='_hinten')
