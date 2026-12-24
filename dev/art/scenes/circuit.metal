#define NL 3
#define TMAX 60.
#define EPS .0005
static float chip(float3 p,float2 b,float h){ return box(p-float3(0,h,0),float3(b.x,h*.82,b.y),.05); }
static float legs(float3 p,float2 b,float pit,float n){ float2 q=abs(p.xz); float d=1e9; for(int k=0;k<2;k++){ float2 a=k?q.yx:q; float2 bb=k?b.yx:b; float2 sg=k?p.zx:p.xz; float z=sg.y; z=z-pit*clamp(round(z/pit),-n,n); float x=a.x-bb.x; float s=min(box(float3(x-.10,p.y-.2,z),float3(.12,.02,pit*.27),.012),min(box(float3(x-.2,p.y-.12,z),float3(.022,.1,pit*.27),.012),box(float3(x-.32,p.y-.025,z),float3(.13,.02,pit*.27),.012))); d=min(d,s); } return d; }
static float2 map(float3 p){ float2 r=float2(p.y,1); 
 { float3 q=p-float3(0,0,0); r=un(r,float2(chip(q,float2(1.65,1.65),.2),2)); if(length(q.xz)<4.) r=un(r,float2(legs(q,float2(1.65,1.65),.26,5.),3)); r=un(r,float2(box(q-float3(0,.4,0),float3(.95,.05,.95),.03),10)); }
 { float3 q=p-float3(-4.6,0,-2.4); r=un(r,float2(chip(q,float2(1.1,1.9),.17),2)); if(length(q.xz)<4.) r=un(r,float2(legs(q,float2(1.1,1.9),.3,4.),3)); }
 { float3 q=p-float3(4.2,0,-3.6); r=un(r,float2(chip(q,float2(1.5,1.),.17),2)); if(length(q.xz)<4.) r=un(r,float2(legs(q,float2(1.5,1.),.25,3.),3)); }
 // electrolytic caps
 { float3 q=p-float3(3.3,0,.3); q.x=q.x-1.25*clamp(round(q.x/1.25),0.,2.); q.z=q.z-1.35*clamp(round(q.z/1.35),-1.,0.); float d=cyl(q-float3(0,.78,0),.5,.72,.07); d=max(d,-(torus(q-float3(0,1.27,0),.5,.045))); r=un(r,float2(d,4)); r=un(r,float2(box(q-float3(0,.07,0),float3(.56,.07,.56),.03),2)); }
 // inductors
 { float3 q=p-float3(-2.9,0,1.5); q.z=q.z-1.5*clamp(round(q.z/1.5),0.,1.); r=un(r,float2(box(q-float3(0,.36,0),float3(.6,.34,.6),.12),5)); }
 // SMD resistors & ceramic caps
 { float2 g=float2(.92,.62); float2 i=round(p.xz/g); float3 q=p; q.xz-=g*i; float h=h2(i+2.3); float2 c=i*g; bool ok=h>.62&&box2(c,float2(2.45),0)>0&&box2(c-float2(-4.6,-2.4),float2(1.9,2.6),0)>0&&box2(c-float2(4.2,-3.6),float2(2.3,1.8),0)>0&&box2(c-float2(4.5,-.4),float2(2.1,1.5),0)>0&&box2(c-float2(-2.9,2.2),float2(.95,1.6),0)>0; if(ok){ r=un(r,float2(box(q-float3(0,.09,0),float3(.20,.085,.12),.02),h>.8?6:7)); float3 e=q; e.x=abs(e.x)-.21; r=un(r,float2(box(e-float3(0,.09,0),float3(.05,.095,.128),.02),3)); } else if(ok==false) r.x=min(r.x,max(r.x,.0)); r.x=min(r.x,max(.12,box2(abs(p.xz-g*i),g*.5,0)*-1.+.05+max(p.y-.2,0.0))); if(r.x==.0) r.y=1; }
 // leds
 { float3 q=p-float3(-1.8,0,3.1); q.x=q.x-.75*clamp(round(q.x/.75),0.,3.); r=un(r,float2(box(q-float3(0,.12,0),float3(.17,.12,.12),.04),9)); }
 // header pins
 { float3 q=p-float3(-6.4,0,3.); q.z=q.z-.42*clamp(round(q.z/.42),-6.,4.); q.x=q.x-.42*clamp(round(q.x/.42),0.,1.); r=un(r,float2(box(q-float3(0,.22,0),float3(.205,.2,.205),.04),2)); r=un(r,float2(box(q-float3(0,.8,0),float3(.05,.75,.05),.02),8)); }
 return r; }
static float trace2(float2 p,thread float& via){ via=0; float t=0; for(int k=0;k<2;k++){ float2 q=p*(k?1.:1.)+k*float2(13.3,7.1); q=k?q.yx:q; float lane=floor(q.y/.19); float seg=floor(q.x/3.1+h1(lane+k*70)*5); float on=step(.45,h2(float2(lane,seg)+k*9)); float bend=(abs(fract(q.x/3.1+h1(lane+k*70)*5)-.5)-.25); float yy=fract(q.y/.19)-.5; float l=smoothstep(.27,.2,abs(yy))*on; t=max(t,l*(k?.8:1.)); float2 v=float2((fract(q.x/3.1+h1(lane+k*70)*5)-.04)*3.1,yy*.19); float rr=length(v); if(on>0) { via=max(via,smoothstep(.10,.09,rr)); if(rr<.045) via=-1; } } return t; }
static Mat material(float id,float3 p,thread float3& n,constant U& u){ Mat m; if(id<1.5){ float v; float t=trace2(p.xz,v); m.alb=mix(float3(.006,.012,.035),float3(.012,.045,.13),t); m.rough=.28; if(t>.5) n=n; if(v>.5){ m.alb=float3(1.,.70,.32); m.metal=1; m.rough=.25; } if(v<0) m.alb=float3(.002); 
  float2 a=abs(p.xz); float o=abs(box2(p.xz,float2(2.25),.0)); if(o<.022&&fract((p.x+p.z)*.0+.5)<1) m.alb=float3(.75); o=abs(box2(p.xz-float2(4.5,-.4),float2(1.95,1.35),0)); if(o<.022) m.alb=float3(.75); o=abs(box2(p.xz-float2(-2.9,2.2),float2(.8,1.5),0)); if(o<.022) m.alb=float3(.75); return m; }
 if(id<2.5){ m.alb=float3(.018); m.rough=.42; float2 q=p.xz-float2(-4.6,-2.4); if(length(q-float2(-.75,1.5))<.1) m.alb=float3(.12); return m; }
 if(id<3.5){ m.alb=float3(.86,.86,.88); m.metal=1; m.rough=.22; return m; }
 if(id<4.5){ float3 q=p-float3(3.3,0,.3); q.x=q.x-1.25*clamp(round(q.x/1.25),0.,2.); q.z=q.z-1.35*clamp(round(q.z/1.35),-1.,0.); m.alb=float3(.86); m.metal=1; m.rough=.24; if(p.y>1.45&&abs(q.x)>.0&&q.x<-.17&&length(q.xz)<.46) { m.alb=float3(.02,.03,.12); m.metal=0; } if(p.y>1.45&&min(abs(q.x-.05),abs(q.z))<.012&&length(q.xz)<.3) m.alb=float3(.1); return m; }
 if(id<5.5){ m.alb=float3(.10,.10,.11); m.rough=.6; return m; } if(id<6.5){ m.alb=float3(.42,.25,.12); m.rough=.4; return m; } if(id<7.5){ m.alb=float3(.02,.02,.025); m.rough=.3; return m; } if(id<8.5){ m.alb=float3(1.,.72,.3); m.metal=1; m.rough=.18; return m; }
 if(id<9.5){ float k=round((p.x+1.8)/.75); m.alb=float3(.8); if(p.y>.1) m.emit=(k<.5||k>2.5)?float3(1.,.28,.03)*18:(k<1.5?float3(1.,.5,.08)*22:float3(.12,.3,1.)*20); m.nee=true; return m; }
 // heat spreader with etched lines
 m.alb=float3(.75,.76,.8); m.metal=1; m.rough=.22; float br=vn(float3(p.x*220,p.z*3,1)); m.rough+=.12*br; float o=abs(box2(p.xz,float2(.78),.02)); if(o<.012) m.alb*=.35; float2 q=abs(p.xz); if(max(q.x*1.,q.y)<.42&&fract(p.z*7)<.3&&q.x<.4*(1-.4*h1(floor(p.z*7)))) m.alb*=.4; return m; }
static float3 env(float3 d,constant U& u){ return mix(float3(.012,.016,.035),float3(.02,.035,.085),saturate(d.y))+float3(1.,.55,.25)*.5*smoothstep(.15,.0,abs(d.y-.35))*smoothstep(.2,.9,d.x); }
static Light light(int i,constant U& u){ if(i==0) return area(float3(-7,7,-6),float3(0),3.2,1.6,float3(.55,.72,1.)*17,true); if(i==1) return area(float3(8,4.5,2),float3(0),1.4,2.2,float3(1.,.62,.32)*22,true); return orb(float3(-.67,.55,3.25),.12,float3(1.,.42,.1)*26,false); }
static Cam camera(constant U& u){ if(u.variant>.5) return shot(float3(7.4,3.1,5.2),float3(2.3,.45,-.7),33,7.0,.16); return shot(float3(-4.4,4.3,8.3),float3(.25,.1,.05),33,length(float3(-4.4,3.8,7.4)),.17); }
