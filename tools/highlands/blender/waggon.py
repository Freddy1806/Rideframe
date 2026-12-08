# Generic British 1950s steel-bodied corridor passenger carriage (Mk1-like proportions, own design, no lettering).
# Livery: deep green lower body, cream upper (window) band, grey roof, black underframe.
# Forward = -Y. Origin = rail top, body centre. Bogies are separate objects bogie_0/1 (pivot at bogie centre),
# wheelsets wheel_0..3 (origin on the axle) are parented to their bogie, so the game can spin/steer them.
import sys; sys.path.insert(0,'/home/user/hw/blender'); from bl import *; import texlib as T
import numpy as np
reset()
HL=9.7; XS=1.37; ZW=1.95; ZC=2.92; ZT=3.86; ZBOT=1.05
green=mat('waggon_gruen',T.carriage_paint('waggon_gruen',(0.035,0.19,0.10),512,seed=81,panel=0.25,grime=0.45),metal=0.15)
cream=mat('waggon_creme',T.carriage_paint('waggon_creme',(0.80,0.73,0.55),512,seed=82,panel=0.25,grime=0.5),metal=0.1)
roofm=mat('waggon_dach',T.carriage_paint('waggon_dach',(0.22,0.22,0.21),512,seed=83,panel=0.125,grime=0.8),metal=0.1)
black=mat('waggon_schwarz',T.painted_metal('waggon_schwarz',(0.03,0.03,0.03),256,grime=0.7),metal=0.4)
alu=mat('waggon_alu',T.painted_metal('waggon_alu',(0.62,0.62,0.60),256,grime=0.3),metal=0.8)
glass=mat('waggon_glas',color=(0.10,0.13,0.13),rough=0.05,metal=0.2,alpha=0.42)
veneer=mat('waggon_furnier',T.wood('waggon_furnier',(0.42,0.27,0.15),256,seed=86))
moq=mat('waggon_polster',T.cloth('waggon_polster',(0.30,0.10,0.08),256,seed=87))
rubber=mat('waggon_balg',T.cloth('waggon_balg',(0.05,0.05,0.05),256,seed=84))
steel=mat('waggon_stahl',T.rust_steel('waggon_stahl',256,seed=85,col=(0.33,0.30,0.28)),metal=0.8)
brass=mat('waggon_messing',T.painted_metal('waggon_messing',(0.72,0.55,0.25),128,grime=0.25),metal=1.0)
lining=mat('waggon_linie',T.painted_metal('waggon_linie',(0.78,0.62,0.20),128,grime=0.2),metal=0.3)
G=1.435/2+0.07
body=[];
def B(o): body.append(o); return o
# ---------- body shell: lower tumblehome (green), upper window band (cream), roof (grey)
def xlow(z): return XS-0.075*((ZW-z)/(ZW-ZBOT))**2
lower=[(xlow(z),z) for z in np.linspace(ZBOT,ZW,7)]
roofp=[]
for i in range(17):
    a=i/16; ang=a*math.pi/2
    roofp.append((XS*math.cos(ang)**0.8 if a<1 else 0.0, ZC+(ZT-ZC)*math.sin(ang)**0.75))
roofp=[(XS,ZC)]+roofp[1:]
def sidepts(pts,s): return [(s*x,z) for x,z in pts]
def loft2(name,prof,m):
    rings=[[(x,-HL,z) for x,z in prof],[(x,HL,z) for x,z in prof]]
    return B(loft(name,rings,m,closed=False,cap=False,smooth_=True))
for s in (1,-1):
    loft2('lower',sidepts(lower,s)[::(1 if s>0 else -1)],green)
roof_full=sidepts(roofp,1)+[p for p in sidepts(roofp,-1)[::-1][1:]]
loft2('roof',roof_full,roofm)
# upper band with window holes, built from quads; windows/doors layout along y
doors=[(-HL+0.28,-HL+1.03),(HL-1.03,HL-0.28)]
wins=[]; y=-HL+1.45
while y+1.45<HL-1.3:
    wins.append((y,y+1.45)); y+=2.0
ZW0,ZW1=2.03,2.78
def upper_panel(s,corridor):
    verts=[]; faces=[]
    def q(a,b,c,d):
        i=len(verts); verts.extend([a,b,c,d]); faces.append((i,i+1,i+2,i+3) if s>0 else (i+3,i+2,i+1,i))
    holes=[(y0,y1) for y0,y1 in wins]+[((d0+d1)/2-0.22,(d0+d1)/2+0.22) for d0,d1 in doors]
    holes.sort(); x=s*XS; xi=s*(XS-0.05)
    edges=[-HL]+[v for h in holes for v in h]+[HL]
    for k in range(len(edges)-1):
        y0,y1=edges[k],edges[k+1]
        if k%2==0:   # solid pier
            q((x,y0,ZW),(x,y1,ZW),(x,y1,ZC),(x,y0,ZC))
        else:
            q((x,y0,ZW),(x,y1,ZW),(x,y1,ZW0),(x,y0,ZW0)); q((x,y0,ZW1),(x,y1,ZW1),(x,y1,ZC),(x,y0,ZC))
            # reveals
            q((xi,y0,ZW0),(xi,y1,ZW0),(x,y1,ZW0),(x,y0,ZW0)); q((x,y0,ZW1),(x,y1,ZW1),(xi,y1,ZW1),(xi,y0,ZW1))
            q((xi,y0,ZW0),(x,y0,ZW0),(x,y0,ZW1),(xi,y0,ZW1)); q((x,y1,ZW0),(xi,y1,ZW0),(xi,y1,ZW1),(x,y1,ZW1))
            B(box('glass',(0.02,y1-y0,ZW1-ZW0),(s*(XS-0.05),(y0+y1)/2,(ZW0+ZW1)/2),glass))
            # aluminium frame + (corridor side) sliding top vent
            fw=0.045
            for zz in (ZW0+fw/2,ZW1-fw/2): B(box('frame',(0.03,y1-y0,fw),(s*(XS-0.03),(y0+y1)/2,zz),alu))
            for yy in (y0+fw/2,y1-fw/2): B(box('frame',(0.03,fw,ZW1-ZW0),(s*(XS-0.03),yy,(ZW0+ZW1)/2),alu))
            if y1-y0>1.0:
                zv=ZW0+(ZW1-ZW0)*0.68
                B(box('vent_bar',(0.035,y1-y0,0.04),(s*(XS-0.025),(y0+y1)/2,zv),alu))
                if corridor:
                    B(box('vent_mid',(0.035,0.04,ZW1-zv),(s*(XS-0.025),(y0+y1)/2,(zv+ZW1)/2),alu))
    o=mesh('upper',verts,faces,cream); B(o)
upper_panel(1,False); upper_panel(-1,True)
# end panels (green) with gangway opening frame
endprof=sidepts(lower,1)[::-1]+[(XS,ZW),(XS,ZC)]+roof_full[1:-1]+[(-XS,ZC),(-XS,ZW)]+sidepts(lower,-1)
endprof=[p for i,p in enumerate(endprof) if i==0 or (abs(p[0]-endprof[i-1][0])>1e-5 or abs(p[1]-endprof[i-1][1])>1e-5)]
for sy in (-1,1):
    v=[(x,sy*HL,z) for x,z in endprof]; f=[tuple(range(len(v)))[::(1 if sy>0 else -1)]]
    B(mesh('end',v,f,green))
    # gangway bellows (concertina) + faceplate
    rings=[]
    for i in range(9):
        y=sy*(HL+0.02+i*0.05); e=0.06 if i%2 else 0.0
        w=0.52+e; zb=1.12-e; zt=3.12+e
        rings.append([(-w,y,zb),(w,y,zb),(w,y,zt),(-w,y,zt)])
    B(loft('bellows',rings,rubber,closed=True,cap=False,smooth_=False))
    B(box('faceplate',(1.2,0.06,2.1),(0,sy*(HL+0.47),2.12),black,0.01))
    B(box('gw_open',(0.7,0.02,1.8),(0,sy*(HL+0.50),2.05),glass))
    # headstock, buffers, screw coupling, steps, lamp irons
    B(box('headstock',(2.7,0.22,0.36),(0,sy*(HL+0.05),1.05),black,0.02))
    for sx in (-1,1):
        B(cyl('buffer_body',0.11,0.42,(sx*0.875,sy*(HL+0.35),1.06),black,rot=(math.pi/2,0,0),verts=16))
        B(cyl('buffer_rod',0.07,0.2,(sx*0.875,sy*(HL+0.62),1.06),steel,rot=(math.pi/2,0,0),verts=12))
        B(smooth(cyl('buffer_head',0.2,0.06,(sx*0.875,sy*(HL+0.74),1.06),steel,rot=(math.pi/2,0,0),verts=24)))
        B(box('end_step',(0.35,0.25,0.04),(sx*1.0,sy*(HL+0.1),0.72),black))
        B(box('end_handrail',(0.03,0.03,1.4),(sx*0.68,sy*(HL+0.05),2.2),steel))
    B(box('hook',(0.08,0.35,0.12),(0,sy*(HL+0.35),1.0),steel)); B(cyl('screw',0.03,0.5,(0,sy*(HL+0.6),0.95),steel,rot=(math.pi/2,0,0),verts=8))
    B(box('lamp_iron',(0.08,0.06,0.15),(0.0,sy*(HL+0.03),3.3),black))
# doors: outline grooves, droplight frame, handle, grab rails, step boards
for s in (1,-1):
    for d0,d1 in doors:
        yc=(d0+d1)/2; w=d1-d0
        for yy in (d0,d1): B(box('door_gap',(0.012,0.012,ZC-ZBOT-0.12),(s*(XS+0.002),yy,(ZBOT+ZC)/2),black))
        B(box('door_gap',(0.012,w,0.012),(s*(XS+0.002),yc,ZC-0.05),black))
        B(box('door_gap',(0.012,w,0.012),(s*(xlow(ZBOT+0.05)+0.002),yc,ZBOT+0.05),black))
        for zz in (ZW0+0.02,ZW1-0.02): B(box('drop_frame',(0.03,0.48,0.04),(s*(XS-0.02),yc,zz),alu))
        B(box('handle',(0.06,0.14,0.03),(s*(XS+0.03),d0+0.12 if d0<0 else d1-0.12,1.72),brass))
        B(box('bump',(0.03,0.03,0.03),(s*(XS+0.015),yc,ZW0-0.08),brass))
        for yy in (d0-0.08,d1+0.08): B(cyl('grab',0.016,0.8,(s*(XS+0.05),yy,1.75),brass,verts=8))
        B(box('stepboard',(0.24,w+0.2,0.04),(s*(XS-0.05),yc,0.78),black))
# waist lining between green and cream, gutters (rain strips), roof vents
for s in (1,-1):
    B(box('waist',(0.015,2*HL,0.03),(s*(XS+0.004),0,ZW),black))
    B(box('lining',(0.012,2*HL-0.2,0.012),(s*(XS+0.006),0,ZW+0.04),lining))
    B(box('lining',(0.012,2*HL-0.2,0.012),(s*(XS+0.006),0,ZC-0.06),lining))
    B(box('gutter',(0.04,2*HL,0.04),(s*(XS-0.02),0,ZC+0.03),black))
for i in range(9):
    y=-HL+1.6+i*2.0
    B(smooth(cyl('vent',0.11,0.16,(0.0,y,ZT+0.06),roofm,verts=12)))
    B(smooth(sph('vent_cap',0.15,(0.0,y,ZT+0.15),roofm,scale=(1,1.5,0.45),seg=12)))
# underframe: solebars, floor, battery boxes, vacuum cylinders, dynamo, truss
B(box('floor',(2.6,2*HL,0.12),(0,0,ZBOT-0.02),black))
for s in (1,-1): B(box('solebar',(0.09,2*HL,0.28),(s*1.22,0,0.94),black,0.01))
for (y,x,sz) in ((-2.5,0.7,(0.8,1.6,0.55)),(2.8,-0.65,(0.7,1.2,0.5)),(0.5,0.6,(0.5,0.9,0.4))):
    B(box('ubox',sz,(x,y,ZBOT-0.35),black,0.02))
for y in (-4.5,4.0): B(smooth(cyl('vac_cyl',0.28,0.55,(-0.3,y,ZBOT-0.4),black,verts=16)))
B(smooth(cyl('dynamo',0.18,0.5,(0.5,-5.2,0.55),black,rot=(math.pi/2,0,0),verts=12)))
for s in (1,-1): B(box('truss',(0.05,8.5,0.06),(s*0.9,0,0.62),black))
# ---------- interior (seen through the tinted glass): veneer lining, corridor partition, compartment seats
B(box('in_floor',(2.6,2*HL-0.3,0.05),(0,0,ZBOT+0.05),black))
for s in (1,-1):
    B(box('in_lining',(0.03,2*HL-0.3,ZW0-ZBOT-0.1),(s*(XS-0.1),0,(ZBOT+ZW0)/2),veneer))
    B(box('in_lining_top',(0.03,2*HL-0.3,ZC-ZW1),(s*(XS-0.1),0,(ZW1+ZC)/2),veneer))
B(box('in_ceiling',(2.6,2*HL-0.3,0.03),(0,0,ZC+0.05),cream))
B(box('corr_wall',(0.06,2*HL-2.4,1.1),(-0.45,0,ZBOT+0.6),veneer))
for (y0,y1) in wins:
    yc=(y0+y1)/2
    B(box('partition',(1.75,0.06,ZC-ZBOT-0.2),(0.42,y0-0.27,(ZBOT+ZC)/2),veneer))
    for d in (-1,1):
        B(box('seat',(1.7,0.55,0.12),(0.43,yc+d*0.62,ZBOT+0.45),moq,0.03))
        B(box('seatback',(1.7,0.14,0.75),(0.43,yc+d*0.88,ZBOT+0.9),moq,0.03))
    B(box('luggage_rack',(1.6,0.3,0.03),(0.43,yc+0.8,2.6),alu)); B(box('luggage_rack',(1.6,0.3,0.03),(0.43,yc-0.8,2.6),alu))
body_o=join(body,'waggon_body')
# ---------- bogies + wheelsets
BC=7.09; WB=2.6; R=0.457
def wheelset(name,y,bogie_y):
    objs=[]
    for s in (1,-1):
        x=s*G
        objs.append(smooth(cyl(name+'_tyre',R,0.13,(x,y,R),steel,rot=(0,math.pi/2,0),verts=40)))
        objs.append(smooth(cyl(name+'_flange',R+0.025,0.025,(x-s*0.055,y,R),steel,rot=(0,math.pi/2,0),verts=40)))
        objs.append(smooth(cyl(name+'_disc',R*0.86,0.05,(x+s*0.02,y,R),black,rot=(0,math.pi/2,0),verts=32)))
        objs.append(smooth(cyl(name+'_hub',0.12,0.18,(x+s*0.05,y,R),steel,rot=(0,math.pi/2,0),verts=16)))
        for k in range(6):   # disc ribs to make rotation visible
            a=2*math.pi*k/6; objs.append(box(name+'_rib',(0.03,0.05,R*0.6),(x+s*0.05,y+math.cos(a)*R*0.45,R+math.sin(a)*R*0.45),black,rot=(a-math.pi/2,0,0)))
    objs.append(cyl(name+'_axle',0.075,2*G+0.2,(0,y,R),steel,rot=(0,math.pi/2,0),verts=12))
    w=join(objs,name); bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY',center='BOUNDS'); return w
bogies=[]; wi=0
for bi,by in enumerate((-BC,BC)):
    bp=[]
    for s in (1,-1):
        bp.append(box('sideframe',(0.12,WB+1.1,0.32),(s*1.02,by,0.62),black,0.02))
        bp.append(box('sideframe_low',(0.10,1.2,0.18),(s*1.02,by,0.4),black,0.02))
        for dy in (-WB/2,WB/2):
            bp.append(box('axlebox',(0.22,0.34,0.34),(s*1.0,by+dy,R),black,0.02))
            bp.append(smooth(cyl('coil',0.1,0.26,(s*1.02,by+dy,0.82),steel,verts=10)))
            bp.append(box('brake_block',(0.08,0.12,0.32),(s*G,by+dy+(0.52 if dy<0 else -0.52),R),steel))
        for dy in (-0.45,0.45): bp.append(smooth(cyl('bolster_spring',0.13,0.3,(s*0.95,by+dy,0.78),steel,verts=10)))
        bp.append(box('step_hanger',(0.05,0.05,0.3),(s*1.25,by,0.6),black))
    bp.append(box('transom',(2.0,0.25,0.22),(0,by-0.55,0.62),black,0.02)); bp.append(box('transom',(2.0,0.25,0.22),(0,by+0.55,0.62),black,0.02))
    bp.append(box('bolster',(2.3,0.4,0.25),(0,by,0.86),black,0.02))
    bo=join(bp,f'bogie_{bi}')
    bpy.context.scene.cursor.location=(0,by,0.86); bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bogies.append(bo)
    for dy in (-WB/2,WB/2):
        w=wheelset(f'wheel_{wi}',by+dy,by); parent(w,bo); wi+=1
apply_all()
for o in bpy.context.scene.objects:
    if o.type=='MESH': uvbox(o,0.25)
root=bpy.data.objects.new('waggon',None); bpy.context.scene.collection.objects.link(root)
body_o.parent=root
for b in bogies: parent(b,root)
stats(); export('waggon'); glbinfo('/home/user/hw/out/glb/waggon.glb')
mn,mx,sz=bbox(); print('BBOX',mn,mx)
manifest_add('waggon.glb','vehicle',(sz.x,sz.z,sz.y),(),'Britischer Seitengang-Personenwagen 1950er (generisch), tiefgruen mit cremefarbenem Fensterband, 2 Drehgestelle bogie_0/1 (drehbar), Radsaetze wheel_0..3 (Achsmitte = Ursprung) zum Drehen')
gm=mat('_gras',T.ballast('_schotter',256)); ground_plane(-0.15,80,gm)
preview('waggon',(8.5,-15,3.2),(0,-2,1.8),lens=32,samples=20)
preview('waggon',(-4.2,-13.5,1.4),(0,-8,1.6),lens=30,samples=20,extra='_detail')
