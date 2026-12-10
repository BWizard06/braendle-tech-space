// Swarm shaders. One vertex shader places every particle from four figure slots:
// A and B are the journey pair (mixed by uMix), C and D the override pair (mixed by uOver), and
// uOverW blends the journey towards the override. Nothing is simulated: a particle's position is
// a pure function of the uniforms, so scrolling back plays every move backwards exactly.

// Simplex noise by Ian McEwan, Ashima Arts (MIT licence).
const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
`;

export const VERT = /* glsl */ `
attribute vec3 posA; attribute vec3 posB; attribute vec3 posC; attribute vec3 posD;
attribute vec2 nrmA; attribute vec2 nrmB; attribute vec2 nrmC; attribute vec2 nrmD;
attribute vec4 colA; attribute vec4 colB; attribute vec4 colC; attribute vec4 colD;
attribute vec4 aRand;
// position.x (declared by three) is not a position: it is the grain's index in the figure
// file, 0..1 (arrival order). See swarm.ts.

uniform vec3 uMin[4];
uniform vec3 uExt[4];
uniform mat4 uModel[4];
uniform vec3 uCenter[4];
uniform vec4 uLook[4];     // pointSize, solid, orbit, pulse
uniform vec2 uOrbit[4];    // orbit only where r >= x and |y| <= y
uniform float uGain[4];    // brightness per figure
uniform float uMix;
uniform float uOver;
uniform float uOverW;
uniform vec4 uTravA[3];    // stagger, noise, spiral, burst   (0 journey, 1 override pair, 2 override in/out)
uniform vec4 uTravB[3];    // stagger mode, sag, glow, ember
uniform float uTime;
uniform float uPass;       // 0 solid grains, 1 glow
uniform float uSize;       // grain diameter in world units
uniform float uPx;         // pixels per world unit at distance 1
uniform float uBreath;
uniform float uDrift;
uniform float uTurbFreq;
uniform float uShade;
uniform float uExposure;
uniform float uHalo;
uniform float uSand;
uniform float uFlightSand;
uniform float uPulseSpeed;
uniform float uTwinkle;
uniform vec3 uAccent;
uniform vec3 uLightDir;
uniform vec3 uRayO;
uniform vec3 uRayD;
uniform float uRayR;
uniform float uRayF;
uniform vec4 uTrail[6];    // xyz world point, w strength
uniform vec4 uShock[4];    // xyz origin, w age in seconds (negative = off)
uniform float uShockS[4];
uniform float uReveal;     // 0..1 global presence (fades the whole swarm in)
uniform vec4 uFlash;       // x position along aux (0..1.3, negative = off), y strength
uniform vec4 uSink;        // xyz world point, w amount 0..1: the swarm is drawn into it
uniform vec3 uSinkAxis;
uniform vec2 uHave[4];     // per slot: x loaded share (compared to position.x), y 1 / pop-in rim width

varying vec3 vCol;
varying float vAlpha;

${NOISE}

// 0 for a grain not loaded yet, rising to 1 while the rim passes over it; 1 for complete figures.
float arrived(vec2 h){ return clamp((h.x-position.x)*h.y,0.0,1.0); }
// 0 -> 1 with a small overshoot.
float pop(float s){ float t=s-1.0; return 1.0+3.2*t*t*t+2.2*t*t; }

vec3 octDecode(vec2 e){
  e=e*2.0-1.0;
  vec3 v=vec3(e.xy,1.0-abs(e.x)-abs(e.y));
  float t=max(-v.z,0.0);
  v.x+=v.x>=0.0?-t:t;
  v.y+=v.y>=0.0?-t:t;
  return normalize(v);
}

vec3 place(vec3 q, vec3 mn, vec3 ext, mat4 model, float orbit, vec2 lim){
  vec3 l=mn+q*ext;
  // Disks turn faster towards their centre. Points off the disk (a ring that faces the viewer) stay.
  float r=length(l.xz);
  float a=uTime*0.22*orbit/(0.12+pow(r,1.5))*step(lim.x,r)*step(abs(l.y),lim.y);
  float c=cos(a),s=sin(a);
  l.xz=vec2(l.x*c-l.z*s,l.x*s+l.z*c);
  l*=1.0+uBreath*0.012*sin(uTime*0.7+aRand.x*1.3);
  return (model*vec4(l,1.0)).xyz;
}

float delayOf(float mode, vec3 pf, vec3 cf, float aux){
  float r=aRand.x;
  if(mode<0.5) return r;
  vec3 d=pf-cf;
  if(mode<1.5) return clamp(d.x*0.45+0.5,0.0,1.0)*0.85+r*0.15;
  if(mode<2.5) return clamp(d.y*0.45+0.5,0.0,1.0)*0.85+r*0.15;
  if(mode<3.5) return clamp(length(d)/1.3,0.0,1.0)*0.85+r*0.15;
  return aux*0.85+r*0.15;
}

vec3 travel(vec3 pf, vec3 pt, vec3 cf, vec3 ct, float m, vec4 ta, vec4 tb, float aux, vec3 turb, out float e, out float arc){
  float d=delayOf(tb.x,pf,cf,aux);
  float s=clamp(ta.x,0.0,0.9);
  float t=clamp((m-d*s)/(1.0-s),0.0,1.0);
  e=t*t*t*(t*(t*6.0-15.0)+10.0);
  arc=sin(3.14159265*e);
  vec3 c=mix(cf,ct,e);
  vec3 rel=mix(pf,pt,e)-c;
  float ang=ta.z*arc*6.2831853*(0.55+0.45*aRand.z);
  float cs=cos(ang),sn=sin(ang);
  rel=vec3(rel.x*cs-rel.z*sn,rel.y,rel.x*sn+rel.z*cs);
  rel*=1.0+ta.w*arc*(0.4+0.9*aRand.w);
  vec3 p=c+rel+turb*ta.y*arc*(0.35+0.9*aRand.y);
  p.y-=tb.y*arc*(0.3+aRand.w);
  return p;
}

void main(){
  vec3 pa=place(posA,uMin[0],uExt[0],uModel[0],uLook[0].z,uOrbit[0]);
  vec3 pb=place(posB,uMin[1],uExt[1],uModel[1],uLook[1].z,uOrbit[1]);
  vec3 pc=place(posC,uMin[2],uExt[2],uModel[2],uLook[2].z,uOrbit[2]);
  vec3 pd=place(posD,uMin[3],uExt[3],uModel[3],uLook[3].z,uOrbit[3]);

  // If a grain is not loaded in one figure of a pair, use its position in the other.
  float sA=arrived(uHave[0]),sB=arrived(uHave[1]),sC=arrived(uHave[2]),sD=arrived(uHave[3]);
  if(sB<=0.0) pb=pa; else if(sA<=0.0) pa=pb;
  if(sD<=0.0) pd=pc; else if(sC<=0.0) pc=pd;

  vec3 rough=mix(mix(pa,pb,uMix),mix(pc,pd,uOver),uOverW);
  vec3 seed=rough*uTurbFreq+aRand.xyz*1.7;
  float tt=uTime*0.11;
  vec3 turb=vec3(snoise(seed+vec3(tt,0.0,0.0)),snoise(seed+vec3(31.7,tt,5.1)),snoise(seed+vec3(7.3,19.1,tt)));

  float e1,e2,e3,a1,a2,a3;
  float auxAB=mix(colA.a,colB.a,uMix);
  float auxCD=mix(colC.a,colD.a,uOver);
  vec3 p1=travel(pa,pb,uCenter[0],uCenter[1],uMix,uTravA[0],uTravB[0],auxAB,turb,e1,a1);
  vec3 p2=travel(pc,pd,uCenter[2],uCenter[3],uOver,uTravA[1],uTravB[1],auxCD,turb,e2,a2);
  // Same fallback between journey and override.
  float hAB=mix(sA,sB,e1);
  float hCD=mix(sC,sD,e2);
  if(hCD<=0.0) p2=p1; else if(hAB<=0.0) p1=p2;
  vec3 c1=mix(uCenter[0],uCenter[1],e1);
  vec3 c2=mix(uCenter[2],uCenter[3],e2);
  vec3 p=travel(p1,p2,c1,c2,uOverW,uTravA[2],uTravB[2],mix(auxAB,auxCD,uOverW),turb,e3,a3);

  float flight=clamp(a1*(1.0-e3)+a2*e3+a3,0.0,1.0);
  float glowAmt=a1*(1.0-e3)*uTravB[0].z+a2*e3*uTravB[1].z+a3*uTravB[2].z;
  float ember=a1*(1.0-e3)*uTravB[0].w+a2*e3*uTravB[1].w+a3*uTravB[2].w;

  // Idle drift, faded out while in flight.
  p+=turb*uDrift*0.02*(0.4+aRand.z)*(1.0-flight);

  // Pointer: push grains away from the pointer ray and its recent trail.
  vec3 rel=p-uRayO;
  vec3 off=rel-uRayD*dot(rel,uRayD);
  float dist=length(off);
  float f=exp(-dist*dist/(uRayR*uRayR))*uRayF;
  p+=(off/(dist+1e-4))*f*(0.5+aRand.y)+uRayD*f*0.35;
  float stir=f;
  for(int k=0;k<6;k++){
    vec3 d=p-uTrail[k].xyz;
    float g=exp(-dot(d,d)/(uRayR*uRayR*1.6))*uTrail[k].w;
    p+=normalize(d+vec3(1e-4))*g*uRayF*0.55+turb*g*0.05;
    stir+=g*0.5;
  }
  // Click: an expanding shock ring.
  for(int k=0;k<4;k++){
    float age=uShock[k].w;
    if(age>=0.0){
      vec3 d=p-uShock[k].xyz;
      float dl=length(d);
      float ring=exp(-pow((dl-age*2.4)/0.2,2.0))*exp(-age*1.5)*uShockS[k];
      p+=(d/(dl+1e-4))*ring*0.22;
      stir+=ring;
    }
  }

  // Sink: each grain spirals into uSink (Rodrigues rotation), staggered by aRand.x.
  float sunk=0.0;
  if(uSink.w>0.0){
    float st=clamp(uSink.w*1.7-aRand.x*0.7,0.0,1.0);
    sunk=st*st*(3.0-2.0*st);
    vec3 r0=p-uSink.xyz;
    vec3 ax=normalize(uSinkAxis);
    float sa=sunk*sunk*7.0*(0.6+0.8*aRand.y);
    vec3 rr=r0*cos(sa)+cross(ax,r0)*sin(sa)+ax*dot(ax,r0)*(1.0-cos(sa));
    p=uSink.xyz+rr*pow(1.0-sunk,1.6);
    stir+=sunk*(1.0-sunk)*2.0;
  }

  // Grain presence: pop-in state of each figure, weighted by how far the grain travelled to it.
  float pres=mix(mix(pop(sA),pop(sB),e1),mix(pop(sC),pop(sD),e2),e3);
  // Brief highlight while popping in.
  float born=4.0*mix(mix(sA*(1.0-sA),sB*(1.0-sB),e1),mix(sC*(1.0-sC),sD*(1.0-sD),e2),e3);
  // Never take look or colour from an unloaded point (k = e for complete figures).
  float k1=sB<=0.0?0.0:(sA<=0.0?1.0:e1);
  float k2=sD<=0.0?0.0:(sC<=0.0?1.0:e2);
  float k3=hCD<=0.0?0.0:(hAB<=0.0?1.0:e3);

  vec4 look=mix(mix(uLook[0],uLook[1],k1),mix(uLook[2],uLook[3],k2),k3);
  vec4 col=mix(mix(colA,colB,k1),mix(colC,colD,k2),k3);
  vec3 n=normalize(mix(
    mix(mat3(uModel[0])*octDecode(nrmA),mat3(uModel[1])*octDecode(nrmB),k1),
    mix(mat3(uModel[2])*octDecode(nrmC),mat3(uModel[3])*octDecode(nrmD),k2),k3)+vec3(1e-4));

  float solidW=look.y*(1.0-uFlightSand*flight);
  float isSolid=step(aRand.w,solidW);

  vec3 c=pow(col.rgb,vec3(2.2));
  c*=mix(mix(uGain[0],uGain[1],k1),mix(uGain[2],uGain[3],k2),k3);
  float lam=max(dot(n,uLightDir),0.0);
  c*=mix(1.0,0.38+0.8*lam,uShade*look.y);
  // Per-grain brightness jitter, so a closed surface still reads as grains.
  c*=mix(1.0,0.8+0.34*aRand.y,look.y);
  // Repeating light band along aux.
  float ph=fract(col.a*1.5-uTime*uPulseSpeed+aRand.x*0.03);
  float band=smoothstep(0.0,0.05,ph)*smoothstep(0.16,0.05,ph);
  c+=uAccent*band*look.w*0.9;
  // One-off flash along aux (Swarm.flash).
  float fl=exp(-pow((col.a-uFlash.x)/0.07,2.0))*uFlash.y*step(0.0,uFlash.x);
  c+=(uAccent*0.8+c*1.5)*fl;
  c=mix(c,uAccent*(0.6+0.6*aRand.y),clamp(ember*0.55,0.0,0.85));
  float tw=1.0-uTwinkle*(1.0-look.y)*(0.5+0.5*sin(uTime*(0.8+aRand.z*2.6)+aRand.x*40.0));
  c*=uExposure*tw*(1.0+glowAmt*0.9+stir*1.4+born*1.2);

  vec4 mv=viewMatrix*vec4(p,1.0);
  float px=uSize*look.x*(0.8+0.4*aRand.y)*uPx/max(0.001,-mv.z)*pres;
  float show=uReveal*step(aRand.z,uReveal*1.0001)*(1.0-smoothstep(0.82,1.0,sunk));

  if(uPass<0.5){
    gl_PointSize=clamp(px,1.0,48.0)*isSolid*show;
    vAlpha=1.0;
    gl_Position=(isSolid*show>0.5&&pres>0.02)?projectionMatrix*mv:vec4(2.0,2.0,2.0,1.0);
  }else{
    float halo=mix(uSand,uHalo,isSolid);
    float near=smoothstep(0.6,2.6,-mv.z);
    gl_PointSize=clamp(px*mix(2.2,3.2,isSolid)*(1.0+glowAmt*0.5+fl*0.8+born*0.5),1.5,56.0);
    vAlpha=halo*(0.55+0.45*aRand.x)*show*min(pres,1.0)*near;
    gl_Position=show*pres>0.0?projectionMatrix*mv:vec4(2.0,2.0,2.0,1.0);
  }
  vCol=c;
}
`;

export const FRAG = /* glsl */ `
precision highp float;
uniform float uPass;
varying vec3 vCol;
varying float vAlpha;
void main(){
  vec2 q=gl_PointCoord*2.0-1.0;
  float r2=dot(q,q);
  if(uPass<0.5){
    if(r2>1.0) discard;
    gl_FragColor=vec4(vCol*(1.0-0.3*r2),1.0);
  }else{
    float a=exp(-r2*3.4)*vAlpha;
    if(a<0.004) discard;
    gl_FragColor=vec4(vCol*a,1.0);
  }
  #include <colorspace_fragment>
}
`;

export const SKY_VERT = /* glsl */ `
attribute vec4 aStar; // size, phase, speed, brightness
attribute vec3 aTint;
attribute vec3 aSeed; // 0..1 each: when the star appears, when it is drawn in, how far it turns on the way
uniform float uTime;
uniform float uPx;
uniform float uFade;
uniform float uShown;    // 0..1: how many of the stars are there
uniform vec4 uSink;      // xyz world point, w amount 0..1: the stars are drawn into it
uniform vec3 uSinkAxis;
varying vec3 vCol;
void main(){
  vec4 wp=modelMatrix*vec4(position,1.0);
  // Per-star pop-in with a small overshoot.
  float s=clamp((uShown*1.08-aSeed.x)/0.08,0.0,1.0);
  float t=s-1.0;
  float grow=1.0+3.2*t*t*t+2.2*t*t;
  // Sink: same spiral as the swarm; stateless, so lowering uSink.w reverses it exactly.
  float sunk=0.0;
  if(uSink.w>0.0){
    float st=clamp(uSink.w*1.7-aSeed.y*0.7,0.0,1.0);
    sunk=st*st*(3.0-2.0*st);
    vec3 r0=wp.xyz-uSink.xyz;
    vec3 ax=normalize(uSinkAxis);
    float sa=sunk*sunk*7.0*(0.6+0.8*aSeed.z);
    vec3 rr=r0*cos(sa)+cross(ax,r0)*sin(sa)+ax*dot(ax,r0)*(1.0-cos(sa));
    wp.xyz=uSink.xyz+rr*pow(1.0-sunk,1.6);
  }
  float there=1.0-smoothstep(0.82,1.0,sunk);
  float tw=0.7+0.3*sin(uTime*aStar.z+aStar.y);
  vCol=aTint*aStar.w*tw*uFade*min(grow,1.0)*there*(1.0+3.2*s*(1.0-s)+2.0*sunk*(1.0-sunk));
  gl_PointSize=max(1.0,aStar.x*uPx*grow*(1.0-0.45*sunk));
  gl_Position=(s>0.0&&there>0.0)?projectionMatrix*viewMatrix*wp:vec4(2.0,2.0,2.0,1.0);
}
`;

export const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vCol;
void main(){
  vec2 q=gl_PointCoord*2.0-1.0;
  float a=exp(-dot(q,q)*3.0);
  if(a<0.01) discard;
  gl_FragColor=vec4(vCol*a,1.0);
  #include <colorspace_fragment>
}
`;
