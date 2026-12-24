#ifndef STEPK
#define STEPK .9
#endif
#ifndef TMAX
#define TMAX 60.
#endif
#ifndef EPS
#define EPS .0006
#endif
#ifndef MAXB
#define MAXB 6
#endif
static float march(float3 ro,float3 rd,float tmax,thread float& id,float sgn){ float t=EPS*4; for(int i=0;i<220;i++){ float2 h=map(ro+rd*t); float d=h.x*sgn; if(d<EPS*(1+t*.12)){ id=h.y; return t; } t+=d*STEPK; if(t>tmax) break; } return -1; }
static float3 nrm(float3 p,float e){ float2 k=float2(1,-1); return normalize(k.xyy*map(p+k.xyy*e).x+k.yyx*map(p+k.yyx*e).x+k.yxy*map(p+k.yxy*e).x+k.xxx*map(p+k.xxx*e).x); }
static void basis(float3 n,thread float3& a,thread float3& b){ a=normalize(abs(n.y)<.9?cross(n,float3(0,1,0)):cross(n,float3(1,0,0))); b=cross(n,a); }
static float ggxD(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1)+1; return a2/(PI*d*d); }
static float smithV(float nl,float nv,float a){ float k=a*.5; return .25/((nl*(1-k)+k)*(nv*(1-k)+k)); }
static float3 brdf(Mat m,float3 n,float3 v,float3 l){ float3 h=normalize(v+l); float nl=max(dot(n,l),0.0),nv=max(dot(n,v),1e-3),nh=max(dot(n,h),0.0),vh=max(dot(v,h),0.0); float a=max(m.rough*m.rough,.002);
 float3 f0=mix(float3(m.spec),m.alb,m.metal); float3 F=f0+(1-f0)*pow(1-vh,5); return (1-F)*(1-m.metal)*m.alb/PI+F*ggxD(nh,a)*smithV(nl,nv,a); }
static float hitLight(Light L,float3 ro,float3 rd){ if(L.type==0){ float3 o=ro-L.c; float b=dot(o,rd),c=dot(o,o)-L.u.x*L.u.x,d=b*b-c; if(d<0) return -1; return -b-sqrt(d); }
 float3 n=normalize(cross(L.u,L.v)); float dn=dot(rd,n); if(dn>-1e-4) return -1; float t=dot(L.c-ro,n)/dn; if(t<0) return -1; float3 q=ro+rd*t-L.c; if(abs(dot(q,L.u))>dot(L.u,L.u)||abs(dot(q,L.v))>dot(L.v,L.v)) return -1; return t; }
static float3 sampleLight(Light L,float3 p,thread Rng& r,thread float3& l,thread float& dist){ float3 q,ln; float area; 
 if(L.type==0){ float3 w=normalize(p-L.c),a,b; basis(w,a,b); float z=r.next(),ph=2*PI*r.next(),s=sqrt(1-z*z); ln=w*z+(a*cos(ph)+b*sin(ph))*s; q=L.c+ln*L.u.x; area=2*PI*L.u.x*L.u.x; }
 else { q=L.c+L.u*(2*r.next()-1)+L.v*(2*r.next()-1); ln=normalize(cross(L.u,L.v)); area=4*length(L.u)*length(L.v); }
 float3 d=q-p; dist=length(d); l=d/dist; float c=max(dot(ln,-l),0.0); float sp=1; if(L.cone>0){ sp=smoothstep(L.cone,mix(L.cone,1.0,.35),dot(-l,normalize(L.sd))); } return L.e*c*area*sp/(dist*dist); }
#ifndef HIDEP
#define HIDEP false
#endif
#ifndef FOG
#define FOG 0.
#endif
#ifndef HASVOL
static float3 vol(float3 ro,float3 rd,float t,float j,thread float& tr){ tr=1; return 0; }
#endif
static float3 radiance(float3 ro,float3 rd,thread Rng& r,constant U& u){
 float3 L=0,T=1; bool spec=true; bool inside=false; float3 absb=0; 
 for(int b=0;b<MAXB;b++){
  float id=0; float t=march(ro,rd,TMAX,id,inside?-1.:1.);
  float tl=1e9; int li=-1; for(int i=0;i<NL;i++){ Light K=light(i,u); if((!K.vis||HIDEP)&&b==0) continue; float q=hitLight(K,ro,rd); if(q>0&&q<tl){ tl=q; li=i; } }
  float tend=t>0?t:TMAX;
  if(!inside){ float tr; float3 ve=vol(ro,rd,min(tend,tl),r.next(),tr); L+=T*ve; T*=tr;
   if(FOG>0&&b==0){ float tm=min(tend,30.0); float tf=r.next()*tm; float3 q=ro+rd*tf; int i=min(int(r.next()*NL),NL-1); Light K=light(i,u); if(K.cone>0){ float3 l; float ds; float3 e=sampleLight(K,q,r,l,ds); if(max3(e.x,e.y,e.z)>1e-5){ float d2; float s=march(q,l,ds-.01,d2,1); if(s<0){ float haze=.5+fbm(q*.7+3)*1.0; L+=T*e*FOG*haze*tm*NL/(4*PI); } } } T*=1; } }
  if(li>=0&&tl<tend){ if(spec){ Light K=light(li,u); L+=T*min(K.e,float3(b==0?1e4:30.)); } break; }
  if(t<0){ float3 e=env(rd,u); if(b>0) e=min(e,float3(12)); L+=T*e; break; }
  if(inside) T*=exp(-absb*t);
  float3 p=ro+rd*t; float3 n=nrm(p,max(EPS,.0004*t)); if(inside) n=-n;
  Mat m=material(id,p,n,u); if(dot(n,rd)>0) n=normalize(n-rd*dot(n,rd)*1.02);
  if(any(m.emit>0)&&(spec||!m.nee)) L+=T*(b==0?m.emit:min(m.emit,float3(10)));
  float3 v=-rd;
  if(m.glass){ float eta=inside?m.ior:1/m.ior; float c=saturate(dot(n,v)); float f0=pow((1-m.ior)/(1+m.ior),2); float k=1-eta*eta*(1-c*c); float ct=inside?sqrt(max(k,0.0)):c; float F=k<0?1:f0+(1-f0)*pow(1-ct,5);
   float3 a_,b_; basis(n,a_,b_); if(m.rough>.01){ float e1=r.next(),ph=2*PI*r.next(),a=m.rough*m.rough; float ct2=sqrt((1-e1)/(1+(a*a-1)*e1)),st=sqrt(1-ct2*ct2); n=normalize(n*ct2+(a_*cos(ph)+b_*sin(ph))*st); }
   if(r.next()<F){ rd=reflect(rd,n); ro=p+n*EPS*8; } else { float3 q=refract(rd,n,eta); if(dot(q,q)<.1) q=reflect(rd,n); rd=normalize(q); ro=p-n*EPS*8; inside=!inside; absb=m.absorb; T*=m.alb; } spec=true; continue; }
  // direct light
  float3 ps=p+n*EPS*6;
  for(int i=0;i<NL;i++){ Light K=light(i,u); float3 l; float ds; float3 e=sampleLight(K,ps,r,l,ds); float nl=dot(n,l); float wrap=m.sss>0?saturate((nl+m.sss)/(1+m.sss)):max(nl,0.0); if(wrap<=0||max3(e.x,e.y,e.z)<1e-6) continue; float d2; if(march(ps+(nl<0?l*.05:0),l,ds-.01,d2,1)<0) { float3 c=T*brdf(m,n,v,l)*e*wrap; if(m.sss>0) c=T*(m.alb/PI)*e*wrap+T*brdf(m,n,v,l)*e*max(nl,0.0)*.3; L+=(b==0)?min(c,float3(60)):min(c,float3(5)); } }
  // bounce
  float3 f0=mix(float3(m.spec),m.alb,m.metal); float nv=max(dot(n,v),1e-3); float3 F=f0+(max(float3(1-m.rough),f0)-f0)*pow(1-nv,5); float ps_=clamp(max3(F.x,F.y,F.z)/(max3(F.x,F.y,F.z)+(1-m.metal)*max3(m.alb.x,m.alb.y,m.alb.z)+1e-4),.05,1.0); if(m.metal>.99) ps_=1;
  float3 a_,b_; basis(n,a_,b_); float e1=r.next(),e2=r.next();
  if(r.next()<ps_){ float a=max(m.rough*m.rough,.002); float ct=sqrt((1-e1)/(1+(a*a-1)*e1)),st=sqrt(max(0.0,1-ct*ct)),ph=2*PI*e2; float3 h=normalize(n*ct+(a_*cos(ph)+b_*sin(ph))*st); float3 l=reflect(rd,h); if(dot(l,n)<=0) break; float vh=max(dot(v,h),0.0); float3 Fh=f0+(1-f0)*pow(1-vh,5); float nl=dot(n,l),nh=max(dot(n,h),1e-3); T*=Fh*smithV(nl,nv,a)*4*nl*vh/nh/ps_; rd=l; spec=m.rough<.25; }
  else { float ph=2*PI*e2,s=sqrt(e1); float3 l=normalize(a_*cos(ph)*s+b_*sin(ph)*s+n*sqrt(1-e1)); T*=m.alb*(1-m.metal)*(1-F)/(1-ps_); rd=l; spec=false; }
  ro=ps; float q=max3(T.x,T.y,T.z); if(b>2){ if(r.next()>q) break; T/=max(q,.05); } }
 return any(isnan(L))||any(isinf(L))?float3(0):L; }
kernel void trace(device float4* acc [[buffer(0)]],constant U& u [[buffer(1)]],uint2 g [[thread_position_in_grid]],uint2 off [[threadgroup_position_in_grid]]){
 uint2 q=g+uint2(0,u.seed); if(q.x>=u.w||q.y>=u.h) return; Rng r; r.s=q.x*1973u+q.y*9277u+u.frame*26699u+1u; r.next(); r.s^=u.frame*0x9E3779B9u; r.next();
 Cam c=camera(u); float3 f=normalize(c.ta-c.ro),s=normalize(cross(f,c.up)),up=cross(s,f); float2 px=(float2(q+uint2(u.ox,u.oy))+float2(r.next(),r.next())-.5*float2(u.fw,u.fh))/float(u.fh); px.y=-px.y; px*=2;
 float3 ro,rd; if(c.ortho){ ro=c.ro+(s*px.x+up*px.y)*c.osize; rd=f; } else { float k=tan(c.fov*PI/360); rd=normalize(f+(s*px.x+up*px.y)*k); ro=c.ro; if(c.lens>0){ float3 fp=ro+rd*c.focus/dot(rd,f); float a=2*PI*r.next(),d=sqrt(r.next())*c.lens; ro+=(s*cos(a)+up*sin(a))*d; rd=normalize(fp-ro); } }
 float3 L=radiance(ro,rd,r,u); 
#ifdef ALPHA
 float id; float al=march(ro,rd,TMAX,id,1)>0?1:0; 
#ifdef AID
 al=al>0?id:0;
#endif
#else
 float al=1;
#endif
 acc[q.y*u.w+q.x]+=float4(L,al); }
