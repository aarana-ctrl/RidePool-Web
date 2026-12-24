#define NL 4
#define FOG .011
#define TMAX 40.
#define STEPK .7
static float curt(float2 xy,float ph,float amp){ float x=xy.x; float w=x*2.5+ph+.35*sin(x*.9+ph)+.10*sin(xy.y*.7+x); return amp*(sin(w)+.32*sin(w*2.3+1.3+.2*xy.y)+.1*sin(w*5.1)); }
static float2 map(float3 p){ float2 r=float2(p.y,1); // back curtain
 float d=p.z+4.5-curt(p.xy,0.,.30); r=un(r,float2(d*.55,2));
 // side curtains, tied back
 float ax=abs(p.x-.0); float tie=1.25*exp(-pow((p.y-2.6)*.62,2.)); float edge=5.2+tie+.12*sin(p.y*1.1); float sd=p.z+1.9-curt(float2(ax*(1.+.25*tie),p.y),2.,.24); float2 q=float2(edge-ax,abs(sd)-.05); float s=length(max(q,0.0))+min(max(q.x,q.y),0.0); r=un(r,float2(s*.5,2)); 
 // valance
 float vy=7.2+.55*cos(p.x*1.05); float vz=p.z+1.3-curt(p.xy*float2(1.3,.3),4.,.16); q=float2(vy-p.y,abs(vz)-.05); r=un(r,float2((length(max(q,0.0))+min(max(q.x,q.y),0.0))*.5,2)); r=un(r,float2((length(max(float2(abs(p.y-vy)-.09,abs(vz)-.09),0.0))-.02)*.5,3));
 // mic stand
 float3 m=p-float3(0,0,-.4); r=un(r,float2(cyl(m-float3(0,.05,0),.55,.05,.03),4)); r=un(r,float2(cap(m,float3(0,.1,0),float3(0,3.15,0),.032),5)); r=un(r,float2(cap(m,float3(0,1.7,0),float3(0,2.0,0),.05),4)); r=un(r,float2(cap(m,float3(0,3.15,0),float3(.10,3.42,.10),.036),4));
 float3 hd=float3(.17,3.6,.16); float3 ax2=normalize(float3(.35,.85,.3)); r=un(r,float2(cap(m,hd-ax2*.42,hd-ax2*.12,.075),4)); float hs=length(m-hd-ax2*.03)-.165; hs=smin(hs,cap(m,hd-ax2*.1,hd,.13),.05); r=un(r,float2(hs,6)); 
 // stool
 float3 t=p-float3(1.75,0,-1.0); r=un(r,float2(cyl(t-float3(0,1.72,0),.52,.075,.05),7)); float3 a=t; a.xz=R(.5)*a.xz; a.xz=abs(a.xz); r=un(r,float2(cap(a,float3(.28,1.68,.28),float3(.46,0,.46),.05),7)); r=un(r,float2(max(abs(length(t.xz)-.53)-.02,abs(t.y-.62)-.03),4)); return r; }
static Mat material(float id,float3 p,thread float3& n,constant U& u){ Mat m; if(id<1.5){ float g; m.alb=wood(p.zx,.36,6.,float3(.30,.135,.055),float3(.13,.05,.02),g); if(g<.007) m.alb*=.25; m.rough=.24+.18*vn(p*4); return m; }
 if(id<2.5){ m.alb=float3(.50,.012,.022)*(.8+.4*vn(p*float3(30,3,30))); m.rough=.75; m.spec=.03; m.sss=.12; return m; } if(id<3.5){ m.alb=float3(.95,.6,.2)*(.6+.4*abs(sin(p.x*40))); m.metal=1; m.rough=.35; return m; }
 if(id<4.5){ m.alb=float3(.03); m.rough=.35; return m; } if(id<5.5){ m.alb=float3(.85); m.metal=1; m.rough=.16; return m; } if(id<6.5){ float3 q=fract(p*34)-.5; float g=min(min(length(q.xy),length(q.yz)),length(q.zx)); m.alb=mix(float3(.03),float3(.8),smoothstep(.12,.3,g)); m.metal=.9; m.rough=.3; return m; } m.alb=float3(.36,.17,.06)*(.7+.5*vn(p*float3(4,40,4))); m.rough=.35; return m; }
static float3 env(float3 d,constant U& u){ return float3(.004,.004,.008); }
static Light light(int i,constant U& u){ if(i==0) return spot(float3(-5.,11.5,3.),float3(.2,1.,-.6),.35,.965,float3(1.,.86,.66)*2600); if(i==1) return spot(float3(6.,11.5,2.),float3(.3,.8,-.8),.35,.965,float3(1.,.72,.45)*1500); if(i==2) return area(float3(0,.4,2.5),float3(0,4,-4.5),4.5,.15,float3(1.,.35,.16)*9,false); return area(float3(-8,7,7),float3(0,2,-2),2,2,float3(.35,.5,1.)*2.6,false); }
static Cam camera(constant U& u){ if(u.variant>.5) return shot(float3(3.0,1.0,5.6),float3(-.15,2.75,-1.2),44,6.4,.05); return shot(float3(-1.1,1.55,8.6),float3(.55,2.75,-1.),42,9.,.05); }
