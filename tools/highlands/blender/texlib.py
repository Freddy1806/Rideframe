# procedural texture images (numpy) -> PNG, used as real image textures in glTF (procedural nodes do not export)
import numpy as np, os
from PIL import Image, ImageFilter
OUT='/home/user/hw/out/tex'
rng=np.random.default_rng(7)
def fbm(n, oct=6, seed=0, base=4):
    r=np.random.default_rng(seed); acc=np.zeros((n,n)); amp=1; tot=0
    for o in range(oct):
        f=base*2**o; g=r.random((f+1,f+1)); g[-1,:]=g[0,:]; g[:,-1]=g[:,0]
        im=Image.fromarray((g*255).astype(np.uint8)).resize((n+n//f,n+n//f),Image.BICUBIC)
        a=np.asarray(im,dtype=float)[:n,:n]/255; acc+=a*amp; tot+=amp; amp*=0.5
    return acc/tot
def save(name,rgb):
    p=f'{OUT}/{name}.png'; Image.fromarray(np.clip(rgb*255,0,255).astype(np.uint8)).save(p); return p
def normal_from_height(h,strength=4.0):
    gy,gx=np.gradient(h); nx=-gx*strength*h.shape[0]/64; ny=-gy*strength*h.shape[0]/64; nz=np.ones_like(h)
    l=np.sqrt(nx**2+ny**2+nz**2); return np.stack([nx/l*0.5+0.5, -ny/l*0.5+0.5, nz/l*0.5+0.5],-1)  # GL green-up
def tint(base, var, n):
    return np.array(base)[None,None,:]*(1+var[...,None])
def stone_blocks(name, n=1024, rows=8, cols=4, col=(0.46,0.45,0.42), mortar=(0.30,0.29,0.27), seed=1, rough=True):
    """ashlar / rubble wall: running bond with per-block tint, chipped edges, mortar joints"""
    r=np.random.default_rng(seed); y,x=np.mgrid[0:n,0:n]/n
    row=np.floor(y*rows); off=(row%2)*0.5/cols; cx=np.floor((x+off)*cols)
    bid=(row*97+cx*31)%997
    bt=r.random(1000)[bid.astype(int)]
    fy=(y*rows)%1; fx=((x+off)*cols)%1
    edge=np.minimum(np.minimum(fy,1-fy)*rows/ (rows), np.minimum(fx,1-fx)/cols)
    noise=fbm(n,6,seed)
    j=0.010+0.006*noise
    m=(np.minimum(fy/rows,(1-fy)/rows)<j*0.6)|(np.minimum(fx/cols,(1-fx)/cols)<j*0.6)
    h=np.clip(1-np.exp(-np.minimum(fy/rows,(1-fy)/rows).clip(0)*60)*0.0,0,1)*0+0.6+0.4*fbm(n,5,seed+3,8)
    h[m]=0.1
    rgb=tint(col,(bt-0.5)*0.35+(noise-0.5)*0.5,n); rgb[m]=np.array(mortar)*(0.8+0.4*noise[m,None])
    dirt=fbm(n,4,seed+9,2); rgb*= (0.75+0.25*dirt[...,None])
    moss=np.clip((fbm(n,5,seed+5,3)-0.62)*4,0,1)*(1-y*0.0)
    rgb=rgb*(1-moss[...,None]*0.6)+np.array([0.20,0.26,0.12])*moss[...,None]*0.6
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(h,3)), (0.9 if rough else 0.6)
def concrete(name,n=1024,col=(0.55,0.54,0.51),seed=2):
    """mass concrete with pour lines and rain streaks"""
    y,x=np.mgrid[0:n,0:n]/n; nz=fbm(n,7,seed)
    lines=(np.abs(((y*12)%1)-0.5)>0.48).astype(float)*0.08
    streak=fbm(n,5,seed+1,2); streak=np.asarray(Image.fromarray((streak*255).astype(np.uint8)).resize((n,n//32)).resize((n,n),Image.BICUBIC),float)/255
    v=(nz-0.5)*0.35-lines-(streak-0.5)*0.5
    rgb=tint(col,v,n); h=nz*0.7+0.3-lines
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(h,2)), 0.92
def painted_metal(name,col,n=512,seed=3,grime=0.35):
    nz=fbm(n,6,seed); g=fbm(n,4,seed+1,2)
    rgb=tint(col,(nz-0.5)*0.12,n)*(1-grime*np.clip(g-0.3,0,1)[...,None])
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(nz*0.2,1)), 0.45
def cloth(name,col,n=512,seed=4):
    y,x=np.mgrid[0:n,0:n]/n; w=(np.sin(x*n*0.9)*np.sin(y*n*0.9))*0.5+0.5; nz=fbm(n,6,seed)
    rgb=tint(col,(nz-0.5)*0.5+(w-0.5)*0.12,n)
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(w*0.3+nz*0.5,2)), 0.95
def wood(name,col=(0.36,0.24,0.14),n=512,seed=5):
    y,x=np.mgrid[0:n,0:n]/n; nz=fbm(n,5,seed,2)
    g=np.sin((x*40+nz*6)*np.pi)*0.5+0.5; planks=(np.abs((y*6)%1-0.5)>0.485)
    rgb=tint(col,(g-0.5)*0.35+(nz-0.5)*0.3,n); rgb[planks]*=0.4
    h=g*0.3+nz*0.3; h[planks]=0
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(h,2)), 0.8
def slate(name,n=1024,seed=6):
    return stone_blocks(name,n,rows=24,cols=10,col=(0.22,0.23,0.25),mortar=(0.10,0.10,0.11),seed=seed)
def harl(name,n=1024,col=(0.80,0.78,0.72),seed=8,damp=1.0,dirt=1.0):
    """Scottish harling (lime roughcast) with weathering"""
    nz=fbm(n,7,seed,16); d=fbm(n,4,seed+2,2); y,x=np.mgrid[0:n,0:n]/n
    grain=np.random.default_rng(seed).random((n,n)); grain=np.asarray(Image.fromarray((grain*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)),float)/255
    s=np.asarray(Image.fromarray((fbm(n,4,seed+4,4)*255).astype(np.uint8)).resize((n,n//40)).resize((n,n),Image.BICUBIC),float)/255
    streak=np.clip((s-0.55)*2.5,0,1)
    rgb=tint(col,(nz-0.5)*0.10+(grain-0.5)*0.12-np.clip(d-0.45,0,1)*0.35*dirt-streak*0.14*dirt-np.clip(y-0.80,0,1)*1.8*damp,n)
    green=damp*np.clip(y-0.82,0,1)*5*np.clip(fbm(n,4,seed+6,6)*1.5-0.3,0,1)
    rgb=rgb*(1-green[...,None]*0.5)+np.array([0.35,0.40,0.25])*green[...,None]*0.5
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(nz*0.5+grain*0.5,0.8)), 0.95

# ---------------------------------------------------------------- additions (highland route)
from PIL import ImageDraw
import math
def worley(n, cx, cy=None, seed=0, jitter=0.9, stretch=(1.0,1.0)):
    """tileable cellular noise: returns F1, F2 (in cell units) and per-pixel cell id (0..1 random)"""
    cy=cy or cx; r=np.random.default_rng(seed)
    px=r.random((cy,cx))*jitter+(1-jitter)/2; py=r.random((cy,cx))*jitter+(1-jitter)/2; ids=r.random((cy,cx))
    y,x=np.mgrid[0:n,0:n]/n; gx=x*cx; gy=y*cy; ix=np.floor(gx).astype(int); iy=np.floor(gy).astype(int)
    F1=np.full((n,n),9.0); F2=np.full((n,n),9.0); ID=np.zeros((n,n))
    for dy in (-2,-1,0,1,2):
        for dx in (-2,-1,0,1,2):
            jx=(ix+dx)%cx; jy=(iy+dy)%cy
            qx=ix+dx+px[jy,jx]; qy=iy+dy+py[jy,jx]
            d=np.sqrt(((gx-qx)*stretch[0])**2+((gy-qy)*stretch[1])**2)
            closer=d<F1
            F2=np.where(closer,F1,np.minimum(F2,d)); ID=np.where(closer,ids[jy,jx],ID); F1=np.where(closer,d,F1)
    return F1,F2,ID
def warp(n,seed,amp=0.02,base=4):
    """tileable domain-warp offsets (pixels)"""
    return (fbm(n,4,seed,base)-0.5)*amp*n,(fbm(n,4,seed+1,base)-0.5)*amp*n
def _sample(a,dx,dy):
    n=a.shape[0]; y,x=np.mgrid[0:n,0:n]; return a[((y+dy).astype(int))%n,((x+dx).astype(int))%n]
def rubble(name,n=1024,cells=7,col=(0.47,0.45,0.41),mortar=(0.36,0.34,0.30),seed=21,moss=0.5,nrm=4.0,rows_mul=1.4,stretch_y=1.35,joint=0.06):
    """random rubble / field stone masonry (Highland bridges, bothies, dry stone walls): irregular stones,
    recessed lime mortar, lichen spots, moss in joints"""
    F1,F2,ID=worley(n,cells,int(cells*rows_mul),seed,0.85,(1.0,stretch_y))
    dx,dy=warp(n,seed+3,0.025,6); F1=_sample(F1,dx,dy); F2=_sample(F2,dx,dy); ID=_sample(ID,dx,dy)
    e=F2-F1; nz=fbm(n,7,seed+1,8); big=fbm(n,4,seed+2,2)
    joint=np.clip(1-(e-0.05-0.05*nz)/joint,0,1)              # 1 in joint
    dome=np.clip(e*3,0,1)**0.5
    h=dome*0.6+nz*0.25+fbm(n,5,seed+11,32)*0.15; h=h*(1-joint)+0.05*joint
    hue=np.stack([ID, np.roll(ID,7), np.roll(ID,13)],-1)
    base=np.array(col)[None,None,:]*(0.72+0.5*ID[...,None])+(hue-0.5)*0.05
    fine=fbm(n,5,seed+11,32)
    base*= (0.75+0.35*nz[...,None])*(0.85+0.3*fine[...,None])*(0.8+0.25*dome[...,None])
    rgb=base*(1-joint[...,None])+np.array(mortar)*(0.7+0.5*nz[...,None])*joint[...,None]
    lich=np.clip((fbm(n,5,seed+7,6)-0.64)*6,0,1)*(1-joint)
    rgb=rgb*(1-lich[...,None]*0.55)+np.array([0.72,0.74,0.62])*lich[...,None]*0.55
    ms=np.clip((big-0.55)*4,0,1)*np.clip(joint+0.3,0,1)*moss
    rgb=rgb*(1-ms[...,None]*0.7)+np.array([0.16,0.22,0.08])*ms[...,None]*0.7
    rgb*=(0.8+0.2*big[...,None])
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(h,nrm)), 0.9
def concrete2(name,n=1024,col=(0.56,0.55,0.52),lift=0.5,seed=2):
    """mass concrete (Glenfinnan style): horizontal pour lifts every `lift` of the tile (thin, slightly irregular
    lines with a lighter laitance band above), faint board marks, long rain streaks, mottled grime, lichen"""
    y,x=np.mgrid[0:n,0:n]/n; nz=fbm(n,7,seed,8); big=fbm(n,4,seed+5,2); wob=(fbm(n,3,seed+7,4)-0.5)*0.006
    ly=((y+wob)/lift)%1; d=np.minimum(ly,1-ly)*lift*n
    line=np.exp(-(d/1.6)**2); band=np.exp(-(np.clip(ly*lift*n,0,None)/10))*(ly<0.5)
    boards=(np.abs(((y*24+wob*20)%1)-0.5)>0.48)*0.015
    s=fbm(n,5,seed+1,4); s=np.asarray(Image.fromarray((s*255).astype(np.uint8)).resize((n,n//64)).resize((n,n),Image.BICUBIC),float)/255
    s2=np.asarray(Image.fromarray((fbm(n,4,seed+3,8)*255).astype(np.uint8)).resize((n,n//24)).resize((n,n),Image.BICUBIC),float)/255
    streak=np.clip((s-0.48)*2.2,0,1)*(0.6+0.4*big)+np.clip((s2-0.6)*2,0,1)*0.5
    spk=np.random.default_rng(seed+11).random((n,n)); spk=(spk>0.985)*0.12-(spk<0.01)*0.15
    v=(nz-0.5)*0.25+(big-0.5)*0.3-boards-line*0.30+band*0.06-streak*0.40+spk
    rgb=tint(col,v,n)
    rgb=rgb*(1-streak[...,None]*0.12)+np.array([0.22,0.21,0.17])*streak[...,None]*0.12
    lich=np.clip((fbm(n,5,seed+9,5)-0.66)*5,0,1)
    rgb=rgb*(1-lich[...,None]*0.35)+np.array([0.62,0.64,0.50])*lich[...,None]*0.35
    h=nz*0.6+0.4-line*0.5-boards*2
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(h,2.5)), 0.93
def ballast(name,n=512,seed=31):
    F1,F2,ID=worley(n,26,26,seed,0.9); e=F2-F1; nz=fbm(n,5,seed,16)
    h=np.clip(e*2.5,0,1)**0.6*0.8+nz*0.2
    rgb=np.array([0.40,0.38,0.36])[None,None,:]*(0.55+0.7*ID[...,None])*(0.6+0.4*h[...,None])
    rust=np.clip((fbm(n,4,seed+2,3)-0.55)*3,0,1); rgb=rgb*(1-rust[...,None]*0.4)+np.array([0.30,0.18,0.10])*rust[...,None]*0.4
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(h,4)), 0.95
def rust_steel(name,n=512,seed=33,col=(0.30,0.20,0.14)):
    nz=fbm(n,7,seed,6); b=fbm(n,4,seed+1,2)
    rgb=tint(col,(nz-0.5)*0.5+(b-0.5)*0.4,n)
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(nz*0.5,2)), 0.75
def pine_bark(name,n=1024,seed=41,upper=False):
    """Scots pine bark: lower trunk thick grey-brown plates with deep furrows, upper trunk thin orange flakes.
    u = around trunk, v = along trunk"""
    if upper:
        F1,F2,ID=worley(n,14,40,seed,0.9,(1.0,0.5)); dx,dy=warp(n,seed+9,0.03,8)
        F1=_sample(F1,dx,dy); F2=_sample(F2,dx,dy); ID=_sample(ID,dx,dy); e=F2-F1; nz=fbm(n,7,seed,16)
        h=np.clip(e*5,0,1)*0.45+nz*0.55
        base=np.array([0.78,0.44,0.22])[None,None,:]*(0.75+0.45*ID[...,None])
        peel=np.clip((fbm(n,5,seed+3,6)-0.5)*3,0,1)
        rgb=base*(1-peel[...,None]*0.35)+np.array([0.55,0.45,0.38])*peel[...,None]*0.35
        rgb*= (0.55+0.55*h[...,None])*(0.85+0.3*fbm(n,4,seed+8,4)[...,None])
    else:
        F1,F2,ID=worley(n,10,8,seed,0.9,(1.0,0.6)); dx,dy=warp(n,seed+9,0.02,6)
        F1=_sample(F1,dx,dy); F2=_sample(F2,dx,dy); ID=_sample(ID,dx,dy); e=F2-F1; nz=fbm(n,6,seed,8)
        furrow=np.clip(1-e/0.10,0,1)
        h=(1-furrow)*(0.7+0.3*nz)
        plate=np.array([0.40,0.33,0.28])[None,None,:]*(0.8+0.4*ID[...,None])*(0.8+0.4*nz[...,None])
        rgb=plate*(1-furrow[...,None])+np.array([0.20,0.13,0.09])*furrow[...,None]
        ora=np.clip((fbm(n,4,seed+5,4)-0.55)*3,0,1)*(1-furrow)
        rgb=rgb*(1-ora[...,None]*0.4)+np.array([0.62,0.35,0.20])*ora[...,None]*0.4
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(h,4)), 0.9
def _rgba_save(name,img):
    p=f'{OUT}/{name}.png'; img.save(p); return p
def needle_card(name,n=512,seed=51,twigs=16,col=(0.17,0.27,0.17)):
    """RGBA card of a Scots pine branch-end: a fan of twigs densely clothed in short blue-green needle pairs,
    brush-like tips. Twig base at the bottom centre of the card; silhouette irregular, ~60% coverage."""
    r=np.random.default_rng(seed); S=n*2
    img=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(img)
    W=max(2,S//260)
    def C(k=1.0):
        c=np.array(col)*(0.6+0.8*r.random())*k+np.array([0.0,0.015,0.03])*r.random()
        return tuple(int(v*255) for v in np.clip(c,0,1))+(255,)
    bx,by=S/2,S*0.98
    tw=[]
    for i in range(twigs):
        ang=math.pi/2+r.uniform(-1.05,1.05); L=S*r.uniform(0.30,0.52)
        sx=bx+r.normal(0,S*0.02); sy=by-r.uniform(0,S*0.15)
        tw.append((sx,sy,ang,L))
    for (sx,sy,ang,L) in sorted(tw,key=lambda t:-t[3]):
        steps=22; pts=[(sx,sy)]; x,y,a=sx,sy,ang
        for k in range(steps):
            a+=r.normal(0,0.05); x+=math.cos(a)*L/steps; y-=math.sin(a)*L/steps; pts.append((x,y))
        d.line(pts,fill=(78,50,30,255),width=max(3,S//200))
        for k,(px,py) in enumerate(pts[4:]):
            t=k/steps
            for q in range(7):
                aa=a+r.normal(0,1.3); Ln=S*r.uniform(0.025,0.045)
                d.line([(px,py),(px+math.cos(aa)*Ln,py-math.sin(aa)*Ln)],fill=C(0.8+0.4*t),width=W)
        ex,ey=pts[-1]
        for q in range(30):   # brush tip
            aa=a+r.normal(0,0.8); Ln=S*r.uniform(0.03,0.055)
            d.line([(ex,ey),(ex+math.cos(aa)*Ln,ey-math.sin(aa)*Ln)],fill=C(1.25),width=W)
    img=img.resize((n,n),Image.LANCZOS)
    a=np.asarray(img).astype(float)/255; al=a[...,3]; rgb=a[...,:3]/np.maximum(al[...,None],1e-3)
    blur=np.asarray(img.split()[3].filter(ImageFilter.GaussianBlur(n/30))).astype(float)[...,None]/255
    rgb=rgb*(1-0.30*blur)   # self-shadow in dense centre
    fill=np.asarray(img.convert('RGB').filter(ImageFilter.GaussianBlur(4))).astype(float)/255
    fa=np.asarray(img.split()[3].filter(ImageFilter.GaussianBlur(4))).astype(float)[...,None]/255+1e-4
    rgb=np.where(al[...,None]>0.05,rgb,fill/fa)
    out=np.concatenate([np.clip(rgb,0,1),al[...,None]],-1)
    p=_rgba_save(name+'_col',Image.fromarray((out*255).astype(np.uint8),'RGBA'))
    h=np.asarray(img.split()[3].filter(ImageFilter.GaussianBlur(2))).astype(float)/255
    return p, save(name+'_nrm',normal_from_height(h,1.5)), 0.8
def heather_card(name,n=512,seed=61):
    """RGBA card: heather (Calluna) clump — woody stems, tiny scale leaves, purple-pink flower spikes on top"""
    r=np.random.default_rng(seed); S=n*2; img=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(img)
    for k in range(70):
        x0=S*0.5+r.normal(0,S*0.12); y0=S
        ang=math.pi/2+r.normal(0,0.45); L=S*(0.45+0.4*r.random())
        pts=[(x0,y0)]; x,y,a=x0,y0,ang
        for s in range(12):
            a+=r.normal(0,0.06); x+=math.cos(a)*L/12; y-=math.sin(a)*L/12; pts.append((x,y))
        d.line(pts,fill=(70,52,38,255),width=max(2,S//300))
        for (px,py) in pts[2:]:   # leaves along stem
            for q in range(7):
                c=(int(40+r.random()*30),int(60+r.random()*35),int(28+r.random()*20),255)
                lx,ly=px+r.normal(0,S*0.012),py+r.normal(0,S*0.012); d.ellipse([lx-S*0.004,ly-S*0.006,lx+S*0.004,ly+S*0.006],fill=c)
        fl=int(len(pts)*0.45)
        for (px,py) in pts[-fl:]:   # flower spike
            for q in range(5):
                tone=r.random(); c=(int(150+70*tone),int(70+50*tone*r.random()),int(150+60*tone),255)
                lx,ly=px+r.normal(0,S*0.01),py+r.normal(0,S*0.01); rr=S*(0.004+0.003*r.random()); d.ellipse([lx-rr,ly-rr,lx+rr,ly+rr],fill=c)
    img=img.resize((n,n),Image.LANCZOS); a=np.asarray(img).astype(float)/255
    rgb=a[...,:3]/np.maximum(a[...,3:4],1e-3); al=a[...,3]
    yy=np.mgrid[0:n,0:n][0]/n; rgb=rgb*(0.55+0.45*(1-yy[...,None]))  # darker toward base
    fill=np.asarray(img.convert('RGB').filter(ImageFilter.GaussianBlur(4))).astype(float)/255
    fa=np.asarray(img.split()[3].filter(ImageFilter.GaussianBlur(4))).astype(float)[...,None]/255+1e-4
    rgb=np.where(al[...,None]>0.05,rgb,fill/fa)
    out=np.concatenate([np.clip(rgb,0,1),al[...,None]],-1)
    p=_rgba_save(name+'_col',Image.fromarray((out*255).astype(np.uint8),'RGBA'))
    h=np.asarray(img.split()[3].filter(ImageFilter.GaussianBlur(2))).astype(float)/255
    return p, save(name+'_nrm',normal_from_height(h,1.5)), 0.85
def ragged_cloth(name,n=512,col=(0.11,0.11,0.12),seed=71):
    """RGBA: coarse rotten cloth, vertical threads, holes and wispy (fading) lower edge. v=0 bottom (hem)."""
    y,x=np.mgrid[0:n,0:n]/n; y=1-y
    nz=fbm(n,7,seed,8); th=fbm(n,3,seed+1,64)
    threads=np.asarray(Image.fromarray((fbm(n,3,seed+2,32)*255).astype(np.uint8)).resize((n,n//64)).resize((n,n),Image.BICUBIC),float)/255
    rgb=tint(col,(nz-0.5)*0.6+(threads-0.5)*0.5,n)
    rgb=rgb+np.array([0.03,0.035,0.045])*(1-y[...,None])*np.clip(nz[...,None]*1.5,0,1)  # frosty pale hem
    holes=np.clip((fbm(n,6,seed+4,16)-0.74)*10,0,1)*np.clip(1.4-y*1.2,0,1)   # moth holes, mostly lower down
    fade=np.clip((y-0.02+(threads-0.5)*0.25+(nz-0.5)*0.1)/0.30,0,1)  # thin wisps at the hem
    al=np.clip(fade*1.3,0,1)*(1-holes)
    al=np.where(fade<0.97,al*(0.55+0.45*threads),al)
    out=np.concatenate([np.clip(rgb,0,1),al[...,None]],-1)
    p=_rgba_save(name+'_col',Image.fromarray((out*255).astype(np.uint8),'RGBA'))
    return p, save(name+'_nrm',normal_from_height((threads*0.6+nz*0.4),2)), 0.95
def carriage_paint(name,col,n=512,seed=81,panel=0.25,grime=0.4):
    """painted steel/timber carriage panel: panel seams, faint rivet rows, soot grime from roof downward"""
    y,x=np.mgrid[0:n,0:n]/n; nz=fbm(n,6,seed,8); g=fbm(n,4,seed+1,2)
    seam=(np.abs(((x/panel)%1)-0.5)>0.494).astype(float)
    riv=((np.abs(((x*40)%1)-0.5)<0.12)&(np.abs(((y*2)%1)-0.5)>0.485)).astype(float)
    streak=np.asarray(Image.fromarray((fbm(n,4,seed+2,4)*255).astype(np.uint8)).resize((n,n//32)).resize((n,n),Image.BICUBIC),float)/255
    rgb=tint(col,(nz-0.5)*0.10-seam*0.35+riv*0.15-(streak-0.4)*grime*0.5,n)*(1-grime*np.clip(g-0.35,0,1)[...,None])
    h=nz*0.15-seam*0.6+riv*0.5
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(h,1.5)), 0.5

def slate2(name,n=1024,seed=6,courses=16,per=7,col=(0.20,0.22,0.25)):
    """Scottish random-width slate roof: diminishing-free courses, staggered joints, per-slate tint
    (blue/purple-grey), shadowed lower overlap edge, worn corners, lichen spots. v up = toward ridge."""
    r=np.random.default_rng(seed); y,x=np.mgrid[0:n,0:n]/n
    row=np.floor(y*courses); fy=(y*courses)%1
    off=r.random(courses)[row.astype(int)]
    widths=r.uniform(0.6,1.4,(courses,per)); widths/=widths.sum(1,keepdims=True)
    edges=np.cumsum(widths,1)
    xx=(x+off)%1; ri=row.astype(int)
    cid=np.zeros((n,n),int)
    for k in range(per-1): cid+= (xx>edges[ri,k])
    left=np.where(cid>0,edges[ri,np.maximum(cid-1,0)],0.0); right=edges[ri,cid]
    dx=np.minimum(xx-left,right-xx)
    tid=r.random((courses,per+1))[ri,cid]; tid2=r.random((courses,per+1))[ri,(cid+3)%(per+1)]
    nz=fbm(n,6,seed,16)
    base=np.array(col)[None,None,:]*(0.78+0.5*tid[...,None])+np.array([0.03,0.0,0.04])[None,None,:]*(tid2[...,None]-0.5)
    base*= (0.85+0.3*nz[...,None])
    # image row 0 is the top of the tile (v=1). slate bottom edge = high y within a course (fy->1)
    shadow=np.clip((fy-0.80)/0.2,0,1)**2
    gap=(dx<0.0025).astype(float)
    rgb=base*(1-0.55*shadow[...,None])*(1-0.7*gap[...,None])
    lich=np.clip((fbm(n,5,seed+3,32)-0.70)*6,0,1)
    rgb=rgb*(1-lich[...,None]*0.4)+np.array([0.55,0.56,0.42])*lich[...,None]*0.4
    moss=np.clip((fbm(n,4,seed+4,4)-0.62)*4,0,1)*shadow
    rgb=rgb*(1-moss[...,None]*0.5)+np.array([0.22,0.28,0.10])*moss[...,None]*0.5
    h=(1-fy)*0.5+nz*0.2-gap*0.3
    return save(name+'_col',rgb), save(name+'_nrm',normal_from_height(h,1.2)), 0.6
