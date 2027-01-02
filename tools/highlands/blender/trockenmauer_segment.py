# Dry stone wall (Highland/Borders "dyke") segment, 4 m long along Y, battered faces, slightly irregular top,
# upright cope stones and a couple of through-stones. Ends at y=+-2 share the same profile -> segments chain.
# Origin = ground, centre of the segment.
import sys; sys.path.insert(0,'/home/user/hw/blender'); from bl import *; import texlib as T
import numpy as np
reset(); rng=np.random.default_rng(17)
LEN=4.0; H=1.05; B=0.74; TOP=0.40
dry=mat('mauer_trockenstein',T.rubble('mauer_trockenstein',1024,cells=6,col=(0.47,0.46,0.42),mortar=(0.05,0.05,0.045),seed=41,moss=0.8,rows_mul=3.0,stretch_y=1.0,joint=0.06,nrm=6.0))
cope=mat('mauer_deckstein',T.rubble('mauer_deckstein',512,cells=3,col=(0.50,0.49,0.46),mortar=(0.08,0.08,0.07),seed=43,moss=0.9))
ph=rng.uniform(0,2*math.pi,8)
def bump(y,z,side):
    e=math.sin(math.pi*(y+LEN/2)/LEN)            # 0 at both ends -> seamless chaining
    return e*(0.025*math.sin(y*3.1+ph[0]+side)+0.018*math.sin(y*7.3+z*5+ph[1]+side*2)+0.012*math.sin(y*13+z*11+ph[2]))
def ztop(y):
    e=math.sin(math.pi*(y+LEN/2)/LEN); return H+e*(0.04*math.sin(y*2.3+ph[3])+0.02*math.sin(y*5.9+ph[4]))
rings=[]; NZ=10
for y in np.linspace(-LEN/2,LEN/2,49):
    zt=ztop(y); ring=[]
    for side in (-1,1):
        zs=np.linspace(0,zt,NZ) if side<0 else np.linspace(zt,0,NZ)
        for z in zs:
            hw=B/2+(TOP/2-B/2)*(z/H); ring.append((side*(hw+bump(y,z,side)),y,z))
    rings.append(ring)
core=loft('core',rings,dry,closed=True,cap=True,smooth_=False)
parts=[core]
# cope stones on edge, leaning slightly, random thickness
y=-LEN/2+0.02
while y<LEN/2-0.08:
    w=min(0.12+0.13*rng.random(),LEN/2-0.02-y); h=0.22+0.12*rng.random(); wid=TOP+0.06+0.08*rng.random()
    yc=y+w/2
    parts.append(bev(box('cope',(wid,w-0.012,h),(rng.normal(0,0.02),yc,ztop(yc)+h/2-0.03),cope,rot=(rng.normal(0,0.07),rng.normal(0,0.04),rng.normal(0,0.05))),0.03,1))
    y+=w
# through-stones poking out both faces, and a few proud face stones
for yc in (-0.9,1.1):
    parts.append(bev(box('through',(B+0.2,0.28,0.12),(0,yc,0.55),cope,rot=(0,rng.normal(0,0.04),rng.normal(0,0.06))),0.03,1))
for i in range(10):
    side=rng.choice([-1,1]); yc=rng.uniform(-1.7,1.7); z=rng.uniform(0.1,0.9); hw=B/2+(TOP/2-B/2)*(z/H)
    s=(0.25+0.2*rng.random(),0.14+0.1*rng.random())
    parts.append(bev(box('face',(0.12,s[0],s[1]),(side*(hw+0.01),yc,z),dry,rot=(rng.normal(0,0.1),math.atan((B-TOP)/2/H)*side,rng.normal(0,0.15))),0.03,1))
apply_all()
for o in parts: uvbox(o,{'mauer_trockenstein':0.5,'mauer_deckstein':1.2}[o.data.materials[0].name])
bym={}
for o in parts: bym.setdefault(o.data.materials[0].name,[]).append(o)
objs=[join(v_,'trockenmauer_'+k_.split('_')[1]) for k_,v_ in bym.items()]
for o in objs:
    bpy.context.view_layer.objects.active=o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    smooth(o,40); o.select_set(False)
root=bpy.data.objects.new('trockenmauer_segment',None); bpy.context.scene.collection.objects.link(root)
for o in objs: o.parent=root
stats(); export('trockenmauer_segment'); glbinfo('/home/user/hw/out/glb/trockenmauer_segment.glb')
mn,mx,sz=bbox(); print('BBOX',mn,mx)
manifest_add('trockenmauer_segment.glb','prop',(sz.x,sz.z,sz.y),(),'Trockensteinmauer-Segment 4 m (entlang Laengsachse/glTF Z), Hoehe ~1.3 m mit Hochkant-Decksteinen; Enden profilgleich -> aneinanderreihbar')
for dy in (-LEN,LEN):
    for o in objs:
        c=o.copy(); c.parent=None; c.matrix_world=o.matrix_world; c.location.y+=dy; bpy.context.scene.collection.objects.link(c)
gm=mat('_gras',T.cloth('_gras',(0.20,0.27,0.12),256)); ground_plane(0,60,gm)
preview('trockenmauer_segment',(3.2,-4.2,1.6),(0,0.5,0.6),lens=30,samples=20)
