#define NL 1
#define TMAX 45.
static float3 lc(float i,float3 b,thread float& hh){ hh=h1(i*3.1+b.x*7.7+b.y*13.3+b.z*5.1); return 0; }
static float2 lant(float3 p,float h){ float s=.85+.25*h; p/=s; float a=atan2(p.z,p.x); float rib=.022*abs(cos(a*9)); float d=ell(p,float3(1,.82,1))-.0+rib*smoothstep(.95,.3,abs(p.y)); d=max(d,abs(p.y)-.7); float2 r=float2(d*.8,1);
 r=un(r,float2(cyl(p-float3(0,.74,0),.36,.07,.02),2)); r=un(r,float2(cyl(p-float3(0,-.74,0),.36,.07,.02),2)); r=un(r,float2(cyl(p-float3(0,2.2,0),.012,1.4,.0),3));
 r=un(r,float2(cyl(p-float3(0,-1.02,0),.035,.22,.02),2)); float q=length(p.xz); float th=.012*sin(a*14); r=un(r,float2(max(q-.09-.05*(-1.2-p.y)*.6-th,abs(p.y+1.62)-.4)*.7,4)); r=un(r,float2(length(p-float3(0,-1.2,0))-.1,2)); r.x*=s; return r; }
static float3 cell(float3 p,thread float3& q){ float3 c=float3(3.4,3.9,3.6); float3 i=round(p/c); i.y=clamp(i.y,-1.,2.); i.z=clamp(i.z,-6.,0.); i.x=clamp(i.x,-7.,7.); q=p-c*i; return i; }
static float2 map(float3 p){ p.x+=1.7*round(p.z/3.6); float3 c=float3(3.4,3.9,3.6),q; float3 i0=cell(p,q); float2 r=float2(1e9,0); for(int k=0;k<2;k++){ float3 i=i0; if(k==1) { i.x+=sign(q.x+1e-4); i.x=clamp(i.x,-7.,7.); } float h=h3(i+3); float3 o=(float3(h3(i),h3(i+9),h3(i+17))-.5)*float3(.7,1.5,.7); r=un(r,lant(p-c*i-o,h)); } return r; }
static Mat material(float id,float3 p,thread float3& n,constant U& u){ Mat m; float3 pp=p; pp.x+=1.7*round(p.z/3.6); float3 q; float3 i=cell(pp,q); float h=h3(i+3); float3 o=(float3(h3(i),h3(i+9),h3(i+17))-.5)*float3(.7,1.5,.7); q-=o; q/=.85+.25*h; float k=h3(i+5);
 if(id<1.5){ float3 A=k<.62?float3(.86,.045,.02):k<.85?float3(.95,.34,.05):float3(.9,.62,.3); float a=atan2(q.z,q.x); float rib=smoothstep(.0,.16,abs(cos(a*9))); float glow=exp(-pow(abs(q.y+.12)*1.5,2.))*(.55+.45*saturate(dot(n,normalize(float3(.0,.0,1)))))*1.25; 
  float pat=0; if(k<.62){ float2 g=float2(rep(a,PI/4.5)*1.0,q.y); float r=length(g*float2(1,1.05)); pat=smoothstep(.02,.0,abs(r-.2)-.018)+smoothstep(.02,0.,abs(r-.13)-.008); float an=atan2(g.y,g.x); pat+=smoothstep(.02,0.,r-.085*(.7+.3*cos(an*5))); pat=saturate(pat); float bd=smoothstep(.02,0.,abs(abs(q.y)-.5)-.015); pat=max(pat,bd); }
  m.alb=mix(A*.8,float3(.95,.6,.15),pat); m.emit=mix(A,float3(1.,.38,.08),.04+.5*glow*glow)*glow*rib*(2.6+1.5*h); m.emit+=pat*float3(1,.62,.2)*glow*1.3; m.emit*=(.92+.16*vn(q*40))*.34;  m.rough=.55; return m; }
 if(id<2.5){ m.alb=float3(.95,.62,.22); m.metal=1; m.rough=.28; return m; } if(id<3.5){ m.alb=float3(.05); return m; } m.alb=float3(.75,.06,.03); m.rough=.7; float a=atan2(q.z,q.x); m.alb*=.6+.4*abs(sin(a*14)); return m; }
static float3 env(float3 d,constant U& u){ float y=d.y*.5+.5; float3 s=mix(float3(.09,.045,.10),float3(.008,.014,.05),smoothstep(.35,.8,y)); return s; }
static Light light(int i,constant U& u){ Light L; L.type=1; L.cone=0; L.sd=0; L.vis=false; L.c=float3(-6,7,9); L.u=float3(2,0,2); L.v=float3(-1,2,1); L.e=float3(.4,.55,1.)*3; return L; }
static Cam camera(constant U& u){ Cam c; c.up=float3(0,1,0); c.ortho=false; c.osize=1; c.ro=float3(1.9,-1.9,8.4); c.ta=float3(.7,1.15,0); c.fov=42; c.focus=8.2; c.lens=.17; return c; }
