import sys,numpy as np
from PIL import Image,ImageFilter
def load(f,w,h): return np.fromfile(f,np.float32).reshape(h,w,4)
def blur(a,s):
    k=int(s*3)|1; x=np.arange(-k,k+1); g=np.exp(-x*x/(2*s*s)); g/=g.sum()
    n=1<<int(np.ceil(np.log2(max(a.shape[:2])+2*k)))
    out=np.empty_like(a)
    for c in range(a.shape[2]):
        p=np.pad(a[...,c],k,mode='edge'); G=np.fft.rfft(np.pad(g,(0,n-len(g))))
        r=np.fft.irfft(np.fft.rfft(p,n,axis=1)*G,n,axis=1)[:,2*k:2*k+a.shape[1]]
        r=np.fft.irfft(np.fft.rfft(r,n,axis=0)*G[:,None],n,axis=0)[2*k:2*k+a.shape[0]]
        out[...,c]=r
    return out
def firefly(a):
    # replace isolated outliers by the neighbourhood median
    s=np.stack([np.roll(a,(i,j),(0,1)) for i in(-1,0,1) for j in(-1,0,1) if i or j]); m=np.median(s,0); l=a.max(-1); lm=np.sort(s.max(-1),0)[-2]
    bad=l>lm*1.6+.05; b=a.copy(); b[bad]=m[bad]; return b
def smooth(rgb,al=None,s=.10,k=2):
    # edge-preserving clean-up of the last bit of render noise
    a=np.sqrt(np.maximum(rgb,0)); acc=a.copy(); W=np.ones(a.shape[:2]); g=(a+sum(np.roll(a,d,(0,1)) for d in((0,1),(1,0),(0,-1),(-1,0))))/5
    for i in range(-k,k+1):
        for j in range(-k,k+1):
            if i or j:
                b=np.roll(a,(i,j),(0,1)); gb=np.roll(g,(i,j),(0,1)); w=np.exp(-((gb-g)**2).sum(-1)/(s*s*(.03+(g*g).sum(-1)))-(i*i+j*j)/(k*k*1.0)); acc+=b*w[...,None]; W+=w
    return (acc/W[...,None])**2
def aces(x):
    M=np.array([[.59719,.35458,.04823],[.076,.90834,.01566],[.0284,.13383,.83777]]); N=np.array([[1.60475,-.53108,-.07367],[-.10208,1.10813,-.00605],[-.00327,-.07276,1.07602]])
    v=x@M.T; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081); return np.clip(v@N.T,0,1)
def grade(a,exp=1.,bloom=.06,vig=.25,sat=1.,nr=.10):
    rgb=smooth(firefly(firefly(a[...,:3])),s=nr)*exp; h,w=rgb.shape[:2]
    if bloom: rgb=rgb*(1-bloom)+bloom*(.6*blur(np.minimum(rgb,20),h*.012)+.4*blur(np.minimum(rgb,20),h*.05))
    y,x=np.mgrid[-1:1:h*1j,-1:1:w*1j]; rgb*= (1-vig*np.clip((x*x+y*y)/2,0,1)**1.3)[...,None]
    c=aces(rgb*1.1); l=c@[.2126,.7152,.0722]; c=np.clip(l[...,None]+(c-l[...,None])*sat,0,1)
    return np.where(c<=.0031308,c*12.92,1.055*c**(1/2.4)-.055)
def save(c,out,size=None,q=86):
    im=Image.fromarray((np.clip(c,0,1)*255+.5).astype('uint8'))
    if size: im=im.resize(size,Image.LANCZOS)
    im.save(out,quality=q)
def cutout(a,exp=1.,nr=.10):
    al=np.clip(a[...,3],0,1); c=a.copy(); c[...,:3]=a[...,:3]/np.maximum(al,.02)[...,None]
    g=grade(c,exp=exp,bloom=0,vig=0,nr=nr); return np.dstack([g,al])
if __name__=='__main__':
    f,w,h,out=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]; kw=dict(kv.split('=') for kv in sys.argv[5:])
    kw={k:float(v) for k,v in kw.items()}
    if kw.pop('cut',0):
        c=cutout(load(f,w,h),**kw); bg=np.array([.09,.094,.106]); save(c[...,:3]*c[...,3:]+bg*(1-c[...,3:]),out)
    else: save(grade(load(f,w,h),**kw),out)
