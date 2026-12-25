/** The picture on the stage. One triangle covers the screen; this program works out what every pixel sees. */
export const VERT = `#version 300 es
in vec2 p; out vec2 q; void main(){ q=p; gl_Position=vec4(p,0.,1.); }`;

const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
// when a spot of the lifter turns to dust: 0 first, 1 last
float turn(vec2 u){ float sweep=clamp((1.-u.y)*.62+(1.-abs(u.x-.45)*1.7)*.38,0.,1.); return clamp(sweep*.66+(noise(u*vec2(9.,11.))-.5)*.30+(noise(u*vec2(74.,72.))-.5)*.26+.13+(hash(floor(u*vec2(420.,410.)))-.5)*.05,0.,1.); }`;

export const FRAG = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 q; out vec4 o;
uniform vec2 uRes,uFocal,uCentre; uniform float uTime;
uniform vec3 uCam; uniform vec2 uLook;
uniform sampler2D uA,uB,uMan,uManN,uWA,uWB,uOnyx,uLeafL,uLeafR;
// a room: 0 = vanishing point x,y / lens / eye height   1 = ceiling above the eye / half width / depth / scale   2 = the gate in the end wall (x0,x1,y0,y1)
uniform vec4 uA0,uA1,uA2,uB0,uB1,uB2;
uniform vec4 uAT,uBT;            // which part of the photograph the texture holds
uniform vec3 uLA,uLB;            // the colour of the light in each room
uniform vec2 uWet,uDim; uniform float uDoor,uOpen,uPass;
uniform vec4 uLeaf,uBar;         // the doors of a room: outer edges in metres, 1 stone or 2 glass, width of the frame; their handles, as shares of a leaf
uniform vec4 uWBA,uWBB,uWPA,uWPB; // letters: box in metres; distance, light, presence, thickness
uniform vec4 uManBox,uManBoxN; uniform vec3 uManP,uManPN; // somebody in this room, somebody in the next one: distance, dust, light
uniform float uExpo,uVig; uniform vec4 uFlash; uniform float uMirror;
${NOISE}
vec3 sq(vec3 c){ return c*c; }
// where a ray leaves the box, and through which face (0 floor, 1 ceiling, 2 wall, 3 end)
vec2 box(vec3 r,vec3 d,vec4 g0,vec4 g1){
  float f=d.y<-1e-5?(-g0.w-r.y)/d.y:1e6, c=d.y>1e-5?(g1.x-r.y)/d.y:1e6, w=abs(d.x)>1e-5?((d.x>0.?g1.y:-g1.y)-r.x)/d.x:1e6, e=(g1.z-r.z)/d.z;
  if(e<0.) e=1e6; if(w<0.) w=1e6; vec2 h=vec2(f,0.); if(c<h.x) h=vec2(c,1.); if(w<h.x) h=vec2(w,2.); if(e<h.x) h=vec2(e,3.); return h; }
vec3 shot(sampler2D t,vec4 T,vec3 P,float cz,vec4 g0,float face,float wet){
  float z=max(P.z,.4); vec2 i=g0.xy+g0.z*vec2(P.x,-P.y)/z, u=(i-T.xy)/T.zw; vec2 n=vec2(textureSize(t,0));
  float lod=max(0.,log2(n.x/T.z*g0.z*max(z-cz,.05)/(z*uFocal.x)));
  if(wet>0.){ vec3 k=textureLod(t,clamp(u,.002,.998),4.).rgb; float w=smoothstep(.10,.34,k.b-k.r)*smoothstep(470.,530.,i.y)*wet; vec2 s=vec2(P.x*1.5,P.z*.8); float a=noise(s*1.7+vec2(uTime*.5,uTime*.32))+noise(s*3.9-uTime*.7)*.5-.75; u+=vec2(a*.012,a*.02)*w*T.zw.yx/864.; }
  if(face<.5) u.x+=(noise(vec2(P.x*9.,P.z*2.4+uTime*.45))-.5)*.0036*uMirror;
  vec2 out_=max(-u,0.)+max(u-1.,0.); float dark=exp(-out_.x*(face<.5?34.:16.))*exp(-max(-u.y,0.)*7.)*exp(-max(u.y-1.,0.)*4.6)*smoothstep(-.004,.03,min(u.x,1.-u.x)); vec2 v=clamp(u,.002,.998);
  vec3 c=sq(textureLod(t,v,lod).rgb), g=sq(textureLod(t,v,5.6).rgb); c+=g*dot(g,vec3(.5))*1.1; return c*dark; }
float letterLod(sampler2D m,vec4 B,float t){ return max(0.,log2(float(textureSize(m,0).x)/(B.z-B.x)*t/uFocal.x)); }
// onyx with a lamp behind it, in the colour of its room. Honey is a little redder than the light it gives
vec3 lamp(vec3 L){ return mix(L*L,vec3(1.,.34,.05),step(.55,L.y)*step(L.z,.5)); }
vec3 onyx(vec3 L,vec3 st){
  vec3 M=lamp(L); float l=dot(st,vec3(.30,.52,.18)), ice=step(.5,L.z)*step(L.x,.5), fire=step(L.y,.3)*step(L.z,.3); vec3 c=mix(M*.10,M*1.75,smoothstep(.12,.66,l));
  return mix(c,mix(mix(mix(vec3(1.,.90,.74),vec3(1.,.46,.30),fire),vec3(.20,.56,1.),ice),M,.16)*mix(2.5,1.9,max(ice,fire)),smoothstep(mix(.62,.74,ice),.98,l)*mix(.85,.7,ice)); }
// letters cut from it, set in black steel
vec4 word(sampler2D m,vec4 B,vec4 W,vec3 r,vec3 d,vec3 L,float blur,bool deep){
  float t=(W.x-r.z)/d.z; if(t<=.02||W.z<=.001) return vec4(0.); vec3 P=r+d*t; vec2 s=B.zw-B.xy,u=(P.xy-B.xy)/s; if(u.x<0.||u.x>1.||u.y<0.||u.y>1.) return vec4(0.);
  vec2 v=vec2(u.x,1.-u.y); float lod=letterLod(m,B,t)+blur; vec2 k=textureLod(m,v,lod).rg; float a=smoothstep(.12,.88,k.r); vec2 wide=textureLod(m,v,5.5).rg; float idx=clamp((k.r>.05?k.g/k.r:wide.g/max(wide.r,.02)),0.,1.);
  float on=smoothstep(idx*.6,idx*.6+.32,W.y); on*=1.-.6*step(.52,fract(W.y*11.+idx*6.3))*(1.-smoothstep(.72,.98,W.y))*step(.02,W.y);
  vec3 M=lamp(L);
  vec3 st=textureLod(uOnyx,P.xy*.118+vec2(.33,.18)+W.x*.07,max(0.,lod-1.)).rgb;
  vec3 c=onyx(L,st);
  float rim=1.-textureLod(m,v,4.4).r; c*=.80+.55*smoothstep(.10,.6,rim); c*=mix(1.12,.86,(P.y-B.y)/s.y); 
  c=mix(vec3(.018,.013,.010)+c*.022,c,on); vec3 col=c*a; float al=a;
  if(deep&&a<.98){ // the steel sides: follow the ray from the face of the letter to its back
    vec2 e=((r+d*((W.x+W.w-r.z)/d.z)).xy-B.xy)/s, f1=vec2(e.x,1.-e.y); float px=length((f1-v)*vec2(textureSize(m,0)))/exp2(lod), n=clamp(ceil(px/1.6),3.,30.);
    if(textureLod(m,mix(v,f1,.5),clamp(log2(px*exp2(lod)+1.),2.,7.)).r>.004) for(float i=1.;i<=30.;i++){ if(i>n||al>.99) break; float f=i/n; float h=smoothstep(.25,.75,textureLod(m,mix(v,f1,f),lod).r); if(h>.01){ vec3 side=vec3(.012,.009,.007)+M*(.02+.36*pow(f,3.)+.10*exp(-f*9.))*on; col+=side*h*(1.-al); al+=h*(1.-al); } } }
  float halo=wide.r; col+=M*halo*halo*.42*on*(1.-al); return vec4(col,al)*W.z; }
vec4 man(sampler2D m,vec4 B,vec3 M,vec3 r,vec3 d,float blur){
  float t=(M.x-r.z)/d.z; if(t<=.02) return vec4(0.); vec3 P=r+d*t; vec2 s=B.zw-B.xy,u=(P.xy-B.xy)/s; if(u.x<0.||u.x>1.||u.y<0.||u.y>1.) return vec4(0.); vec2 v=vec2(u.x,1.-u.y);
  float lod=max(0.,log2(float(textureSize(m,0).x)/s.x*t/uFocal.x))+blur; /* breathing */ v.y+=sin(uTime*1.25)*.0014*smoothstep(.62,.18,v.y); vec4 c=textureLod(m,v,lod); c.rgb=sq(c.rgb)*1.18; float lum=dot(c.rgb,vec3(.4,.5,.1));
  c.rgb*=mix(.06+smoothstep(.10,.5,lum)*1.3,1.,smoothstep(.35,1.,M.z)); c.rgb*=M.z>.001?1.:0.;
  if(M.y>0.){ float n=turn(v),k=smoothstep(M.y-.012,M.y+.012,n),e=smoothstep(M.y+.085,M.y+.0,n)*k; c.a*=k; c.rgb=c.rgb*(1.-e*.6)+mix(vec3(1.,.30,.05),uLA*uLA*1.2,.25)*e*e*3.4; }
  return vec4(c.rgb*c.a,c.a); }
// the double doors at the end of a room: lit stone or glass in a black steel frame. They open away from you.
vec3 doors(vec3 c,vec3 n,vec3 P,vec3 rd){
  float a=uOpen,W=(uLeaf.y-uLeaf.x)*.5,H=uA2.w-uA2.z,D=uA1.z,f=(D-uCam.z)/uFocal.x,near_=1e6; bool glass=uLeaf.z>1.5; vec3 l0=vec3(uCam.xy,uCam.z-D),leaf=vec3(0.),S2=uLB*uLB; float first=exp(-a*4.2)*smoothstep(0.,.07,a);
  if(P.x<uLeaf.x||P.x>uLeaf.y){ // the glass beside them: what you see through it changes with the doors, the steel stays
    float post=7.*D/uA0.z, e=min(P.x<uLeaf.x?min(P.x-uA2.x,uLeaf.x-P.x):min(uA2.y-P.x,P.x-uLeaf.y),uA2.w-P.y-.06); return mix(c,n*.84,smoothstep(post-f,post+f,e)*smoothstep(.52-f,.56+f,P.y-uA2.z)*smoothstep(.06,.85,a)); }
  for(int i=0;i<2;i++){ float g=i==0?1.:-1.; vec3 hinge=vec3(i==0?uLeaf.x:uLeaf.y,0.,0.),dir=vec3(cos(a)*g,0.,sin(a)),nn=vec3(-sin(a),0.,cos(a)*g); float dn=dot(rd,nn); if(abs(dn)<1e-5) continue;
    float t=dot(hinge-l0,nn)/dn; vec3 S=l0+rd*t; float U=dot(S-hinge,dir),V=S.y-uA2.z; if(t<=0.||t>=near_||U<0.||U>W||V<0.||V>H) continue; near_=t;
    float m=t/uFocal.x,mu=m/max(.14,cos(a)),x=i==0?uLeaf.x+U:uLeaf.y-U; vec3 k=shot(uA,uAT,vec3(x,S.y,D),uCam.z,uA0,3.,0.)*uDim.x;
    if(glass) k=mix(k,n*.80+S2*.01,smoothstep(.05,.75,a));
    else { vec3 st=textureLod(uOnyx,vec2(x,S.y)*.21+.17,max(0.,log2(float(textureSize(uOnyx,0).x)*.21*m))).rgb; k=mix(onyx(uLA,st)*.78,k,smoothstep(7.,24.,D-uCam.z)); k*=mix(1.,.5,smoothstep(.25,1.4,a)); }
    float w=uLeaf.w, fr=1.-smoothstep(-1.,1.,min((min(U,W-U)-w)/mu,(min(V,H-V)-w)/m)); vec4 B=vec4(uBar.xy*W,uBar.zw*H); float bar=smoothstep(B.x-mu,B.x+mu,U)*(1.-smoothstep(B.y-mu,B.y+mu,U))*smoothstep(B.z-m,B.z+m,V)*(1.-smoothstep(B.w-m,B.w+m,V));
    vec3 steel=vec3(.011,.008,.006)+uLA*uLA*.05*smoothstep(B.x+(B.y-B.x)*.7,B.x,U)*bar; k=mix(k,steel,max(fr,bar));
    k+=S2*(first*exp(-(W-U)*11./W)*.75*(1.-bar*.9)+smoothstep(W-w-mu,W-w+mu,U)*sin(a)*.55); // light from the next room, first through the gap, then along the open edge
    leaf=k; }
  return near_<1e5?leaf:n*(1.+first*1.5)+S2*first*.5; }
void main(){
  vec2 px=(q*.5+.5)*uRes; vec3 rd=normalize(vec3((px-uCentre)/uFocal,1.));
  float cy=cos(uLook.x),sy=sin(uLook.x),cp=cos(uLook.y),sp=sin(uLook.y); rd.yz=mat2(cp,sp,-sp,cp)*rd.yz; rd.xz=mat2(cy,-sy,sy,cy)*rd.xz;
  vec2 h=box(uCam,rd,uA0,uA1); vec3 P=uCam+rd*h.x; vec3 c=shot(uA,uAT,P,uCam.z,uA0,h.y,uWet.x)*uDim.x; bool gate=false;
  if(uDoor<.5&&h.y<2.5) c*=mix(1.,.3,smoothstep(2.6,8.,max(P.z,.4)/max(P.z-uCam.z,.05))); // what you walk past sinks into the dark, the light is at the door
  if(h.y>2.5&&P.x>uA2.x&&P.x<uA2.y&&P.y>uA2.z&&P.y<uA2.w&&(uB1.w>0.||uLeaf.z>.5)){
    gate=true; vec3 n=c; if(uB1.w>0.&&(uDoor>.5||uOpen>.002)){ float s=uB1.w; vec3 r1=vec3(uCam.xy,uCam.z-uA1.z)*s; vec2 h2=box(r1,rd,uB0,uB1); vec3 P2=r1+rd*h2.x; n=shot(uB,uBT,P2,r1.z,uB0,h2.y,uWet.y)*uDim.y;
    if(P2.z>uWPB.x){ vec4 w=word(uWB,uWBB,uWPB,r1,rd,uLB,0.,false); n=n*(1.-w.a)+w.rgb; }
    if(uManPN.z>.001){ vec4 k=man(uManN,uManBoxN,uManPN,r1,rd,0.); n=n*(1.-k.a)+k.rgb; } }
    if(uDoor>.5){ // two leaves of bronze that swing inwards
      float a=uOpen,w=(uA2.y-uA2.x)*.5,near_=1e6; vec3 l0=vec3(uCam.xy,uCam.z-uA1.z),leaf=vec3(0.);
      for(int i=0;i<2;i++){ float g=i==0?1.:-1.; vec3 hinge=vec3(i==0?uA2.x:uA2.y,0.,0.),dir=vec3(cos(a)*g,0.,sin(a)),nn=vec3(-sin(a),0.,cos(a)*g); float dn=dot(rd,nn); if(abs(dn)<1e-5) continue; float t=dot(hinge-l0,nn)/dn; vec3 S=l0+rd*t; float u=dot(S-hinge,dir)/w,v=(S.y-uA2.z)/(uA2.w-uA2.z); if(t>0.&&u>0.&&u<1.&&v>0.&&v<1.&&t<near_){ near_=t; vec2 z=vec2(i==0?u:1.-u,1.-v); leaf=i==0?sq(textureLod(uLeafL,z,0.).rgb):sq(textureLod(uLeafR,z,0.).rgb); leaf=leaf*mix(1.,.45,smoothstep(.56,1.4,a))+uLA*smoothstep(.955,1.,u)*.55*(1.-.6*smoothstep(.7,1.3,a)); } }
      float dazzle=exp(-(a-.56)*7.), up=(P.y-uA2.z)/(uA2.w-uA2.z), mid=1.-abs(P.x-(uA2.x+uA2.y)*.5)/(uA2.y-uA2.x); vec3 g=vec3(1.,.42,.09)*dazzle*mix(1.5,.35,up)*(.5+mid); vec3 in_=n*(1.+.9*exp(-(a-.56)*2.6))+g; if(near_<1e5) in_=leaf; c=mix(c,in_,smoothstep(.56,.64,a)); }
    else c=doors(c,n,P,rd); }
  else c*=uDoor>.5?1.-.9*smoothstep(.95,1.42,uOpen):1.-.72*smoothstep(.1,.9,uPass); // everything around the way out goes dark
  if(h.y<.5&&uLeaf.z>.5&&uOpen>.01&&uB1.w>0.){ // the light of the next room falls through the doors onto this floor
    float dz=max(0.,uA1.z-P.z),wd=(uLeaf.y-uLeaf.x)*.5*(1.-cos(uOpen))+.03,hw=wd*(1.+dz*.05)+dz*.045,bm=(1.-smoothstep(hw*.45,hw*1.35+.05,abs(P.x-(uLeaf.x+uLeaf.y)*.5)))*exp(-dz*.075)*smoothstep(0.,.45,uOpen); c=mix(c,uLB*uLB*(dot(c,vec3(.3,.5,.2))*2.8+.045),bm*.9); }
  bool far_=gate||P.z>uWPA.x; vec4 w=word(uWA,uWBA,uWPA,uCam,rd,uLA,0.,true); if(far_) c=c*(1.-w.a)+w.rgb;
  bool dust=uManP.y<1.2&&uManP.z>.001;
  if(h.y<.5&&uMirror>0.){ // the wet floor
    vec3 m=vec3(rd.x,-rd.y,rd.z); float rip=noise(vec2(P.x*7.,P.z*2.6)+vec2(0.,uTime*.35))-.5; m=normalize(m+vec3(rip*.09,rip*.03,0.)); float f=(.07+.62*pow(1.-abs(rd.y),7.))*uMirror; vec3 r=P+vec3(0.,.001,0.);
    if(P.z<uWPA.x){ vec4 k=word(uWA,uWBA,uWPA,r,m,uLA,3.4,false); c+=k.rgb*f*1.25; }
    if(dust){ vec2 fd=vec2(P.x-(uManBox.x+uManBox.z)*.5,P.z-uManP.x-.05); float live=1.-smoothstep(.0,.7,uManP.y); c*=1.-.72*exp(-fd.x*fd.x*3.4-fd.y*fd.y*26.)*live; if(P.z<uManP.x){ vec4 k=man(uMan,uManBox,uManP,r,m,3.2); c=c*(1.-k.a*.6)+k.rgb*f; } } }
  if(dust){ vec4 k=man(uMan,uManBox,uManP,uCam,rd,0.); c=c*(1.-k.a)+k.rgb; }
  float air=noise(q*vec2(1.5,2.2)+vec2(uTime*.021,-uTime*.030))*.6+noise(q*vec2(3.6,4.4)+vec2(-uTime*.034,uTime*.02))*.4; c+=uLA*air*air*.010;
  c*=uExpo; c=mix(c,uFlash.rgb,uFlash.a); c=1.-exp(-c*1.5); c=sqrt(c); c*=1.-uVig*smoothstep(.45,1.55,length(q*vec2(.86,1.)));
  c+=(hash(px+fract(uTime)*61.7)-.5)*.022; o=vec4(c,1.); }`;

/** Dust in the air: a few hundred soft points that hang in the room and pass the camera. */
export const AIR_VERT = `#version 300 es
in vec4 s; uniform vec2 uRes,uFocal,uCentre; uniform vec3 uCam; uniform float uTime,uDpr,uMany; out float vA;
void main(){ float far_=9.; vec3 p=vec3((s.x-.5)*9.,(s.y-.42)*5.6,0.); p.x+=sin(uTime*.13+s.w*40.)*.35; p.y+=mod(s.w*6.+uTime*(.02+s.w*.05),5.6)-2.8; p.y=mod(p.y+2.35,5.6)-1.2; float z=mod(s.z*far_-uCam.z*1.0-uTime*.03,far_)+.35; vec2 g=(p.xy-uCam.xy)/z*uFocal+uCentre; gl_Position=vec4(g/uRes*2.-1.,0.,1.);
 float big=step(.94,s.w); gl_PointSize=clamp((1.1+s.w*2.4+big*11.)*uDpr*2.2/z,1.*uDpr,60.*uDpr); vA=(big>.5?.05:.5)*smoothstep(.35,1.1,z)*(1.-smoothstep(6.,far_,z))*(.45+.55*sin(uTime*(.5+s.w)+s.x*50.))*step(fract(s.x*7.31+s.y),uMany); }`;
export const AIR_FRAG = `#version 300 es
precision mediump float; in float vA; uniform vec3 uTint; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.1,d)*max(vA,0.); o=vec4(uTint*a,0.); }`;

/** The lifter as dust: thousands of points taken from his photograph. */
export const BODY_VERT = `#version 300 es
in vec2 u; in vec4 col; in vec4 s; uniform vec2 uRes,uFocal,uCentre; uniform vec3 uCam; uniform vec2 uLook; uniform vec4 uManBox; uniform vec3 uManP; uniform float uTime,uDpr,uWind; uniform vec3 uGlow; out vec4 vC;
${NOISE}
void main(){ float age=clamp((uManP.y-turn(u))/.42,0.,1.); vec3 p=vec3(mix(uManBox.x,uManBox.z,u.x),mix(uManBox.w,uManBox.y,u.y),uManP.x);
 float e=age*age*(3.-2.*age); vec3 v=vec3((s.x-.5)*1.7+uWind*.9,(s.y-.30)*1.5,(s.z-.5)*2.6-.4); vec2 w=vec2(noise(p.xy*2.3+s.w*3.+uTime*.12),noise(p.yx*2.1+7.+uTime*.1))-.5; p+=v*e*1.25; p.xy+=w*e*1.5;
 vec3 r=p-uCam; float cy=cos(-uLook.x),sy=sin(-uLook.x); r.xz=mat2(cy,-sy,sy,cy)*r.xz; float z=max(r.z,.05); vec2 g=r.xy/z*uFocal+uCentre; gl_Position=vec4(g/uRes*2.-1.,0.,r.z<.12?-2.:1.);
 gl_PointSize=clamp((1.3+s.w*2.6)*uDpr*3.0/z,1.,16.*uDpr); float a=smoothstep(0.,.06,age)*(1.-smoothstep(.45,1.,age)); vec3 hot=mix(vec3(1.,.50,.16),uGlow,.35); vC=vec4(mix(col.rgb*1.5+hot*.12,hot*(.55+s.w*.7),smoothstep(0.,.5,age))*a*uManP.z,a); }`;
export const BODY_FRAG = `#version 300 es
precision mediump float; in vec4 vC; out vec4 o; void main(){ if(vC.a<.01) discard; float d=length(gl_PointCoord-.5)*2.; o=vec4(vC.rgb*smoothstep(1.,.25,d),0.); }`;
