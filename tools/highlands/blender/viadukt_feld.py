# Mass-concrete curved railway viaduct (Glenfinnan type, real 1898-1901 architecture, generic rebuild).
# Exports viadukt_feld (one repeatable 15 m bay: pier in the middle, half arches to both crowns, ends cut at the
# crowns so bays butt together seamlessly) and viadukt_ende (half arch + abutment end pier + wing walls).
# Frame: forward = -Y, origin = ground at the pier centre, formation (top of concrete deck) z=30,
# rail top z~30.56, piers reach down to z=-15 to sink into uneven terrain.
import sys; sys.path.insert(0,'/home/user/hw/blender'); from bl import *; import texlib as T
import numpy as np
MODE=sys.argv[-1] if sys.argv[-1] in ('feld','ende','both') else 'both'

L=15.0; HALF=L/2; DECK=30.0
TY=2.7                       # pier thickness (along track) at springing
R=(L-TY)/2                   # arch radius (6.15)
RING=0.85; ZC=DECK-0.55-RING # crown intrados
ZS=ZC-R                      # springing
W=2.5                        # half width of spandrel / deck
ZB=-15.0                     # foundation bottom

def materials():
    M={}
    M['conc']=mat('viadukt_beton',T.concrete2('viadukt_beton',1024,col=(0.55,0.54,0.50),lift=1/6,seed=2))
    M['damp']=mat('viadukt_beton_feucht',T.concrete2('viadukt_beton_feucht',512,col=(0.42,0.43,0.38),lift=1/6,seed=5))
    M['cope']=mat('viadukt_abdeckung',T.concrete2('viadukt_abdeckung',512,col=(0.64,0.63,0.60),lift=1.0,seed=9))
    M['ballast']=mat('viadukt_schotter',T.ballast('viadukt_schotter',512))
    M['sleeper']=mat('viadukt_schwelle',T.wood('viadukt_schwelle',(0.20,0.15,0.11),seed=12))
    M['rail']=mat('viadukt_schiene',T.rust_steel('viadukt_schiene',256),metal=0.6)
    M['chair']=mat('viadukt_stuhl',T.painted_metal('viadukt_stuhl',(0.10,0.08,0.07),256,grime=0.6),metal=0.4)
    return M

def prism_yz(name, poly, x0, x1, m):
    """extrude a Y-Z polygon (list of (y,z), CCW seen from +X) between x0 and x1"""
    n=len(poly); v=[(x0,y,z) for y,z in poly]+[(x1,y,z) for y,z in poly]
    f=[tuple(range(n))[::-1], tuple(range(n,2*n))]
    for i in range(n): j=(i+1)%n; f.append((i,j,j+n,i+n))
    o=mesh(name,v,f,m); return o
def prism_xy(name, poly, z0, z1, m):
    n=len(poly); v=[(x,y,z0) for x,y in poly]+[(x,y,z1) for x,y in poly]
    f=[tuple(range(n))[::-1], tuple(range(n,2*n))]
    for i in range(n): j=(i+1)%n; f.append((i,j,j+n,i+n))
    return mesh(name,v,f,m)
def frustum(name, z0, z1, hx0, hy0, hx1, hy1, m, cy=0.0, cy1=None):
    cy1=cy if cy1 is None else cy1
    v=[(-hx0,cy-hy0,z0),(hx0,cy-hy0,z0),(hx0,cy+hy0,z0),(-hx0,cy+hy0,z0),(-hx1,cy1-hy1,z1),(hx1,cy1-hy1,z1),(hx1,cy1+hy1,z1),(-hx1,cy1+hy1,z1)]
    f=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    return mesh(name,v,f,m)
def arc(cy, a0, a1, r, n=18):
    return [(cy+r*math.cos(a0+(a1-a0)*i/n), ZS+r*math.sin(a0+(a1-a0)*i/n)) for i in range(n+1)]

def track(parts, M, y0, y1):
    """ballast shoulder, sleepers every 0.75 m (seamless over 15 m), bullhead rails on chairs, cable trough"""
    lenY=y1-y0; cy=(y0+y1)/2
    bal=mesh('ballast',[(-1.85,y0,DECK),(1.85,y0,DECK),(1.35,y0,DECK+0.33),(-1.35,y0,DECK+0.33),
                        (-1.85,y1,DECK),(1.85,y1,DECK),(1.35,y1,DECK+0.33),(-1.35,y1,DECK+0.33)],
             [(0,1,2,3)[::-1],(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],M['ballast']); parts.append(bal)
    rng=np.random.default_rng(3); n=int(round(lenY/0.75))
    for i in range(n):
        y=y0+0.375+i*0.75
        s=box('sleeper',(2.6,0.25,0.14),(rng.normal(0,0.01),y+rng.normal(0,0.01),DECK+0.31),M['sleeper'],0.012,rot=(0,0,rng.normal(0,0.008))); parts.append(s)
        for sx in (-1,1):
            parts.append(box('chair',(0.34,0.17,0.06),(sx*0.7525,y,DECK+0.41),M['chair'],0.01))
    for sx in (-1,1):
        x=sx*0.7525
        prof=[(-0.032,0.0),(0.032,0.0),(0.032,0.032),(0.010,0.045),(0.010,0.100),(0.035,0.112),(0.035,0.145),(-0.035,0.145),(-0.035,0.112),(-0.010,0.100),(-0.010,0.045),(-0.032,0.032)]
        v=[(x+px,y0,DECK+0.42+pz) for px,pz in prof]+[(x+px,y1,DECK+0.42+pz) for px,pz in prof]; k=len(prof)
        f=[tuple(range(k)),tuple(range(k,2*k))[::-1]]+[(i,(i+1)%k,(i+1)%k+k,i+k) for i in range(k)]
        parts.append(mesh('rail',v,f,M['rail']))
    # concrete cable trough on the left cess
    parts.append(box('trough',(0.36,lenY,0.22),(-2.0,cy,DECK+0.11),M['cope'],0.02))

def parapets(parts, M, y0, y1, wide=0.0):
    lenY=y1-y0; cy=(y0+y1)/2
    for sx in (-1,1):
        parts.append(box('cornice',(0.35+wide,lenY,0.36),(sx*(W+0.17+wide/2-0.01),cy,DECK-0.18),M['cope'],0.05))
        parts.append(box('cornice_drip',(0.06,lenY,0.05),(sx*(W+0.32+wide),cy,DECK-0.38),M['cope']))
        parts.append(box('parapet',(0.33,lenY,1.0),(sx*(W-0.165),cy,DECK+0.5),M['conc'],0.015))
        nseg=max(1,int(round(lenY/2.5))); sl=lenY/nseg
        for i in range(nseg):
            c=box('coping',(0.48,sl-0.015,0.16),(sx*(W-0.17),y0+sl*(i+0.5),DECK+1.08),M['cope'],0.03)
            parts.append(c)

def pier(parts, M, cy=0.0, top=ZS, hx=2.8, hy=TY/2, pil=True):
    bx=hx+0.7; by=hy+0.4                                    # batter: wider at the foundation
    def at(z): t=(top-z)/(top-ZB); return hx+(bx-hx)*t, hy+(by-hy)*t
    x2,y2=at(2.0)
    parts.append(frustum('pier_low',ZB,2.0,bx,by,x2,y2,M['damp'],cy))
    parts.append(frustum('pier',2.0,top-0.5,x2,y2,*at(top-0.5),M['conc'],cy))
    tx,ty=at(top-0.5)
    parts.append(bev(box('impost',(2*tx+0.26,2*ty+0.26,0.5),(0,cy,top-0.25),M['cope']),0.04))
    parts.append(bev(box('impost_base',(2*tx+0.12,2*ty+0.12,0.14),(0,cy,top-0.57),M['cope']),0.03))
    if pil:
        for sx in (-1,1):   # pilaster strip from springing up to the cornice
            parts.append(bev(box('pilaster',(0.24,2*hy-0.5,DECK-0.36-top),(sx*(W+0.12),cy,(top+DECK-0.36)/2),M['conc']),0.03))

def ring_band(parts, M, cy, a0, a1, name='ring'):
    """slightly proud arch ring (voussoir band) on both faces"""
    inner=arc(cy,a0,a1,R,20); outer=arc(cy,a0,a1,R+RING,20)
    poly=inner+outer[::-1]
    for sx in (-1,1):
        x0,x1=(W,W+0.05) if sx>0 else (-W-0.05,-W)
        parts.append(prism_yz(name,poly if sx>0 else poly,x0,x1,M['conc']))

def build_feld(M):
    parts=[]
    poly=[(-HALF,DECK),(-HALF,ZC)]+arc(-HALF,math.pi/2,0,R)[1:]+arc(HALF,math.pi,math.pi/2,R)+[(HALF,DECK)]
    # make CCW seen from +X (y right, z up): reverse if needed
    a=sum(poly[i][0]*poly[(i+1)%len(poly)][1]-poly[(i+1)%len(poly)][0]*poly[i][1] for i in range(len(poly)))
    if a<0: poly=poly[::-1]
    parts.append(prism_yz('spandrel',poly,-W,W,M['conc']))
    ring_band(parts,M,-HALF,0,math.pi/2); ring_band(parts,M,HALF,math.pi/2,math.pi)
    pier(parts,M)
    parapets(parts,M,-HALF,HALF)
    track(parts,M,-HALF,HALF)
    return parts

def build_ende(M):
    """end of the viaduct: half arch from the crown at y=-7.5 (joins a bay) into a massive abutment end pier
    (y -1.35..6) with full-height pilasters, then splayed wing walls to y=15 holding the embankment"""
    parts=[]; YA=6.0; YE=15.0
    poly=[(-HALF,DECK),(-HALF,ZC)]+arc(-HALF,math.pi/2,0,R)[1:]+[(YA,ZS),(YA,DECK)]
    a=sum(poly[i][0]*poly[(i+1)%len(poly)][1]-poly[(i+1)%len(poly)][0]*poly[i][1] for i in range(len(poly)))
    if a<0: poly=poly[::-1]
    parts.append(prism_yz('spandrel',poly,-W,W,M['conc']))
    ring_band(parts,M,-HALF,0,math.pi/2)
    hy=(YA+TY/2)/2; cy=(YA-TY/2)/2
    pier(parts,M,cy=cy,hx=3.0,hy=hy,pil=False)
    for sx in (-1,1):   # bold end pylon pilasters on the outer faces, full height to the parapet
        parts.append(bev(box('end_pilaster',(0.4,2.6,DECK+1.3-ZS),(sx*(W+0.2),-TY/2+1.3,(ZS+DECK+1.3)/2),M['conc']),0.04))
        parts.append(bev(box('end_pilaster_cap',(0.62,2.9,0.22),(sx*(W+0.2),-TY/2+1.3,DECK+1.38),M['cope']),0.04))
        parts.append(bev(box('end_panel',(0.08,3.2,4.0),(sx*(W+0.04),2.6,DECK-3.0),M['cope']),0.02))   # recessed name-panel frame (blank)
    # wing walls: one continuous wall per side, splayed outward 14 deg, top sloping down to the embankment
    ang=math.radians(14); YW=YA-0.3
    for sx in (-1,1):
        def P(y,off,z): return (sx*(W-0.1+math.tan(ang)*(y-YW)+off),y,z)
        zt0,zt1=DECK+1.0,DECK-5.5
        for (nm,t0,t1,zb,mm) in (('wing',0.0,0.65,ZB,M['conc']),):
            vs=[P(YW,t0,zb),P(YE,t0,zb),P(YE,t0,zt1),P(YW,t0,zt0),P(YW,t1,zb),P(YE,t1,zb),P(YE,t1,zt1),P(YW,t1,zt0)]
            f=[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
            if sx<0: f=[tuple(reversed(q)) for q in f]
            parts.append(mesh(nm,vs,f,mm))
        vs=[P(YW,-0.08,zt0),P(YE,-0.08,zt1),P(YE,0.75,zt1),P(YW,0.75,zt0)]
        vs=vs+[(x,y,z+0.18) for x,y,z in vs]
        f=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
        if sx<0: f=[tuple(reversed(q)) for q in f]
        parts.append(mesh('wing_cope',vs,f,M['cope']))
        # damp foot of the wing wall
        vs=[P(YW,-0.03,ZB),P(YE,-0.03,ZB),P(YE,-0.03,2.0),P(YW,-0.03,2.0),P(YW,0.68,ZB),P(YE,0.68,ZB),P(YE,0.68,2.0),P(YW,0.68,2.0)]
        f=[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
        if sx<0: f=[tuple(reversed(q)) for q in f]
        parts.append(mesh('wing_foot',vs,f,M['damp']))
    # deck slab over the fill so the track continues onto the embankment
    pitch=mat('viadukt_pflaster',T.rubble('viadukt_pflaster',512,cells=9,col=(0.42,0.42,0.36),mortar=(0.25,0.27,0.18),seed=27,moss=1.0))
    rings=[]
    for y in (YW,YE):
        wi=W-0.1+math.tan(ang)*(y-YW)+0.02; zt=DECK+1.0+(DECK-5.5-DECK-1.0)*(y-YW)/(YE-YW)
        rings.append([(-wi,y,ZB),(wi,y,ZB),(wi,y,zt),(2.6,y,DECK),(-2.6,y,DECK),(-wi,y,zt)])
    fill=loft('fill',rings,pitch,closed=True,cap=True,smooth_=False); parts.append(fill)
    parapets(parts,M,-HALF,YA)
    track(parts,M,-HALF,YE)
    return parts

def finish(parts,name):
    apply_all()
    for o in parts:
        sc={'viadukt_schotter':0.5,'viadukt_schwelle':1.0,'viadukt_schiene':1.0,'viadukt_stuhl':2.0,'viadukt_pflaster':0.4}.get(o.data.materials[0].name if o.data.materials else '',1/8)
        uvbox(o,sc)
    # join per material to keep draw calls low
    bym={}
    for o in parts: bym.setdefault(o.data.materials[0].name,[]).append(o)
    out=[]
    for mn,objs in bym.items():
        j=join(objs,f'{name}_{mn.replace("viadukt_","")}'); out.append(j)
    for o in out: smooth(o,30)
    return out

def run(which):
    reset(); M=materials()
    parts=build_feld(M) if which=='feld' else build_ende(M)
    name='viadukt_feld' if which=='feld' else 'viadukt_ende'
    objs=finish(parts,name)
    # root empty so the game gets one node
    root=bpy.data.objects.new(name,None); bpy.context.scene.collection.objects.link(root)
    for o in objs: o.parent=root
    tris=stats(); export(name); info=glbinfo(f'/home/user/hw/out/glb/{name}.glb')
    mn,mx,sz=bbox(); print('BBOX',mn,mx)
    manifest_add(f'{name}.glb','bridge',(sz.x,sz.z,sz.y),(),
        'Viadukt-Feld (15 m, Massenbeton wie Glenfinnan), Bogenscheitel an beiden Enden -> nahtlos reihbar; Ursprung = Gelaende an Pfeilermitte, Schienenoberkante ~30.56 m, Pfeiler reicht 15 m unter Ursprung' if which=='feld' else
        'Viadukt-Widerlager/Endpfeiler mit Fluegelmauern; gleiches Raster wie viadukt_feld (an Feldposition setzen, Halbbogen schliesst bei y=-7.5 an), fuer das andere Ende 180 Grad drehen')
    # previews: ground + neighbouring bays (instances, preview only)
    gm=mat('_gras',T.cloth('_gras',(0.20,0.27,0.12),256)); g=ground_plane(0,400,gm)
    if which=='feld':
        for dy in (-L,L,-2*L):
            for o in objs:
                c=o.copy(); c.parent=None; c.matrix_world=o.matrix_world; c.location.y+=dy; bpy.context.scene.collection.objects.link(c)
        preview(name,(48,-40,22),(0,-6,16),lens=30,samples=20)
        preview(name,(3.6,-9,33.2),(-0.5,4,30.3),lens=28,samples=20,extra='_detail')
    else:
        before=set(bpy.context.scene.objects)
        bpy.ops.import_scene.gltf(filepath='/home/user/hw/out/glb/viadukt_feld.glb')
        for o in set(bpy.context.scene.objects)-before:
            if o.parent is None: o.location.y-=L
        preview(name,(42,26,20),(0,0,16),lens=30,samples=20)
        preview(name,(30,-36,14),(0,-4,18),lens=30,samples=20,extra='_b')

if MODE in ('feld','both'): run('feld')
if MODE in ('ende','both'): run('ende')
