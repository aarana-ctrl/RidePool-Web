# Renders the car in every paint, plus one cut-out per seat and state. Writes webp + json.
import os,subprocess,json,numpy as np,sys
from math import sin,cos,floor,ceil
sys.path.insert(0,'.'); from grade import load,cutout
from PIL import Image
W,H=940,548; SPP=int(os.environ.get('SPP','90')); os.makedirs('fin/cars',exist_ok=True)
PAINT=['.42,.016,.012','.018,.060,.23','.62,.63,.65','.24,.26,.29','.028,.030,.036','.48,.115,.020','.13,.30,.46']
LOOK={(0,'taken0'):(0,0,1),(0,'taken1'):(1,1,5),(0,'taken2'):(3,3,3),(1,'taken0'):(3,2,2),(1,'taken1'):(1,1,5),(2,'taken0'):(2,0,1),(2,'taken1'):(3,3,0),
 (3,'taken0'):(1,1,4),(3,'taken1'):(0,2,2),(4,'taken0'):(0,0,4),(4,'taken1'):(2,0,5),(5,'taken0'):(3,3,5),(5,'taken1'):(1,1,1)}   # skin, hair, shirt
SEATS={0:[(.24,-.40),(.24,.40),(-.82,-.50),(-.82,.50),(-.82,0)],1:[(.42,-.40),(.42,.40),(-.52,-.42),(-.52,.42),(-1.44,-.42),(-1.44,.42)]}
def run(defs,crop=None,spp=SPP):
    x,y,w,h=crop or (0,0,W,H); e=dict(os.environ,DEFS=';'.join('#define '+d for d in defs),CROP=f'{x},{y},{W},{H}',STRIP='110')
    for t in range(3):
        if subprocess.run(['./render','car','out/c.f32',str(w),str(h),str(spp),'0'],env=e,capture_output=True).returncode==0: break
    else: raise SystemExit('render failed')
    return load('out/c.f32',w,h)
yaw,el=.42,.86
def proj(van,x,y,z):
    os_=2.05 if van else 1.85; d=np.array([sin(yaw)*cos(el),sin(el),cos(yaw)*cos(el)]); f=-d; s=np.cross(f,[0,1,0]); s/=np.linalg.norm(s); u=np.cross(s,f); p=np.array([x,y-.62,z]); return W/2+p@s/os_*H/2, H/2-p@u/os_*H/2
def out(img,a,name): Image.fromarray((np.dstack([img,a]).clip(0,1)*255+.5).astype('uint8')).save(f'fin/cars/{name}.png')
meta={'w':W,'h':H,'types':[]}
for van in (0,1):
    n=len(SEATS[van]); T={'seats':[]}
    for i,p in enumerate(PAINT):
        if os.path.exists(f'fin/cars/{van}-{i}.png'): continue
        c=cutout(run([f'VAN {van}','SHOWP 0',f'PAINT float3({p})','LAMP 1.2','TAIL .5']),nr=.13); out(c[...,:3],c[...,3],f'{van}-{i}')
    for i in range(n):
        x,z=SEATS[van][i]; pts=[proj(van,x+a,b,z+c) for a in(-.48,.6) for b in(.30,1.62) for c in(-.36,.36)]; X=[q[0] for q in pts]; Y=[q[1] for q in pts]
        bx=(max(0,floor(min(X))),max(0,floor(min(Y)))); box=(*bx,min(W,ceil(max(X)))-bx[0],min(H,ceil(max(Y)))-bx[1])
        lab=proj(van,x-.08,1.40,z); mid=proj(van,x-.02,.72,z); T['seats'].append({'box':box,'head':lab,'mid':mid,'depth':x*sin(yaw)+z*cos(yaw)})
        st={'taken0':(1,-1,None,0),'taken1':(1,-1,None,4.6),'taken2':(1,-1,None,9.3),'you':(1,99,None,0)} if i==0 else {'open':(1,-1,'.72,.70,.66',0),'wait':(1,99,None,0),'taken0':(1|1<<i,-1,None,0),'taken1':(1|1<<i,-1,None,4.6),'you':(1|1<<i,99,None,0)}
        masks={}
        for s,(sp,you,sc,seed) in st.items():
            if os.path.exists(f'fin/cars/{van}-s{i}-{s}.png'): continue
            d=[f'VAN {van}',f'SHOWP {sp}',f'YOU {you}',f'PSEED {seed}.' if isinstance(seed,int) else f'PSEED {seed}'];
            if sc: d.append(f'SEATC float3({sc})')
            if (i,s) in LOOK: d+=[f'{n_} {v}' for n_,v in zip(('LOOK','HAIR','SHIRT'),LOOK[i,s])]
            k=(sp,seed)
            if k not in masks: masks[k]=run(d+[f'MASK {i}'],box,24)[...,0]
            c=cutout(run(d,box),nr=.13); out(c[...,:3],np.clip(masks[k],0,1),f'{van}-s{i}-{s}')
    meta['types'].append(T); print('type',van,'done',flush=True)
json.dump(meta,open('fin/cars/meta.json','w'))
