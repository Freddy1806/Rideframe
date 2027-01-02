# Scots pine (Pinus sylvestris), 3 variants: tall clean trunk with grey-brown plated bark low down and orange flaky
# bark in the upper part, a few dead branch stubs, flat irregular umbrella crown built from textured needle-cluster
# cards (alpha MASK). Origin = trunk base on the ground. Usage: python3 kiefer.py [a|b|c|all]
import sys; sys.path.insert(0,'/home/user/hw/blender'); from bl import *; import texlib as T
import numpy as np
VAR={'a':dict(H=16.0,R=5.0,seed=1,lean=0.0,base_r=0.30,nb=9,flat=0.18,side=0.0),
     'b':dict(H=19.5,R=3.8,seed=2,lean=0.03,base_r=0.34,nb=11,flat=0.22,side=0.0),
     'c':dict(H=14.0,R=4.2,seed=3,lean=0.07,base_r=0.27,nb=8,flat=0.14,side=1.6)}
def build(v):
    p=VAR[v]; reset(); rng=np.random.default_rng(p['seed']); H=p['H']
    bl_=mat('kiefer_rinde_unten',jpg(T.pine_bark('kiefer_rinde_unten',512,seed=41,upper=False)))
    bu=mat('kiefer_rinde_oben',jpg(T.pine_bark('kiefer_rinde_oben',512,seed=43,upper=True)))
    nd=mat_alpha('kiefer_nadeln',jpg(T.needle_card('kiefer_nadeln',512,seed=51,col=(0.27,0.41,0.27)),col=False),clip=True)
    nd2=mat_alpha('kiefer_nadeln_hell',jpg(T.needle_card('kiefer_nadeln_hell',512,seed=52,col=(0.33,0.47,0.29)),col=False),clip=True)
    # ---- trunk centre line with gentle S-bend and lean
    ph=rng.uniform(0,6.28,4); lean_dir=rng.uniform(0,6.28)
    def C(t):
        z=t*H; amp=0.18+0.1*rng.random()*0
        x=math.sin(t*3.0+ph[0])*0.15*t+math.cos(lean_dir)*p['lean']*z
        y=math.sin(t*2.3+ph[1])*0.15*t+math.sin(lean_dir)*p['lean']*z
        return Vector((x,y,z))
    def rad(t): return p['base_r']*(1.0-0.82*t)**1.1+0.025+ (0.18*p['base_r']*max(0,1-t*12)**2)
    def tube(name,pts,radii,m,nseg,vs=0.5):
        pts=[Vector(tuple(float(c) for c in q)) for q in pts]; radii=[float(r) for r in radii]; rings=[]
        for i,(c,r) in enumerate(zip(pts,radii)):
            d=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
            a=d.orthogonal().normalized(); b=d.cross(a)
            rings.append([c+(a*math.cos(2*math.pi*k/nseg)+b*math.sin(2*math.pi*k/nseg))*r*(1+0.06*math.sin(k*2.7+i)) for k in range(nseg)])
        return loft(name,[[tuple(q) for q in r_] for r_ in rings],m,closed=True,cap=True,smooth_=True,uv=(1.0,vs))
    parts=[]
    ts=np.linspace(0,1,26); split=0.55
    low=[t for t in ts if t<=split+0.04]; up=[t for t in ts if t>=split-0.0]
    parts.append(tube('trunk_low',[C(t) for t in low],[rad(t) for t in low],bl_,12,0.45))
    parts.append(tube('trunk_up',[C(t) for t in up],[rad(t)*0.97 for t in up],bu,10,0.6))
    # dead branch stubs on the clear bole
    for i in range(7):
        t=rng.uniform(0.25,0.6); a=rng.uniform(0,6.28); c=C(t); r=rad(t)
        d=Vector((math.cos(a),math.sin(a),rng.uniform(-0.2,0.25))).normalized()
        L=rng.uniform(0.25,0.9)
        parts.append(tube('stub',[c+d*(r*0.5),c+d*(r+L)],[0.05,0.012],bl_,5,1.0))
    # ---- crown: main limbs to a flat-ish top, sub-limbs, foliage pads
    tips=[]
    nb=p['nb']+5; zc0=0.50; side=Vector((math.cos(lean_dir),math.sin(lean_dir),0))*p['side']
    for i in range(nb):
        f=i/(nb-1); t0=zc0+(0.94-zc0)*f**0.85+rng.normal(0,0.012); t0=min(t0,0.95)
        a=2.399*i+rng.normal(0,0.3)            # golden-angle spread
        out=Vector((math.cos(a),math.sin(a),0))
        reach=p['R']*(0.5+0.5*rng.random())*(1.0-0.55*f)
        s0=C(t0)
        tipz=max(H*(1-p['flat']*rng.random())-0.3-(1-f)*H*0.10*rng.random(), s0.z+0.8)
        tip=Vector((s0.x,s0.y,0))+out*reach+side*(0.4+0.6*rng.random())*(1-f); tip.z=tipz
        ctrl=s0+out*reach*0.7+Vector((0,0,(tip.z-s0.z)*0.3))
        n=9; pts=[(1-u)**2*s0+2*(1-u)*u*ctrl+u*u*tip for u in [float(x) for x in np.linspace(0,1,n)]]
        r0=max(0.05,rad(t0)*0.55)
        parts.append(tube('limb',pts,[r0*(1-0.8*u)+0.015 for u in np.linspace(0,1,n)],bu,6,0.8))
        tips.append((tip,out,1.15))
        tips.append((pts[5]+Vector((0,0,0.15)),out,0.7))          # pad half-way along the limb
        for k in range(rng.integers(1,4)):
            u=rng.uniform(0.4,0.8); b0=pts[int(u*(n-1))]
            sa=a+rng.choice([-1,1])*rng.uniform(0.5,1.2); so=Vector((math.cos(sa),math.sin(sa),0))
            stip=b0+so*reach*rng.uniform(0.25,0.5)+Vector((0,0,rng.uniform(0.0,0.7)))
            sp=[b0.lerp(stip,float(w))+Vector((0,0,0.25*math.sin(math.pi*w))) for w in np.linspace(0,1,5)]
            parts.append(tube('twig',sp,[r0*0.45*(1-0.7*w)+0.01 for w in np.linspace(0,1,5)],bu,5,1.0))
            tips.append((stip,so,0.85))
    tips.append((C(1.0)+Vector((0,0,-0.2)),Vector((1,0,0)),0.9))
    # pads: clusters of needle cards around each tip; cards rooted toward the limb, spreading outward
    V=[]; F=[]; UV=[]; MI=[]
    def card(base,dirv,size,tilt,roll,mi):
        d=Vector((dirv.x,dirv.y,0)).normalized() if dirv.length>1e-4 else Vector((1,0,0))
        side=Vector((-d.y,d.x,0))
        up=Vector((0,0,1))
        # card plane spanned by 'side' and the length axis (outward, tilted up); then rolled around length axis
        L=(d*math.cos(tilt)+up*math.sin(tilt)).normalized()
        S=(side*math.cos(roll)+up.cross(L).normalized()*0*0+L.cross(side).normalized()*math.sin(roll)).normalized()
        w=size*0.5
        q=[base-S*w, base+S*w, base+S*w+L*size, base-S*w+L*size]
        i=len(V); V.extend(q); F.append((i,i+1,i+2,i+3)); UV.extend([(0,0),(1,0),(1,1),(0,1)]); MI.append(mi)
    for (tip,out,sc) in tips:
        npad=int(10*sc)+3
        for j in range(npad):
            yaw=rng.normal(0,1.1); d=Vector((out.x*math.cos(yaw)-out.y*math.sin(yaw),out.x*math.sin(yaw)+out.y*math.cos(yaw),0))
            off=Vector((rng.normal(0,0.5),rng.normal(0,0.5),rng.normal(0,0.2)))*sc
            size=rng.uniform(1.1,1.9)*sc
            base=tip+off-d*size*0.35-Vector((0,0,0.1))
            card(base,d,size,rng.uniform(-0.15,0.55),rng.normal(0,0.45),0 if rng.random()<0.7 else 1)
        # a few cards around the limb end pointing up, giving the pad thickness from the side
        for j in range(3):
            a=rng.uniform(0,6.28); d=Vector((math.cos(a),math.sin(a),0))
            card(tip+Vector((0,0,-0.15)),d,rng.uniform(0.8,1.2)*sc,rng.uniform(0.8,1.2),rng.normal(0,0.3),1)
    me=bpy.data.meshes.new('needles'); me.from_pydata([tuple(x) for x in V],[],F); me.update()
    uvl=me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for k,li in enumerate(poly.loop_indices): uvl.data[li].uv=UV[poly.vertices[k]]
    me.materials.append(nd); me.materials.append(nd2)
    for poly,mi in zip(me.polygons,MI): poly.material_index=mi
    # normals of foliage cards: point them upward/outward (soft, crown-like lighting)
    cards=bpy.data.objects.new('needles',me); bpy.context.scene.collection.objects.link(cards)
    for poly in me.polygons:
        if poly.normal.z<0: poly.flip()
    me.update()
    apply_all()
    wood=join(parts,f'kiefer_{v}_holz'); smooth(wood,60)
    cards.name=f'kiefer_{v}_nadeln'
    root=bpy.data.objects.new(f'kiefer_{v}',None); bpy.context.scene.collection.objects.link(root)
    wood.parent=root; cards.parent=root
    stats(); export(f'kiefer_{v}',img='AUTO'); info=glbinfo(f'/home/user/hw/out/glb/kiefer_{v}.glb')
    mn,mx,sz=bbox(); print('BBOX',mn,mx)
    manifest_add(f'kiefer_{v}.glb','tree',(sz.x,sz.z,sz.y),(),f'Waldkiefer Variante {v.upper()} ({H:.0f} m), orange Rinde oben, flache Schirmkrone aus Nadel-Karten (Alpha-Maske); Ursprung = Stammfuss')
    gm=mat('_gras',T.cloth('_gras',(0.20,0.27,0.12),256)); ground_plane(0,200,gm)
    preview(f'kiefer_{v}',(H*1.05,-H*1.25,H*0.42),(0,0,H*0.55),lens=35,samples=24,size=(960,960))
which=sys.argv[-1] if sys.argv[-1] in ('a','b','c') else 'all'
for v in (['a','b','c'] if which=='all' else [which]): build(v)
