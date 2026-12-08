# Heather clump (Calluna vulgaris), ~0.75 m across, 0.45 m high: crossed + leaning alpha cards in a dome,
# purple flower spikes on top, woody base. Alpha MASK. Origin = ground centre.
import sys; sys.path.insert(0,'/home/user/hw/blender'); from bl import *; import texlib as T
import numpy as np
reset(); rng=np.random.default_rng(9)
hm=mat_alpha('heide_karte',jpg(T.heather_card('heide_karte',512,seed=61),col=False),clip=True)
hm2=hm
V=[];F=[];UV=[];MI=[]
def card(c,yaw,tilt,w,h,mi):
    d=Vector((math.cos(yaw),math.sin(yaw),0)); n=Vector((-d.y,d.x,0))
    up=Vector((0,0,1))*math.cos(tilt)+n*math.sin(tilt)
    q=[c-d*w/2, c+d*w/2, c+d*w/2+up*h, c-d*w/2+up*h]
    i=len(V); V.extend(q); F.append((i,i+1,i+2,i+3)); UV.extend([(0,0),(1,0),(1,1),(0,1)]); MI.append(mi)
for k in range(3):                       # central crossed cards
    card(Vector((0,0,-0.02)),k*math.pi/3+rng.normal(0,0.1),rng.normal(0,0.08),0.75,0.48,k%2)
for k in range(9):                       # outer ring, leaning outward
    a=2*math.pi*k/9+rng.normal(0,0.2); r=rng.uniform(0.12,0.22)
    c=Vector((math.cos(a)*r,math.sin(a)*r,-0.02))
    card(c,a+math.pi/2+rng.normal(0,0.3),-rng.uniform(0.25,0.55),rng.uniform(0.45,0.6),rng.uniform(0.30,0.42),k%2)
me=bpy.data.meshes.new('heide'); me.from_pydata([tuple(x) for x in V],[],F); me.update()
uvl=me.uv_layers.new(name='UVMap')
for poly in me.polygons:
    for k,li in enumerate(poly.loop_indices): uvl.data[li].uv=UV[poly.vertices[k]]
me.materials.append(hm)
pass
o=bpy.data.objects.new('heidekraut',me); bpy.context.scene.collection.objects.link(o)
# soft dome normals (look like a bush, not like flat cards)
me.update()
try:
    me.normals_split_custom_set_from_vertices([tuple((Vector(v.co)-Vector((0,0,-0.25))).normalized()) for v in me.vertices])
except Exception as e: print('normals',e)
stats(); export('heidekraut',img='AUTO'); glbinfo('/home/user/hw/out/glb/heidekraut.glb')
mn,mx,sz=bbox(); print('BBOX',mn,mx)
manifest_add('heidekraut.glb','plant',(sz.x,sz.z,sz.y),(),'Heidekraut-Busch (Calluna), ~0.75 m, lila Bluetenaehren, Alpha-Karten (Maske); fuer Streuung auf Moorflaechen')
gm=mat('_gras',T.cloth('_gras',(0.20,0.27,0.12),256)); ground_plane(0,20,gm)
for i in range(6):
    c=o.copy(); c.location=(rng.uniform(-1.5,1.5),rng.uniform(0.5,2.5),0); c.rotation_euler.z=rng.uniform(0,6.28); s=rng.uniform(0.8,1.2); c.scale=(s,s,s); bpy.context.scene.collection.objects.link(c)
preview('heidekraut',(1.2,-1.8,0.7),(0,0.6,0.22),lens=35,samples=24,size=(960,720))
