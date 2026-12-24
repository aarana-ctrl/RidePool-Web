//INCLUDE
#define NL 6
#define TMAX 80.
#define STEPK .8
#define FOG .0035
constant float SPZ=3.05;
static float3 cell(float3 p,thread float& k){ k=clamp(round(p.z/SPZ),-3.,0.); p.z-=k*SPZ; p.x+=(k==0?0.:.12*k*k-.1)+(k!=0?.35:0.); return p; }
static float2 map(float3 p){ float2 r=float2(p.y,60000); if(p.x>-3.6&&p.x<3.6&&p.y<2.6){ float k; float3 q=cell(p,k); float2 c=float2(1e9,0); if(k==-2.) c=float2(1e9,0); else c=carmap(q,k==0?15:0); if(!(k==0.&&q.z>0.)&&!(k==-3.&&q.z<0.)) c.x=min(c.x,max(SPZ*.5-abs(q.z)+.42,.02)); if(k!=0) c.y+=1000*(k+5); r=un(r,c); } else { float3 q=abs(p-float3(0,1.,-3.))-float3(3.2,1.6,8.); r=un(r,float2(length(max(q,0.0))+.35,1)); }
 // wheel stops
 { float3 q=p; float k=clamp(round(p.z/SPZ),-6.,3.); q.z-=k*SPZ; q-=float3(-3.0,.08,0); r=un(r,float2(box(q,float3(.10,.08,.9),.04),60001)); }
 // school
 { float3 q=p-float3(-24,0,-6); float b=box(q-float3(0,3.2,0),float3(4,3.2,22),.05); float win=box(float3(q.x-4.05,rep(q.y-1.7,3.),rep(q.z,2.6)),float3(.18,.85,.95),.02); b=max(b,-win); r=un(r,float2(b,60002)); r=un(r,float2(box(q-float3(0,6.5,0),float3(4.2,.12,22.2),.03),60003)); }
 // lamp posts
 { float3 q=p-float3(-9.5,0,0); float k=clamp(round((q.z+3.)/11.),-1.,1.); q.z=q.z+3.-11.*k; r=un(r,float2(cap(q,float3(0),float3(0,5.6,0),.07),60004)); r=un(r,float2(cap(q,float3(0,5.6,0),float3(1.2,5.85,0),.05),60004)); r=un(r,float2(box(q-float3(1.5,5.85,0),float3(.42,.05,.16),.03),60005)); }
 // kerb and hedge
 r=un(r,float2(box(p-float3(-7.,.08,-4),float3(2.6,.10,26),.04),60006)); return r; }
static Mat material(float id,float3 p,thread float3& n,constant U& u){ Mat m; if(id<50000){ int k=0; if(id>1000){ k=int(id/1000.)-5; id-=1000*(k+5); } float kk; float3 q=cell(p,kk); float3 pc=k==0?float3(.42,.016,.012):k==-1?float3(.022,.060,.20):k==1?float3(.55,.56,.58):float3(.05,.052,.06); m=carmat(id,q,n,pc,float3(.055,.055,.062),k==0?1:-1); if(k!=0&&(id>4.5&&id<6.5)) m.emit=0; return m; }
 if(id<60000.5){ float g=vn(float3(p.xz*42,1)); m.alb=float3(.050,.051,.056)*(.65+.7*g); float w=fbm(float3(p.xz*.42,4)); float wet=smoothstep(.44,.60,w); m.rough=mix(.55,.05,wet); n=normalize(n+float3(g-.5,0,vn(float3(p.xz*42,7))-.5)*.4*(1-wet)); m.alb*=1-.45*wet; float lz=abs(rep(p.z-SPZ*.5,SPZ)); float l=0; if(lz<.055&&p.x>-3.2&&p.x<2.9) l=1; if(abs(p.x+3.2)<.055&&p.z<6.) l=1; m.alb=mix(m.alb,float3(.75)*(.6+.5*g),l*(.75+.25*step(.25,vn(float3(p.xz*9,3))))); return m; }
 if(id<60001.5){ m.alb=float3(.75,.45,.05)*(.7+.4*vn(p*20)); m.rough=.7; return m; } if(id<60002.5){ float3 q=p-float3(-24,0,-6); m.alb=float3(.16,.085,.065)*(.8+.4*vn(q*float3(1,14,3))); m.rough=.9; if(q.x>3.7&&q.x<3.95&&n.x>.8){ float2 i=float2(round((q.y-1.7)/3.),round(q.z/2.6)); float on=step(.40,h2(i+3.3)); float2 f=float2(rep(q.y-1.7,3.),rep(q.z,2.6)); float mu=step(.03,abs(f.x))*step(.03,abs(f.y)); m.alb=float3(.02); m.rough=.1; m.emit=on*mu*float3(1.,.62,.28)*(1.3+1.6*h2(i))*(.7+.5*vn(float3(f*3,i.y))); } return m; }
 if(id<60003.5){ m.alb=float3(.1); return m; } if(id<60004.5){ m.alb=float3(.05); m.rough=.4; return m; } if(id<60005.5){ m.alb=float3(.1); if(n.y<-.5) m.emit=float3(1.,.70,.40)*40; m.nee=true; return m; } m.alb=float3(.11,.105,.10)*(.7+.5*vn(p*12)); m.rough=.9; return m; }
static float3 env(float3 d,constant U& u){ float y=max(d.y,0.0); float3 c=mix(float3(1.,.42,.17),float3(.62,.20,.26),smoothstep(0.,.13,y)); c=mix(c,float3(.085,.085,.24),smoothstep(.09,.40,y)); c=mix(c,float3(.014,.022,.08),smoothstep(.34,.85,y)); float cl=fbm(float3(d.z*3./(y+.16),3.4/(y+.16),8)); c=mix(c,float3(1.,.40,.25)*.8,.65*smoothstep(.48,.72,cl)*smoothstep(.02,.1,y)*smoothstep(.55,.18,y)); return c*.55; }
static Light light(int i,constant U& u){ if(i<2) return spot(float3(2.36,.67,i?.60:-.60),float3(7.5,-.25,(i?1.:-1.)*1.0),.07,.86,float3(1.,.90,.72)*900); if(i<4){ return area(float3(-8.,5.78,-3+(i==2?0:11)),float3(-7.6,0,-3+(i==2?0:11)),.40,.15,float3(1.,.70,.40)*260,false); } if(i==4) return area(float3(5.5,6.5,6.5),float3(0,.6,0),1.8,1.8,float3(1.,.80,.62)*13,false); return area(float3(-1.,5.,-9.),float3(0,.6,0),2.,1.,float3(.5,.6,1.)*7,false); }
static Cam camera(constant U& u){ Cam c=shot(float3(6.6,2.55,5.9),float3(.15,.95,-.15),u.p0>0?u.p0:33,8.9,.03); return c; }
