// A convertible facing +x. VAN=1 is the long three-row body.
#ifndef LOOK
#define LOOK -1
#define HAIR -1
#define SHIRT -1
#endif
#ifndef VAN
#define VAN 0
#endif
#if VAN
constant float FR=2.62, RR=-2.62, CF=.98, CB=-1.98, WF=1.72, WB=-1.70;
constant int NS=5; constant float3 SEAT[6]={float3(.42,0,-.40),float3(.42,0,.40),float3(-.52,0,-.42),float3(-.52,0,.42),float3(-1.44,0,-.42),float3(-1.44,0,.42)}; constant float BH=1.02;
#else
constant float FR=2.32, RR=-2.28, CF=.86, CB=-1.30, WF=1.44, WB=-1.40;
constant int NS=4; constant float3 SEAT[6]={float3(.24,0,-.40),float3(.24,0,.40),float3(-.82,0,-.50),float3(-.82,0,.50),float3(-.82,0,0.),float3(0)}; constant float BH=.96;
#endif
static float topH(float x){ float h=BH; h-=.055*smoothstep(CF,CF+.5,x)+.20*smoothstep(CF+.45,FR+.10,x)*smoothstep(CF+.45,FR+.10,x); h-=.07*smoothstep(CB-.1,RR,x); return h; }
static float wide(float x){ return .92-.085*smoothstep(CF+.2,FR,x)-.055*smoothstep(CB,RR,x); }
static float shell(float3 p){ float az=abs(p.z); float w=wide(p.x); float side=(az-w)+.10*pow(max(p.y-.62,0.0)*1.6,2.)+.07*pow(max(.55-p.y,0.0)*2.,2.); side+=.012*smoothstep(.05,.0,abs(p.y-.70))-.010*smoothstep(.04,.0,abs(p.y-.755)); side+=.035*smoothstep(.10,.0,abs(p.y-.38))*smoothstep(1.1,.8,abs(p.x));
 float crown=.045*(1-pow(az/w,2.)); float hood=smoothstep(CF+.05,CF+.3,p.x); float cr=hood*(.018*smoothstep(.06,.0,abs(az-.50+.10*(p.x-CF)))); float top=p.y-topH(p.x)-crown-cr; float fr=abs(p.x-(FR+RR)*.5)-(FR-RR)*.5+.17*pow(az/w,2.6)+.10*pow(abs(p.y-.55)*2.,2.); 
 float d=smax(smax(side,fr,.22),top,.13); d=smax(d,.20-p.y,.08); return d*.82; }
static float cab(float3 p,float g){ float2 q=float2(p.x-(CF+CB)*.5,p.z); float d=box2(q,float2((CF-CB)*.5-g,.755-g),.16); return max(d,.34+g-p.y); }
static float seatS(float3 q){ // origin on the floor under the hip, facing +x
 float bb=length(q-float3(-.05,.72,0))-.62; if(bb>.25) return bb; float3 a=q-float3(.06,.50,0); float cu=box(a,float3(.27,.085,.235),.07); float bol=box(float3(a.x,a.y-.045,abs(a.z)-.205),float3(.25,.08,.045),.04); float d=smin(cu,bol,.05); float3 b=q-float3(-.235,.80,0); b.xy=R(-.24)*b.xy; float bk=box(b,float3(.070,.33,.225),.06); float bb2=box(float3(b.x-.05,b.y+.02,abs(b.z)-.20),float3(.055,.27,.04),.035); d=smin(d,smin(bk,bb2,.05),.05); float3 h=q-float3(-.345,1.235,0); h.xy=R(-.18)*h.xy; d=min(d,box(h,float3(.05,.085,.14),.045)); d=min(d,cap(q,float3(-.32,1.08,.07),float3(-.34,1.2,.07),.012)); 
 // stitching channels
 d+=.007*smoothstep(.012,.0,abs(abs(a.z)-.115))*step(a.y,.2)+.006*smoothstep(.012,.0,abs(rep(b.y,.13)))*step(abs(b.z),.16)*step(.0,b.x); return d*.9; }
// a seated person. 1 skin 2 hair 3 shirt 4 trousers
static float2 person(float3 q,float s,bool drive){ float bb=length(q-float3(.05,.95,0))-.75; if(bb>.25) return float2(bb,3); float lean=(h1(s*3.)-.5)*.08; float3 hd=float3(-.09+lean,1.36,lean*.5); float2 r; float tr=ell(q-float3(-.13,.93,0),float3(.135,.33,.20)); tr=smin(tr,cap(float3(q.xy,abs(q.z)),float3(-.13,1.10,0),float3(-.12,1.085,.165),.078),.08); 
 float az=abs(q.z); float3 S=float3(-.12,1.07,.205),E,H; if(drive){ E=float3(.10,.86,.27); H=float3(.37,1.02,.13); } else { E=float3(-.02,.80,.27); H=float3(.23,.70,.12); } float ar=smin(cap(float3(q.xy,az),S,E,.058),cap(float3(q.xy,az),E,mix(E,H,.9),.045),.03); tr=smin(tr,ar,.035); float hoodie=torus(q-float3(-.135+lean,1.175,0),.085,.045); tr=smin(tr,hoodie,.04); tr+=.006*sin(q.y*38+q.x*16+3*sin(q.z*9)); r=float2(tr,3); r=un(r,float2(length(float3(q.xy,az)-H)-.048,1)); 
 float leg=smin(cap(float3(q.xy,az),float3(-.06,.67,.10),float3(.34,.70,.12),.080),cap(float3(q.xy,az),float3(.34,.70,.12),float3(.50,.38,.12),.06),.05); r=un(r,float2(leg,4)); 
 float3 h=q-hd; float head=ell(h-float3(.012,-.01,0),float3(.105,.128,.088)); head=smin(head,ell(h-float3(.045,-.08,0),float3(.06,.05,.05)),.05); head=min(head,ell(float3(h.x+.0,h.y,abs(h.z)-.088),float3(.022,.032,.014))); head=smin(head,length(h-float3(.118,-.012,0))-.016,.02); float neck=cap(q,float3(-.12,1.14,0),hd-float3(.02,.06,0),.047); head=smin(head,neck,.03); r=un(r,float2(head,1)); 
 r=un(r,float2(ell(float3(h.x-.106,h.y-.018,abs(h.z)-.034),float3(.008,.013,.009)),5)); r=un(r,float2(ell(float3(h.x-.100,h.y-.045,abs(h.z)-.036),float3(.010,.0045,.017)),2)); float k=h1(s*7.7+2.); float3 hh=h-float3(-.018,.028,0); float ha=ell(hh,float3(.118,.125,.101)); ha+=.006*sin(atan2(h.z,h.y)*17+h.x*50)+.012*(vn(h*30)-.5); float cut=max((h.x-.050)+max(-(h.y-.055),0.0)*.9,0.0); ha=smax(ha,(h.x-.058-(h.y>.075?.07:0.)),.02); ha=smax(ha,-(h.y+.052+.0),.02); if(k>.5){ float lo=ell(h-float3(-.065,-.09,0),float3(.075,.165,.105)); lo+=.006*sin(h.z*110+h.y*9); ha=smin(ha,lo,.04); if(k>.8) ha=smin(ha,length(h-float3(-.10,.12,0))-.052,.02); } r=un(r,float2(ha*.85,2)); r.x*=.88; return r; }
static float2 wheel(float3 p,float x){ float3 q=float3(p.x-x,p.y-.325,abs(p.z)-.80); float bb=length(q)-.42; if(bb>.2) return float2(bb,20); float r0=length(q.xy); float ty=length(max(float2(abs(r0-.27)-.028,abs(q.z)-.075),0.0))-.030; ty+=.004*smoothstep(.0,.6,sin(atan2(q.y,q.x)*70))*step(.31,r0); float2 r=float2(ty,20); float rim=max(abs(r0-.232)-.012,abs(q.z)-.085); float a=atan2(q.y,q.x); float sa=rep(a,2*PI/10); float2 sp=float2(r0*cos(sa),abs(r0*sin(sa))); float spk=max(max(sp.y-(.016+.030*(sp.x/.23)*(sp.x/.23)*.6),r0-.236),abs(q.z-.062+.10*(.23-r0)*.6)-.013); rim=min(rim,spk); rim=min(rim,max(r0-.042,abs(q.z-.055)-.022)); r=un(r,float2(rim*.8,21)); r=un(r,float2(max(r0-.18,abs(q.z+.01)-.01),22)); return r; }
#ifndef SHOWP
#define SHOWP 0
#endif
// ids: 1 paint 2 dark trim 3 carpet 4 chrome 5 lamp 6 tail 7 glass-ish 8 dash 9 plate 11 screen ; 20-22 wheels ; 30+i seat ; 50+10i+k person
static float2 carmap(float3 p,int showp=SHOWP){ float2 r; float bx=box(p-float3(0,.7,0),float3(FR+.1,.8,1.1),.1); if(bx>.35) return float2(bx,1); float s=shell(p); float arch=min(length(p.xy-float2(WF,.325)),length(p.xy-float2(WB,.325)))-.395; arch=max(arch,.60-abs(p.z)); float body=smax(s,-arch,.025); float c=cab(p,0); body=smax(body,-c,.05);
 // door cuts and bonnet lines
 float ln=1e9; float az=abs(p.z); if(az>.6&&p.y<BH-.0&&p.y>.30){ ln=min(abs(p.x-CF+.02+.12*max(.6-p.y,0.)),abs(p.x-(VAN?-.02:-.38)-.0)); 
#if VAN
  ln=min(ln,abs(p.x+.98));
#endif
  if(ln<1e8) ln=min(ln,max(abs(p.y-.31),max(p.x-CF,(VAN?-.98:-.38)-p.x))); } if(p.y>.6&&p.x>CF+.10) ln=min(ln,min(abs(az-(.74-.06*(p.x-CF))),abs(p.x-CF-.12))+step(FR-.16,p.x)); if(p.y>.6&&p.x<CB-.08) ln=min(ln,min(abs(az-.72),abs(p.x-CB+.12))); body+=.010*smoothstep(.014,.004,ln); r=float2(body,1);
 // sill trim
 r=un(r,float2(max(abs(box2(float2(p.x-(CF+CB)*.5,p.z),float2((CF-CB)*.5+.012,.767),.17))-.022,abs(p.y-BH-.032)-.016)*.8,2)); 
 // interior tub
 float tub=max(-cab(p,.02),s+.03); r=un(r,float2(tub,3)); r=un(r,float2(max(cab(p,.012),abs(p.y-.36)-.02),3));
 // dash, wheel, tunnel
 float3 q=p-float3(CF-.14,.80,0); float da=box(q,float3(.17,.13,.74),.09); da=smin(da,box(q-float3(-.06,.09,-.40),float3(.10,.07,.20),.06),.06); r=un(r,float2(da,8)); r=un(r,float2(box(p-float3(CF-.33,.93,0),float3(.012,.085,.15),.01),11)); r=un(r,float2(box(p-float3(.12+(VAN?.2:0.),.52,0),float3(.46,.13,.085),.05),8)); r=un(r,float2(cap(p,float3(.36+(VAN?.2:0.),.64,0),float3(.33+(VAN?.2:0.),.76,0),.022),4));
 q=p-float3(CF-.42,.99,-.40); q.xy=R(1.15)*q.xy; r=un(r,float2(torus(q,.165,.017),2)); r=un(r,float2(max(box(float3(q.x,q.y,q.z),float3(.022,.010,.16),.008),-1.),2)); r=un(r,float2(cyl(q,.045,.018,.01),2)); 
 // windscreen: frame and a thin pane
 q=p-float3(CF+.02,BH,0); q.x+=.07*0+.16*q.z*q.z; q.xy=R(.98)*q.xy; float2 w=float2(q.y-.21,q.z); float pane=box2(w,float2(.235,.735-.10*q.y),.09); float fr=max(abs(pane)-.018,abs(q.x)-.018); r=un(r,float2(fr*.85,2)); r=un(r,float2(box(p-float3(CF-.25,BH+.36,0),float3(.018,.035,.12),.015),2));
 // mirrors
 q=float3(p.x-CF+.12,p.y-BH-.09,az-.975); r=un(r,float2(ell(q,float3(.075,.062,.115))*.9,1)); r=un(r,float2(cap(q,float3(.03,-.10,-.17),float3(0,-.01,-.03),.030),2));
 // handles
 q=float3(p.x-(VAN?.20:-.20),p.y-.80,az-wide(p.x)-.012); r=un(r,float2(box(q,float3(.075,.012,.016),.01),4)); 
#if VAN
 q.x=p.x+.78; r=un(r,float2(box(q,float3(.075,.012,.016),.01),4));
#endif
 // lamps, grille, plates sit just inside the skin
 float skin=abs(s+.004)-.014; q=p-float3(FR-.20,.665,0); if(p.x>FR-.34) r=un(r,float2(max(skin,box2(float2(az-.63+.25*(p.x-FR+.2),p.y-.665),float2(.17,.050),.04)),p.x>FR-.34?5:1)); if(p.x<0) r=un(r,float2(max(skin,box2(float2(az-.58,p.y-.70),float2(.25,.045),.03)),6)); if(p.x>1.) r=un(r,float2(max(abs(s+.0)-.012,box2(float2(p.z,p.y-.44),float2(.50,.085),.05)),2)); if(p.x<-1.) r=un(r,float2(max(abs(s)-.014,box2(float2(p.z,p.y-.50),float2(.20,.055),.01)),9)); 
 r=un(r,float2(max(max(abs(s+.0)-.012,abs(p.y-.245)-.03),.0),2));
 r=un(r,wheel(p,WF)); r=un(r,wheel(p,WB)); 
 if(p.y>.3&&cab(p,-.3)<.3) for(int i=0;i<=NS;i++){ float3 o=p-SEAT[i]; bool mid=!VAN&&i>=2; o.z*=mid?1.06:1.; r=un(r,float2(seatS(o)*(mid?.94:1.),30+i)); if((showp>>i)&1){ float2 h=person(o,i*1.+3.,i==0); h.y+=50+10*i; r=un(r,h); } } return r; }
static Mat carmat(float id,float3 p,thread float3& n,float3 paint,float3 seatc,int you){ Mat m; if(id<1.5){ m.alb=paint; m.rough=.20; m.spec=.09; m.metal=0; return m; } if(id<2.5){ m.alb=float3(.014); m.rough=.32; return m; } if(id<3.5){ m.alb=float3(.030,.030,.034)*(.7+.6*vn(p*120)); m.rough=.95; return m; } if(id<4.5){ m.alb=float3(.86); m.metal=1; m.rough=.14; return m; } if(id<5.5){ m.alb=float3(.75,.78,.82)*(.6+.5*step(.5,fract(p.z*22))); m.rough=.08; m.spec=.1; m.emit=float3(1.,.93,.80)*LAMP; m.nee=true; return m; } if(id<6.5){ m.alb=float3(.55,.012,.012); m.rough=.1; m.emit=float3(1.,.02,.015)*TAIL; return m; } if(id<8.5){ m.alb=float3(.022,.022,.026); m.rough=.55; return m; } if(id<9.5){ m.alb=float3(.8); m.rough=.4; return m; } if(id<11.5){ m.alb=float3(.01); m.rough=.1; float2 q=float2(p.z,p.y-.93); m.emit=(abs(q.x+.3*q.y-.02)<.012||abs(q.y-.02)<.010)?float3(1.,.6,.05)*1.3:float3(.05,.07,.12); return m; }
 if(id<20.5){ m.alb=float3(.018); m.rough=.75; return m; } if(id<21.5){ m.alb=float3(.72,.73,.76); m.metal=1; m.rough=.24; return m; } if(id<22.5){ m.alb=float3(.12); m.metal=1; m.rough=.4; return m; }
 if(id<45){ int i=int(id-29.5); m.alb=(i==you||(you==99&&i>0))?float3(.98,.56,.015):seatc; m.alb*=.93+.12*vn(p*70); m.rough=.42; m.spec=.04; return m; }
 int i=int((id-50)/10.); int k=int(id-50-10*i+.5); float s=i*1.+3.+PSEED; float3 sk[4]={float3(.80,.52,.38),float3(.34,.18,.105),float3(.62,.37,.23),float3(.87,.62,.48)}; float3 hr[4]={float3(.035,.022,.016),float3(.012,.010,.010),float3(.16,.075,.03),float3(.42,.26,.11)}; float3 sh[6]={float3(.16,.25,.42),float3(.72,.70,.66),float3(.42,.075,.075),float3(.075,.08,.10),float3(.33,.40,.50),float3(.17,.10,.34)}; int a=LOOK>=0?LOOK:int(h1(s*1.9)*3.99); m.rough=.7;
 if(k==1){ m.alb=sk[a]; m.rough=.45; m.sss=.25; } else if(k==2){ m.alb=hr[HAIR>=0?HAIR:a==1?1:int(h1(s*5.1)*3.99)]; m.rough=.4; } else if(k==5){ m.alb=float3(.008); m.rough=.15; } else if(k==3){ m.alb=(i==you||you==99)?float3(.98,.56,.015):sh[SHIRT>=0?SHIRT:int(h1(s*2.7)*5.99)]; m.rough=.85; m.sss=.1; } else { m.alb=float3(.045,.06,.11); m.rough=.85; } return m; }
