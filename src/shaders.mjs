// The shaders. One pass samples time, lens and pixel area together, so motion blur, depth of field and
// anti-aliasing all come from the same handful of samples per frame.

export const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv=p*.5+.5; gl_Position=vec4(p,0,1); }`

/** The scene shader, holding only the parts the film uses. Fewer parts compile and run faster. */
export const sceneShader = ({ pill, symbol, phone }, maxDrops) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
in vec2 uv; out vec4 o;
#define N ${maxDrops}
#define PILL ${+pill}
#define SYMBOL ${+symbol}
#define PHONE ${+phone}
#define DROPS(i) for(int i=0;i<N;i++){ if(i>=uCount) break;
#define ZERO min(int(uFrame),0)
uniform vec2 uRes; uniform float uIdx, uSpp, uFrame, uT, uW;
uniform vec3 uCamA,uCamB,uTgtA,uTgtB; uniform vec4 uLens; // roll, F, focus, aperture
uniform int uCount; uniform vec4 uPA[N],uQA[N],uPB[N],uQB[N],uCol[N];
uniform float uK,uWob,uExpo,uEnv,uGlow,uClear,uLit;
uniform vec4 uBoxA,uBoxB; uniform vec4 uBoxSA,uBoxSB; uniform vec4 uBoxCol; uniform mat3 uBoxR; // pos+on, size+radius
uniform vec4 uIcA,uIcB; uniform vec4 uIcP; uniform vec4 uIcCol,uIcCol2; uniform mat3 uIcR; // pos+on; layerA,layerB,mix,scale
uniform float uIcFat;
uniform vec4 uPhA,uPhB; uniform mat3 uPhR; uniform float uPhS;
uniform vec4 uTyA; uniform vec4 uTyS; // type plane: centre, on; w,h,goo,gain
uniform vec3 uBgA,uBgB; uniform vec4 uWipe; // x,y,radius,dots
uniform vec4 uRip[6]; // x,y,age,amp
uniform vec2 uPillSz;
uniform sampler2D uType,uPill,uScreen; uniform sampler2DArray uIcon;
const float ZB=-6.;
vec4 P[N],Q[N]; int act[N]; int nA=0; vec3 bP,bS; float bRd; vec3 iP; vec3 phP; bool boxOn=false,icOn=false,phOn=false;

float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
vec3 lin(vec3 c){ return pow(max(c,0.),vec3(2.2)); }

float prim(vec3 p,int i){ vec4 a=P[i],b=Q[i]; vec3 ba=b.xyz, pa=p-a.xyz; float l2=dot(ba,ba), rr=a.w-b.w, a2=l2-rr*rr;
  if(l2<1e-6||a2<=1e-6) return a.w>=b.w?length(pa)-a.w:length(pa-ba)-b.w; // round cone
  float il2=1./l2, y=dot(pa,ba), z=y-l2; vec3 xv=pa*l2-ba*y; float x2=dot(xv,xv), y2=y*y*l2, z2=z*z*l2, k=sign(rr)*rr*rr*x2;
  if(sign(z)*a2*z2>k) return sqrt(x2+z2)*il2-b.w; if(sign(y)*a2*y2<k) return sqrt(x2+y2)*il2-a.w; return (sqrt(x2*a2*il2)+y*rr)*il2-a.w; }
#if PILL
float sdBox(vec3 p){ vec3 q=abs((p-bP)*uBoxR)-bS; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-bRd; }
#endif
#if SYMBOL
float sdIcon(vec3 p){ vec3 q=((p-iP)*uIcR)/uIcP.w; vec2 u=q.xy/3.2+.5; vec2 cu=clamp(u,.01,.99); u=vec2(cu.x,1.-cu.y);
  float a=texture(uIcon,vec3(u,uIcP.x)).r, b=texture(uIcon,vec3(u,uIcP.y)).r;
  float m=uIcP.z; float d=mix(a,b,m)-.16*sin(3.14159*m)*sin(3.14159*m)-uIcFat; d+=length(q.xy/3.2+.5-cu)*3.2;
  const float R=.2; float e=length(vec2(max(d+R,0.),q.z))-R; return e*uIcP.w*.8; }
#endif
float map(vec3 p){ float d=1e4; for(int j=0;j<nA;j++) d=smin(d,prim(p,act[j]),uK);
#if PILL
if(boxOn) d=smin(d,sdBox(p),uK);
#endif
#if SYMBOL
if(icOn) d=smin(d,sdIcon(p),max(uK*.8,.02));
#endif
  if(uWob>0.) d+=uWob*sin(p.x*2.3+uW*2.1)*sin(p.y*2.7-uW*1.7)*sin(p.z*2.1+uW*1.3+p.x);
  return d; }
vec3 nrm(vec3 p,float e){ vec3 n=vec3(0); for(int i=ZERO;i<4;i++){ vec3 k=.5773*(2.*vec3((((i+3)>>1)&1),((i>>1)&1),(i&1))-1.); n+=k*map(p+k*e); } return normalize(n); } // looped so the compiler inlines map() once
vec4 mat(vec3 p){ vec4 c=vec4(0); float w=0.; for(int j=0;j<nA;j++){ int i=act[j]; float d=max(prim(p,i)+.08,.012); float g=1./(d*d*d); c+=uCol[i]*g; w+=g; }
#if PILL
if(boxOn){ float d=max(sdBox(p)+.08,.012); float g=1./(d*d*d); c+=uBoxCol*g; w+=g; }
#endif
#if SYMBOL
if(icOn){ float d=max(sdIcon(p)+.08,.012); float g=1./(d*d*d); vec3 q=(p-iP)*uIcR; c+=mix(uIcCol,uIcCol2,smoothstep(-1.1,1.1,(q.x+q.y)/uIcP.w))*g; w+=g; }
#endif
  return c/max(w,1e-5); }

float rectL(vec3 d,vec3 l,vec3 u,float w,float h,float s){ float f=dot(d,l); if(f<=0.) return 0.; vec3 v=cross(l,u); vec2 q=abs(vec2(dot(d,v),dot(d,u))/f)-vec2(w,h);
  return smoothstep(s,-s,max(q.x,q.y)); }
vec3 env(vec3 d){
  vec3 b=mix(uBgA,uBgB,.5+.5*sign(uWipe.z-3.));
  vec3 c=b*(.55+.5*d.y)+vec3(.010,.014,.022)*(1.+d.y);
  c+=vec3(1.,.97,.93)*3.4*rectL(d,normalize(vec3(-.62,.72,.5)),normalize(vec3(.25,.35,-.9)),.55,.34,.07);
  c+=vec3(.72,.88,1.)*2.6*rectL(d,normalize(vec3(.93,.12,.22)),vec3(0,1,0),.10,1.1,.05);
  c+=vec3(.55,.75,1.)*1.1*rectL(d,normalize(vec3(-.95,-.1,-.25)),vec3(0,1,0),.16,.9,.10);
  c+=vec3(1.,.8,.95)*.8*rectL(d,normalize(vec3(.1,-.93,.3)),normalize(vec3(0,.3,1)),.7,.12,.12);
  return c*uEnv; }

vec3 void_(vec3 d){ return mix(uBgA,uBgB,smoothstep(10.,20.,uWipe.z))*.55+vec3(.004,.006,.010)*(1.+d.y); } // the unlit room past the edge of the grid
float ripple(vec2 q,out vec2 off){ float s=0.; off=vec2(0); for(int i=0;i<6;i++){ vec4 r=uRip[i]; if(r.w<=0.) continue; vec2 v=q-r.xy; float d=length(v)+1e-4; float R=r.z*7.5;
  float w=.55+r.z*.5; float g=exp(-pow((d-R)/w,2.))*r.w*exp(-r.z*1.15); s+=g; off+=v/d*g*.42; } return s; }
vec3 bgAt(vec2 q,float soft){
  vec2 wq=q-uWipe.xy; float an=atan(wq.y,wq.x); float wr=uWipe.z*(1.+.035*sin(an*5.+uT*9.)+.02*sin(an*9.-uT*7.));
  float wm=smoothstep(.05,-.05,length(wq)-wr); vec3 base=mix(uBgA,uBgB,wm);
  float vg=1.-.42*smoothstep(1.,11.,length(q*vec2(.8,1.))); base*=vg*(1.+.10*q.y/6.);
  float edge=exp(-pow((length(wq)-wr)/.10,2.))*step(.05,uWipe.z)*step(wr,14.); base+=edge*.25*uBgB;
  vec2 off; float rp=ripple(q,off);
  float lum=dot(base,vec3(.3,.6,.1));
  vec3 gl=vec3(0); if(uGlow>0.) DROPS(i) if(P[i].w<.02) continue; vec2 v=q-P[i].xy; float z=(P[i].z-ZB)*.55; float r=P[i].w; gl+=lin(uCol[i].rgb)*(r*r)/(dot(v,v)+z*z); }
#if SYMBOL
if(icOn&&uGlow>0.){ vec2 v=q-iP.xy; gl+=lin(uIcCol.rgb)*.9*uIcP.w*uIcP.w/(dot(v,v)+7.); }
#endif
#if PILL
if(boxOn&&uGlow>0.){ vec2 v=max(abs(q-bP.xy)-bS.xy,0.); gl+=lin(uBoxCol.rgb)*.35/(dot(v,v)+5.); }
#endif
  gl*=uGlow;
  if(uWipe.w>0.){ vec2 g=(q-off)/.62; vec2 f=fract(g)-.5; float r=.045+.10*min(rp,1.2); float dt=smoothstep(r+soft,r-soft*.5,length(f))*r*r/((r+soft*.4)*(r+soft*.4));
    base+=dt*uWipe.w*(vec3(.055,.065,.085)+rp*vec3(.42,.75,.95)*.95+gl*2.6); }
  base+=gl*.17+rp*vec3(.02,.05,.075)*uWipe.w;
  if(lum>.12){ // bright stage: the liquid throws a soft tinted shadow
    float sd=1e4; vec3 sp=vec3(q*.86+vec2(.45,.75),0.);
#if SYMBOL
if(icOn) sd=min(sd,sdIcon(vec3(sp.xy,iP.z)));
#endif
 base*=mix(vec3(1),vec3(.50,.46,.60),smoothstep(1.3,-.3,sd)); }
  return base; }

vec4 typeAt(vec3 ro,vec3 rd,float lod){ if(uTyA.w<=0.||abs(rd.z)<1e-4) return vec4(0); float t=(uTyA.z-ro.z)/rd.z; if(t<=0.) return vec4(0);
  vec2 q=(ro+rd*t).xy-uTyA.xy; vec2 u=q/uTyS.xy+.5; if(any(lessThan(u,vec2(.002)))||any(greaterThan(u,vec2(.998)))) return vec4(0);
  vec4 c=textureLod(uType,vec2(u.x,1.-u.y),lod); float a=c.a; vec3 k=a>1e-3?c.rgb/a:vec3(1); float g=smoothstep(.42,.58,a); a=mix(a,g,uTyS.z); return vec4(lin(k)*uTyS.w,a*uTyA.w); }
#if PHONE
// phone: rounded slab with a lit screen
float sdPh(vec3 p){ vec3 q=(p-phP)*uPhR/uPhS; vec2 d=abs(q.xy)-vec2(1.42,3.12)+.40; float e=length(max(d,0.))+min(max(d.x,d.y),0.)-.40; vec2 w=vec2(e+.07,abs(q.z)-.06);
  return (min(max(w.x,w.y),0.)+length(max(w,0.))-.07)*uPhS; }
bool phone(vec3 ro,vec3 rd,float tmax,out float t,out vec3 c){ t=0.; c=vec3(0); if(!phOn) return false; vec3 oc=phP-ro; float b=dot(oc,rd); if(b<0.||dot(oc,oc)-b*b>12.6*uPhS*uPhS) return false;
  t=max(b-3.6*uPhS,0.); float d; for(int i=ZERO;i<44;i++){ d=sdPh(ro+rd*t); if(d<.0015*t*.2) break; t+=d; if(t>b+3.6*uPhS||t>tmax) return false; } if(d>.02) return false;
  vec3 p=ro+rd*t; vec3 n=vec3(0); for(int i=ZERO;i<4;i++){ vec3 k=.5773*(2.*vec3((((i+3)>>1)&1),((i>>1)&1),(i&1))-1.); n+=k*sdPh(p+k*.002); } n=normalize(n);
  vec3 q=(p-phP)*uPhR/uPhS, ln=n*uPhR; vec3 r=env(reflect(rd,n)); float f=.04+.96*pow(1.-max(dot(n,-rd),0.),5.);
  float eg=1.-abs(ln.z); c=vec3(.016,.019,.025)+r*mix(vec3(.62,.67,.75),vec3(1.),f)*.75+eg*vec3(.10,.13,.17)*(.6+.6*n.y+.5*n.x);
  if(ln.z>.9){ vec2 d2=abs(q.xy)-vec2(1.34,3.04)+.33; float s=length(max(d2,0.))+min(max(d2.x,d2.y),0.)-.33; vec2 u=q.xy/vec2(2.68,6.08)+.5; vec3 sc=lin(texture(uScreen,vec2(u.x,1.-u.y)).rgb)*1.12;
    float cam=smoothstep(.062,.05,length(q.xy-vec2(0.,2.84))); sc*=1.-cam; c=mix(vec3(.003)+r*f*.6,sc+r*(.012+f*.7),smoothstep(.012,-.004,s)); }
  return true; }
#endif
vec3 behind(vec3 ro,vec3 rd,float soft,float lod){
#if PHONE
float t; vec3 c; if(phone(ro,rd,1e4,t,c)) return c;
#endif
  vec3 b; if(rd.z<-.02){ float tb=(ZB-ro.z)/rd.z; vec2 q=(ro+rd*tb).xy; b=length(q)<30.?bgAt(q,soft):void_(rd); float far=smoothstep(8.,18.,length(q)); b=mix(b,void_(rd),far); } else b=void_(rd);
  vec4 ty=typeAt(ro,rd,lod); return mix(b,ty.rgb,ty.a); }

void main(){
  vec2 px=gl_FragCoord.xy; float s=uIdx; vec2 sd=px+vec2(mod(uFrame,64.)*5.588,mod(uFrame,61.)*3.17);
  float r0=ign(sd), r1=h12(sd+17.), r2=h12(sd+91.);
  float tm=fract(r0+(s+.5)/uSpp); vec2 jit=vec2(fract(s*.7548776662+.5),fract(s*.5698402910+.5))-.5;
  DROPS(i) P[i]=mix(uPA[i],uPB[i],tm); Q[i]=mix(uQA[i],uQB[i],tm); }
#if PILL
boxOn=uBoxA.w>.5; bP=mix(uBoxA.xyz,uBoxB.xyz,tm); vec4 bs=mix(uBoxSA,uBoxSB,tm); bS=bs.xyz; bRd=bs.w;
#endif
#if SYMBOL
icOn=uIcA.w>.5; iP=mix(uIcA.xyz,uIcB.xyz,tm);
#endif
#if PHONE
phOn=uPhA.w>.5; phP=mix(uPhA.xyz,uPhB.xyz,tm);
#endif
  vec3 cam=mix(uCamA,uCamB,tm), tgt=mix(uTgtA,uTgtB,tm); vec3 f=normalize(tgt-cam); vec3 up=vec3(sin(uLens.x),cos(uLens.x),0.); vec3 rt=normalize(cross(f,up)); up=cross(rt,f);
  vec2 q=((px+jit)*2.-uRes)/uRes.y; vec3 rd0=normalize(f*uLens.y+rt*q.x+up*q.y);
  float la=6.28318*fract(r1+s*.61803), lr=sqrt(fract(r2+(s+.5)/uSpp*1.0))*uLens.w; vec3 foc=cam+rd0*(uLens.z/dot(rd0,f)); vec3 ro=cam+(rt*cos(la)+up*sin(la))*lr; vec3 rd=normalize(foc-ro);
  // only march the drops this ray can reach
  float tn=1e4,tf=0.; float m=uK*.6+.35; DROPS(i) if(P[i].w<.004) continue; vec3 c=P[i].xyz+Q[i].xyz*.5; float R=max(P[i].w,Q[i].w)+length(Q[i].xyz)*.5+m; vec3 oc=c-ro; float b=dot(oc,rd); float h=R*R-(dot(oc,oc)-b*b); if(h>0.&&b>-R){ act[nA++]=i; h=sqrt(h); tn=min(tn,b-h); tf=max(tf,b+h); } }
#if PILL
if(boxOn){ vec3 oc=bP-ro; float R=length(bS)+bRd+.3; float b=dot(oc,rd),h=R*R-(dot(oc,oc)-b*b); if(h>0.){ h=sqrt(h); tn=min(tn,b-h); tf=max(tf,b+h);} else boxOn=false; }
#endif
#if SYMBOL
if(icOn){ vec3 oc=iP-ro; float R=1.9*uIcP.w; float b=dot(oc,rd),h=R*R-(dot(oc,oc)-b*b); if(h>0.){ h=sqrt(h); tn=min(tn,b-h); tf=max(tf,b+h);} else icOn=false; }
#endif
  bool hit=false; float t=max(tn,.05); vec3 col;
  if(tn<tf){ for(int i=ZERO;i<64;i++){ float d=map(ro+rd*t); if(d<.0012+t*.00012){ hit=true; break; } t+=d*.92; if(t>tf) break; } }
  float soft=.012+abs(uLens.z-(cam.z-ZB))*uLens.w*.28;
  float tp=0.; vec3 pc; bool ph=false;
#if PHONE
  ph=phone(ro,rd,hit?t:1e4,tp,pc);
#endif
  if(ph&&(!hit||tp<t)) col=pc;
  else if(!hit){
#if SYMBOL
    icOn=uIcA.w>.5; // culled for this ray, but it still lights the backdrop
#endif
#if PILL
    boxOn=uBoxA.w>.5;
#endif
    float lod=clamp(abs(uLens.z-(cam.z-uTyA.z))*uLens.w*2.2-.2,0.,5.); col=behind(cam,rd0,soft,lod); }
  else {
    vec3 p=ro+rd*t; float ic=0.;
#if SYMBOL
    if(icOn) ic=smoothstep(.12,.0,sdIcon(p));
#endif
    vec3 n=nrm(p,mix(.0025+t*.0002,.014,ic)); vec4 mt=mat(p); vec3 tint=lin(mt.rgb); float dens=mt.a;
    float nv=max(dot(n,-rd),0.); float fr=.035+.965*pow(1.-nv,5.);
    vec3 refl=env(reflect(rd,n));
    vec3 ri=refract(rd,n,1./1.36); float ti=.03; for(int i=ZERO;i<22;i++){ float d=-map(p+ri*ti); if(d<.004) break; ti+=max(d,.012); }
    vec3 pe=p+ri*ti; vec3 ne=-nrm(pe,mix(.004,.018,ic)); vec3 tr=vec3(0); vec3 ro2=pe-ne*.01;
    vec3 re; for(int c=ZERO;c<3;c++){ float io=1.30+.055*float(c); re=refract(ri,ne,io); if(dot(re,re)<.01) re=reflect(ri,ne); vec3 b=behind(ro2,re,soft+.02,0.6); tr[c]=b[c]; }
    tr+=env(re)*.16;
    vec3 ab=exp(-ti*dens*(1.-tint*.96)*1.7);
    // light scattered inside the drop: brightest where the key light leaves it, so each drop reads as lit gel
    vec3 L=normalize(vec3(-.6,.75,.45)); float bk=pow(max(dot(-n,L)*.5+.5,0.),2.2); float wr=pow(max(dot(n,L)*.5+.5,0.),1.6); float th=1.-exp(-ti*mix(1.1,5.,ic));
    vec3 sss=tint*th*(bk*1.45+wr*.24+.07)*dens*(1.-uClear)*uLit;
    float rim=pow(1.-nv,2.6); vec3 film=.5+.5*cos(6.28318*(vec3(.0,.33,.67)+nv*1.35+n.y*.25));
    col=tr*ab*(1.-fr)+sss+refl*(fr*1.15+.05)+rim*mix(tint,film,.32)*.42*min(uEnv,1.);
    vec3 hv=normalize(L-rd); col+=pow(max(dot(n,hv),0.),420.)*7.*uEnv;
#if PILL
    if(boxOn){ vec3 l=(p-bP)*uBoxR; vec2 u=l.xy/uPillSz+.5; if(l.z>0.&&all(greaterThan(u,vec2(0)))&&all(lessThan(u,vec2(1)))){ vec4 tx=texture(uPill,vec2(u.x,1.-u.y)); if(tx.a>.002) col=mix(col,lin(tx.rgb/tx.a)*1.05,tx.a*uBoxCol.a); } }
#endif
  }
  col=min(col,vec3(14.)); if(any(isnan(col))) col=vec3(0);
  o=vec4(col*uExpo/uSpp,1./uSpp);
}`

export const DOWN = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D a; uniform vec2 px; uniform float first;
void main(){ vec3 s=vec3(0); float w=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec3 c=texture(a,uv+vec2(x,y)*px).rgb; if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,2.2,l); c/=1.+.12*l; } float g=(x==0?2.:1.)*(y==0?2.:1.); s+=c*g; w+=g; } o=vec4(s/w,1); }`
export const UP = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D a,b; uniform vec2 px; uniform float k;
void main(){ vec3 s=vec3(0); float w=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float g=(x==0?2.:1.)*(y==0?2.:1.); s+=texture(a,uv+vec2(x,y)*px).rgb*g; w+=g; } o=vec4(texture(b,uv).rgb+s/w*k,1); }`
export const POST = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D a,b,hud; uniform vec2 res; uniform float ca,bloom,vig,flash,fade,hudOn; uniform vec3 flashCol;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 tone(vec3 x){ vec3 a=x-.72; return mix(x,.72+.28*(1.-exp(-a/.28*.62)),step(.72,x)); }
void main(){ vec2 c=uv-.5; vec2 d=c*dot(c,c)*ca; vec3 s; s.r=texture(a,uv+d).r; s.g=texture(a,uv).g; s.b=texture(a,uv-d).b; vec3 bl=texture(b,uv).rgb; s+=bl*bloom;
  vec2 v=c*vec2(min(res.x/res.y,1.3),min(res.y/res.x,1.3)); s*=1.-vig*smoothstep(.12,.75,dot(v,v)*1.6); s+=flashCol*flash*(3.4*exp(-dot(v,v)*6.)+.03); s=tone(s); s=pow(max(s,0.),vec3(1./2.2));
  vec4 k=texture(hud,vec2(uv.x,1.-uv.y)); s=s*(1.-k.a*hudOn)+k.rgb*hudOn;
  s*=fade; s+=(h(gl_FragCoord.xy+3.)-.5)/255.; o=vec4(clamp(s,0.,1.),1); }`
