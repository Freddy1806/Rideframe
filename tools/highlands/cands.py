import sys,json;sys.path.insert(0,'scripts');from route import *
nodes,G,rail=load(['data/glenfinnan.json','data/glencoe.json'])
dems=[DEM('dem/glenfinnan_z14.npz'),DEM('dem/glencoe_z14.npz')]
GF=(56.8705,-5.4330); FW=(56.8190,-5.1050); BAL=(56.6830,-5.1430); GC=(56.6820,-5.0940); KH=(56.6655,-4.8560); KL=(56.7130,-4.9580); NB=(56.6990,-5.1760)
C={'R1_viadukt_glenfinnan_fortwilliam':[GF,FW],
   'R2_glencoe_pass_hin':[NB,KH],
   'R3_loch_leven_runde':[BAL,GC,KL,NB,BAL],
   'R4_durchquerung':[GF,FW,NB,KH]}
res={}
for k,w in C.items():
    p=route(nodes,G,w); pts,fl,L=resample(nodes,G,p); ele=profile(dems,pts,fl); st=stats(ele)
    roads=[];
    for f in fl:
        if not roads or roads[-1]!=f[2]: roads.append(f[2])
    st['roads']=[r for r in roads if r][:30]; st['bridges']=int(sum(1 for i in range(1,len(fl)) if fl[i][0] and not fl[i-1][0]))
    res[k]=dict(stats=st,pts=pts,ele=ele.tolist()); print(k,{x:st[x] for x in st if x!='roads'}); print('   ',' > '.join(dict.fromkeys(st['roads'])))
old=json.load(open('data/cands.json')); res['R5_alnwick_burgrunde']=old['R5_alnwick_burgrunde']; json.dump(res,open('data/cands.json','w'))
