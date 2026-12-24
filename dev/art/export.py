# Finished renders -> web/art (webp) and the iOS asset catalog (jpg / png)
import json,os,glob
from PIL import Image
P=os.path.abspath(__file__+'/../../../..'); W=P+'/web/art'; X=P+'/RidePool/Assets.xcassets'
os.makedirs(W+'/cars',exist_ok=True)
def asset(name,im,fmt):
    d=f'{X}/{name}.imageset'; os.makedirs(d,exist_ok=True)
    fn=f'{name}.{fmt}'; im.save(f'{d}/{fn}',**({'quality':90,'optimize':True} if fmt=='jpg' else {'compress_level':9}))
    json.dump({'images':[{'filename':fn,'idiom':'universal'}],'info':{'author':'xcode','version':1}},open(d+'/Contents.json','w'),indent=2)
for f in sorted(glob.glob('fin/*.png')):
    n=os.path.basename(f)[:-4]; im=Image.open(f).convert('RGB')
    im.save(f'{W}/{n}.webp',quality=90,method=6)
    if not n.startswith('reward') and n!='lot': im.resize((720,480),Image.LANCZOS).save(f'{W}/{n}-s.webp',quality=88,method=6)
    if n.startswith('reward'): asset('Reward'+n[6:],im.resize((720,540),Image.LANCZOS),'jpg')
    elif n=='lot': asset('Lot',im,'jpg')
    else: asset('Art'+n[0].upper()+n[1:],im.resize((1200,800),Image.LANCZOS),'jpg')
if not os.path.exists('fin/cars/meta.json'): raise SystemExit('pictures only')
m=json.load(open('fin/cars/meta.json')); out=[]; sw=[]
for v,t in enumerate(m['types']):
    bodies=[Image.open(f'fin/cars/{v}-{i}.png') for i in range(7)]; bb=bodies[0].getchannel('A').point(lambda a:255 if a>8 else 0).getbbox()
    pad=6; x0,y0=bb[0]-pad,bb[1]-pad-26; x1,y1=bb[2]+pad,bb[3]+pad; w,h=x1-x0,y1-y0     # headroom for the name tags
    for i,b in enumerate(bodies):
        c=b.crop((x0,y0,x1,y1)); c.save(f'{W}/cars/{v}-{i}.webp',quality=84,method=6); asset(f'Car{v}Paint{i}',c,'png')
    seats=[]
    for i,s in enumerate(t['seats']):
        X0,Y0,sw_,sh=s['box']
        for f in glob.glob(f'fin/cars/{v}-s{i}-*.png'):
            st=f[:-4].split('-')[-1]; c=Image.open(f); c.save(f'{W}/cars/{v}-s{i}-{st}.webp',quality=86,method=6); asset(f'Car{v}Seat{i}{st[0].upper()+st[1:]}',c,'png')
        pc=lambda x,y:[round((x-x0)/w*100,2),round((y-y0)/h*100,2)]
        seats.append({'box':pc(X0,Y0)+[round(sw_/w*100,2),round(sh/h*100,2)],'head':pc(*s['head']),'mid':pc(*s['mid']),'depth':round(s['depth'],3)})
    out.append({'ratio':round(w/h,4),'seats':seats})
open(W+'/cars/layout.js','w').write('// Written by the renderer: where each seat cut-out and name tag goes, in percent.\n// Seat 0 is the driver. Copied into CarLayout in RidePool/CarView.swift.\nconst CAR_LAYOUT = '+json.dumps(out,separators=(',',':')).replace('{"box"','\n  {"box"')+';\n')
S='// Written by the renderer, same numbers as web/art/cars/layout.js.\nenum CarLayout {\n    struct Spot { let box: CGRect; let head, mid: CGPoint; let depth: Double }\n    struct Plan { let ratio: CGFloat; let seats: [Spot] }\n    static let plans = [\n'
f=lambda n:f'{n/100:.4f}'
for o in out:
    S+=f"        Plan(ratio: {o['ratio']}, seats: [\n"
    for s in o['seats']: b=s['box']; S+=f"            Spot(box: CGRect(x: {f(b[0])}, y: {f(b[1])}, width: {f(b[2])}, height: {f(b[3])}), head: CGPoint(x: {f(s['head'][0])}, y: {f(s['head'][1])}), mid: CGPoint(x: {f(s['mid'][0])}, y: {f(s['mid'][1])}), depth: {s['depth']}),\n"
    S+='        ]),\n'
open('layout.swift','w').write(S+'    ]\n}\n')
