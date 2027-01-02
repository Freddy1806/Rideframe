# "Schattengeist" (moor ghost): original floating hooded wraith for the Highland moor. 2.6 m tall, hovering 0.5 m
# above the ground. Design hooks that set it apart from any film creature: a pair of weathered antler-like tines
# growing from the hood, a short lichen-grey shoulder mantle, and a small iron lantern with a cold will-o'-the-wisp
# light carried in its left hand. Face = dark void with two faint cold-blue glow points. Ragged grey-black cloak
# with long tattered strips and a semi-transparent wispy hem (alpha BLEND).
# Single mesh (multi-material) with morph targets; one looping clip "Schweben" (4 s): bob + travelling sway of the
# cloak/strips + lantern swing. Forward = -Y. Origin = ground below the figure.
import sys; sys.path.insert(0,'/home/user/hw/blender'); from bl import *; import texlib as T
import numpy as np
reset(); rng=np.random.default_rng(13)
tuch=mat_alpha('geist_tuch',jpg(T.ragged_cloth('geist_tuch',512,col=(0.13,0.13,0.145),seed=71),col=False),clip=False)
mantel=mat_alpha('geist_mantel',jpg(T.ragged_cloth('geist_mantel',512,col=(0.19,0.20,0.19),seed=73),col=False),clip=False)
void=mat('geist_leere',color=(0.004,0.004,0.006),rough=1.0)
eye=mat('geist_augen',color=(0.3,0.5,0.9),emit=(0.25,0.5,1.0))
bone=mat('geist_knochen',jpg(T.rust_steel('geist_knochen',256,seed=75,col=(0.50,0.49,0.45))),rough=0.75)
antler=mat('geist_geweih',jpg(T.wood('geist_geweih',(0.42,0.39,0.33),256,seed=77)),rough=0.8)
iron=mat('geist_eisen',jpg(T.painted_metal('geist_eisen',(0.07,0.07,0.07),256,grime=0.7)),metal=0.6)
wisp=mat('geist_irrlicht',color=(0.7,0.88,1.0),emit=(0.55,0.8,1.0))
parts=[]
def P(o,grp=None,w=1.0):
    if grp:
        vg=o.vertex_groups.new(name=grp); vg.add(list(range(len(o.data.vertices))),w,'REPLACE')
    parts.append(o); return o
def ring_uv(o,us,vfun):
    me=o.data; L=me.uv_layers[0]
    for poly in me.polygons:
        cx=sum(me.vertices[i].co.x for i in poly.vertices)/len(poly.vertices); cy=sum(me.vertices[i].co.y for i in poly.vertices)/len(poly.vertices)
        ac=math.atan2(cy,cx)
        for li in poly.loop_indices:
            v=me.vertices[me.loops[li].vertex_index].co; a=math.atan2(v.y,v.x)
            if a-ac>math.pi: a-=2*math.pi
            if ac-a>math.pi: a+=2*math.pi
            L.data[li].uv=((a/(2*math.pi)+0.5)*us, vfun(v))
# ---------- cloak body (open tube), vertical folds, irregular hem
prof=[(2.22,0.25,0.17),(2.14,0.36,0.22),(1.95,0.34,0.22),(1.70,0.29,0.21),(1.45,0.30,0.23),(1.2,0.36,0.28),(1.0,0.44,0.35),(0.86,0.52,0.42)]
NV=40; rings=[]; hem=[0.86+rng.normal(0,0.05) for _ in range(NV)]
zs=np.linspace(2.22,0.86,18)
def interp(z):
    for i in range(len(prof)-1):
        z0,a0,b0=prof[i]; z1,a1,b1=prof[i+1]
        if z1<=z<=z0: t=(z0-z)/(z0-z1); return a0+(a1-a0)*t,b0+(b1-b0)*t
    return prof[-1][1],prof[-1][2]
for j,z in enumerate(zs):
    rx,ry=interp(z); ring=[]
    for k in range(NV):
        a=2*math.pi*k/NV; fold=1+(0.07*math.sin(8*a+1.3)+0.04*math.sin(13*a))*min(1,(2.2-z)/0.8)
        zz=z if j<len(zs)-1 else hem[k]
        if j>=len(zs)-3: zz=z+(hem[k]-0.86)*(j-(len(zs)-4))/3
        ring.append((math.cos(a)*rx*fold, math.sin(a)*ry*fold, zz))
    rings.append(ring)
cloak=loft('cloak',rings,tuch,closed=True,cap=False,smooth_=True)
ring_uv(cloak,3.0,lambda v:min(1.0,(v.z-0.80)/1.2))
P(cloak,'cloth',1.0)
# ---------- hood: lofted from the face opening (front, -y) to a drawn-back point, with a peak
hr=[]
for i,y in enumerate(np.linspace(-0.25,0.24,12)):
    t=(y+0.25)/0.49; rx=0.15+0.10*math.sin(min(1,t*1.4)*math.pi/2)-0.20*max(0,t-0.7)**1.5*3
    rz=0.21+0.10*math.sin(min(1,t*1.4)*math.pi/2)-0.25*max(0,t-0.75)**1.5*3
    rx=max(rx,0.02); rz=max(rz,0.03); zc=2.46+0.05*t+0.12*max(0,t-0.5)
    ring=[]
    for k in range(28):
        a=2*math.pi*k/28; bulge=1+0.05*math.sin(5*a+i)
        ring.append((math.cos(a)*rx*bulge, y+0.03*math.sin(a*3)*t, zc+math.sin(a)*rz*bulge+ (0.07*t if math.sin(a)>0.6 else 0)))
    hr.append(ring)
hood=loft('hood',hr,tuch,closed=True,cap=False,smooth_=True)
ring_uv(hood,2.0,lambda v:0.75+0.2*(v.y+0.25))
P(hood,'cloth',0.08)
rim=[]
for i in range(3):
    s=1.0+0.05*i
    rim.append([(math.cos(2*math.pi*k/28)*0.155*s,-0.255+0.012*i,2.46+math.sin(2*math.pi*k/28)*0.215*s) for k in range(28)])
o=loft('rim',rim,tuch,closed=True,cap=False,smooth_=True); ring_uv(o,2.0,lambda v:0.9); P(o,'cloth',0.05)
# face void + faint eyes deep inside
P(sph('void',0.17,(0,-0.12,2.45),void,scale=(1.0,0.55,1.3),seg=16))
for sx in (-1,1): P(sph('eye',0.016,(sx*0.055,-0.21,2.49),eye,seg=8))
# ---------- antler-like tines from the hood crown (bone-grey, weathered)
def tube(name,pts,radii,m,nseg=6):
    pts=[Vector(p) for p in pts]; rings=[]
    for i,(c,r) in enumerate(zip(pts,radii)):
        d=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized(); a=d.orthogonal().normalized(); b=d.cross(a)
        rings.append([tuple(c+(a*math.cos(2*math.pi*k/nseg)+b*math.sin(2*math.pi*k/nseg))*r) for k in range(nseg)])
    o=loft(name,rings,m,closed=True,cap=True,smooth_=True); return o
for sx in (-1,1):
    beam=[(sx*0.08,0.02,2.70),(sx*0.15,0.06,2.82),(sx*0.24,0.12,2.93),(sx*0.30,0.20,3.02),(sx*0.33,0.30,3.08)]
    P(tube('antler',beam,[0.028,0.024,0.019,0.013,0.004],antler))
    for (i,dv,L) in ((1,(0.02,-0.10,0.10),1.0),(2,(-0.05,-0.06,0.13),0.9),(3,(0.06,0.02,0.10),0.7)):
        b0=Vector(beam[i]); tip=b0+Vector((sx*dv[0],dv[1],dv[2]))*L*1.3
        mid=b0.lerp(tip,0.5)+Vector((0,0,0.02))
        P(tube('tine',[b0,mid,tip],[0.016,0.011,0.003],antler,5))
# ---------- shoulder mantle (short ragged cape)
mr=[]
for j,z in enumerate(np.linspace(2.27,1.86,6)):
    t=j/5; rx=0.28+0.15*math.sin(t*math.pi/2); ry=0.20+0.12*math.sin(t*math.pi/2); ring=[]
    for k in range(NV):
        a=2*math.pi*k/NV; zz=z if j<5 else z-0.12*abs(math.sin(a*7+1))-rng.uniform(0,0.06)
        ring.append((math.cos(a)*rx*(1.06+0.03*math.sin(9*a)),math.sin(a)*ry*(1.06+0.03*math.sin(9*a)),zz))
    mr.append(ring)
o=loft('mantle',mr,mantel,closed=True,cap=False,smooth_=True); ring_uv(o,3.0,lambda v:min(1,(v.z-1.62)/0.65)); P(o,'cloth',0.35)
# ---------- sleeves (bell shaped) + bony hands
def sleeve(sx,pts):
    pts=[Vector(p) for p in pts]; rings=[]; n=len(pts)
    for i,c in enumerate(pts):
        d=(pts[min(i+1,n-1)]-pts[max(i-1,0)]).normalized(); a=d.orthogonal().normalized(); b=d.cross(a); r=0.06+0.075*(i/(n-1))**1.5
        rings.append([tuple(c+(a*math.cos(2*math.pi*k/14)+b*math.sin(2*math.pi*k/14))*r*(1+0.08*math.sin(k*3+i))) for k in range(14)])
    o=loft('sleeve',rings,tuch,closed=True,cap=False,smooth_=True); ring_uv(o,1.0,lambda v:0.5+0.3*v.z/2.2); return P(o,'cloth',0.45)
sleeve(1,[(0.34,0.0,2.12),(0.40,-0.10,1.85),(0.39,-0.24,1.60),(0.37,-0.36,1.42)])
sleeve(-1,[(-0.34,0.0,2.12),(-0.41,-0.08,1.85),(-0.41,-0.20,1.62),(-0.40,-0.30,1.47)])
def hand(base,fwd,curl,grp=None):
    base=Vector(base); fwd=Vector(fwd).normalized(); side=fwd.cross(Vector((0,0,1))).normalized(); down=side.cross(fwd).normalized()*-1
    P(sph('palm',0.05,tuple(base+fwd*0.04),bone,scale=(1,1,1),seg=8),grp)
    for i in range(4):
        o=(i-1.5)*0.022; root=base+fwd*0.07+side*o
        k1=root+fwd*0.06+down*0.01*curl; k2=k1+(fwd*0.045+down*0.03*curl); tip=k2+(fwd*0.025+down*0.04*curl)
        P(tube('finger',[root,k1,k2,tip],[0.009,0.008,0.007,0.002],bone,5),grp)
        P(sph('knuckle',0.011,tuple(k1),bone,seg=6),grp)
    th=base+fwd*0.03-side*0.04
    P(tube('thumb',[th,th+fwd*0.04-side*0.03,th+fwd*0.07-side*0.03+down*0.02],[0.009,0.007,0.002],bone,5),grp)
    P(tube('wrist',[base-fwd*0.10,base+fwd*0.02],[0.018,0.022],bone,6),grp)
hand((0.37,-0.42,1.38),(0.05,-1,-0.35),1.2,'cloth');
hand((-0.40,-0.36,1.42),(0,-1,-0.8),2.0)
# ---------- lantern on a short chain, cold wisp light inside
LX,LY,LZ=-0.40,-0.47,1.36
chain=[Vector((LX,LY,LZ-0.02*i*1.0)) for i in range(0,1)]
for i in range(6):
    o=cyl('link',0.012,0.035,(LX,LY,LZ-0.05-0.04*i),iron,rot=(0,math.pi/2 if i%2 else 0,0),verts=6); P(o,'lantern',1.0)
lz=LZ-0.42
for sx in (-1,1):
    for sy in (-1,1): P(box('bar',(0.012,0.012,0.2),(LX+sx*0.06,LY+sy*0.06,lz),iron),'lantern',1.0)
for z in (lz-0.1,lz+0.1):
    for (dx,dy,sx_,sy_) in ((0,0.06,0.13,0.012),(0,-0.06,0.13,0.012),(0.06,0,0.012,0.13),(-0.06,0,0.012,0.13)):
        P(box('rail',(sx_,sy_,0.012),(LX+dx,LY+dy,z),iron),'lantern',1.0)
P(cyl('cap',0.10,0.08,(LX,LY,lz+0.14),iron,verts=8,r2=0.02),'lantern',1.0)
P(cyl('base',0.08,0.03,(LX,LY,lz-0.11),iron,verts=8),'lantern',1.0)
P(sph('wisp',0.04,(LX,LY,lz),wisp,seg=10),'lantern',1.0)
P(sph('wisp_halo',0.075,(LX,LY,lz),mat_alpha('geist_schein',jpg(T.ragged_cloth('geist_schein',64,col=(0.5,0.7,0.9),seed=79),col=False),clip=False,alpha_mul=0.25,emit=((0.5,0.75,1.0),1.5)),seg=10),'lantern',1.0)
# ---------- long tattered strips hanging from cloak, mantle and sleeves
SV=[];SF=[];SUV=[];SW=[]
def strip(top,length,width,ang,mi_mat):
    n=9; d=Vector((math.cos(ang),math.sin(ang),0)); side=Vector((-d.y,d.x,0))
    wob=rng.uniform(0,6.28); base=len(SV)
    for i in range(n+1):
        t=i/n; c=Vector(top)+Vector((0,0,-length*t))+d*(0.02+0.05*t)+side*0.03*math.sin(t*3+wob)
        w=width*(1-0.55*t)*(0.8+0.2*math.sin(t*9+wob))
        SV.extend([c-side*w/2,c+side*w/2]); vv=1.0-t*0.85
        SUV.extend([(0.0,vv),(width/0.25,vv)])
    for i in range(n): a=base+2*i; SF.append(((a,a+1,a+3,a+2),mi_mat))
for k in range(34):
    a=rng.uniform(0,2*math.pi); z=rng.uniform(0.95,1.5); rx,ry=interp(z)
    top=(math.cos(a)*rx*1.04,math.sin(a)*ry*1.04,z); bottom=rng.uniform(0.5,0.72)
    strip(top,z-bottom,rng.uniform(0.06,0.15),a,0)
for k in range(12):
    a=rng.uniform(0,2*math.pi); top=(math.cos(a)*0.44,math.sin(a)*0.32,1.82); strip(top,rng.uniform(0.25,0.55),rng.uniform(0.05,0.1),a,1)
for (cx,cy,cz) in ((0.38,-0.36,1.40),(-0.40,-0.30,1.45)):
    for k in range(5):
        a=rng.uniform(0,6.28); strip((cx+0.12*math.cos(a),cy+0.12*math.sin(a),cz),rng.uniform(0.3,0.6),rng.uniform(0.04,0.08),a,0)
me=bpy.data.meshes.new('strips'); me.from_pydata([tuple(v) for v in SV],[],[f for f,_ in SF]); me.update()
uvl=me.uv_layers.new(name='UVMap')
for poly in me.polygons:
    for li in poly.loop_indices: uvl.data[li].uv=SUV[me.loops[li].vertex_index]
me.materials.append(tuch); me.materials.append(mantel)
for poly,(_,mi) in zip(me.polygons,SF): poly.material_index=mi
so=bpy.data.objects.new('strips',me); bpy.context.scene.collection.objects.link(so); smooth(so,80)
P(so,'cloth',1.0)
# ---------- join into one mesh, UVs for the hard parts
for o in parts:
    if o.data.materials and o.data.materials[0].name in ('geist_knochen','geist_geweih','geist_eisen'): uvbox(o,6.0)
geist=join(parts,'schattengeist')
me=geist.data
# ---------- morph targets
gi={g.name:g.index for g in geist.vertex_groups}
def gw(v,name):
    if name not in gi: return 0.0
    for g in v.groups:
        if g.group==gi[name]: return g.weight
    return 0.0
basis=geist.shape_key_add(name='Basis',from_mix=False)
N=len(me.vertices); bob=np.zeros((N,3)); DA=np.zeros((N,3)); DB=np.zeros((N,3))
for v in me.vertices:
    x,y,z=v.co; bob[v.index]=(0,0,0.10)
    wc=gw(v,'cloth'); wl=gw(v,'lantern')
    if wc>0:
        a=wc*min(1.0,max(0.0,(2.05-z)/1.35))**1.4*0.14
        th=math.atan2(y,x); ph=3.2*(2.05-z)+th
        d=Vector((math.cos(th+1.3)*0.8+math.cos(th)*0.35, math.sin(th+1.3)*0.8+math.sin(th)*0.35, 0))
        DA[v.index]=tuple(d*a*math.sin(ph)+Vector((0,0,0.015*a/0.14*math.cos(ph)))); DB[v.index]=tuple(d*a*math.cos(ph))
    if wl>0:
        a=(1.36-z)*0.30
        DA[v.index]=(0.25*a,a,0.0); DB[v.index]=(a*0.6,-0.2*a,0.0)
def addkey(name,D):
    k=geist.shape_key_add(name=name,from_mix=False)
    for v in me.vertices: k.data[v.index].co=v.co+Vector(D[v.index])
    return k
kb=addkey('bob',bob); ka=addkey('sway_a',DA); kan=addkey('sway_a_neg',-DA); kbb=addkey('sway_b',DB); kbn=addkey('sway_b_neg',-DB)
sc=bpy.context.scene; sc.render.fps=24; sc.frame_start=0; sc.frame_end=96
for f in range(0,97,4):
    t=f/96.0; w=2*math.pi*t
    vals={kb:0.5+0.5*math.sin(w), ka:max(0,math.cos(w)), kan:max(0,-math.cos(w)), kbb:max(0,math.sin(w)), kbn:max(0,-math.sin(w))}
    for k,val in vals.items(): k.value=val; k.keyframe_insert('value',frame=f)
act=me.shape_keys.animation_data.action; act.name='Schweben'
try:
    for fc in act.fcurves:
        for kp in fc.keyframe_points: kp.interpolation='LINEAR'
except Exception as e: print('interp',e)
for k in (kb,ka,kan,kbb,kbn): k.value=0.0
sc.frame_set(0)
stats(); export('schattengeist',anim=True,img='AUTO',export_animation_mode='ACTIONS'); info=glbinfo('/home/user/hw/out/glb/schattengeist.glb')
mn,mx,sz=bbox(); print('BBOX',mn,mx)
manifest_add('schattengeist.glb','creature',(sz.x,sz.z,sz.y),info['anims'],'Moorgeist: schwebende Kapuzengestalt (2.6 m, 0.5 m ueber Boden), zerfetzter Umhang mit transparentem Saum, Geweih-Zinken an der Kapuze, Laterne mit kaltem Irrlicht, leeres Gesicht mit zwei blassblauen Augenpunkten; Morph-Animation Schweben (4 s Loop)')
gm=mat('_gras',T.cloth('_gras',(0.20,0.27,0.12),256)); ground_plane(0,40,gm)
preview('schattengeist',(1.6,-4.2,2.0),(0,0,1.75),lens=40,samples=32,size=(800,1000),world=(0.32,0.36,0.42))
sc.frame_set(48)
preview('schattengeist',(-2.6,-3.4,1.5),(0,0,1.7),lens=40,samples=32,size=(800,1000),world=(0.32,0.36,0.42),extra='_f48')
