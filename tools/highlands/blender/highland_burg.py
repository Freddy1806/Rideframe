# Generic Scottish L-plan tower house (16th/17th c. type) inside a barmkin (curtain wall) with gatehouse.
# Harled walls with exposed dressed quoins/margins, crow-stepped gables, corbelled corner bartizans with conical
# slate roofs, round stair turret in the re-entrant angle, small windows, gable chimney stacks, outbuilding range.
# Own generic design (compact tower-house typology, no reference to any film castle).
# Forward (gate) = -Y. Origin = ground at footprint centre. Walls reach 1 m below ground.
import sys; sys.path.insert(0,'/home/user/hw/blender'); from bl import *; import texlib as T
import numpy as np
reset(); rng=np.random.default_rng(23)
ZB=-1.0; ST=3.3; EAVE=16.5; PITCH=math.radians(55); TW=0.9
harl=mat('burg_harl',T.harl('burg_harl',1024,col=(0.78,0.77,0.74),seed=18,damp=0.0,dirt=2.2))
harl2=mat('burg_harl_alt',T.harl('burg_harl_alt',512,col=(0.72,0.71,0.68),seed=19,damp=1.0,dirt=2.0))
slate=mat('burg_schiefer',T.slate2('burg_schiefer',1024,seed=16))
rubble=mat('burg_bruchstein',T.rubble('burg_bruchstein',1024,cells=7,col=(0.50,0.47,0.42),mortar=(0.40,0.38,0.34),seed=51,moss=0.6))
dress=mat('burg_haustein',T.stone_blocks('burg_haustein',512,rows=4,cols=2,col=(0.60,0.56,0.50),mortar=(0.48,0.45,0.41),seed=53))
wood=mat('burg_holz',T.wood('burg_holz',(0.22,0.15,0.09),seed=55))
iron=mat('burg_eisen',T.painted_metal('burg_eisen',(0.06,0.06,0.06),256,grime=0.6),metal=0.6)
lead=mat('burg_blei',T.painted_metal('burg_blei',(0.32,0.33,0.34),256,grime=0.5),rough=0.6,metal=0.2)
pot=mat('burg_ton',T.painted_metal('burg_ton',(0.52,0.27,0.17),256,grime=0.6),rough=0.8)
cobble=mat('burg_pflaster',T.rubble('burg_pflaster',512,cells=14,col=(0.44,0.42,0.38),mortar=(0.22,0.21,0.16),seed=57,moss=0.9))
glass=mat('burg_glas',T.painted_metal('burg_glas',(0.05,0.06,0.07),128,grime=0.2),rough=0.1,metal=0.4)
parts=[]
def P(o): parts.append(o); return o
def solid(name,verts,faces,m): o=mesh(name,verts,faces,m); return P(o)
def prism(name,poly,axis,w0,w1,m,cu=0.0):
    """poly in (u,z); axis 'x': u->y, w->x ; axis 'y': u->x, w->y"""
    n=len(poly)
    def V(u,w,z): return (w,cu+u,z) if axis=='x' else (cu+u,w,z)
    v=[V(u,w0,z) for u,z in poly]+[V(u,w1,z) for u,z in poly]
    f=[tuple(range(n)),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return solid(name,v,f,m)
def crowstep(axis,cu,span,wc,eave,rise,m=harl,nst=6):
    """crow-stepped gable: stepped wall above the eave + cope stone on every step; returns apex z"""
    w=span/2/(nst+0.6); poly=[(-span/2,eave)]; tops=[]
    def roofz(u): return eave+rise*(1-abs(u)/(span/2))
    for k in range(nst):
        u0=-span/2+k*w; z=roofz(u0+w)+0.45; poly+=[(u0,z),(u0+w,z)]; tops.append((u0+w/2,z,w))
    za=eave+rise+0.6; ua=-span/2+nst*w
    poly+=[(ua,za),(-ua,za)]; tops.append((0,za,2*abs(ua)))
    for k in reversed(range(nst)):
        u0=span/2-k*w; z=roofz(u0-w)+0.45; poly+=[(u0,z),(u0-w,z)]; tops.append((u0-w/2,z,w))
    poly+=[(span/2,eave)]
    # dedupe consecutive
    pp=[poly[0]]
    for p in poly[1:]:
        if abs(p[0]-pp[-1][0])>1e-6 or abs(p[1]-pp[-1][1])>1e-6: pp.append(p)
    prism('gable',pp,axis,wc-TW/2,wc+TW/2,m,cu)
    for (u,z,ww) in tops:
        if axis=='x': b=box('step_cope',(TW+0.14,ww+0.08,0.16),(wc,cu+u,z+0.07),dress)
        else: b=box('step_cope',(ww+0.08,TW+0.14,0.16),(cu+u,wc,z+0.07),dress)
        P(bev(b,0.02,1))
    return za
def roof(axis,cu,span,w0,w1,eave,rise,ov=0.3):
    t=math.tan(PITCH)
    poly=[(-span/2-ov,eave-ov*t+0.05),(span/2+ov,eave-ov*t+0.05),(span/2+ov,eave-ov*t+0.2),(0,eave+rise+0.2),(-span/2-ov,eave-ov*t+0.2)]
    prism('roof',poly,axis,w0,w1,slate,cu)
    if axis=='x': P(smooth(cyl('ridge',0.12,w1-w0,((w0+w1)/2,cu,eave+rise+0.22),lead,rot=(0,math.pi/2,0),verts=10)))
    else: P(smooth(cyl('ridge',0.12,w1-w0,(cu,(w0+w1)/2,eave+rise+0.22),lead,rot=(math.pi/2,0,0),verts=10)))
def stack(x,y,z0,z1,sx,sy,npots=3,alongx=True):
    P(bev(box('stack',(sx,sy,z1-z0),(x,y,(z0+z1)/2),harl2),0.03))
    P(bev(box('stack_cope',(sx+0.16,sy+0.16,0.14),(x,y,z1+0.05),dress),0.02))
    for i in range(npots):
        o=(i-(npots-1)/2)*0.38
        px,py=(x+o,y) if alongx else (x,y+o)
        P(smooth(cyl('pot',0.13,0.6,(px,py,z1+0.4),pot,verts=10,r2=0.10)))
def quoins(x,y,z0,z1,sx,sy):
    """alternating long/short dressed quoin stones on a corner; sx,sy = outward signs"""
    z=z0; k=0
    while z<z1-0.3:
        h=0.32+0.06*rng.random(); L1,L2=(0.62,0.32) if k%2 else (0.32,0.62)
        P(box('quoin',(L1,0.04,h-0.02),(x-sx*L1/2,y+sy*0.02,z+h/2),dress))
        P(box('quoin',(0.04,L2,h-0.02),(x+sx*0.02,y-sy*L2/2,z+h/2),dress))
        z+=h; k+=1
cutters={}
def window(block,face,plane,u,z0,w,h,kind='win'):
    """face: '+x','-x','+y','-y'. Recess cut by boolean, glass, dressed margins, optional grille"""
    s=1 if face[0]=='+' else -1; ax=face[1]
    def L(du,dn,z): return (plane+s*dn,u+du,z) if ax=='x' else (u+du,plane+s*dn,z)
    def S(su,sn,sz): return (sn,su,sz) if ax=='x' else (su,sn,sz)
    cutters.setdefault(block,[]).append(box('cut',S(w,0.64,h),L(0,0,z0+h/2)))
    if kind=='door':
        P(box('door',S(w-0.04,0.1,h-0.04),L(0,-0.26,z0+h/2),wood))
        for zz in (0.4,1.2,2.0): P(box('strap',S(w-0.1,0.03,0.07),L(0,-0.2,z0+zz),iron))
    else:
        P(box('glass',S(w,0.03,h),L(0,-0.24,z0+h/2),glass))
        P(box('mullion',S(0.06,0.06,h),L(0,-0.22,z0+h/2),dress)) if w>0.7 else None
        P(box('transom',S(w,0.06,0.06),L(0,-0.22,z0+h*0.62),dress)) if h>1.0 else None
        if kind=='grille':
            for i in range(3): P(box('bar',S(0.025,0.025,h),L((i-1)*w/4,-0.15,z0+h/2),iron))
            for i in range(3): P(box('bar',S(w,0.025,0.025),L(0,-0.14,z0+h*(i+1)/4),iron))
    m=0.17
    P(box('marg',S(w+2*m,0.08,m),L(0,0.02,z0+h+m/2),dress))
    P(box('marg',S(w+2*m+0.1,0.14,0.1),L(0,0.05,z0-0.05),dress))    # projecting sill
    for d in (-1,1): P(box('marg',S(m,0.08,h),L(d*(w/2+m/2),0.02,z0+h/2),dress))
# ================= TOWER HOUSE =================
MX0,MX1,MY0,MY1=-11.0,1.0,2.0,10.0          # main block
JX0,JX1,JY0,JY1=-5.5,1.0,-4.0,2.0           # jamb (wing)
main=P(box('main',(MX1-MX0,MY1-MY0,EAVE-ZB),((MX0+MX1)/2,(MY0+MY1)/2,(EAVE+ZB)/2),harl))
jamb=P(box('jamb',(JX1-JX0,JY1-JY0,EAVE-ZB),((JX0+JX1)/2,(JY0+JY1)/2,(EAVE+ZB)/2),harl))
# plinth course
for (x0,x1,y0,y1) in ((MX0,MX1,MY0,MY1),(JX0,JX1,JY0,JY1+0.5)):
    P(bev(box('plinth',(x1-x0+0.16,y1-y0+0.16,0.9),((x0+x1)/2,(y0+y1)/2,ZB+0.45+0.25),rubble),0.04))
# roofs + crow-stepped gables
riseM=math.tan(PITCH)*(MY1-MY0)/2; riseJ=math.tan(PITCH)*(JX1-JX0)/2
roof('x',(MY0+MY1)/2,MY1-MY0,MX0+TW/2,MX1-TW/2,EAVE,riseM)
roof('y',(JX0+JX1)/2,JX1-JX0,JY0+TW/2,(MY0+MY1)/2,EAVE,riseJ)
za1=crowstep('x',(MY0+MY1)/2,MY1-MY0,MX0+TW/2,EAVE,riseM)
za2=crowstep('x',(MY0+MY1)/2,MY1-MY0,MX1-TW/2,EAVE,riseM)
za3=crowstep('y',(JX0+JX1)/2,JX1-JX0,JY0+TW/2,EAVE,riseJ)
stack(MX0+TW/2,(MY0+MY1)/2,za1-0.3,za1+1.6,1.0,1.7,3,alongx=False)
stack(MX1-TW/2,(MY0+MY1)/2,za2-0.3,za2+1.6,1.0,1.7,3,alongx=False)
stack((JX0+JX1)/2,JY0+TW/2,za3-0.3,za3+1.4,1.5,0.9,2,alongx=True)
# eaves cornice (moulded course under the roof)
for (cx,cy,lx,ly) in (((MX0+MX1)/2,MY0,MX1-MX0,0.3),((MX0+MX1)/2,MY1,MX1-MX0,0.3),(JX0,(JY0+JY1)/2,0.3,JY1-JY0),(JX1,(JY0+JY1)/2,0.3,JY1-JY0)):
    P(bev(box('cornice',(lx+0.2 if lx>1 else lx,ly if ly>1 else ly,0.28),(cx,cy,EAVE-0.14),dress),0.04))
# quoins on the visible corners
for (x,y,sx,sy) in ((MX0,MY0,-1,-1),(MX0,MY1,-1,1),(MX1,MY1,1,1),(JX1,JY0,1,-1),(JX0,JY0,-1,-1)):
    quoins(x,y,ZB+1.2,EAVE-0.3,sx,sy)
# stair turret in the re-entrant angle (taller, conical roof)
TCX,TCY,TR=-6.7,0.8,1.75; TT=EAVE+3.6
P(smooth(cyl('stair',TR,TT-ZB,(TCX,TCY,(TT+ZB)/2),harl,verts=28)))
P(smooth(cyl('stair_cornice',TR+0.14,0.3,(TCX,TCY,TT-0.15),dress,verts=28)))
P(smooth(cyl('stair_band',TR+0.06,0.22,(TCX,TCY,EAVE-0.1),dress,verts=28)))
P(smooth(cyl('stair_roof',TR+0.35,4.8,(TCX,TCY,TT+2.4),slate,verts=28,r2=0.04)))
P(cyl('finial',0.05,1.2,(TCX,TCY,TT+5.2),iron,verts=6)); P(sph('finial_ball',0.12,(TCX,TCY,TT+5.0),lead,seg=8))
for i,(a,z) in enumerate([(200,2.2),(230,5.4),(260,8.6),(200,11.8),(230,15.0),(215,18.0)]):
    a=math.radians(a); x=TCX+math.cos(a)*(TR+0.02); y=TCY+math.sin(a)*(TR+0.02)
    P(box('slit_glass',(0.22,0.06,0.75),(x,y,z),glass,rot=(0,0,a+math.pi/2)))
    P(box('slit_marg',(0.46,0.05,1.0),(x+math.cos(a)*-0.01,y+math.sin(a)*-0.01,z),dress,rot=(0,0,a+math.pi/2)))
# corbelled bartizans with conical roofs
BZ0=12.6; BZ1=EAVE+1.3; BR=1.05
for (x,y,sx,sy) in ((MX0,MY0,-1,-1),(MX1,MY1,1,1),(JX1,JY0,1,-1),(JX0,JY0,-1,-1)):
    cx,cy=x+sx*0.42,y+sy*0.42
    P(smooth(cyl('bartizan',BR,BZ1-BZ0,(cx,cy,(BZ0+BZ1)/2),harl,verts=20)))
    for k,rr in enumerate((0.95,0.78,0.58,0.36)):   # corbel courses, stepping in
        P(smooth(cyl('corbel',BR*rr,0.32,(cx-sx*0.1*k,cy-sy*0.1*k,BZ0-0.16-0.32*k),dress,verts=20)))
    P(smooth(cyl('bart_band',BR+0.08,0.2,(cx,cy,BZ1-0.1),dress,verts=20)))
    P(smooth(cyl('bart_roof',BR+0.25,3.6,(cx,cy,BZ1+1.8),slate,verts=20,r2=0.03)))
    P(cyl('finial',0.04,0.9,(cx,cy,BZ1+3.9),iron,verts=6))
    a=math.atan2(sy,sx); P(box('bart_window',(0.06,0.32,0.6),(cx+math.cos(a)*BR,cy+math.sin(a)*BR,BZ0+2.2),glass,rot=(0,0,a)))
    P(box('bart_marg',(0.05,0.5,0.85),(cx+math.cos(a)*(BR-0.01),cy+math.sin(a)*(BR-0.01),BZ0+2.2),dress,rot=(0,0,a)))
# windows (storey sills)
def zs(k,ground=False): return k*ST+(1.3 if ground else 0.95)
for x in (-9.6,-7.7):
    window('main','-y',MY0,x,zs(0,True),0.25,0.7,'win')
    for k in (1,2,3,4): window('main','-y',MY0,x,zs(k),0.85 if k==1 else 0.72,1.55 if k==1 else 1.15,'grille' if k==1 else 'win')
for x in (-9.0,-5.5,-2.0):
    window('main','+y',MY1,x,zs(0,True),0.25,0.7)
    for k in (1,2,3,4): window('main','+y',MY1,x,zs(k),0.85 if k==1 else 0.72,1.55 if k==1 else 1.15)
for y in (4.4,7.6):
    window('main','-x',MX0,y,zs(0,True),0.25,0.7)
    for k in (2,3,4): window('main','-x',MX0,y,zs(k),0.72,1.15)
for y in (4.4,7.8):
    for k in (1,2,3,4): window('main','+x',MX1,y,zs(k),0.72,1.15)
for x in (-3.6,-1.0):
    window('jamb','-y',JY0,x,zs(0,True),0.25,0.7,'grille')
    for k in (1,2,3,4): window('jamb','-y',JY0,x,zs(k),0.72,1.15,'grille' if k==1 else 'win')
for y in (-2.6,0.4):
    for k in (1,2,3,4): window('jamb','+x',JX1,y,zs(k),0.72,1.15)
window('jamb','-x',JX0,-2.3,0.0,1.1,2.2,'door')
for k in (1,2,3,4): window('jamb','-x',JX0,-2.3,zs(k),0.72,1.15)
P(bev(box('arms_panel',(0.12,1.1,1.3),(JX0-0.06,-2.3,3.0),dress),0.03))       # blank heraldic panel
P(bev(box('arms_hood',(0.22,1.4,0.16),(JX0-0.1,-2.3,3.72),dress),0.02))
P(bev(box('doorstep',(0.6,1.8,0.2),(JX0-0.3,-2.3,0.1),dress),0.03))
for blk,obj in (('main',main),('jamb',jamb)):
    cs=cutters[blk]; c=join(cs,'cutter_'+blk)
    md=obj.modifiers.new('b','BOOLEAN'); md.object=c; md.operation='DIFFERENCE'; md.solver='EXACT'
    bpy.context.view_layer.objects.active=obj; bpy.ops.object.modifier_apply(modifier='b'); bpy.data.objects.remove(c)
# ================= BARMKIN (curtain wall), corner towers, gatehouse =================
BX,BY=15.0,12.5; BH=5.2; BT=1.0
gate_x=5.5
def wall(x0,y0,x1,y1):
    L_=math.hypot(x1-x0,y1-y0); a=math.atan2(y1-y0,x1-x0)
    P(box('barmkin',(L_,BT,BH-ZB),((x0+x1)/2,(y0+y1)/2,(BH+ZB)/2),rubble,rot=(0,0,a)))
    P(bev(box('wall_cope',(L_,BT+0.18,0.22),((x0+x1)/2,(y0+y1)/2,BH+0.1),dress,rot=(0,0,a)),0.04))
    P(bev(box('wall_cope_top',(L_,BT*0.5,0.18),((x0+x1)/2,(y0+y1)/2,BH+0.3),dress,rot=(0,0,a)),0.04))
wall(-BX,BY,BX,BY); wall(-BX,-BY,-BX,BY); wall(BX,-BY,BX,BY)
wall(-BX,-BY,gate_x-2.6,-BY); wall(gate_x+2.6,-BY,BX,-BY)
for (x,y) in ((-BX,-BY),(BX,-BY)):
    P(smooth(cyl('corner_tower',2.3,8.0-ZB,(x,y,(8.0+ZB)/2),harl2,verts=28)))
    P(smooth(cyl('ct_band',2.42,0.25,(x,y,7.9),dress,verts=28)))
    P(smooth(cyl('ct_roof',2.7,4.6,(x,y,8.0+2.3),slate,verts=28,r2=0.04)))
    P(cyl('finial',0.05,1.0,(x,y,12.9),iron,verts=6))
    for a in (-120,-60,0,180) if x<0 else (-120,-60,0,180):
        aa=math.radians(a); P(box('gunloop',(0.08,0.14,0.55),(x+math.cos(aa)*2.31,y+math.sin(aa)*2.31,2.0),glass,rot=(0,0,aa)))
for x in (-10,-4,11.5):
    P(box('gunloop',(0.16,0.08,0.5),(x,-BY-BT/2-0.01,2.4),glass)); P(box('gl_marg',(0.4,0.06,0.8),(x,-BY-BT/2,2.4),dress))
# gatehouse with round-arched pend
GX0,GX1,GY0,GY1=gate_x-2.6,gate_x+2.6,-BY-0.9,-BY+3.2; GE=8.2
gh=P(box('gatehouse',(GX1-GX0,GY1-GY0,GE-ZB),(gate_x,(GY0+GY1)/2,(GE+ZB)/2),harl2))
riseG=math.tan(PITCH)*(GX1-GX0)/2
roof('y',gate_x,GX1-GX0,GY0+TW/2,GY1-TW/2,GE,riseG)
zg1=crowstep('y',gate_x,GX1-GX0,GY0+TW/2,GE,riseG,harl2,5); crowstep('y',gate_x,GX1-GX0,GY1-TW/2,GE,riseG,harl2,5)
stack(gate_x,GY1-TW/2,zg1-0.3,zg1+1.2,1.2,0.8,2)
AW=3.2; AZ=2.6
arch=[(-AW/2,ZB)]+[(math.cos(math.pi-i*math.pi/16)*AW/2, AZ+math.sin(math.pi-i*math.pi/16)*AW/2) for i in range(17)]+[(AW/2,ZB)]
cut=mesh('pend',[(gate_x+u,GY0-0.5,z) for u,z in arch]+[(gate_x+u,GY1+0.5,z) for u,z in arch],
         [tuple(range(len(arch))),tuple(range(len(arch),2*len(arch)))]+[(i,(i+1)%len(arch),(i+1)%len(arch)+len(arch),i+len(arch)) for i in range(len(arch))])
bpy.context.view_layer.objects.active=cut; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
md=gh.modifiers.new('b','BOOLEAN'); md.object=cut; md.operation='DIFFERENCE'; md.solver='EXACT'
bpy.context.view_layer.objects.active=gh; bpy.ops.object.modifier_apply(modifier='b'); bpy.data.objects.remove(cut)
# voussoir ring around the arch
for i in range(13):
    a0=math.pi-i*math.pi/13; a1=math.pi-(i+1)*math.pi/13; r0=AW/2; r1=AW/2+0.5
    pts=[(math.cos(a0)*r0,AZ+math.sin(a0)*r0),(math.cos(a1)*r0,AZ+math.sin(a1)*r0),(math.cos(a1)*r1,AZ+math.sin(a1)*r1),(math.cos(a0)*r1,AZ+math.sin(a0)*r1)]
    v=[(gate_x+u,GY0-0.06,z) for u,z in pts]+[(gate_x+u,GY0+0.02,z) for u,z in pts]
    solid('vous',v,[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],dress)
for d in (-1,1): P(box('jamb_stone',(0.45,0.1,AZ-ZB),(gate_x+d*(AW/2+0.22),GY0-0.02,(AZ+ZB)/2),dress))
# gate leaves (arched, boarded, studded) set back in the pend
leaf=[(u,z) for u,z in arch if z>=-0.01]; leaf=[(-AW/2,0.0)]+[p for p in arch[1:-1]]+[(AW/2,0.0)]
gv=[(gate_x+u*0.99,GY0+0.8,z) for u,z in leaf]+[(gate_x+u*0.99,GY0+0.92,z) for u,z in leaf]
n=len(leaf); solid('gate',gv,[tuple(range(n)),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],wood)
for z in (0.6,1.6,2.6): P(box('gate_strap',(AW-0.1,0.04,0.09),(gate_x,GY0+0.77,z),iron))
P(box('gate_split',(0.03,0.04,AZ+AW/2-0.05),(gate_x,GY0+0.77,(AZ+AW/2)/2),iron))
for d in (-1,1):
    for z in (3.6,5.8):
        window('gate','-y' if True else '',GY0,gate_x+d*1.3,z,0.5,0.9)
cs=cutters.pop('gate'); c=join(cs,'cutter_gate'); md=gh.modifiers.new('b','BOOLEAN'); md.object=c; md.operation='DIFFERENCE'; md.solver='EXACT'
bpy.context.view_layer.objects.active=gh; bpy.ops.object.modifier_apply(modifier='b'); bpy.data.objects.remove(c)
P(bev(box('gate_panel',(1.4,0.1,0.9),(gate_x,GY0-0.05,AZ+AW/2+1.0),dress),0.03))
# ================= outbuilding range against the east wall =================
OX0,OX1,OY0,OY1=BX-BT/2-5.0,BX-BT/2,-7.5,7.5; OE=3.6
ob=P(box('range',(OX1-OX0,OY1-OY0,OE-ZB),((OX0+OX1)/2,(OY0+OY1)/2,(OE+ZB)/2),rubble))
riseO=math.tan(math.radians(45))*(OX1-OX0)/2
PITCH_save=PITCH; PITCH=math.radians(45)
roof('y',(OX0+OX1)/2,OX1-OX0,OY0-0.1,OY1+0.1,OE,riseO,0.3)
PITCH=PITCH_save
for yy in (OY0,OY1):
    tri=[(-(OX1-OX0)/2,OE),((OX1-OX0)/2,OE),(0,OE+riseO)]
    prism('range_gable',tri,'y',yy-0.3 if yy<0 else yy-0.6,yy+0.3 if yy>0 else yy+0.6,rubble,(OX0+OX1)/2)
stack((OX0+OX1)/2,OY1-0.4,OE+riseO-0.6,OE+riseO+1.0,0.8,0.7,2)
for (y,kind,w,h,z) in ((-5.0,'door',1.0,2.0,0.0),(-2.0,'win',0.7,0.8,1.2),(1.5,'door',1.6,2.4,0.0),(5.0,'win',0.7,0.8,1.2)):
    window('range','-x',OX0,y,z,w,h,kind)
cs=cutters.pop('range'); c=join(cs,'cutter_range'); md=ob.modifiers.new('b','BOOLEAN'); md.object=c; md.operation='DIFFERENCE'; md.solver='EXACT'
bpy.context.view_layer.objects.active=ob; bpy.ops.object.modifier_apply(modifier='b'); bpy.data.objects.remove(c)
# courtyard cobbles + well
P(box('courtyard',(2*BX-BT,2*BY-BT,0.1),(0,0,0.0),cobble))
P(smooth(cyl('well',0.9,0.85,(-1.5,-6.5,0.42),rubble,verts=16)))
P(smooth(cyl('well_cope',0.98,0.12,(-1.5,-6.5,0.9),dress,verts=16)))
P(cyl('well_water',0.7,0.05,(-1.5,-6.5,0.7),glass,verts=16))
for d in (-1,1): P(box('well_post',(0.12,0.12,1.4),(-1.5+d*0.85,-6.5,1.5),wood))
P(box('well_beam',(1.9,0.12,0.12),(-1.5,-6.5,2.2),wood))
# ================= finish =================
apply_all()
sc={'burg_harl':1/6,'burg_harl_alt':1/9.5,'burg_schiefer':1/4,'burg_bruchstein':1/3,'burg_haustein':1/1.5,'burg_holz':1/2.2,
    'burg_eisen':1,'burg_blei':1,'burg_ton':2,'burg_pflaster':1/2,'burg_glas':1}
for o in parts: uvbox(o,sc[o.data.materials[0].name])
bym={}
for o in parts: bym.setdefault(o.data.materials[0].name,[]).append(o)
objs=[join(v_,k_) for k_,v_ in bym.items()]
for o in objs:
    bpy.context.view_layer.objects.active=o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    smooth(o,35); o.select_set(False)
root=bpy.data.objects.new('highland_burg',None); bpy.context.scene.collection.objects.link(root)
for o in objs: o.parent=root
stats(); export('highland_burg'); glbinfo('/home/user/hw/out/glb/highland_burg.glb')
mn,mx,sz=bbox(); print('BBOX',mn,mx)
manifest_add('highland_burg.glb','building',(sz.x,sz.z,sz.y),(),'Schottisches L-Turmhaus (5 Geschosse, Harl-Putz, Treppengiebel, Ecktuermchen mit Kegeldaechern, Treppenturm) mit Barmkin-Ringmauer, Torhaus (Tor zeigt nach vorn), Nebengebaeude, Hofpflaster; Mauern reichen 1 m unter Gelaende')
gm=mat('_gras',T.cloth('_gras',(0.20,0.27,0.12),256)); ground_plane(-0.02,300,gm)
preview('highland_burg',(38,-52,22),(-2,0,7),lens=30,samples=20)
preview('highland_burg',(-26,-20,9),(-5,2,11),lens=30,samples=20,extra='_turm')
