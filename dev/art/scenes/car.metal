//INCLUDE
#define NL 3
#define TMAX 30.
#define STEPK .8
#ifndef YOU
#define YOU -1
#endif
#ifndef SEATC
#define SEATC float3(.055,.055,.062)
#endif
#ifndef PAINT
#define PAINT float3(.42,.016,.012)
#endif
#ifndef MASK
#define MASK -1
#endif
#define ALPHA
static float2 map(float3 p){ return carmap(p); }
static Mat material(float id,float3 p,thread float3& n,constant U& u){ Mat m=carmat(id,p,n,PAINT,SEATC,YOU); 
#if MASK>=0
 m.alb=0; m.metal=0; m.spec=0; bool on=(int(id+.5)==30+MASK)||(id>=50+10*MASK&&id<60+10*MASK); m.emit=on?float3(1.):float3(0.); m.nee=false;
#endif
 return m; }
static float3 env(float3 d,constant U& u){ 
#if MASK>=0
 return 0;
#endif
 float3 c=mix(float3(.05,.052,.06),float3(.30,.33,.40),smoothstep(-.2,.9,d.y)); c+=float3(1.,.97,.92)*1.5*smoothstep(.16,.10,abs(d.z+.35))*smoothstep(.3,.6,d.y); return c; }
static Light light(int i,constant U& u){ 
#if MASK>=0
 return area(float3(0,-90,0),float3(0,-99,0),.1,.1,float3(0),false);
#endif
 if(i==0) return area(float3(3.5,7,3.2),float3(0,.5,0),1.7,1.7,float3(1.,.95,.88)*17,true); if(i==1) return area(float3(-6,5,-3.5),float3(0,.5,0),1.6,1.6,float3(.62,.75,1.)*13,true); return area(float3(-1.,3.2,6.),float3(0,.5,0),2.6,.7,float3(1.)*3.6,true); }
static Cam camera(constant U& u){ Cam c=shot(float3(0),float3(0),30,1,0); float yaw=.42,el=.86; float3 d=float3(sin(yaw)*cos(el),sin(el),cos(yaw)*cos(el)); c.ta=float3(0,.62,0); c.ro=c.ta+d*12.; c.ortho=true; c.osize=VAN?2.05:1.85; return c; }
