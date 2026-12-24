#define NL 4
#define FOG 0.
constant float BR=1.2;
static float3 bl(float3 p){ p-=float3(0,BR,0); p.xy=R(.5)*p.xy; p.yz=R(-.35)*p.yz; p.xz=R(.7)*p.xz; return p; }
static float seam(float3 q){ q=normalize(q); float a=abs(q.x),b=abs(q.y); float c=abs(acos(clamp(abs(q.z),0.,1.))-.80); return min(min(a,b),c); }
static float2 map(float3 p){ float2 r=float2(p.y,1); float3 q=p-float3(0,BR,0); float d=length(q)-BR; if(d<.1){ float s=seam(bl(p)); d+=.022*(1-smoothstep(.012,.03,s)); } r=un(r,float2(d,2));
 // bleachers, far
 float zz=-p.z-16; if(zz>-3){ float st=clamp(floor(zz/1.1),0.,8.); float b=1e9; for(int i=-1;i<2;i++){ float k=clamp(st+i,0.,8.); b=min(b,box(float3(p.x,p.y-.45*k,zz-1.1*k-.55),float3(40,.45*k*.0+.45,.55),.05)); } r=un(r,float2(b,3)); }
 // hoop stand: board and rim
 float3 h=p-float3(5.2,5.6,-11); r=un(r,float2(box(h,float3(1.7,1.05,.05),.03),4)); r=un(r,float2(torus(h-float3(0,-.6,.85),.55,.035),5)); r=un(r,float2(cap(p,float3(5.2,5.6,-11.2),float3(5.2,4.6,-14),.16),6)); r=un(r,float2(cap(p,float3(5.2,4.6,-14),float3(5.2,0,-14.6),.22),6));
 return r; }
static Mat material(float id,float3 p,thread float3& n,constant U& u){ Mat m; if(id<1.5){ float g; m.alb=wood(p.zx*float2(1,1),.42,5.,float3(.56,.33,.15),float3(.33,.165,.06),g); m.rough=.17+.08*vn(p*3); m.spec=.05; if(g<.006) { m.alb*=.35; }
  float2 c=p.xz-float2(1.4,-2.2); float l=length(c); float w=.075; float key=box2(p.xz-float2(5.2,-8),float2(2.6,5.2),0); float3 paint=float3(.55,.035,.03);
  if(l<3.1) { m.alb=mix(m.alb,paint,.93); m.rough=.14; } if(abs(l-3.1)<w) m.alb=float3(.82); if(abs(p.z+2.2)<w&&l>3.1) m.alb=float3(.82);
  if(key<0&&l>3.2) m.alb=mix(m.alb,float3(.02,.05,.16),.93); if(abs(key)<w) m.alb=float3(.82);
  m.rough+=.06*smoothstep(.55,.7,fbm(p*1.7)); return m; }
 if(id<2.5){ float3 q=bl(p); float s=seam(q); float3 d=normalize(q); m.alb=mix(float3(.02),float3(.62,.19,.045)*(.8+.35*fbm(d*5)),smoothstep(.014,.026,s)); m.rough=.46; 
  // pebbles
  float3 g=d*46; float3 i=floor(g),f=fract(g)-.5; float best=9; float3 bo=0; for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){ float3 o=float3(x,y,z); float3 c=o+(float3(h3(i+o),h3(i+o+7),h3(i+o+13))-.5)*.7-f; float l=length(c); if(l<best){ best=l; bo=c; } }
  if(s>.03) n=normalize(n-normalize(bo+1e-4)*.28*smoothstep(.0,.55,best)); m.alb*=.72+.4*(1-smoothstep(.1,.6,best)); return m; }
 if(id<3.5){ m.alb=float3(.03,.035,.05)*(1+2*h1(floor(p.x/1.0)+floor(p.y/.45)*31)); m.rough=.4; return m; }
 if(id<4.5){ m.alb=float3(.75); float3 h=p-float3(5.2,5.6,-11); float b=box2(h.xy-float2(0,-.35),float2(.5,.36),0); if(abs(b)<.045) m.alb=float3(.6,.05,.03); m.rough=.15; return m; }
 if(id<5.5){ m.alb=float3(.8,.13,.03); m.rough=.3; return m; } m.alb=float3(.05); m.rough=.4; return m; }
static float3 env(float3 d,constant U& u){ return float3(.010,.013,.022)*(1.5-d.y); }
static Light light(int i,constant U& u){ if(i==3) return area(float3(-5.5,5.5,5),float3(0,1,0),1.6,1.6,float3(1.,.84,.64)*17,false); float x[3]={-8,-1,6.5}; float3 c=float3(x[i],9.8,-13+(i==1?-1.5:0)); return area(c,float3(0,0,i==1?1:-1),1.7,.5,float3(.92,.97,1.1)*(i==1?95:70),true); }
static Cam camera(constant U& u){ Cam c; c.up=float3(0,1,0); c.ortho=false; c.osize=1; c.ro=float3(-1.6,1.15,6.6); c.ta=float3(.75,1.62,0); c.fov=36; c.focus=length(c.ro-float3(0,BR,.8)); c.lens=.11; return c; }
