# generic British-outline 4-6-0 tender steam locomotive (own design, no livery/lettering of any film). Forward = -Y (glTF +Z).
import sys; sys.path.insert(0,'/home/user/hw/blender'); from bl import *; import texlib
reset()
T=texlib
body=mat('lok_lack',T.painted_metal('lok_lack',(0.035,0.035,0.04),grime=0.5),metal=0.3)
green=mat('lok_gruen',T.painted_metal('lok_gruen',(0.05,0.16,0.09),grime=0.3),metal=0.25)
iron=mat('lok_eisen',T.painted_metal('lok_eisen',(0.06,0.055,0.05),grime=0.7),metal=0.6)
red=mat('lok_rot',T.painted_metal('lok_rot',(0.45,0.05,0.03),grime=0.4),metal=0.2)
brass=mat('lok_messing',color=(0.75,0.55,0.22),rough=0.3,metal=1)
steel=mat('lok_stahl',color=(0.55,0.55,0.56),rough=0.35,metal=1)
coal=mat('lok_kohle',T.stone_blocks('kohle',512,rows=30,cols=22,col=(0.05,0.05,0.055),mortar=(0.02,0.02,0.02),seed=11),rough=0.6)
glass=mat('lok_glas',color=(0.12,0.16,0.18),rough=0.05,metal=0.5)
lamp=mat('lok_lampe',color=(1,0.85,0.5),emit=(1,0.8,0.45))
wood_=mat('lok_holz',T.wood('lok_holz',(0.25,0.16,0.09)))
G=1.435/2+0.07  # wheel plane offset from centre
parts=[]
def P(o): parts.append(o); return o
# ---- frames / running plate
P(box('frame',(0.9,11.6,0.55),(0,-0.2,1.05),iron,0.02))
P(box('plate_L',(0.42,11.8,0.06),(1.18,-0.2,1.42),green,0.01)); P(box('plate_R',(0.42,11.8,0.06),(-1.18,-0.2,1.42),green,0.01))
P(box('valance_L',(0.04,11.8,0.22),(1.38,-0.2,1.31),red)); P(box('valance_R',(0.04,11.8,0.22),(-1.38,-0.2,1.31),red))
P(box('bufferbeam',(2.75,0.22,0.5),(0,-6.15,1.2),red,0.02))
for s in (1,-1):
    P(cyl('buffer',0.07,0.45,(s*0.88,-6.45,1.2),steel,rot=(math.pi/2,0,0),verts=16))
    P(cyl('bufferhead',0.2,0.06,(s*0.88,-6.68,1.2),steel,rot=(math.pi/2,0,0),verts=24))
P(box('coupling',(0.08,0.35,0.08),(0,-6.4,1.05),iron))
# ---- boiler, firebox, smokebox
P(smooth(cyl('boiler',0.82,5.2,(0,-1.75,2.45),green,rot=(math.pi/2,0,0),verts=48)))
for y in (-3.6,-2.0,-0.4,1.2): P(smooth(cyl('band',0.835,0.06,(0,y,2.45),brass,rot=(math.pi/2,0,0),verts=48)))
P(smooth(cyl('smokebox',0.86,1.6,(0,-5.15,2.45),body,rot=(math.pi/2,0,0),verts=48)))
P(smooth(cyl('smokebox_door',0.8,0.12,(0,-6.0,2.45),body,rot=(math.pi/2,0,0),verts=48)))
P(sph('door_dome',0.78,(0,-6.02,2.45),body,scale=(1,0.12,1)))
for z in (2.2,2.7): P(box('hinge',(0.9,0.04,0.06),(0.35,-6.1,z),iron))
P(cyl('door_handle',0.04,0.2,(0,-6.15,2.45),steel,rot=(math.pi/2,0,0),verts=12))
P(smooth(cyl('chimney',0.27,0.7,(0,-5.15,3.55),body,verts=32,r2=0.24)))
P(smooth(cyl('chimney_lip',0.33,0.1,(0,-5.15,3.92),body,verts=32)))
P(smooth(sph('dome',0.38,(0,-1.6,3.3),brass,scale=(1,1,0.7))))
P(smooth(cyl('dome_base',0.42,0.25,(0,-1.6,3.18),green,verts=32)))
P(smooth(cyl('safety',0.13,0.35,(0,0.6,3.4),brass,verts=16)))
P(cyl('whistle',0.05,0.3,(0.25,2.2,3.7),brass,verts=12))
P(box('firebox',(1.75,2.6,1.25),(0,2.15,2.2),green,0.1))
P(smooth(cyl('firebox_top',0.875,2.6,(0,2.15,2.82),green,rot=(math.pi/2,0,0),verts=48)))
P(box('ashpan',(1.2,2.4,0.4),(0,2.15,1.35),iron))
# ---- cab
P(box('cab_floor',(2.7,2.2,0.08),(0,4.6,1.48),iron))
for s in (1,-1):
    P(box('cab_side',(0.06,2.2,1.6),(s*1.32,4.6,2.3),green,0.01))
    P(box('cab_window',(0.07,0.5,0.45),(s*1.32,4.2,2.75),glass))
P(box('cab_front',(2.7,0.06,1.9),(0,3.52,2.45),green))
for s in (1,-1): P(box('spectacle',(0.07,0.02,0.4),(s*0.65,3.48,3.0),glass))
roof=cyl('cab_roof',1.45,2.5,(0,0,0),body,rot=(math.pi/2,0,0),verts=64); roof.scale=(1,0.22,1); bpy.context.view_layer.objects.active=roof; bpy.ops.object.transform_apply(rotation=True,scale=True); roof.location=(0,4.55,3.12); smooth(roof); P(roof)
P(box('cab_back',(2.7,0.06,0.9),(0,5.72,1.95),green))
# ---- cylinders, smoke deflectors, steps, lamps
for s in (1,-1):
    P(smooth(cyl('cylinder',0.36,1.2,(s*1.05,-4.4,1.25),green,rot=(math.pi/2,0,0),verts=32)))
    P(box('deflector',(0.03,1.6,1.25),(s*1.42,-4.9,2.2),body,0.01))
    P(box('step',(0.25,0.3,0.03),(s*1.4,3.6,0.75),iron)); P(box('step2',(0.25,0.3,0.03),(s*1.4,3.6,1.05),iron))
    P(box('handrail',(0.03,5.6,0.03),(s*0.95,-1.6,2.95),steel))
for x in (-0.9,0,0.9):
    P(cyl('lamp',0.11,0.22,(x,-6.2,1.62 if x else 1.62),body,verts=16)); P(cyl('lamp_lens',0.08,0.02,(x,-6.32,1.62),lamp,rot=(math.pi/2,0,0),verts=16))
P(cyl('lamp_top',0.11,0.22,(0,-5.9,3.35),body,verts=16)); P(cyl('lamp_top_lens',0.08,0.02,(0,-6.02,3.35),lamp,rot=(math.pi/2,0,0),verts=16))
# ---- wheels (separate named objects so the game can spin them)
wheels=[]
def wheel(name,r,y,spokes=16):
    objs=[]
    for s in (1,-1):
        x=s*G
        t=cyl(name+'_tyre',r,0.14,(x,y,r),steel,rot=(0,math.pi/2,0),verts=48); objs.append(t)
        rim=cyl(name+'_rim',r*0.88,0.16,(x+s*0.01,y,r),green,rot=(0,math.pi/2,0),verts=48); objs.append(rim)
        hub=cyl(name+'_hub',r*0.22,0.28,(x+s*0.05,y,r),green,rot=(0,math.pi/2,0),verts=24); objs.append(hub)
        for k in range(spokes):
            a=2*math.pi*k/spokes; c=Vector((x+s*0.04,y+math.cos(a)*r*0.5,r+math.sin(a)*r*0.5))
            sp=box(name+'_sp',(0.05,0.06,r*0.7),c,green,rot=(a-math.pi/2,0,0)); objs.append(sp)
        if r>0.8:  # balance weight
            bw=box(name+'_bw',(0.07,r*0.6,r*0.3),(x+s*0.05,y,r+r*0.55),green); objs.append(bw)
        ax=cyl(name+'_axle',0.08,2*G,(0,y,r),iron,rot=(0,math.pi/2,0),verts=12); objs.append(ax) if s==1 else None
    w=join(objs,name); bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY',center='BOUNDS'); wheels.append(w); return w
for i,y in enumerate((-5.1,-3.6)): wheel(f'wheel_bogie_{i}',0.48,y,10)
for i,y in enumerate((-1.6,0.55,2.7)): wheel(f'wheel_drive_{i}',0.92,y,18)
for s in (1,-1):
    P(box('coupling_rod',(0.06,4.5,0.12),(s*(G+0.17),0.55,0.92-0.45),steel,0.01))
    P(box('connecting_rod',(0.06,3.2,0.12),(s*(G+0.24),-2.4,1.0),steel,0.01))
    P(box('crosshead_guide',(0.08,1.1,0.08),(s*1.05,-3.4,1.25),steel))
lok=join(parts,'dampflok_body')
for w in wheels: parent(w,lok)
# ---- tender (separate object, follows the loco)
tp=[]
def TP(o): tp.append(o); return o
TP(box('t_frame',(0.9,7.0,0.5),(0,10.0,1.0),iron))
TP(box('t_tank',(2.6,6.6,1.7),(0,10.0,2.15),green,0.08))
TP(box('t_coal',(2.3,3.2,0.6),(0,8.4,3.0),coal,0.2))
TP(box('t_beam',(2.75,0.22,0.5),(0,13.55,1.2),red))
for s in (1,-1):
    TP(cyl('t_buffer',0.2,0.06,(s*0.88,13.85,1.2),steel,rot=(math.pi/2,0,0)))
    TP(box('t_handrail',(0.03,0.03,1.3),(s*1.32,13.3,2.2),steel)); TP(box('t_step',(0.25,0.3,0.03),(s*1.4,6.9,0.9),iron))
    TP(box('t_springs',(0.25,6.2,0.4),(s*(G+0.3),10.0,1.0),iron))
ten=join(tp,'tender_body')
for i,y in enumerate((7.9,10.0,12.1)): w=wheel(f'wheel_tender_{i}',0.62,y,12); parent(w,ten)
apply_all()
for o in bpy.context.scene.objects:
    if o.type=='MESH': uvbox(o,0.6)
stats(); export('dampflok')
preview('dampflok',(9,-14,4.2),(0,2,1.8),lens=32)
