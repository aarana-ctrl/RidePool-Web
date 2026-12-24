#include <metal_stdlib>
using namespace metal;
struct U { uint w,h,frame,seed; float variant; float p0,p1,p2; uint ox,oy,fw,fh; };
struct Mat { float3 alb=float3(.8); float rough=.5; float metal=0; float3 emit=float3(0); bool nee=false; float spec=.04; bool glass=false; float ior=1.5; float3 absorb=float3(0); float sss=0; };
struct Cam { float3 ro, ta; float fov; float focus; float lens; bool ortho; float osize; float3 up; };
struct Light { int type; float3 c,u,v; float3 e; float3 sd; float cone; bool vis; }; // 0 sphere(u.x=r) 1 rect(half u,v; faces cross(u,v))
struct Rng { uint s; float next(){ s=s*747796405u+2891336453u; uint w=((s>>((s>>28u)+4u))^s)*277803737u; w=(w>>22u)^w; return float(w)*2.3283064365e-10; } };
constant float PI=3.14159265;
#define rep(x,c) ((x)-(c)*round((x)/(c)))
static float2x2 R(float a){ float c=cos(a),s=sin(a); return float2x2(float2(c,s),float2(-s,c)); }
static float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
static float h2(float2 p){ return fract(sin(dot(p,float2(127.1,311.7)))*43758.5453); }
static float h3(float3 p){ return fract(sin(dot(p,float3(127.1,311.7,74.7)))*43758.5453); }
static float vn(float3 p){ float3 i=floor(p),f=fract(p); f=f*f*(3-2*f);
 return mix(mix(mix(h3(i),h3(i+float3(1,0,0)),f.x),mix(h3(i+float3(0,1,0)),h3(i+float3(1,1,0)),f.x),f.y),
  mix(mix(h3(i+float3(0,0,1)),h3(i+float3(1,0,1)),f.x),mix(h3(i+float3(0,1,1)),h3(i+float3(1,1,1)),f.x),f.y),f.z); }
static float fbm(float3 p){ float a=.5,s=0; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+17.1; a*=.5; } return s; }
static float box(float3 p,float3 b,float r){ float3 q=abs(p)-b+r; return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0)-r; }
static float box2(float2 p,float2 b,float r){ float2 q=abs(p)-b+r; return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r; }
static float cyl(float3 p,float r,float h,float e){ float2 d=float2(length(p.xz)-r+e,abs(p.y)-h+e); return min(max(d.x,d.y),0.0)+length(max(d,0.0))-e; }
static float cap(float3 p,float3 a,float3 b,float r){ float3 pa=p-a,ba=b-a; return length(pa-ba*saturate(dot(pa,ba)/dot(ba,ba)))-r; }
static float torus(float3 p,float R_,float r){ return length(float2(length(p.xz)-R_,p.y))-r; }
static float ell(float3 p,float3 r){ float k0=length(p/r),k1=length(p/(r*r)); return k0*(k0-1)/max(k1,1e-5); }
static float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.0)/k; return min(a,b)-h*h*k*.25; }
static float smax(float a,float b,float k){ return -smin(-a,-b,k); }
static float2 un(float2 a,float2 b){ return a.x<b.x?a:b; }
static float extrude(float d2,float z,float h,float r){ float2 w=float2(d2+r,abs(z)-h+r); return min(max(w.x,w.y),0.0)+length(max(w,0.0))-r; }
static float3 hue(float h){ return saturate(abs(fract(h+float3(0,2./3,1./3))*6-3)-1); }
// boards along z
static float3 wood(float2 p,float wd,float len,float3 a,float3 b,thread float& gap){ float col=floor(p.x/wd); float o=h1(col*3.7)*len; float row=floor((p.y+o)/len); float id=h2(float2(col,row));
 float2 f=float2(fract(p.x/wd),fract((p.y+o)/len)); gap=min(min(f.x,1-f.x)*wd,min(f.y,1-f.y)*len);
 float g=fbm(float3(p.x*9/wd*.25+id*40,p.y*.7/wd*.25,id*9)); float ring=.5+.5*sin((p.x/wd*2.2+g*7+id*20)*3); float fine=vn(float3(p.x*90/wd*.2,p.y*3/wd*.2,id*30));
 return mix(a,b,saturate(.25+.35*ring*g*1.5+.3*(id-.5)+.25*fine)); }
static Light area(float3 c,float3 t,float w,float h,float3 e,bool vis){ Light L; L.type=1; L.c=c; float3 f=normalize(t-c); float3 s=normalize(cross(f,abs(f.y)>.95?float3(0,0,1):float3(0,1,0))); float3 up=cross(s,f); L.u=s*w; L.v=-up*h; if(dot(cross(L.u,L.v),f)<0) L.v=-L.v; L.e=e; L.sd=f; L.cone=0; L.vis=vis; return L; }
static Light spot(float3 c,float3 t,float r,float cone,float3 e){ Light L=area(c,t,r,r,e,false); L.cone=cone; return L; }
static Light orb(float3 c,float r,float3 e,bool vis){ Light L; L.type=0; L.c=c; L.u=float3(r,0,0); L.v=0; L.e=e; L.sd=0; L.cone=0; L.vis=vis; return L; }
static Cam shot(float3 ro,float3 ta,float fov,float focus,float lens){ Cam c; c.ro=ro; c.ta=ta; c.fov=fov; c.focus=focus; c.lens=lens; c.ortho=false; c.osize=1; c.up=float3(0,1,0); return c; }
