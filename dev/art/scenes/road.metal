#define NL 1
#define TMAX 120.
#define STEPK .75
#define MAXB 5
static float cx(float z){ float s=-z; return 5.2*sin(s*.045)-1.6*sin(s*.10+.6)+.0; }
static float2 map(float3 p){ float x=p.x-cx(p.z); float2 r=float2(p.y,1); float bank=max(abs(x)-4.6,0.0); float hh=.35*bank*smoothstep(0.,14.,bank)+1.6*(fbm(float3(p.xz*.16,3))-.35)*smoothstep(0.,6.,bank); r.x=(p.y-hh)*.75; if(bank>0) r.y=2; 
 // trails: ribbons of light
 for(int i=0;i<8;i++){ bool red=i<4; float lx=(red?1.75:-1.75)+((i%2)?.62:-.62)+(i%4>1?.24:-.18); float ly=.52+.16*(i%4>1?1:0)+.05*sin(p.z*.13+i*2.); lx+=.16*sin(p.z*.07+i*1.7)+(i%4>1?.3*sin(p.z*.04+1.):0); float d=length(float2(x-lx,p.y-ly))-.028; r=un(r,float2(d*.8,red?10+i%4:20+i%4)); }
 // guard rail & posts
 { float3 q=float3(abs(x)-4.25,p.y,p.z); r=un(r,float2(box2(float2(q.x+.03*cos(p.y*28),q.y-.62),float2(.035,.16),.02)*.8,3)); q.z=rep(p.z,3.); r=un(r,float2(box(q-float3(.09,.35,0),float3(.05,.36,.07),.01),3)); r=un(r,float2(box(q-float3(-.06,.62,0),float3(.012,.05,.06),.005),4)); }
 // street lamps
 { float3 q=p; float k=round(p.z/19.); q.z=p.z-19*k; float X=p.x-cx(19*k); q.x=X-4.9; r=un(r,float2(cap(q,float3(0),float3(0,6.4,0),.075),5)); r=un(r,float2(cap(q,float3(0,6.4,0),float3(-1.7,6.85,0),.055),5)); r=un(r,float2(box(q-float3(-1.95,6.86,0),float3(.38,.055,.15),.04),6)); }
 return r; }
static Mat material(float id,float3 p,thread float3& n,constant U& u){ Mat m; float x=p.x-cx(p.z); if(id<1.5){ float g=vn(float3(p.xz*45,1)); m.alb=float3(.045,.046,.052)*(.7+.6*g); float wet=smoothstep(.40,.60,fbm(float3(p.xz*.5,2))); m.rough=mix(.45,.09,wet); n=normalize(n+float3(g-.5,0,vn(float3(p.xz*45,8))-.5)*.35*(1-wet)); float l=0; if(abs(abs(x)-.13)<.055) l=1; float3 c=float3(.95,.58,.05); if(abs(abs(x)-3.75)<.07) { l=1; c=float3(.8); } m.alb=mix(m.alb,c*(.6+.4*g),l); return m; }
 if(id<2.5){ m.alb=mix(float3(.035,.028,.026),float3(.012,.013,.02),vn(p*3.)); m.rough=.95; return m; } if(id<3.5){ m.alb=float3(.6); m.metal=1; m.rough=.35; return m; } if(id<4.5){ m.alb=float3(.9,.5,.1); m.emit=float3(1.,.45,.08)*1.2; return m; } if(id<5.5){ m.alb=float3(.1); m.rough=.4; return m; } if(id<6.5){ m.alb=float3(.1); if(n.y<-.5) m.emit=float3(1.,.62,.28)*42; return m; }
 float f=.55+.45*vn(float3(p.z*.5,id,1)); if(id<15) m.emit=float3(1.,.045,.018)*13*f; else m.emit=float3(1.,.80,.52)*12*f; m.alb=0; return m; }
static float3 env(float3 d,constant U& u){ float y=max(d.y,0.0); float3 c=mix(float3(1.,.40,.16),float3(.55,.17,.24),smoothstep(0.,.10,y)); c=mix(c,float3(.05,.065,.20),smoothstep(.07,.36,y)); c=mix(c,float3(.012,.02,.07),smoothstep(.3,.8,y)); float cl=fbm(float3(d.x*3.2/(y+.15),3.5/(y+.15),5)); c=mix(c,float3(1.,.34,.22)*.6,.6*smoothstep(.48,.72,cl)*smoothstep(.02,.08,y)*smoothstep(.45,.15,y)); // hills
 float a=atan2(d.x,-d.z); float h=.035+.05*fbm(float3(a*4,1,1))+.02*fbm(float3(a*18,2,1)); if(d.y<h) c=float3(.030,.020,.045); if(d.y<h*.8){ float2 g=float2(a*110,d.y*160); float2 i=floor(g); c+=step(.955,h2(i))*smoothstep(.35,.1,length(fract(g)-.5))*float3(1.,.6,.25)*1.4; } return c*.5; }
static Light light(int i,constant U& u){ return area(float3(cx(0.)+2.95,6.7,0),float3(cx(0.)+2.2,0,0),.38,.2,float3(1.,.66,.34)*150,false); }
static Cam camera(constant U& u){ return shot(float3(cx(9.)-1.6,3.7,10.5),float3(cx(-14.)-.9,1.35,-14),44,20,.0); }
