import json, math, sys, numpy as np, networkx as nx
from scipy.spatial import cKDTree
OK={'primary','secondary','tertiary','unclassified','residential','trunk','primary_link','secondary_link','trunk_link','cycleway'}
def hav(a,b):
    R=6371000; la1,lo1,la2,lo2=map(math.radians,(a[0],a[1],b[0],b[1]))
    return 2*R*math.asin(math.sqrt(math.sin((la2-la1)/2)**2+math.cos(la1)*math.cos(la2)*math.sin((lo2-lo1)/2)**2))
def load(files):
    nodes={}; ways=[]; rail=[]
    for f in files:
        d=json.load(open(f))
        for e in d['elements']:
            if e['type']=='node': nodes[e['id']]=(e['lat'],e['lon'])
            elif e['type']=='way':
                t=e.get('tags',{})
                if t.get('highway') in OK: ways.append(e)
                elif t.get('railway')=='rail': rail.append(e)
    G=nx.Graph(); seen=set()
    for w in ways:
        if w['id'] in seen: continue
        seen.add(w['id']); t=w.get('tags',{})
        for a,b in zip(w['nodes'],w['nodes'][1:]):
            if a in nodes and b in nodes:
                L=hav(nodes[a],nodes[b]); G.add_edge(a,b,length=L,cost=L*(3 if t['highway'] in ('residential','unclassified','cycleway') else 1),wid=w['id'],name=t.get('name',''),ref=t.get('ref',''),bridge='bridge' in t,tunnel='tunnel' in t,hw=t['highway'])
    return nodes,G,rail
class DEM:
    def __init__(s,path):
        d=np.load(path); s.M=d['M']; s.z=int(d['z']); s.x0=int(d['x0']); s.y0=int(d['y0'])
        s.M=np.where(s.M<-50,np.nan,s.M)
    def px(s,lat,lon):
        n=2**s.z; x=(lon+180)/360*n; y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
        return (x-s.x0)*256-0.5,(y-s.y0)*256-0.5
    def h(s,lat,lon):
        x,y=s.px(lat,lon); i,j=int(y),int(x)
        if i<0 or j<0 or i+1>=s.M.shape[0] or j+1>=s.M.shape[1]: return None
        fx,fy=x-j,y-i; q=s.M[i:i+2,j:j+2]
        v=q[0,0]*(1-fx)*(1-fy)+q[0,1]*fx*(1-fy)+q[1,0]*(1-fx)*fy+q[1,1]*fx*fy
        return None if np.isnan(v) else float(v)
def route(nodes,G,wps):
    ids=[n for n in G.nodes]; tree=cKDTree([(nodes[i][0],nodes[i][1]*math.cos(math.radians(56.7))) for i in ids])
    snap=[ids[tree.query((la,lo*math.cos(math.radians(56.7))))[1]] for la,lo in wps]
    path=[snap[0]]
    for a,b in zip(snap,snap[1:]): path+=nx.shortest_path(G,a,b,weight='cost')[1:]
    return path
def resample(nodes,G,path,step=10):
    pts=[nodes[p] for p in path]; segs=[]; d=[0]
    for a,b in zip(path,path[1:]): d.append(d[-1]+G[a][b]['length'])
    L=d[-1]; out=[]; flags=[]
    k=0
    for s in np.arange(0,L,step):
        while d[k+1]<s: k+=1
        t=(s-d[k])/max(1e-9,d[k+1]-d[k]); a,b=pts[k],pts[k+1]
        out.append((a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)); e=G[path[k]][path[k+1]]; flags.append((e['bridge'],e['tunnel'],e['ref'] or e['name']))
    return out,flags,L
def profile(dems,pts,flags):
    ele=[]
    for la,lo in pts:
        v=None
        for D in dems:
            v=D.h(la,lo)
            if v is not None: break
        ele.append(v)
    ele=np.array([np.nan if v is None else v for v in ele],float)
    br=np.array([f[0] or f[1] for f in flags])
    ele[br]=np.nan
    idx=np.arange(len(ele)); good=~np.isnan(ele); ele=np.interp(idx,idx[good],ele[good])
    from scipy.ndimage import median_filter
    ele=median_filter(ele,size=31,mode='nearest')
    for _ in range(2):
        k=21; ele=np.convolve(np.pad(ele,k//2,mode='edge'),np.ones(k)/k,'valid')
    return ele
def stats(ele,step=10):
    dz=np.diff(ele); asc=dz[dz>0].sum(); des=-dz[dz<0].sum()
    g200=(ele[20:]-ele[:-20])/200*100
    return dict(length_km=round(len(ele)*step/1000,1),ascent_m=int(asc),descent_m=int(des),max_grade_200m=round(float(g200.max()),1),min_grade_200m=round(float(g200.min()),1),ele_min=int(ele.min()),ele_max=int(ele.max()))
