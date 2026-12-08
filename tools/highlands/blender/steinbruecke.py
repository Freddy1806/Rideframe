# Old single-arch Highland packhorse bridge: rubble masonry, 12 m segmental arch, steep hump, low parapets with
# upright cope-and-cock stones, splayed wing walls. Road 3.5 m. Origin = road centre at the crown (on the deck).
import sys; sys.path.insert(0,'/home/user/hw/blender'); from bl import *; import texlib as T
import numpy as np
reset()
SPAN=12.0; RISE=4.6; RING=0.6
R=((SPAN/2)**2+RISE**2)/(2*RISE)
ZCI=-1.05                    # crown intrados
ZS=ZCI-RISE                  # springing
ZC0=ZS+RISE-R                # arc centre z
ZB=-8.0                      # foundations (sink into terrain / river bed)
HW=1.75; PW=0.45; XO=HW+PW   # half road width, parapet thickness, outer face
YE=11.5; HUMP=3.1
def zr(y): t=min(abs(y)/YE,1.0); return -HUMP*(t*t*(1.2-0.2*t))   # road profile, 0 at crown
rubble=mat('bruecke_bruchstein',T.rubble('bruecke_bruchstein',1024,cells=7,col=(0.46,0.44,0.40),mortar=(0.34,0.32,0.28),seed=21,moss=0.7))
vous=mat('bruecke_gewoelbe',T.rubble('bruecke_gewoelbe',512,cells=4,col=(0.42,0.41,0.39),mortar=(0.30,0.29,0.26),seed=23,moss=0.4))
road=mat('bruecke_pflaster',T.rubble('bruecke_pflaster',512,cells=14,col=(0.44,0.41,0.36),mortar=(0.22,0.20,0.15),seed=25,moss=0.9))
cope=mat('bruecke_abdeckstein',T.rubble('bruecke_abdeckstein',512,cells=5,col=(0.50,0.49,0.46),mortar=(0.3,0.3,0.28),seed=29,moss=0.6))
parts=[]; rng=np.random.default_rng(5)
def arcpt(a,r): return (r*math.cos(a), ZC0+r*math.sin(a))
a0=math.atan2(ZS-ZC0,SPAN/2); a1=math.pi-a0
# ---- main body: spandrel walls + barrel + abutments as one extruded Y-Z polygon
top=[(y,zr(y)) for y in np.linspace(-YE,YE,41)]
arcp=[arcpt(a1+(a0-a1)*i/32,R) for i in range(33)]     # from -y springing over crown to +y
arcp=[(y,z) for y,z in arcp]
poly=top+[(YE,ZB),(SPAN/2,ZB)]+[p for p in arcp[::-1]]+[(-SPAN/2,ZB),(-YE,ZB)]
area=sum(poly[i][0]*poly[(i+1)%len(poly)][1]-poly[(i+1)%len(poly)][0]*poly[i][1] for i in range(len(poly)))
if area<0: poly=poly[::-1]
n=len(poly); v=[(-XO,y,z) for y,z in poly]+[(XO,y,z) for y,z in poly]
f=[tuple(range(n))[::-1],tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
parts.append(mesh('body',v,f,rubble))
# slight batter bulge: a second, inset skin is not needed - instead add a projecting plinth course at the abutment feet
for sy in (-1,1):
    parts.append(bev(box('plinth',(2*XO+0.3,YE-SPAN/2+0.3,1.2),(0,sy*(SPAN/2+(YE-SPAN/2)/2+0.0)+sy*0.15*0,ZB+0.6+1.0),rubble),0.08))
# ---- voussoirs (arch ring stones), proud of the face, irregular lengths
nv=31
for sx in (-1,1):
    for i in range(nv):
        t0=a1+(a0-a1)*(i+0.04)/nv; t1=a1+(a0-a1)*(i+0.96)/nv
        L=RING*(0.85+0.4*rng.random())
        pts=[arcpt(t0,R-0.02),arcpt(t1,R-0.02),arcpt(t1,R+L),arcpt(t0,R+L)]
        d=0.06+0.03*rng.random(); x0,x1=(XO-0.02,XO+d) if sx>0 else (-XO-d,-XO+0.02)
        vv=[(x0,y,z) for y,z in pts]+[(x1,y,z) for y,z in pts]
        ff=[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
        if sx>0: ff=[tuple(reversed(q)) for q in ff]
        o=mesh('vous',vv,ff,vous); bev(o,0.02,1); parts.append(o)
# ---- road surface (setts / cobbles), slightly cambered
rings=[]
for y in np.linspace(-YE,YE,41):
    z=zr(y); rings.append([(-HW,y,z+0.03),(-HW*0.5,y,z+0.07),(0,y,z+0.09),(HW*0.5,y,z+0.07),(HW,y,z+0.03)])
verts=[p for r in rings for p in r]; k=5; fa=[]
for j in range(len(rings)-1):
    for i in range(k-1): a=j*k+i; fa.append((a,a+1,a+1+k,a+k))
parts.append(mesh('road',verts,fa,road))
# ---- parapets following the hump (lofted), cope-and-cock stones on top
PH=0.72
for sx in (-1,1):
    rings=[]
    for y in np.linspace(-YE,YE,41):
        z=zr(y); xi=sx*HW; xo=sx*XO
        rings.append([(xi,y,z),(xo,y,z),(xo,y,z+PH),(xi,y,z+PH)])
    o=loft('parapet',rings,rubble,closed=True,cap=True,smooth_=False)
    sr=[]
    for y in np.linspace(-YE+0.3,YE-0.3,41):
        z=zr(y)-0.12; xa=sx*(XO-0.05); xb=sx*(XO+0.09)
        sr.append([(xa,y,z-0.16),(xb,y,z-0.16),(xb,y,z),(xa,y,z)])
    parts.append(loft('stringcourse',sr,cope,closed=True,cap=True,smooth_=False))
    if sx<0:
        o.data.flip_normals() if hasattr(o.data,'flip_normals') else None
    parts.append(o)
    y=-YE+0.12
    while y<YE-0.1:
        w=0.16+0.14*rng.random(); h=0.22+0.12*rng.random()
        yc=y+w/2; z=zr(yc)+PH; slope=(zr(yc+0.05)-zr(yc-0.05))/0.1
        c=box('cope',(PW+0.06+0.06*rng.random(),w-0.025,h),(sx*(HW+PW/2)+rng.normal(0,0.015),yc,z+h/2-0.03),cope,0.025,rot=(math.atan(slope)+rng.normal(0,0.05),rng.normal(0,0.03),rng.normal(0,0.02)))
        parts.append(c); y+=w
# ---- splayed wing walls at the four corners
for sy in (-1,1):
    for sx in (-1,1):
        ang=math.radians(28); Lw=3.2
        def P(s,off,z): return (sx*(XO-PW+off+math.sin(ang)*s), sy*(YE-0.05+math.cos(ang)*s), z)
        zt0=zr(YE)+PH; zt1=zt0-1.6
        vv=[P(0,0,ZB),P(Lw,0,ZB),P(Lw,0,zt1),P(0,0,zt0),P(0,PW+0.05,ZB),P(Lw,PW+0.05,ZB),P(Lw,PW+0.05,zt1),P(0,PW+0.05,zt0)]
        ff=[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
        if sx*sy<0: ff=[tuple(reversed(q)) for q in ff]
        parts.append(mesh('wing',vv,ff,rubble))
        # rough cap on the wing wall
        cv=[P(0,-0.04,zt0),P(Lw,-0.04,zt1),P(Lw,PW+0.09,zt1),P(0,PW+0.09,zt0)]; cv=cv+[(x,y,z+0.16) for x,y,z in cv]
        cf=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
        if sx*sy<0: cf=[tuple(reversed(q)) for q in cf]
        parts.append(mesh('wingcap',cv,cf,cope))
        # end pier (rounded stone) where parapet meets wing
        parts.append(smooth(cyl('endstone',0.32,0.9,(sx*(HW+PW/2),sy*(YE-0.1),zr(YE)+PH*0.6),cope,verts=10)))
# a few fallen / loose stones at the foot
for i in range(7):
    s=0.25+0.3*rng.random(); sy=rng.choice([-1,1])
    parts.append(bev(box('loose',(s,s*0.8,s*0.6),(rng.uniform(-3,3),sy*rng.uniform(5.2,6.2),ZS-0.3),vous,rot=tuple(rng.normal(0,0.4,3))),0.06))
apply_all()
for o in parts:
    mn=o.data.materials[0].name
    uvbox(o,{'bruecke_bruchstein':1/3,'bruecke_gewoelbe':1.2,'bruecke_pflaster':0.5,'bruecke_abdeckstein':1.5}[mn])
bym={}
for o in parts: bym.setdefault(o.data.materials[0].name,[]).append(o)
objs=[join(v_,'steinbruecke_'+k_.split('_')[1]) for k_,v_ in bym.items()]
for o in objs:
    bpy.context.view_layer.objects.active=o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    smooth(o,30); o.select_set(False)
root=bpy.data.objects.new('steinbruecke',None); bpy.context.scene.collection.objects.link(root)
for o in objs: o.parent=root
stats(); export('steinbruecke'); glbinfo('/home/user/hw/out/glb/steinbruecke.glb')
mn,mx,sz=bbox(); print('BBOX',mn,mx)
manifest_add('steinbruecke.glb','bridge',(sz.x,sz.z,sz.y),(),'Alte Highland-Packpferdbruecke, Bruchstein, 12 m Segmentbogen, Buckel, niedrige Bruestung; Fahrbahn 3.5 m; Ursprung = Fahrbahnmitte am Scheitel, Fundamente bis -8 m')
gm=mat('_gras',T.cloth('_gras',(0.20,0.27,0.12),256)); ground_plane(ZS-0.6,200,gm)
water=mat('_wasser',color=(0.05,0.07,0.07),rough=0.05); w=ground_plane(ZS-0.4,0,None); bpy.data.objects.remove(w)
preview('steinbruecke',(15,-13,-2.5),(0,0,-3.0),lens=28,samples=20)
preview('steinbruecke',(2.5,-14,1.8),(0,0,0.2),lens=28,samples=20,extra='_deck')
