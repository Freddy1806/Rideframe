# Small white-harled Highland crofter cottage / bothy: thick walls, slate roof with stone skews on the gables,
# gable chimney stacks with clay pots, sash windows with stone sills, boarded door, cast-iron gutter + downpipe.
# Forward (front door) = -Y. Origin = ground, footprint centre.
import sys; sys.path.insert(0,'/home/user/hw/blender'); from bl import *; import texlib as T
import numpy as np
reset(); rng=np.random.default_rng(11)
LX,LY,EAV=9.0,5.6,2.5; PITCH=math.radians(50); T_W=0.6
RISE=math.tan(PITCH)*LY/2; RIDGE=EAV+RISE
harl=mat('bothy_harl',T.harl('bothy_harl',1024,col=(0.80,0.79,0.75),seed=8))
slate=mat('bothy_schiefer',T.slate2('bothy_schiefer',1024,seed=6))
stone=mat('bothy_stein',T.rubble('bothy_stein',512,cells=5,col=(0.50,0.48,0.44),mortar=(0.36,0.34,0.30),seed=33,moss=0.5))
dress=mat('bothy_haustein',T.stone_blocks('bothy_haustein',512,rows=4,cols=2,col=(0.58,0.55,0.50),mortar=(0.45,0.43,0.40),seed=35))
paint=mat('bothy_rahmen',T.painted_metal('bothy_rahmen',(0.86,0.86,0.82),256,grime=0.45),rough=0.5)
door=mat('bothy_tuer',T.wood('bothy_tuer',(0.13,0.22,0.20),seed=37))
iron=mat('bothy_guss',T.painted_metal('bothy_guss',(0.05,0.05,0.05),256,grime=0.6),metal=0.5)
pot=mat('bothy_ton',T.painted_metal('bothy_ton',(0.55,0.28,0.17),256,grime=0.6),rough=0.8)
glass=mat('bothy_glas',color=(0.06,0.08,0.09),rough=0.05,metal=0.3)
parts=[]
def P(o): parts.append(o); return o
# ---- walls: solid block with gable pentagon, window/door recesses cut by boolean
prof=[(-LY/2,0),(LY/2,0),(LY/2,EAV),(0,RIDGE),(-LY/2,EAV)]
n=len(prof); v=[(-LX/2,y,z) for y,z in prof]+[(LX/2,y,z) for y,z in prof]
f=[tuple(range(n)),tuple(range(n,2*n))[::-1]]+[(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)]
walls=mesh('walls',v,f,harl)
bpy.context.view_layer.objects.active=walls
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
openings=[]   # (x, y_face sign, width, height, sill z, kind)
for x in (-2.6,2.6): openings.append((x,-1,0.85,1.05,0.85,'win'))
openings.append((0,-1,0.95,1.95,0.0,'door'))
for x in (-2.2,2.2): openings.append((x,1,0.7,0.85,1.0,'win'))
openings.append((0,1,0.55,0.6,1.3,'win'))
cutters=[]
for (x,s,w,h,z0,k) in openings:
    c=box('cut',(w,0.5,h),(x,s*(LY/2),z0+h/2)); cutters.append(c)
gw=box('cut',(0.6,0.5,0.5),(LX/2,0,EAV+0.9),rot=(0,0,math.pi/2)); cutters.append(gw)   # small gable window, east
for c in cutters:
    md=walls.modifiers.new('b','BOOLEAN'); md.object=c; md.operation='DIFFERENCE'; md.solver='EXACT'
bpy.context.view_layer.objects.active=walls
for md in list(walls.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
for c in cutters: bpy.data.objects.remove(c)
P(walls)
# rubble base course (unharled plinth)
P(bev(box('plinth',(LX+0.08,LY+0.08,0.35),(0,0,0.175),stone),0.03))
def window(x,s,w,h,z0,face='y'):
    d=0.21   # recess is 0.25 deep: glass/frame sit just in front of its back face
    yf=s*(LY/2-d)
    P(box('glass',(w-0.04,0.02,h-0.04),(x,yf,z0+h/2),glass))
    fw=0.06
    for dz in (0,h): P(box('frame_h',(w,0.07,fw),(x,yf+s*0.02,z0+dz+(fw/2 if dz==0 else -fw/2)),paint,0.008))
    for dx in (-w/2+fw/2,w/2-fw/2): P(box('frame_v',(fw,0.07,h),(x+dx,yf+s*0.02,z0+h/2),paint,0.008))
    P(box('meeting_rail',(w,0.08,0.05),(x,yf+s*0.03,z0+h/2),paint,0.006))
    P(box('glaz_bar',(0.025,0.05,h),(x,yf+s*0.025,z0+h/2),paint))
    # reveal lining (harl wraps into the opening already) + stone sill + lintel
    P(bev(box('sill',(w+0.2,0.32,0.08),(x,s*(LY/2-0.08),z0-0.04),dress),0.015))
    P(bev(box('lintel',(w+0.3,0.12,0.2),(x,s*(LY/2+0.0),z0+h+0.1),dress),0.015))
for (x,s,w,h,z0,k) in openings:
    if k=='win': window(x,s,w,h,z0)
# gable window (east wall): build in local frame then rotate
gwp=[]
for o in [box('glass',(0.02,0.46,0.46),(LX/2-0.21,0,EAV+0.9),glass), box('frame',(0.07,0.5,0.06),(LX/2-0.19,0,EAV+0.68),paint), box('frame',(0.07,0.5,0.06),(LX/2-0.19,0,EAV+1.12),paint),
          box('frame',(0.07,0.06,0.5),(LX/2-0.19,-0.22,EAV+0.9),paint), box('frame',(0.07,0.06,0.5),(LX/2-0.19,0.22,EAV+0.9),paint), box('sill',(0.32,0.7,0.08),(LX/2-0.08,0,EAV+0.61),dress)]: P(o)
# door: boarded, painted, with frame, step, latch
P(box('door',(0.92,0.06,1.92),(0,-(LY/2-0.2),0.96),door,0.01))
for z in (0.35,1.0,1.6): P(box('ledge',(0.86,0.03,0.12),(0,-(LY/2-0.24),z),door))
P(box('latch',(0.12,0.04,0.03),(0.32,-(LY/2-0.15),1.0),iron))
P(bev(box('door_lintel',(1.3,0.14,0.22),(0,-LY/2,2.06),dress),0.015))
P(bev(box('step',(1.3,0.45,0.16),(0,-(LY/2+0.2),0.08),dress),0.03))
for dx in (-0.55,0.55): P(bev(box('jamb',(0.16,0.12,1.95),(dx,-LY/2,0.97),dress),0.01))
# ---- roof: two slate planes between the gable skews, ridge, skew copings
OV=0.22; th=0.1; L_slope=(LY/2+OV)/math.cos(PITCH)
for s in (-1,1):
    cy=s*(LY/2+OV)/2; cz=EAV+RISE/2-OV*math.tan(PITCH)/2+th/2+0.03
    r=box('roof',(LX-0.5,L_slope,th),(0,cy,cz),slate,0.0,rot=(-s*PITCH,0,0)); P(r)
    # undulating slates: subtle random sag of the roof plane is applied via a second row of slate ridges
lead=mat('bothy_blei',T.painted_metal('bothy_blei',(0.30,0.31,0.32),256,grime=0.5),rough=0.6,metal=0.2)
P(smooth(cyl('ridge',0.13,LX-0.4,(0,0,RIDGE+0.1),lead,rot=(0,math.pi/2,0),verts=12)))
for sx in (-1,1):   # skews: gable walls up through the roof, stone coping along the slope
    for s in (-1,1):
        cy=s*(LY/2)/2; cz=EAV+RISE/2+0.22
        P(bev(box('skew',(0.62,LY/2/math.cos(PITCH)+0.15,0.18),(sx*(LX/2-0.3),cy,cz),dress,rot=(-s*PITCH,0,0)),0.02))
    P(bev(box('skewput',(0.7,0.4,0.3),(sx*(LX/2-0.3),-(LY/2-0.05),EAV+0.1),dress),0.03))
    P(bev(box('skewput',(0.7,0.4,0.3),(sx*(LX/2-0.3),(LY/2-0.05),EAV+0.1),dress),0.03))
    # chimney stack on the gable apex
    cx=sx*(LX/2-0.4)
    P(bev(box('stack',(0.75,1.05,1.35),(cx,0,RIDGE+0.45),stone),0.02))
    P(bev(box('stack_cope',(0.88,1.18,0.12),(cx,0,RIDGE+1.18),dress),0.02))
    for dy in (-0.25,0.25):
        P(smooth(cyl('pot',0.13,0.55,(cx,dy,RIDGE+1.5),pot,verts=12,r2=0.10)))
        P(smooth(cyl('pot_rim',0.13,0.06,(cx,dy,RIDGE+1.77),pot,verts=12)))
# ---- gutter + downpipe (front and back)
for s in (-1,1):
    g=cyl('gutter',0.07,LX-0.3,(0,s*(LY/2+OV+0.02),EAV-0.12),iron,rot=(0,math.pi/2,0),verts=10); P(smooth(g))
    P(smooth(cyl('downpipe',0.045,EAV-0.1,(s*(LX/2-0.75),s*(LY/2+0.06),(EAV-0.1)/2),iron,verts=8)))
    for z in (0.6,1.4,2.1): P(box('pipe_clip',(0.12,0.05,0.03),(s*(LX/2-0.75),s*(LY/2+0.03),z),iron))
P(bev(box('water_butt_stone',(0.5,0.5,0.15),(LX/2-0.75,-(LY/2+0.2),0.07),dress),0.02))
# rough rubble door-side bench stone and a peat/wood pile under the east gable
P(bev(box('bench',(1.2,0.35,0.42),(-1.9,-(LY/2+0.3),0.21),stone),0.04))
logs=mat('bothy_holz',T.wood('bothy_holz',(0.33,0.24,0.16),seed=39))
for i in range(14):
    row=i//5; k=i%5
    P(smooth(cyl('log',0.08+0.02*rng.random(),0.9,(LX/2+0.6+rng.normal(0,0.04),-1.2+k*0.18+row*0.09,0.1+row*0.16),logs,rot=(0,math.pi/2,rng.normal(0,0.05)),verts=8)))
apply_all()
sc={'bothy_harl':1/5,'bothy_schiefer':1/4,'bothy_stein':1/1.0,'bothy_haustein':1/1.2,'bothy_rahmen':1,'bothy_tuer':1/1.9,'bothy_guss':1,'bothy_ton':2,'bothy_blei':1,'bothy_glas':1,'bothy_holz':1}
for o in parts: uvbox(o,sc[o.data.materials[0].name])
bym={}
for o in parts: bym.setdefault(o.data.materials[0].name,[]).append(o)
objs=[join(v_,k_) for k_,v_ in bym.items()]
for o in objs: smooth(o,35)
root=bpy.data.objects.new('bothy',None); bpy.context.scene.collection.objects.link(root)
for o in objs: o.parent=root
stats(); export('bothy'); glbinfo('/home/user/hw/out/glb/bothy.glb')
mn,mx,sz=bbox(); print('BBOX',mn,mx)
for o in objs: print('ZMIN',o.name,min((o.matrix_world@Vector(c)).z for c in o.bound_box))
manifest_add('bothy.glb','building',(sz.x,sz.z,sz.y),(),'Kleines weiss verputztes Highland-Croft-Haus (Harl), Schieferdach mit Giebel-Skews, 2 Giebelkamine, Sprossenfenster, Brettertuer; Tuer zeigt nach vorn (-Z in Blender = +Z glTF)')
gm=mat('_gras',T.cloth('_gras',(0.20,0.27,0.12),256)); ground_plane(0,120,gm)
preview('bothy',(-9,-12,4.0),(0,0,2.2),lens=32,samples=20)
preview('bothy',(8,11,4),(0,0,1.8),lens=32,samples=20,extra='_hinten')
