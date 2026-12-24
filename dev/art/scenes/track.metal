#define NL 3
#define TMAX 90.
constant float LN=1.25;
static float hurdle(float3 p,thread float& bar){ bar=box(p-float3(0,1.02,0),float3(.56,.075,.016),.012); float3 q=p; q.x=abs(q.x)-.5; float d=min(cap(q,float3(0,.02,0),float3(0,1.0,0),.02),cap(q,float3(0,.022,0),float3(0,.022,.62),.022)); return min(d,cap(p,float3(-.5,.022,.0),float3(.5,.022,0),.02)); }
static float2 map(float3 p){ float2 r=float2(p.y,1); float3 q=p; float l=clamp(round(q.x/LN),-3.,3.); q.x-=l*LN; float k=clamp(round((q.z+1.2)/4.6),-5.,0.); q.z-=k*4.6-1.2; float b; float d=hurdle(q,b); r=un(r,float2(d,2)); r=un(r,float2(b,3)); 
 // floodlight masts
 float3 m=p-float3(0,0,-60); m.x=abs(m.x)-24; r=un(r,float2(cap(m,float3(0),float3(0,15,0),.25),4)); r=un(r,float2(box(m-float3(0,16,0),float3(2.6,1.5,.2),.1),5)); 
 // stand silhouette
 r=un(r,float2(box(p-float3(0,1.2,-64),float3(60,1.6+.8*sin(floor(p.x/3.)*2.),2),.1)*.6,4)); return r; }
static float dig(float2 p,int n){ // seven segment-ish stencil numerals
 float d=1e9; int s[10]={0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f}; float w=.14,L=.62; float2 c[7]={float2(0,1.4),float2(.7,.72),float2(.7,-.72),float2(0,-1.4),float2(-.7,-.72),float2(-.7,.72),float2(0,0)}; for(int i=0;i<7;i++) if((s[n]>>i)&1){ float2 q=p-c[i]; bool h=(i==0||i==3||i==6); d=min(d,h?box2(q,float2(.84,w),.02):box2(q,float2(w,L+.2),.02)); } return d; }
static Mat material(float id,float3 p,thread float3& n,constant U& u){ Mat m; if(id<1.5){ float gr=vn(float3(p.xz*55,1)); float g2=vn(float3(p.xz*140,4)); m.alb=float3(.60,.10,.05)*(.55+.55*gr)*(.8+.4*g2)*(.85+.3*fbm(float3(p.xz*.6,2))); m.rough=.62; n=normalize(n+float3(gr-.5,0,g2-.5)*.45); float wet=smoothstep(.56,.66,fbm(float3(p.xz*.55,9))); m.rough=mix(m.rough,.12,wet*.8); n=normalize(mix(n,float3(0,1,0),wet*.9)); m.alb*=1-.35*wet;
  float lx=abs(rep(p.x+LN*.5,LN)); float ln=smoothstep(.034,.026,lx); if(abs(p.z-2.05)<.034) ln=1; float l=round(p.x/LN); if(abs(l)<=3){ float2 q=float2(p.x-l*LN,-(p.z-2.95))/.23; ln=max(ln,smoothstep(.02,-.02,dig(q,int(l+4)))); } m.alb=mix(m.alb,float3(.82)*(.75+.35*gr),ln*(.86+.14*g2)); return m; }
 if(id<2.5){ m.alb=float3(.75); m.metal=1; m.rough=.25; return m; } if(id<3.5){ float l=round(p.x/LN); float x=p.x-l*LN; m.alb=float3(.86); if(abs(x)>.40) m.alb=float3(.02); if(abs(abs(x)-.18)<.075) m.alb=float3(.95,.45,.02); m.rough=.3; return m; }
 if(id<4.5){ m.alb=float3(.02); return m; } float3 q=p-float3(0,0,-60); q.x=abs(q.x)-24; float2 f=fract(q.xy*float2(1.15,1.))-.5; m.alb=float3(.03); if(length(f)<.36) m.emit=float3(1.,.93,.82)*60; m.nee=true; return m; }
static float3 env(float3 d,constant U& u){ float y=max(d.y,0.0); float3 c=mix(float3(1.,.36,.12),float3(.42,.16,.24),smoothstep(0.,.12,y)); c=mix(c,float3(.035,.06,.17),smoothstep(.07,.42,y)); float cl=fbm(float3(d.x*3/(y+.18),4/(y+.18),1)); c=mix(c,float3(.9,.32,.18)*.8,smoothstep(.5,.75,cl)*.55*smoothstep(.02,.1,y)*smoothstep(.6,.15,y)); return c*.62; }
static Light light(int i,constant U& u){ if(i==2) return area(float3(-7,7,9),float3(0,.3,0),2.2,2.2,float3(1.,.80,.62)*34,false); float3 c=float3(i?24:-24,16,-59.5); return area(c,float3(0,0,0),2.6,1.4,float3(1.,.92,.8)*(i?330:420),false); }
static Cam camera(constant U& u){ return shot(float3(-1.9,2.35,6.6),float3(-.2,.55,0),44,6.7,.03); }
