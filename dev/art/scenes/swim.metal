#define NL 1
#define TMAX 70.
#define STEPK .85
static float wav(float2 p){ float h=0,a=.05; float2 q=p*1.1; for(int i=0;i<5;i++){ float an=i*1.9+.5; float2 d=float2(cos(an),sin(an)); h+=a*sin(dot(q,d)*(1.+i*.55)+i*2.3+1.8*sin(dot(q.yx,d)*.6+i)); a*=.72; q*=1.27; } return h; }
constant float LW=3.2;
static float2 map(float3 p){ float2 r=float2(1e9,0); float w=wav(p.xz); float s=(p.y-w)*.8; r=un(r,float2(s,1)); // water
 float3 q=p; q.x=rep(p.x-LW*.5,LW); float lane=round((p.x-LW*.5)/LW); q.y-=w*.55+.03; q.z+=lane*.13; float k=floor(q.z/.34); q.z=(fract(q.z/.34)-.5)*.34; float3 c=q.xzy; float rad=length(q.xy); float fin=.012*cos(atan2(q.y,q.x)*12); float d=box2(float2(rad-fin,q.z),float2(.21,.135),.035); r=un(r,float2(d*.8,2)); r=un(r,float2(rad-.02,3)); return r; }
static float caust(float2 p){ float v=0; for(int k=0;k<2;k++){ float2 q=p*(1.+k*.6)+k*4.1; q+=.35*float2(sin(q.y*1.7+k),cos(q.x*1.5)); float m=9; float2 i=floor(q),f=fract(q); for(int x=-1;x<2;x++)for(int y=-1;y<2;y++){ float2 o=float2(x,y); float2 c=o+.5+.42*sin(6.28*float2(h2(i+o),h2(i+o+9.1)))-f; m=min(m,length(c)); } v+=pow(saturate(m*1.05),5.)*1.5; } return v; }
static Cam camera(constant U& u);
static Mat material(float id,float3 p,thread float3& n,constant U& u){ Mat m; if(id<1.5){ // shade pool floor through refraction analytically
  m.spec=.02; m.rough=.03; float3 v=normalize(p-camera(u).ro); float3 t=refract(v,n,1/1.33); float dep=2.6; float2 f=p.xz+t.xz/max(-t.y,.25)*dep; float2 g=abs(fract(f/.42)-.5)*.42; float gr=smoothstep(.012,.03,.21-max(g.x,g.y)); float3 tile=mix(float3(.17,.48,.62),float3(.25,.62,.76)*(.88+.2*h2(floor(f/.42))),gr); float lx=abs(rep(f.x,LW)); if(lx<.21) tile=float3(.012,.03,.09); float ca=caust(f*.75); tile*=.42+1.5*ca; float path=dep/max(-t.y,.25); tile*=exp(-path*float3(.30,.075,.035)); m.alb=float3(0.); m.emit=tile*.62; m.nee=false; return m; }
 if(id<2.5){ float k=floor((p.z+round((p.x-LW*.5)/LW)*.13)/.34); float lane=round((p.x-LW*.5)/LW); float c=fmod(abs(k),6.); m.alb=c<3?float3(.72,.035,.03):float3(.84,.84,.82); if(abs(lane)>=1&&fmod(abs(lane),2.)>.5) m.alb=c<3?float3(.02,.09,.42):float3(.85); m.rough=.22; m.spec=.05; return m; }
 m.alb=float3(.3); return m; }
static float3 env(float3 d,constant U& u){ float3 c=mix(float3(.05,.10,.17),float3(.02,.04,.08),saturate(d.y*1.4)); float2 q=d.xz/max(d.y,.03); float w=smoothstep(.12,.10,abs(rep(q.x+.4,1.6))-.35)*smoothstep(-6.5,-6.,q.y)*step(q.y,-1.1); c+=w*float3(1.,.93,.82)*3.2*step(.04,d.y); return c; }
static Light light(int i,constant U& u){ return area(float3(7,8,-9),float3(0,0,-2),2.5,2.5,float3(1.,.88,.7)*24,false); }
static Cam camera(constant U& u){ return shot(float3(-.55,2.5,6.),float3(.55,-.2,-1.8),40,7.2,.05); }
