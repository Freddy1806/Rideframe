# Hawthorn hedgerow segment (Northumberland field edge), ~4.6 m long: a dense, clipped-but-shaggy body of small lobed leaves
# on a twiggy mass, alpha cards of twig sprays standing out of the top and sides (ragged silhouette), red haws, a few woody
# stems and dead leaves at the foot. Segments chain end to end (cards overlap the ends a little). Two variants:
#   a: 1.7 m, kept trim (roadside)   b: 2.3 m, overgrown, with a bramble tangle and an ivy-dark patch
# Length along Blender Y (= glTF Z, the axis the world chains along). Origin = ground, centre. Alpha MASK.
import sys; sys.path.insert(0, '/home/user/hw/out/routes_bc/scripts'); from blx import *; import texlib as T
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

def leaf_poly(cx, cy, L, ang, r):
    """a hawthorn leaf: short stalk, 3-5 deep lobes"""
    pts = []; lob = r.integers(3, 6)
    for i in range(24):
        t = i / 24 * 2 * math.pi; base = 0.55 + 0.45 * abs(math.cos(t * lob / 2)) ** 0.7
        rad = L * base * (0.55 + 0.45 * math.sin(t / 2)); pts.append((cx + math.cos(t + ang) * rad * 0.8, cy - math.sin(t + ang) * rad))
    return pts
def hedge_card(name, n=512, seed=1, haws=0.35, bronze=0.2, bramble=0.0, card=True):
    """card=True: RGBA twig spray (alpha), else an opaque, tileable leafy mass for the hedge body"""
    r = np.random.default_rng(seed); S = n * 2
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0) if card else (34, 44, 22, 255)); d = ImageDraw.Draw(img)
    def leafcol():
        if r.random() < bronze: c = np.array([0.45, 0.32, 0.13]) * (0.7 + 0.5 * r.random())
        else: c = np.array([0.20, 0.32, 0.11]) * (0.6 + 0.7 * r.random()) + np.array([0.02, 0.03, -0.01]) * r.random()
        return tuple(int(v * 255) for v in np.clip(c, 0, 1)) + (255,)
    def twig(x, y, a, L, w, depth):
        pts = [(x, y)]
        for k in range(10):
            a += r.normal(0, 0.18); x += math.cos(a) * L / 10; y -= math.sin(a) * L / 10; pts.append((x, y))
        d.line(pts, fill=(64 + int(20 * r.random()), 46, 32, 255), width=max(2, int(w)))
        for (px, py) in pts[2:]:
            for q in range(3):
                aa = r.uniform(0, 6.28); ll = S * r.uniform(0.018, 0.03)
                d.polygon(leaf_poly(px + math.cos(aa) * ll * 0.8, py - math.sin(aa) * ll * 0.8, ll, aa, r), fill=leafcol())
            if r.random() < haws * 0.25:
                for q in range(r.integers(2, 6)):
                    hx, hy = px + r.normal(0, S * 0.01), py + r.normal(0, S * 0.01); rr = S * 0.0055
                    d.ellipse([hx - rr, hy - rr, hx + rr, hy + rr], fill=(int(130 + 60 * r.random()), 18, 16, 255))
        if depth < 2:
            for k in range(2): i = r.integers(3, 9); twig(*pts[i], a + r.choice([-1, 1]) * r.uniform(0.4, 0.9), L * 0.55, w * 0.6, depth + 1)
    if card:
        for k in range(9): twig(S * 0.5 + r.normal(0, S * 0.05), S * 0.98, math.pi / 2 + r.normal(0, 0.55), S * r.uniform(0.45, 0.75), S / 150, 0)
    else:
        for k in range(26):  # wrap-around twigs over the whole tile, then leaves everywhere
            x, y = r.uniform(0, S), r.uniform(0, S); twig(x, y, r.uniform(0, 6.28), S * 0.35, S / 220, 1)
        for k in range(9000):
            x, y = r.uniform(0, S), r.uniform(0, S); ll = S * r.uniform(0.009, 0.016); aa = r.uniform(0, 6.28)
            for ox in (-S, 0, S):
                for oy in (-S, 0, S):
                    if -40 < x + ox < S + 40 and -40 < y + oy < S + 40: d.polygon(leaf_poly(x + ox, y + oy, ll, aa, r), fill=leafcol())
        for k in range(int(260 * haws)):
            x, y = r.uniform(0, S), r.uniform(0, S); rr = S * 0.005; d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=(int(140 + 50 * r.random()), 20, 18, 255))
    if bramble:
        for k in range(int(10 * bramble)):
            x, y, a = r.uniform(0, S), S * r.uniform(0.5, 1.0), r.uniform(0.3, 2.8); pts = [(x, y)]
            for j in range(14): a += r.normal(0, 0.25); x += math.cos(a) * S / 40; y -= math.sin(a) * S / 40; pts.append((x, y))
            d.line(pts, fill=(96, 40, 52, 255), width=max(2, S // 300))
            for (px, py) in pts[1::2]:
                d.polygon(leaf_poly(px, py, S * 0.035, r.uniform(0, 6.28), r), fill=(int(70 + 40 * r.random()), int(70 + 30 * r.random()), 30, 255))
    img = img.resize((n, n), Image.LANCZOS); a = np.asarray(img).astype(float) / 255; al = a[..., 3]
    rgb = a[..., :3] / np.maximum(al[..., None], 1e-3) if card else a[..., :3]
    if card:
        blur = np.asarray(img.split()[3].filter(ImageFilter.GaussianBlur(n / 30))).astype(float)[..., None] / 255
        rgb = rgb * (1 - 0.18 * blur) * 1.15
        fill = np.asarray(img.convert('RGB').filter(ImageFilter.GaussianBlur(4))).astype(float) / 255
        fa = np.asarray(img.split()[3].filter(ImageFilter.GaussianBlur(4))).astype(float)[..., None] / 255 + 1e-4
        rgb = np.where(al[..., None] > 0.05, rgb, fill / fa)
        out = np.concatenate([np.clip(rgb, 0, 1), al[..., None]], -1)
        p = T._rgba_save(name + '_col', Image.fromarray((out * 255).astype(np.uint8), 'RGBA'))
        h = np.asarray(img.split()[3].filter(ImageFilter.GaussianBlur(2))).astype(float) / 255
    else:
        sh = T.fbm(n, 4, seed + 5, 6); rgb = rgb * (0.65 + 0.45 * sh[..., None])  # depth: holes in the mass are darker
        p = T.save(name + '_col', np.clip(rgb, 0, 1)); h = rgb.mean(-1)
    return p, T.save(name + '_nrm', T.normal_from_height(h, 2.0)), 0.85

def build(var):
    reset(); rng = np.random.default_rng(31 if var == 'a' else 47)
    H = 1.7 if var == 'a' else 2.3; W = 1.25 if var == 'a' else 1.6; LEN = 4.6
    body_m = mat('hecke_masse_' + var, jpg(hedge_card('hecke_masse_' + var, 1024, seed=5 if var == 'a' else 6, card=False, haws=0.35 if var == 'a' else 0.6, bronze=0.05 if var == 'a' else 0.1)))
    card_m = mat_alpha('hecke_zweig_' + var, jpg(hedge_card('hecke_zweig_' + var, 512, seed=8 if var == 'a' else 9, haws=0.4, bronze=0.08, bramble=0.0 if var == 'a' else 1.5), col=False), clip=True)
    wood = mat('hecke_stamm', T.wood('hecke_stamm', (0.20, 0.15, 0.11), seed=12))
    litter = mat('hecke_laub', jpg(hedge_card('hecke_laub', 512, seed=13, card=False, haws=0.0, bronze=0.6)))
    # body: a hedge loaf lofted along Y: flat-ish sides that lean in a little, a rounded clipped top, foot a bit narrower,
    # bumped by low-frequency noise (no two metres alike); flat ends (the next segment hides them)
    nz = T.fbm(64, 4, 3 if var == 'a' else 4, 4); nz2 = T.fbm(64, 4, 7 if var == 'a' else 8, 8)
    prof = []
    for i in range(17):  # half profile from the right foot over the top to the left foot: (x, z)
        t = i / 16; ang = math.pi * t
        if t < 0.3: u = t / 0.3; prof.append((W / 2 * (0.86 + 0.14 * math.sin(u * math.pi / 2)), H * 0.72 * u))
        elif t > 0.7: u = (1 - t) / 0.3; prof.append((-W / 2 * (0.86 + 0.14 * math.sin(u * math.pi / 2)), H * 0.72 * u))
        else: u = (t - 0.3) / 0.4; aa = math.pi * u; prof.append((W / 2 * math.cos(aa), H * 0.72 + H * 0.28 * math.sin(aa)))
    rings = []; NR = 24
    for j in range(NR + 1):
        y = -LEN / 2 - 0.12 + (LEN + 0.24) * j / NR; ring = []
        for i, (x, z) in enumerate(prof):
            u = int(j / NR * 63) % 64; w_ = int(i / 16 * 63); bump = (nz[w_, u] - 0.5) * (0.32 if var == 'a' else 0.55) + (nz2[(w_ * 3) % 64, (u * 3) % 64] - 0.5) * 0.12
            k = 1 + bump; zz = max(0.0, z * (1 + bump * (0.5 if z > H * 0.6 else 0.15)))
            ring.append((x * k, y + bump * 0.05, zz - (0.06 if z < 0.01 else 0)))
        ring += [(prof[-1][0] * 0.7, y, -0.06), (prof[0][0] * 0.7, y, -0.06)]  # close under the foot
        rings.append(ring)
    o = loft('body', rings, body_m, closed=True, cap=True, smooth_=True)
    uvbox(o, 1 / 1.6); smooth(o, 70); parts = [o]
    # twig-spray cards: out of the top and the sides, leaning outward, some arching over
    V = []; F = []; UV = []
    def card(c, yaw, tilt, w, h):
        dvec = Vector((math.cos(yaw), math.sin(yaw), 0)); nv = Vector((-dvec.y, dvec.x, 0))
        up = Vector((0, 0, 1)) * math.cos(tilt) + nv * math.sin(tilt)
        q = [c - dvec * w / 2, c + dvec * w / 2, c + dvec * w / 2 + up * h, c - dvec * w / 2 + up * h]
        i = len(V); V.extend(q); F.append((i, i + 1, i + 2, i + 3)); UV.extend([(0, 0), (1, 0), (1, 1), (0, 1)])
    nc = 34 if var == 'a' else 52
    for k in range(nc):
        y = rng.uniform(-LEN / 2 - 0.1, LEN / 2 + 0.1); side = rng.choice([-1, 1]); top = rng.random() < 0.45
        if top: c = Vector((rng.normal(0, W * 0.12), y, H * rng.uniform(0.82, 0.93))); yaw = math.pi / 2 + rng.normal(0, 0.5); tilt = rng.normal(0, 0.3); s = rng.uniform(0.35, 0.6) * (1.3 if var == 'b' else 1)
        else: c = Vector((side * W * rng.uniform(0.36, 0.47), y, H * rng.uniform(0.1, 0.75))); yaw = math.pi / 2 + rng.normal(0, 0.25); tilt = -side * rng.uniform(0.35, 0.75); s = rng.uniform(0.5, 0.8)
        card(c, yaw, tilt, s * 1.1, s * 1.0)
    me = bpy.data.meshes.new('cards'); me.from_pydata([tuple(x) for x in V], [], F); me.update(); uvl = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for k, li in enumerate(poly.loop_indices): uvl.data[li].uv = UV[poly.vertices[k]]
    me.materials.append(card_m); co = bpy.data.objects.new('cards', me); bpy.context.scene.collection.objects.link(co)
    try: me.normals_split_custom_set_from_vertices([tuple(Vector((v.co.x * 1.6, 0, 1.0)).normalized()) for v in me.vertices])  # like the body: up and out
    except Exception as e: print('normals', e)
    parts.append(co)
    # woody stems at the foot, leaf litter strip
    stems = []
    for k in range(int(LEN / 0.45)):
        y = -LEN / 2 + 0.2 + k * 0.45 + rng.normal(0, 0.08); x = rng.normal(0, W * 0.12)
        stems.append(cyl('stem', rng.uniform(0.03, 0.06), 0.45, (x * 0.6, y, 0.18), wood, verts=6))  # upright: a rotated first stem would tilt the joined mesh's frame
    st = join(stems, 'stems'); uvbox(st, 1); parts.append(st)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0.02)); lt = bpy.context.object; lt.name = 'litter'; lt.scale = (W + 0.35, LEN + 0.2, 1); bpy.ops.object.transform_apply(scale=True)
    assign(lt, litter); uvbox(lt, 1 / 1.2); parts.append(lt)
    root = bpy.data.objects.new('hecke_weissdorn_' + var, None); bpy.context.scene.collection.objects.link(root)
    for p_ in parts: p_.parent = root
    stats(); export('hecke_weissdorn_' + var, img='AUTO'); bl.glbinfo(OUT + f'/glb/hecke_weissdorn_{var}.glb')
    mn, mx, sz = bbox(); print('BBOX', mn, mx)
    manifest_add(f'hecke_weissdorn_{var}.glb', 'plant', (sz.x, sz.z, sz.y), (), ('Weissdorn-Hecke, 4.6 m Segment, ' + ('1.7 m hoch, geschnitten (Strassenrand)' if var == 'a' else '2.3 m hoch, verwildert mit Brombeere')) + ': dichter Blattkoerper, Zweigkarten (Alpha-Maske), rote Mehlbeeren, Staemme und Laub am Fuss; Laenge entlang Z, Segmente reihen sich aneinander',
                 variant_of=None if var == 'a' else 'hecke_weissdorn_a.glb')
    # preview: a run of three segments beside a lane
    for k in (-1, 1):
        for p_ in parts:
            c = p_.copy(); c.parent = None; c.matrix_world = p_.matrix_world.copy(); c.location.y += k * LEN * 0.95; bpy.context.scene.collection.objects.link(c)
    gm = mat('_gras', T.cloth('_gras', (0.22, 0.30, 0.13), 256)); ground_plane(0, 60, gm)
    preview('hecke_weissdorn_' + var, (4.5, -9.5, 1.6), (0, 0, 1.0), lens=30, samples=20)
for v in sys.argv[1:] or ['a', 'b']: build(v)
