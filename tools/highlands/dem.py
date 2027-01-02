import sys, math, io, os, urllib.request, numpy as np
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
def t(lat,lon,z):
    n=2**z; x=(lon+180)/360*n; y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n; return x,y
def fetch(z,x,y,cache):
    p=f"{cache}/{z}_{x}_{y}.png"
    if not os.path.exists(p):
        for k in range(6):
            try: d=urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",timeout=60).read(); break
            except Exception as ex:
                import time; time.sleep(2+k*3)
        open(p,'wb').write(d)
    a=np.asarray(Image.open(p).convert('RGB')).astype(np.float64)
    return a[...,0]*256+a[...,1]+a[...,2]/256-32768
name,s,w,n,e,z=sys.argv[1],*map(float,sys.argv[2:6]),int(sys.argv[6])
cache='/home/user/hw/dem/tiles'; os.makedirs(cache,exist_ok=True)
x0,y0=t(n,w,z); x1,y1=t(s,e,z); xs=range(int(x0),int(x1)+1); ys=range(int(y0),int(y1)+1)
with ThreadPoolExecutor(16) as ex: tiles={(x,y):ex.submit(fetch,z,x,y,cache) for x in xs for y in ys}
M=np.zeros((len(ys)*256,len(xs)*256))
for (x,y),f in tiles.items(): M[(y-ys[0])*256:(y-ys[0]+1)*256,(x-xs[0])*256:(x-xs[0]+1)*256]=f.result()
np.savez_compressed(f'/home/user/hw/dem/{name}_z{z}.npz',M=M,z=z,x0=xs[0],y0=ys[0])
print(name,M.shape,M.min(),M.max())
