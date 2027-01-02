import sys,json,math,numpy as np;sys.path.insert(0,'scripts');from route import DEM
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from matplotlib.colors import LightSource
r=json.load(open('data/cands.json'))
OR='#ff7a1a'
def merc(D,lat,lon): x,y=D.px(lat,lon); return x,y
def hill(D,step=2):
    M=np.nan_to_num(D.M[::step,::step],nan=0); ls=LightSource(azdeg=315,altdeg=40)
    sea=M<=2.0
    rgb=ls.shade(M,cmap=plt.cm.gist_earth,vert_exag=1.5,blend_mode='soft',vmin=-150,vmax=1300)
    rgb[sea,:3]=np.array([0.62,0.74,0.84]); return rgb
def mapimg(fname,demfiles,routes,pois,title,crop=None):
    Ds=[DEM(f) for f in demfiles]
    fig,ax=plt.subplots(figsize=(16,10),dpi=110)
    # place both dems in common tile pixel space (same zoom)
    for D in Ds:
        im=hill(D); ext=[D.x0*256,(D.x0*256+D.M.shape[1]),(D.y0*256+D.M.shape[0]),D.y0*256]; ax.imshow(im,extent=ext,interpolation='bilinear')
    D=Ds[0]
    def tp(la,lo):
        n=2**D.z; return (lo+180)/360*n*256,(1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*n*256
    allx=[];ally=[]
    for k,col,lw,lab in routes:
        p=r[k]['pts']; xs,ys=zip(*[tp(a,b) for a,b in p]); allx+=xs; ally+=ys
        ax.plot(xs,ys,color='black',lw=lw+2.5,alpha=0.6,solid_capstyle='round'); ax.plot(xs,ys,color=col,lw=lw,label=lab,solid_capstyle='round')
        ax.plot(xs[0],ys[0],'o',color='white',mec='black',ms=10); ax.plot(xs[-1],ys[-1],'s',color=col,mec='black',ms=10)
    for name,la,lo,dx,dy in pois:
        x,y=tp(la,lo); ax.plot(x,y,'^',color='#fff3c4',mec='black',ms=9)
        f=0.5 if D.z==13 else 1; ax.annotate(name,(x,y),(x+dx*f,y+dy*f),fontsize=12,fontweight='bold',color='black',bbox=dict(boxstyle='round,pad=0.25',fc='white',ec='none',alpha=0.85))
    pad=450 if D.z==13 else 900
    if crop: ax.set_xlim(*crop[0]); ax.set_ylim(*crop[1])
    else: ax.set_xlim(min(allx)-pad,max(allx)+pad); ax.set_ylim(max(ally)+pad,min(ally)-pad)
    ax.set_xticks([]); ax.set_yticks([]); ax.set_title(title,fontsize=17,fontweight='bold',loc='left')
    ax.legend(loc='lower left',fontsize=12,framealpha=0.9)
    # scale bar 5 km
    lat=56.75; mpp=40075016*math.cos(math.radians(lat))/(2**D.z*256); L=5000/mpp; x0,x1=ax.get_xlim(); y0,y1=ax.get_ylim()
    bx=x1-L-200; by=y0-150; ax.plot([bx,bx+L],[by,by],color='black',lw=4); ax.text(bx+L/2,by-60,'5 km',ha='center',fontsize=12,fontweight='bold')
    ax.text(0.995,0.005,'Straßen © OpenStreetMap-Mitwirkende (ODbL) · Höhen: Terrain Tiles (AWS Open Data, SRTM/OS u.a.)',transform=ax.transAxes,ha='right',va='bottom',fontsize=8,color='#333')
    fig.tight_layout(); fig.savefig(fname,dpi=110); plt.close(fig)
def profiles(fname,items):
    fig,axs=plt.subplots(len(items),1,figsize=(16,3.2*len(items)),dpi=110)
    axs=np.atleast_1d(axs)
    for ax,(k,title,marks) in zip(axs,items):
        e=np.array(r[k]['ele']); x=np.arange(len(e))/100; st=r[k]['stats']
        ax.fill_between(x,0,e,color=OR,alpha=0.85); ax.plot(x,e,color='#b34700',lw=1.2)
        ax.set_xlim(0,x[-1]); ax.set_ylim(0,max(350,e.max()*1.15)); ax.grid(alpha=0.3)
        ax.set_title(f"{title}  ·  {st['length_km']} km  ·  {st['ascent_m']} Hm bergauf / {st['descent_m']} Hm bergab  ·  steilste 200 m: {st['max_grade_200m']} %",loc='left',fontsize=13,fontweight='bold')
        ax.set_ylabel('Höhe m'); 
        for km,lab in marks:
            i=min(len(e)-1,int(km*100)); ax.annotate(lab,(km,e[i]),(km,e[i]+max(60,e.max()*0.22)),ha='center',fontsize=10,arrowprops=dict(arrowstyle='-',color='#555'))
    axs[-1].set_xlabel('km'); fig.tight_layout(); fig.savefig(fname,dpi=110); plt.close(fig)
POI=[('Glenfinnan-Viadukt',56.8765,-5.4318,250,-350),('Loch Shiel',56.845,-5.505,250,300),('Loch Eil',56.855,-5.30,-200,-450),('Fort William',56.8190,-5.1050,250,-150),('Ben Nevis 1345 m',56.7969,-5.0036,150,-150),
     ('Ballachulish-Brücke',56.6985,-5.1770,-2300,400),('Glen Coe (Pass 312 m)',56.668,-4.98,-500,-600),('Kingshouse · Rannoch Moor',56.6655,-4.856,-2400,500),('Kinlochleven',56.7130,-4.9580,150,-300),('Loch Linnhe',56.76,-5.19,250,0)]
mapimg('out/karte_highlands.png',['dem/mapbg_z13.npz'],[('R4_durchquerung',OR,4.5,'Vorschlag A: Highland-Durchquerung 70 km'),('R3_loch_leven_runde','#3a7bd5',2.5,'Vorschlag B: Loch-Leven-Runde 37 km')],POI,'RIDEFRAME · Highlands: echte Straßen, echte Höhen')
mapimg('out/karte_alnwick.png',['dem/alnwick_z14.npz'],[('R5_alnwick_burgrunde','#8a4fd8',4,'Vorschlag C: Burgrunde Northumberland 35 km')],
   [('Alnwick Castle',55.4158,-1.7059,200,-300),('Alnmouth (Küste)',55.3870,-1.6110,200,0),('Warkworth Castle',55.3450,-1.6110,200,200)],'Vorschlag C · Alnwick (Northumberland)')
profiles('out/profile.png',[('R4_durchquerung','A · Highland-Durchquerung',[(0.5,'Viadukt + Loch Shiel'),(13,'Loch Eil, Bahn neben der Straße'),(26,'Fort William'),(46,'Ballachulish-Brücke'),(55,'Glencoe'),(64,'Pass 312 m'),(70,'Rannoch Moor')]),
                            ('R3_loch_leven_runde','B · Loch-Leven-Runde',[(2,'Ballachulish'),(18,'Kinlochleven'),(35,'Brücke')]),
                            ('R5_alnwick_burgrunde','C · Burgrunde Alnwick',[(0.3,'Alnwick Castle'),(12,'Alnmouth'),(18,'Warkworth')])])
print('ok')
