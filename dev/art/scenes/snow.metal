#define NL 1
#define TMAX 140.
#define STEPK .55
#define EPS .001
#define MAXB 4
static float th(float2 p){ float h=0; h+=3.*(vn(float3(p*.09,1))-.5); h+=1.1*(vn(float3(p*.23,3))-.5); h+=.35*(vn(float3(p*.7,5))-.5); h-=p.y*-.10; 
 float ridge=0; float d=-p.y-34; if(d>0){ float r=0,a=1; float2 q=p*.05+3.7; for(int i=0;i<6;i++){ r+=a*(1-abs(2*vn(float3(q,i*3.))-1)); q=R(.6)*q*2.05; a*=.48; } ridge=smoothstep(0.,34.,d)*(r*13.-7.); } return h*(1-.5*smoothstep(20.,40.,-p.y))+ridge; }
static float trk(float2 p){ float x=p.x-1.6*sin(p.y*.36+.8)-.9; return min(abs(x-.11),abs(x+.11)); }
static float2 map(float3 p){ float h=th(p.xz); float s=trk(p.xz); float near=step(-24.,p.z); h-=near*.075*smoothstep(.10,.03,s); h+=near*.05*smoothstep(.09,.0,abs(s-.13)); float2 r=float2(p.y-h,1); 
 if(p.y<h+7.&&p.z>-46.&&p.z<-1.){ float2 g=float2(3.3,3.5); float2 i0=floor(p.xz/g); for(int x=0;x<2;x++)for(int y=0;y<2;y++){ float2 i=i0+float2(x,y)-step(fract(p.xz/g),.5)*float2(1,1)*1.; i=round(p.xz/g-.5*float2(x,y)*1.)+float2(x,y)*sign(p.xz/g-round(p.xz/g)); float e=h2(i+4.4); float2 c=(i+.6*(float2(h2(i),h2(i+8))-.5))*g; float dx=abs(c.x-1.6*sin(c.y*.36+.8)-.9); float dens=.42+.35*smoothstep(3.,12.,dx); if(e>dens||dx<2.4||c.y>-5.) continue; float H=2.3+2.*h2(i+2); float3 q=p-float3(c.x,th(c)-.1,c.y); float R0=length(q.xz); if(R0>1.6) { r=un(r,float2(max(R0-1.25,.05),3)); continue; } float v=clamp(q.y/H,0.,1.); float a=atan2(q.z,q.x); float tier=fract(v*7.); float rad=.86*H*.30*(1-v)*(1.08-.42*tier)+.02; rad*=1+.13*sin(a*9+floor(v*7)*2.)+.07*sin(a*23); float d=max(R0-rad,max(-q.y+.3,q.y-H))*.5; r=un(r,float2(d,2)); r=un(r,float2(max(R0-.09,q.y-.6),4)); } }
 return r; }
static Mat material(float id,float3 p,thread float3& n,constant U& u){ Mat m; if(id<1.5){ float steep=smoothstep(.72,.55,n.y+.12*(fbm(p*.5)-.5))*step(p.z,-36.); m.alb=mix(float3(.90,.92,.96),float3(.10,.10,.13)*(.6+.8*fbm(p*1.3)),steep); m.rough=.55; m.sss=.25*(1-steep); if(p.z>-20){ float s=vn(p*38); n=normalize(n+.10*(float3(s,.5,vn(p*38+9))-.5)); if(h3(floor(p*70))>.988) { m.rough=.08; m.spec=.6; n=normalize(n+.8*(float3(h3(floor(p*70)+3),.5,h3(floor(p*70)+7))-.5)); } } return m; }
 if(id<2.5){ float s=smoothstep(.12,.5,n.y+.55*(vn(p*7)-.5)); m.alb=mix(float3(.012,.026,.032),float3(.88,.90,.95),s); m.rough=.8; return m; } m.alb=float3(.06,.035,.02); return m; }
constant float3 SD=float3(.62,.24,-.70);
static float3 env(float3 d,constant U& u){ float y=max(d.y,0.0); float s=saturate(dot(d,normalize(SD))); float3 c=mix(float3(1.,.55,.36),float3(.20,.30,.58),smoothstep(0.,.34,y)); c=mix(c,float3(.07,.13,.36),smoothstep(.25,.8,y)); c+=float3(1.,.45,.16)*(pow(s,8.)*.8+pow(s,90.)*2.); float cl=fbm(float3(d.x*2.4/(y+.2),3./(y+.2),7)); c=mix(c,float3(1.,.62,.48),.5*smoothstep(.48,.72,cl)*smoothstep(.02,.12,y)); return c*.62; }
static Light light(int i,constant U& u){ return area(normalize(SD)*120,float3(0),5,5,float3(1.,.62,.36)*560,false); }
static Cam camera(constant U& u){ float3 o=float3(-1.2,0,7.5); o.y=th(o.xz)+1.75; return shot(o,float3(1.6,o.y+.75,-10),50,12,.0); }
#define HASVOL
static float3 vol(float3 ro,float3 rd,float t,float j,thread float& tr){ tr=exp(-max(t-14,0.0)*.0065); float s=saturate(dot(rd,normalize(SD))); return (1-tr)*(float3(.42,.33,.40)+float3(.75,.32,.12)*pow(s,5.)); }
