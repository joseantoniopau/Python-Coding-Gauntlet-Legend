/* GLSL for the HD-2D world. Original work, WebGL2, no dependencies.
 *
 * One lighting function (LIGHT) is shared by every surface, so a torch that
 * warms a wall also warms the hero standing beside it. That shared light is
 * most of what makes flat pixel art read as standing inside a real place. */

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;

const NOISE = `
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
// Smooth noise is looked up in a small tiling picture (gl.js noiseTexture): red
// is four octaves, green is one. Working it out per pixel was a third of a frame.
uniform highp sampler2D uNoiseT;
float vnoise(vec2 p){ return textureLod(uNoiseT,p*.015625,0.).g; }
float fbm(vec2 p){ return textureLod(uNoiseT,p*.015625,0.).r*.9375; }
`;

const FRAME = `
layout(std140) uniform Frame {
  mat4 uVP;          // camera
  mat4 uLightVP;     // sun shadow
  vec4 uEye;         // xyz, time
  vec4 uFocus;       // hero position, wind
  vec4 uSunDir;      // xyz towards the sun, shadow strength
  vec4 uSunCol;      // rgb, cloud-shadow amount
  vec4 uSky;         // rgb ambient from above, wetness
  vec4 uBounce;      // rgb ambient from below, snow cover
  vec4 uFog;         // rgb, density
  vec4 uMisc;        // light count, clip height, mirror flag, see-through radius
  vec4 uScreen;      // w, h, hero screen x, hero screen y
  vec4 uLPos[12];    // xyz, radius
  vec4 uLCol[12];    // rgb, unused
  mat4 uInvVP;       // clip back to world
  vec4 uSH[9];       // the region's painting as light: irradiance, order 2
  vec4 uCam;         // near, far, env strength, polish of the floor
};
#define uTime uEye.w
`;

const LIGHT = `
/* Image-based ambient. The nine numbers come from the region's own panorama, so
 * a figure in the ember mines is lit warm from below because the painting is. */
vec3 envDiffuse(vec3 n){
  vec3 s=uSH[0].rgb*.282095+uSH[1].rgb*(.488603*n.y)+uSH[2].rgb*(.488603*n.z)+uSH[3].rgb*(.488603*n.x)
    +uSH[4].rgb*(1.092548*n.x*n.y)+uSH[5].rgb*(1.092548*n.y*n.z)+uSH[6].rgb*(.315392*(3.*n.z*n.z-1.))
    +uSH[7].rgb*(1.092548*n.x*n.z)+uSH[8].rgb*(.546274*(n.x*n.x-n.y*n.y));
  return max(s,vec3(.05)); }
uniform sampler2DShadow uShadow;
uniform sampler2D uShadowZ;            // the same map, read as plain depth
const vec2 PD[12]=vec2[12](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598));
/* Contact-hardening: a shadow is crisp at a boot and soft at a treetop. */
float shadowAt(vec3 P, vec3 N){
  vec4 q = uLightVP*vec4(P+N*.05,1.); vec3 s=q.xyz*.5+.5;
  if(s.x<.01||s.y<.01||s.x>.99||s.y>.99||s.z>1.) return 1.;
  float z=s.z-.0012, an=6.2831*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))); mat2 R=mat2(cos(an),sin(an),-sin(an),cos(an));
  int tn=int(uLCol[0].w); float b=0.,n=0.; for(int i=0;i<12;i+=3){ float d=textureLod(uShadowZ,s.xy+R*PD[i]*.0065,0.).r; if(d<z-.0006){ b+=d; n+=1.; } }
  if(n<.5) return 1.;
  float w=clamp((z-b/n)*.20,.0006,.0060), r=0.; for(int i=0;i<12;i++){ if(i>=tn) break; r+=texture(uShadow,vec3(s.xy+R*PD[i]*w,z)); } r/=float(tn);
  vec2 e=smoothstep(vec2(.5),vec2(.42),abs(s.xy-.5));
  return mix(1.,r,uSunDir.w*e.x*e.y);
}
float cloudAt(vec3 P){ if(uSunCol.w<.01) return 1.;
  float c=fbm(P.xz*.075+vec2(uTime*.022,uTime*.009));
  return 1.-uSunCol.w*smoothstep(.42,.66,c);
}
vec3 pointLights(vec3 P, vec3 N, float wrap){
  vec3 s=vec3(0.); int n=int(uMisc.x);
  for(int i=0;i<12;i++){ if(i>=n) break;
    vec3 d=uLPos[i].xyz-P; float r=uLPos[i].w; float l2=dot(d,d);
    float a=clamp(1.-l2/(r*r),0.,1.); if(a<=0.) continue;
    float nd=clamp((dot(N,d*inversesqrt(l2+1e-4))+wrap)/(1.+wrap),0.,1.);
    s+=uLCol[i].rgb*(a*a*nd/(1.+l2*.35));
  }
  return s;
}
vec3 shade(vec3 albedo, vec3 N, vec3 P, float wrap){
  float nl=clamp((dot(N,uSunDir.xyz)+wrap)/(1.+wrap),0.,1.);
  vec3 sun=nl>0.?uSunCol.rgb*nl*shadowAt(P,N)*cloudAt(P):vec3(0.);
  vec3 amb=mix(uBounce.rgb,uSky.rgb,N.y*.5+.5)*mix(vec3(1.),envDiffuse(N),uCam.z);
  return albedo*(sun+amb+pointLights(P,N,wrap));
}
/* Physically based: roughness and reflectance per material, GGX highlights from
 * the sun and every lamp, light that soaks through leaves and thin cloth. */
float ggx(float nh,float r){ float a=r*r, d=nh*nh*(a*a-1.)+1.; return a*a/(3.1416*d*d+1e-5); }
vec3 pbr(vec3 al, vec3 N, vec3 P, float wrap, float rough, float f0, float ao, float sss){
  vec3 V=normalize(uEye.xyz-P), L=uSunDir.xyz;
  float nl=clamp((dot(N,L)+wrap)/(1.+wrap),0.,1.), nv=max(dot(N,V),.05), sh=nl>0.||sss>0.?shadowAt(P,N)*cloudAt(P):0.;
  vec3 H=normalize(L+V); float fr=f0+(1.-f0)*pow(1.-max(dot(H,V),0.),5.);
  vec3 sun=uSunCol.rgb*sh, spec=sun*min(ggx(max(dot(N,H),0.),rough),14.)*fr*nl/(4.*nv*max(nl,.2)+.2)*.9;
  vec3 amb=mix(uBounce.rgb,uSky.rgb,N.y*.5+.5)*mix(vec3(1.),envDiffuse(N),uCam.z)*ao;
  vec3 dif=sun*nl+amb;
  dif+=sun*sss*(pow(max(dot(-V,normalize(L+N*.35)),0.),2.5)*1.6+.28*clamp(-dot(N,L)+.4,0.,1.));   // through the leaf
  int n=int(uMisc.x); for(int i=0;i<12;i++){ if(i>=n) break; vec3 d=uLPos[i].xyz-P; float R=uLPos[i].w,l2=dot(d,d),a=clamp(1.-l2/(R*R),0.,1.); if(a<=0.) continue;
    d*=inversesqrt(l2+1e-4); float k=clamp((dot(N,d)+wrap)/(1.+wrap),0.,1.), at=a*a/(1.+l2*.35); vec3 h=normalize(d+V);
    dif+=uLCol[i].rgb*at*(k+sss*.35); spec+=uLCol[i].rgb*at*k*min(ggx(max(dot(N,h),0.),max(rough,.25)),8.)*f0*2.; }
  return al*dif+spec;
}
vec3 fogged(vec3 c, vec3 P){
  float behind=max(0.,uFocus.z-P.z-5.);
  float d=1.-exp(-uFog.w*(behind*.42+max(0.,distance(P.xz,uFocus.xz)-11.)*.25));
  float low=exp(-max(0.,P.y+.2)*1.5)*uFog.w*1.5*smoothstep(.4,.85,fbm(P.xz*.22+uTime*.05));
  return mix(c,uFog.rgb,clamp(d+low*.45,0.,.96));
}
// Keep the hero visible: whatever stands between him and the camera dissolves.
float bayer(vec2 p){ ivec2 i=ivec2(mod(p,4.)); int k=i.x+i.y*4;
  float m[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.); return (m[k]+.5)/16.; }
void seeThrough(vec3 P){
  if(uMisc.w<=0.||uMisc.z>.5||P.z<uFocus.z+.42) return;
  vec2 d=(gl_FragCoord.xy-uScreen.zw)/uMisc.w; d.y*=.82;
  float k=smoothstep(1.,.45,length(d))*.86;
  if(k>bayer(gl_FragCoord.xy)) discard;
}
void clipMirror(vec3 P){ if(uMisc.z>.5&&P.y<uMisc.y+.01) discard; }
`;

/* ---- ground, cliffs, houses: solid geometry ---- */
export const SOLID_VS = HEAD + FRAME + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec2 aUV;
layout(location=3) in vec4 aMat;   // layer, tint strength, emissive, ground flag
layout(location=4) in vec3 aTint;
out vec3 vP; out vec3 vN; out vec2 vUV; flat out vec4 vMat; out vec3 vTint;
void main(){ vP=aPos; vN=aNor; vUV=aUV; vMat=aMat; vTint=aTint;
  vec3 p=aPos; if(uMisc.z>.5) p.y=2.*uMisc.y-p.y;
  gl_Position=uVP*vec4(p,1.); }`;

/* The terrain: one small grid, instanced per tile, lifted by a heightmap. */
export const GROUND_VS = HEAD + FRAME + `
layout(location=0) in vec2 aQ; layout(location=1) in vec2 iTile;
uniform sampler2D uHeight; uniform vec4 uHRect;   // origin x, z, size x, z
out vec3 vP; out vec3 vN; out vec2 vUV; flat out vec4 vMat; out vec3 vTint;
void main(){ vec3 p=vec3(iTile.x+aQ.x,0.,iTile.y+aQ.y); p.y=textureLod(uHeight,(p.xz-uHRect.xy)/uHRect.zw,0.).r;
  vP=p; vN=vec3(0,1,0); vUV=vec2(0.); vMat=vec4(0,0,0,1); vTint=vec3(1.); gl_Position=uVP*vec4(p,1.); }`;

const TERRAIN = `
uniform sampler2D uHeight; uniform vec4 uHRect;
vec2 huv(vec2 p){ return (p-uHRect.xy)/uHRect.zw; }
vec3 terrainN(vec2 p){ float e=.11; vec4 h=vec4(texture(uHeight,huv(p-vec2(e,0))).r,texture(uHeight,huv(p+vec2(e,0))).r,texture(uHeight,huv(p-vec2(0,e))).r,texture(uHeight,huv(p+vec2(0,e))).r);
  return normalize(vec3(h.x-h.y,2.*e,h.z-h.w)); }
// Hollows gather shade and ridges catch light: the height against its own blur.
float hollow(vec2 p){ return clamp((textureLod(uHeight,huv(p),0.).r-textureLod(uHeight,huv(p),4.).r)*2.2,-.32,.22); }
`;

export const SOLID_FS = HEAD + FRAME + NOISE + LIGHT + TERRAIN + `
in vec3 vP; in vec3 vN; in vec2 vUV; flat in vec4 vMat; in vec3 vTint;
uniform sampler2D uGround;            // the autotiled map, painted by tiles.js
uniform sampler2D uClass;             // r water, g path, b stone, a sand
uniform sampler2D uMotif;             // the region's own algorithm, as light
uniform mediump sampler2DArray uMats; // HD material detail
uniform vec4 uMap;                    // w, h, motif on, detail strength
uniform float uGlow;                  // window light
out vec4 o;
// Ground and rock are stored as relief around mid-grey; the rest as colour.
float wS(vec4 k){ return k.b>.5?2.:k.g>.5?1.:0.; }
vec3 detail(vec2 uv,float l){ vec3 c=texture(uMats,vec3(uv,l)).rgb; return l>4.5?pow(c,vec3(2.2)):c; }
void main(){
  clipMirror(vP); if(vMat.w<.5) seeThrough(vP);
  vec3 N=normalize(vN), a, em=vec3(0.); float rough=.85,f0=.04,ao=1.;
  vec3 fx=dFdx(vP), fy=dFdy(vP); vec3 F=normalize(cross(fx,fy)); if(dot(F,uEye.xyz-vP)<0.) F=-F;
  if(vMat.w>.5){
    vec2 m=vP.xz/uMap.xy; vec2 cm=clamp(m,.002,.998);
    vec4 k=texture(uClass,cm);
    vec3 crisp=texture(uGround,cm).rgb, soft=textureLod(uGround,cm,2.6).rgb;
    float inside=step(0.,m.x)*step(0.,m.y)*step(m.x,1.)*step(m.y,1.);
    if(inside<.5) crisp=soft;
    vec2 uv=vP.xz*.25;
    // Parallax: the eye sees down between the cobbles.
    vec3 V=normalize(uEye.xyz-vP); vec2 pv=V.xz/max(V.y,.35)*.010; for(int i=0;i<3;i++){ float hh=dot(detail(uv,wS(k)),vec3(.333)); uv+=pv*(hh-.5)*.7; }
    // Detiled: two turns of the same sheet, traded by noise, so no grid repeats.
    float dt=smoothstep(.38,.62,vnoise(vP.xz*.31+5.)); mat2 rt=mat2(.80,.60,-.60,.80); vec2 u2=rt*uv*.83+.37;
    vec3 g=mix(detail(uv,0.),detail(u2,0.),dt), p=mix(detail(uv,1.),detail(u2,1.),dt), s=detail(uv,2.), d=mix(detail(uv,3.),detail(u2,3.),dt);
    float n=vnoise(vP.xz*2.3)*.5+.25;
    float wp=smoothstep(.35,.65,k.g+(n-.5)*.35), ws=smoothstep(.35,.65,k.b+(n-.5)*.3), wd=smoothstep(.35,.65,k.a+(n-.5)*.35);
    vec3 t=mix(mix(mix(g,p,wp),s,ws),d,wd);
    // The painted map keeps the colour and the coastline; the HD material
    // supplies the relief. Neither replaces the other.
    vec3 base=mix(soft,crisp,.3);
    // Roads were painted bright enough to read on a flat map; real dirt is duller.
    float bl=dot(base,vec3(.3,.6,.1)); base=mix(base,mix(vec3(bl),base,.62)*.86,wp);
    a=base*mix(vec3(1.),t*2.,uMap.w);
    a*=.84+.32*fbm(vP.xz*.35); a=mix(a,a*vec3(1.10,1.02,.80),smoothstep(.45,.75,fbm(vP.xz*.11+9.))*.55*(1.-ws));
    float e=.012; float h0=dot(t,vec3(.333));
    float hx=dot(mix(mix(detail(uv+vec2(e,0),0.),detail(uv+vec2(e,0),1.),wp),detail(uv+vec2(e,0),2.),ws),vec3(.333));
    float hz=dot(mix(mix(detail(uv+vec2(0,e),0.),detail(uv+vec2(0,e),1.),wp),detail(uv+vec2(0,e),2.),ws),vec3(.333));
    N=normalize(terrainN(vP.xz)+vec3(h0-hx,0.,h0-hz)*2.2*uMap.w);
    float hw=hollow(vP.xz); a*=1.+hw*.6; ao=clamp(1.+hw*1.4+(h0-.5)*.9,.35,1.15); rough=mix(.92,.62,ws)-.12*(h0-.4); f0=mix(.03,.05,ws);
    float damp=smoothstep(.12,-.08,vP.y)*step(.02,k.r+.02); rough=mix(rough,.3,max(damp*.7,uSky.w*.75)); f0=mix(f0,.06,uSky.w);
    float wet=smoothstep(-.02,-.3,vP.y);
    a=mix(a,mix(a,vec3(.36,.33,.24)*(.6+.8*h0),.75),smoothstep(.25,.7,k.r));
    a*=1.-.45*wet;
    if(uMap.z>.5&&inside>.5){ vec4 q=texture(uMotif,cm); em+=q.rgb*q.a*1.6; }
    // rain pools, snow settles
    float pud=uSky.w*smoothstep(.56,.70,fbm(vP.xz*.7+3.)-hollow(vP.xz)*.5);
    a*=1.-.35*uSky.w-.3*pud;
    a=mix(a,vec3(.86,.9,1.),uBounce.w*smoothstep(.3,.62,fbm(vP.xz*.9)+.12));
  } else {
    a=detail(vUV,vMat.x);
    float l=dot(a,vec3(.333));
    a=vMat.x<4.5?a*2.*vTint:a*vTint;
    N=normalize(mix(N,F,.75));
    float e=.01; float hx=dot(detail(vUV+vec2(e,0),vMat.x),vec3(.333)), hy=dot(detail(vUV+vec2(0,e),vMat.x),vec3(.333));
    vec3 T=normalize(cross(vec3(0,1,0),N)+vec3(1e-4,0,0)), B=cross(N,T);
    N=normalize(N+(T*(l-hx)+B*(l-hy))*2.1); ao=clamp(.62+l*1.1,.4,1.1); rough=vMat.x>4.5&&vMat.x<5.5?.52:vMat.x>7.5?.7:.82; f0=vMat.x>4.5&&vMat.x<5.5?.07:.04; rough=mix(rough,.28,uSky.w*.7);
    a*=mix(.55,1.,smoothstep(-.1,.75,vP.y));       // contact darkening at the foot
    if(N.y>.55) a=mix(a,vec3(.86,.9,1.),uBounce.w*.85);
    // Lit glass: the pack carries a mask of its own windows.
    if(vMat.z>0.) em+=vec3(1.,.56,.2)*texture(uMats,vec3(vUV,vMat.x)).a*vMat.z*uGlow;
  }
  vec3 c=pbr(a,N,vP,.10,rough,f0,ao,0.)+em;
  o=vec4(fogged(c,vP),1.);
}`;

/* THE GROUND, PAINTED ONCE. The relief, the blending of turf, dirt, stone and
 * sand, the detiling and the bump are the same every frame, and they were half
 * the cost of one: some twenty reads and seven layers of noise at every pixel.
 * BAKE_FS paints them into two pictures of the whole region when it loads, and
 * GROUND_FS lights those. Only what changes is worked out live. */
export const BAKE_FS = HEAD + NOISE + TERRAIN + `
in vec2 vUV; uniform sampler2D uGround, uClass; uniform mediump sampler2DArray uMats; uniform vec4 uMap;
layout(location=0) out vec4 oA; layout(location=1) out vec4 oB;
float wS(vec4 k){ return k.b>.5?2.:k.g>.5?1.:0.; }
vec3 detail(vec2 uv,float l){ return texture(uMats,vec3(uv,l)).rgb; }
void main(){
  vec2 P=uHRect.xy+vUV*uHRect.zw, m=P/uMap.xy, cm=clamp(m,.002,.998); float y=textureLod(uHeight,vUV,0.).r;
  vec4 k=texture(uClass,cm); vec3 crisp=textureLod(uGround,cm,0.).rgb, soft=textureLod(uGround,cm,2.6).rgb;
  float inside=step(0.,m.x)*step(0.,m.y)*step(m.x,1.)*step(m.y,1.); if(inside<.5) crisp=soft;
  vec2 uv=P*.25, pv=vec2(0.,1.19)*.010; for(int i=0;i<3;i++){ float hh=dot(detail(uv,wS(k)),vec3(.333)); uv+=pv*(hh-.5)*.7; }
  float dt=smoothstep(.38,.62,vnoise(P*.31+5.)); mat2 rt=mat2(.80,.60,-.60,.80); vec2 u2=rt*uv*.83+.37;
  vec3 g=mix(detail(uv,0.),detail(u2,0.),dt), p=mix(detail(uv,1.),detail(u2,1.),dt), s=detail(uv,2.), d=mix(detail(uv,3.),detail(u2,3.),dt);
  float n=vnoise(P*2.3)*.5+.25, wp=smoothstep(.35,.65,k.g+(n-.5)*.35), ws=smoothstep(.35,.65,k.b+(n-.5)*.3), wd=smoothstep(.35,.65,k.a+(n-.5)*.35);
  vec3 t=mix(mix(mix(g,p,wp),s,ws),d,wd), base=mix(soft,crisp,.3); float bl=dot(base,vec3(.3,.6,.1)); base=mix(base,mix(vec3(bl),base,.62)*.86,wp);
  vec3 a=base*mix(vec3(1.),t*2.,uMap.w); a*=.84+.32*fbm(P*.35); a=mix(a,a*vec3(1.10,1.02,.80),smoothstep(.45,.75,fbm(P*.11+9.))*.55*(1.-ws));
  float e=.012, h0=dot(t,vec3(.333));
  float hx=dot(mix(mix(detail(uv+vec2(e,0),0.),detail(uv+vec2(e,0),1.),wp),detail(uv+vec2(e,0),2.),ws),vec3(.333));
  float hz=dot(mix(mix(detail(uv+vec2(0,e),0.),detail(uv+vec2(0,e),1.),wp),detail(uv+vec2(0,e),2.),ws),vec3(.333));
  vec3 N=normalize(terrainN(P)+vec3(h0-hx,0.,h0-hz)*2.2*uMap.w); float hw=hollow(P); a*=1.+hw*.6;
  float ao=clamp(1.+hw*1.4+(h0-.5)*.9,.35,1.15), rough=mix(.92,.62,ws)-.12*(h0-.4), damp=smoothstep(.12,-.08,y)*step(.02,k.r+.02);
  rough=mix(rough,.3,damp*.7); a=mix(a,mix(a,vec3(.36,.33,.24)*(.6+.8*h0),.75),smoothstep(.25,.7,k.r)); a*=1.-.45*smoothstep(-.02,-.3,y);
  oA=vec4(sqrt(clamp(a,0.,1.)),1.); oB=vec4(N.xz*.5+.5,ao*.8,rough);
}`;
export const GROUND_FS = HEAD + FRAME + NOISE + LIGHT + TERRAIN + `
in vec3 vP; uniform sampler2D uBakeA, uBakeB, uMotif; uniform vec4 uMap; out vec4 o;
void main(){
  vec2 u=huv(vP.xz); vec4 A=texture(uBakeA,u), B=texture(uBakeB,u); vec3 a=A.rgb*A.rgb, em=vec3(0.); vec2 q=B.xy*2.-1.;
  vec3 N=vec3(q.x,sqrt(max(.05,1.-dot(q,q))),q.y); float ao=B.z*1.25, rough=mix(B.w,.3,uSky.w*.75);
  if(uMap.z>.5){ vec2 m=vP.xz/uMap.xy; if(all(greaterThan(m,vec2(0.)))&&all(lessThan(m,vec2(1.)))){ vec4 g=texture(uMotif,m); em=g.rgb*g.a*1.6; } }
  if(uSky.w>.01) a*=1.-.35*uSky.w-.3*uSky.w*smoothstep(.56,.70,fbm(vP.xz*.7+3.)-hollow(vP.xz)*.5);
  if(uBounce.w>.01) a=mix(a,vec3(.86,.9,1.),uBounce.w*smoothstep(.3,.62,fbm(vP.xz*.9)+.12));
  o=vec4(fogged(pbr(a,N,vP,.10,rough,mix(.035,.06,uSky.w),ao,0.)+em,vP),1.);
}`;

/* ---- pixel-art billboards: trees, grass, creatures, people ---- */
const BILL_ATTR = `
layout(location=0) in vec2 aQ;
layout(location=1) in vec4 iPos;   // foot xyz, sway
layout(location=2) in vec4 iSize;  // w, h, foot offset, mirror
layout(location=3) in vec4 iUV;
layout(location=4) in vec4 iTint;  // rgb, emissive
`;
const SWAY = `
float swayAt(vec3 p,float y,float k){
  float g=sin(uTime*1.7+p.x*.8+p.z*.45)+.5*sin(uTime*3.9+p.x*2.1+p.z);
  return g*.045*k*uFocus.w*y*y; }
`;
export const BILL_VS = HEAD + FRAME + SWAY + BILL_ATTR + `
out vec3 vP; out vec2 vUV; out vec2 vQ; flat out vec4 vRect; out vec4 vTint; flat out float vFade; flat out float vTall;
void main(){ vTall=iSize.y;
  vec3 p=iPos.xyz; float y=aQ.y*iSize.y, w=iSize.x, sw=max(iPos.w,0.);
  // A negative sway is a living thing's phase: it breathes instead of blowing.
  if(iPos.w<0.){ float b=sin(uTime*2.1-iPos.w*7.); y*=1.+b*.014; w*=1.-b*.009; p.x+=sin(uTime*1.3-iPos.w*5.)*.016*y*aQ.y; }
  p.x+=(aQ.x-.5)*w+swayAt(iPos.xyz,y,sw);
  p.y+=y-iSize.z;
  // tall grass leans away from the walker
  if(iPos.w>1.5){ vec2 d=iPos.xz-uFocus.xz; float l=length(d); p.xz+=d/(l+.05)*smoothstep(.9,.1,l)*.35*aQ.y; }
  vP=p; vQ=aQ; vTint=iTint; vRect=iUV;
  float u=iSize.w>=1.?1.-aQ.x:aQ.x; vFade=fract(iSize.w);
  vUV=mix(iUV.xy,iUV.zw,vec2(u,1.-aQ.y));
  if(uMisc.z>.5) p.y=2.*uMisc.y-p.y;
  gl_Position=uVP*vec4(p,1.);
}`;
/* ---- the living: a warped mesh per figure instead of a card ----
 *
 * One vertex function gives every body plan its own movement. The paintings are
 * all seen from the side facing left, so `c.x<0` is always the head end. The
 * soles (q.y=0) stay put unless the creature is off the ground. */
export const WARP = `
vec2 warp(vec2 q,int k,float t,float mv,float act,float hurt){
  vec2 c=vec2(q.x-.5,q.y), o=vec2(0.); float y=q.y,y2=y*y, b=sin(t*2.1);
  if(k==1){                                   // wings: the tips travel, the body answers
    float w=smoothstep(.10,.5,abs(c.x))*smoothstep(.15,.5,y), f=sin(t*(6.+3.*mv));
    o.y+=w*w*f*.21-f*.028; o.x-=sign(c.x)*w*w*(.5+.5*f)*.07; }
  else if(k==2){                              // four legs
    float leg=smoothstep(.34,.0,y), ph=t*9.5+(c.x>0.?3.1416:0.)+floor(q.x*9.)*1.6;
    o.x+=sin(ph)*leg*.055*mv; o.y+=max(0.,cos(ph))*leg*.05*mv+abs(sin(t*9.5))*.03*mv*(1.-leg);
    o.y+=b*.012*smoothstep(.2,.6,y); o.y+=sin(t*1.7+.6)*.016*smoothstep(-.12,-.42,c.x)*smoothstep(.3,.6,y);
    o.y+=sin(t*3.1-c.x*7.)*.035*smoothstep(.26,.5,c.x)*smoothstep(.25,.6,y); }
  else if(k==3){                              // coils
    o.x+=sin(t*2.2+y*4.6)*.05*y; o.y+=sin(t*2.2+c.x*6.)*.012*smoothstep(.05,.3,y); o.x+=sin(t*7.+c.x*14.)*.012*mv; }
  else if(k==4){                              // cloth and smoke
    float h=1.-y; o.x+=sin(t*1.9+q.x*7.+y*3.)*.040*h*h+sin(t*.9)*.012*y; o.y+=sin(t*1.3)*.022+sin(t*2.6+q.x*11.)*.020*h*h; }
  else if(k==5){                              // weight
    float s=smoothstep(.35,.7,y)*(1.-smoothstep(.85,1.,y)); o.x+=c.x*(.5+.5*sin(t*1.35))*.045*s; o.y+=sin(t*1.35)*.012*y;
    o.x+=sin(t*4.6)*.016*y*mv; o.y+=abs(sin(t*4.6))*.018*mv; o.y+=sin(t*1.35+1.2)*.018*smoothstep(.28,.5,abs(c.x))*smoothstep(.6,.3,y); }
  else if(k==6){                              // a swarm turns about its own middle
    vec2 m=vec2(c.x,y-.5); float r=length(m), a=sin(t*1.1)*.10+.05*sin(t*3.1+r*9.); o+=vec2(m.x*cos(a)-m.y*sin(a),m.x*sin(a)+m.y*cos(a))-m; o.y+=sin(t*1.8)*.03; o+=m*sin(t*2.7+atan(m.y,m.x)*3.)*.05; }
  else if(k==7){ o.x+=(sin(t*1.5)+.4*sin(t*3.7+y*4.))*.055*y2; o.y+=sin(t*3.+q.x*9.)*.014*smoothstep(.2,.5,abs(c.x)); }
  else if(k==8){ }                            // wood and stone stand still
  else {                                      // two legs, a chest that breathes, cloth that lags
    o.y+=b*.011*y; o.x+=c.x*b*.012*smoothstep(.3,.6,y); o.x+=sin(t*1.25)*.008*y;
    float hem=smoothstep(.55,.15,y)*smoothstep(.16,.45,abs(c.x)); o.x+=(sin(t*2.7+y*5.)*.022+mv*(.03+.02*sin(t*9.)))*hem; }
  // act: below zero is the wind-up, above it the blow. Everyone faces -x here.
  float fw=max(act,0.), bk=max(-act,0.);
  o.x+=-fw*(.10+.34*y2)+bk*(.05+.20*y2); o.y+=-fw*.07*y-bk*.06*y; o.x+=c.x*bk*.06;
  o.x+=hurt*(.05+.20*y2)+sin(hurt*40.)*.012*hurt; o.y-=hurt*.05*y;
  return o; }
`;
const CAST_ATTR = BILL_ATTR + `layout(location=5) in vec4 iAct;   // body plan, gait, blow, hurt
`;
export const CAST_VS = HEAD + FRAME + WARP + CAST_ATTR + `
out vec3 vP; out vec2 vUV; out vec2 vQ; flat out vec4 vRect; out vec4 vTint; flat out float vFade; flat out float vTall;
void main(){ vec3 p=iPos.xyz; float fl=iSize.w>=1.?-1.:1.;
  vec2 o=warp(aQ,int(iAct.x+.5),uTime+iPos.w*9.,iAct.y,iAct.z,iAct.w)*iSize.y; o.x*=fl;
  p.x+=(aQ.x-.5)*iSize.x*fl+o.x; p.y+=aQ.y*iSize.y+o.y-iSize.z; p.z+=.02;
  vP=p; vQ=vec2(fl<0.?1.-aQ.x:aQ.x,aQ.y); vTint=iTint; vRect=iUV; vTall=0.; vFade=fract(iSize.w); vUV=mix(iUV.xy,iUV.zw,vec2(aQ.x,1.-aQ.y));
  gl_Position=uVP*vec4(p,1.); }`;
export const CAST_SH_VS = HEAD + FRAME + WARP + CAST_ATTR + `
out vec2 vUV;
void main(){ vec2 s=normalize(vec2(-uSunDir.z,uSunDir.x)+1e-4); if(s.x<0.) s=-s; vec3 p=iPos.xyz; float fl=iSize.w>=1.?-1.:1.;
  vec2 o=warp(aQ,int(iAct.x+.5),uTime+iPos.w*9.,iAct.y,iAct.z,iAct.w)*iSize.y; o.x*=fl;
  p.xz+=s*((aQ.x-.5)*iSize.x*fl+o.x); p.y+=aQ.y*iSize.y+o.y-iSize.z; vUV=mix(iUV.xy,iUV.zw,vec2(aQ.x,1.-aQ.y)); gl_Position=uLightVP*vec4(p,1.); }`;

export const BILL_FS = HEAD + FRAME + NOISE + LIGHT + `
in vec3 vP; in vec2 vUV; in vec2 vQ; flat in vec4 vRect; in vec4 vTint; flat in float vFade; flat in float vTall;
uniform sampler2D uTex; uniform float uSee; out vec4 o;
void main(){
  clipMirror(vP); if(uSee>.5&&vTall>1.3) seeThrough(vP);   // grass never hides anybody
  vec2 ts=vec2(textureSize(uTex,0));
  vec4 t=texture(uTex,vUV); if(t.a<.5||vFade>bayer(gl_FragCoord.xy)) discard;
  vec3 a=t.rgb*vTint.rgb;
  // A flat sprite gets a rounded body, relief read out of its own shading, and
  // one hard pixel of rim where its outline faces the light.
  float l0=dot(t.rgb,vec3(.333)); vec2 g2=vec2(dot(texture(uTex,vUV+vec2(1.,0.)/ts).rgb,vec3(.333)),dot(texture(uTex,vUV+vec2(0.,1.)/ts).rgb,vec3(.333)));
  vec3 N=normalize(vec3((vQ.x-.5)*1.5+(l0-g2.x)*1.3,.35+vQ.y*.75-(l0-g2.y)*1.3,.8));
  vec2 dir=vec2(sign(uSunDir.x),-1.)/ts;
  vec2 q=clamp(vUV+dir,min(vRect.xy,vRect.zw)+.25/ts,max(vRect.xy,vRect.zw)-.25/ts);
  float edge=1.-step(.5,texture(uTex,q).a);
  vec3 c=pbr(a,N,vP,.55,.72,.035,.55+.45*smoothstep(0.,.35,vQ.y),uSee>.5?.75:.16);
  if(edge>.5) c+=a*(uSunCol.rgb*.55*shadowAt(vP,vec3(0,1,0))+pointLights(vP,vec3(0,.6,.8),1.)*.5);
  c*=mix(.62,1.,smoothstep(0.,.22,vQ.y));
  c=mix(c,vec3(.86,.9,1.)*(uSky.rgb+uSunCol.rgb*.5),uBounce.w*edge*.8);
  // Emissive map, derived: only the hot, saturated pixels of a glowing thing glow.
  float mx=max(t.r,max(t.g,t.b)), sat=mx-min(t.r,min(t.g,t.b)); c+=a*(vTint.w*.35+vTint.w*7.*smoothstep(.22,.75,sat)*smoothstep(.35,.9,mx))*(.88+.12*sin(uTime*5.+vP.x*3.));
  o=vec4(fogged(c,vP),1.);
}`;

/* ---- shadow map ---- */
export const SOLID_SH_VS = HEAD + FRAME + `
layout(location=0) in vec3 aPos; void main(){ gl_Position=uLightVP*vec4(aPos,1.); }`;
export const BILL_SH_VS = HEAD + FRAME + SWAY + BILL_ATTR + `
out vec2 vUV;
void main(){
  // Cast the shadow of a card that faces the sun, so it has a body.
  vec2 s=normalize(vec2(-uSunDir.z,uSunDir.x)+1e-4); if(s.x<0.) s=-s;
  vec3 p=iPos.xyz; float y=aQ.y*iSize.y;
  p.xz+=s*((aQ.x-.5)*iSize.x+swayAt(iPos.xyz,y,max(iPos.w,0.))); p.y+=y-iSize.z;
  float u=iSize.w>=1.?1.-aQ.x:aQ.x; vUV=mix(iUV.xy,iUV.zw,vec2(u,1.-aQ.y));
  gl_Position=uLightVP*vec4(p,1.);
}`;
export const SOLID_SH_FS = HEAD + `void main(){}`;
export const BILL_SH_FS = HEAD + `in vec2 vUV; uniform sampler2D uTex; void main(){ if(texture(uTex,vUV).a<.5) discard; }`;

/* ---- water, lava, falls ---- */
export const WATER_VS = HEAD + FRAME + `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aUVK; // u, v, kind
out vec3 vP; out vec3 vK; out vec4 vC;
void main(){ vP=aPos; vK=aUVK; gl_Position=uVP*vec4(aPos,1.); vC=gl_Position; }`;
/* Screen-space reflections, marched through the opaque picture and its depth.
 * A ray that leaves the screen falls back to the panorama, so it is never a hole. */
const SSR = `
uniform sampler2D uOpaque, uDepth, uEnv; uniform float uSSR;
float viewZ(float d){ return 2.*uCam.x*uCam.y/(uCam.y+uCam.x-(d*2.-1.)*(uCam.y-uCam.x)); }
vec3 envSpec(vec3 r,float l){ return textureLod(uEnv,vec2(atan(r.x,-r.z)*.1591549+.5,.5-asin(clamp(r.y,-1.,1.))*.3183099),l).rgb*(uSky.rgb*1.6+uSunCol.rgb*.12); }
vec3 reflectAt(vec3 P,vec3 N,vec3 V,float rough){
  vec3 R=reflect(-V,N); R.y=abs(R.y); vec3 env=envSpec(R,rough*4.);
  if(uSSR<.5) return env;
  float t=.12+.12*hash12(gl_FragCoord.xy), st=.16; vec3 hit=env; float k=0.;
  for(int i=0;i<30;i++){
    vec4 q=uVP*vec4(P+R*t,1.); vec2 u=q.xy/q.w*.5+.5; if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) break;
    float z=viewZ(textureLod(uDepth,u,0.).r), d=q.w-z;
    if(d>.0&&d<st*2.2+.25){
      float a=t-st,b=t; for(int j=0;j<4;j++){ float m=(a+b)*.5; q=uVP*vec4(P+R*m,1.); u=q.xy/q.w*.5+.5; if(q.w>viewZ(textureLod(uDepth,u,0.).r)) b=m; else a=m; }
      vec2 e=smoothstep(vec2(0.),vec2(.09),u)*smoothstep(vec2(0.),vec2(.09),1.-u); k=e.x*e.y*(1.-smoothstep(7.,13.,t)); hit=textureLod(uOpaque,u,0.).rgb; break; }
    t+=st; st*=1.09; }
  return mix(env,hit,k);
}
`;
export const WATER_FS = HEAD + FRAME + NOISE + LIGHT + SSR + `
in vec3 vP; in vec3 vK; in vec4 vC;
uniform sampler2D uClass; uniform vec4 uMap; uniform vec4 uWater;
out vec4 o;
void main(){
  vec2 px=floor(vP.xz*16.)/16.;           // the surface moves on the pixel grid
  float t=uTime;
  if(vK.z>1.5){                            // a waterfall
    vec2 q=vec2(floor(vK.x*16.)/16.,floor(vK.y*16.)/16.);
    float s=vnoise(vec2(q.x*5.,q.y*1.4+t*4.2))*.6+vnoise(vec2(q.x*11.,q.y*3.+t*6.5))*.4;
    float foam=smoothstep(.5,.75,s)+smoothstep(.35,0.,vK.y)*.6;
    vec3 c=mix(uWater.rgb*.9,vec3(.85,.95,1.),clamp(foam,0.,1.));
    c=shade(c,normalize(vec3(0,.4,1)),vP,.5)+c*.08;
    o=vec4(fogged(c,vP),.88); return;
  }
  if(vK.z>.5){                             // lava
    float n=fbm(px*1.1+vec2(t*.09,t*.05)), m=fbm(px*2.4-vec2(t*.12,-t*.07)+n*1.4);
    float crack=smoothstep(.36,.62,m);
    vec3 c=mix(vec3(.10,.03,.02),mix(vec3(1.5,.34,.05),vec3(2.6,1.35,.32),smoothstep(.6,.8,m)),crack);
    o=vec4(fogged(c*(1.+.15*sin(t*1.3+px.x)),vP),1.); return;
  }
  float w=texture(uClass,vP.xz/uMap.xy).r;
  vec2 g=vec2(vnoise(px*2.2+vec2(t*.55,t*.2))-.5,vnoise(px*2.2+vec2(-t*.35,t*.5)+9.)-.5);
  g+=.5*vec2(vnoise(px*5.+t*.9)-.5,vnoise(px*5.-t*.8+4.)-.5);
  vec3 N=normalize(vec3(g.x*.55,1.,g.y*.55)), V=normalize(uEye.xyz-vP);
  vec3 refl=reflectAt(vP,normalize(vec3(g.x*.10,1.,g.y*.16)),V,0.);
  float fr=.16+.84*pow(1.-max(dot(N,V),0.),4.);
  float deep=smoothstep(.45,.98,w);
  vec3 body=uWater.rgb*mix(1.25,.55,deep);
  vec3 c=shade(body,N,vP,.3);
  c=mix(c,refl,clamp(fr*.95+.1,0.,.8));
  vec3 H=normalize(V+uSunDir.xyz); float sp=pow(max(dot(normalize(vec3(g.x*1.7,1.,g.y*1.7)),H),0.),90.);
  c+=uSunCol.rgb*step(.5,sp)*1.2*shadowAt(vP,vec3(0,1,0));
  c+=pointLights(vP,N,.8)*.28*step(.56,vnoise(px*7.+t*1.5));
  // foam: two broken lines drifting in to the shore
  float e=1.-smoothstep(.30,.86,w);
  float l=sin(e*15.-t*1.7+vnoise(px*3.)*3.2);
  float foam=smoothstep(.55,.95,l)*smoothstep(.05,.3,e)+smoothstep(.72,.95,e+.12*vnoise(px*6.+t));
  c=mix(c,shade(vec3(.86,.95,.98),vec3(0,1,0),vP,.5),clamp(foam*.75,0.,.85));
  o=vec4(fogged(c,vP),mix(.6,.95,deep)+foam*.2);
}`;

/* The wet and the polished: puddles in the rain, a waxed castle floor. Drawn
 * over the terrain once the opaque picture exists to be reflected. */
export const GLOSS_FS = HEAD + FRAME + NOISE + LIGHT + SSR + TERRAIN + `
in vec3 vP; in vec3 vN; in vec2 vUV; flat in vec4 vMat; in vec3 vTint;
uniform sampler2D uClass; uniform vec4 uMap; out vec4 o;
void main(){
  vec4 k=texture(uClass,clamp(vP.xz/uMap.xy,.002,.998)); if(k.r>.4) discard;
  float pud=uSky.w*smoothstep(.56,.70,fbm(vP.xz*.7+3.)-hollow(vP.xz)*.5);
  float pol=uCam.w*smoothstep(.4,.7,k.b)*(.55+.45*vnoise(vP.xz*3.));
  float m=max(pud,pol); if(m<.02) discard;
  vec2 px=floor(vP.xz*16.)/16.; vec2 g=vec2(vnoise(px*4.+uTime*1.3)-.5,vnoise(px*4.-uTime*1.1+7.)-.5)*(pud>pol?.10:.02);
  vec3 N=normalize(mix(terrainN(vP.xz),vec3(0,1,0),.8)+vec3(g.x,0.,g.y)), V=normalize(uEye.xyz-vP);
  float fr=.10+.90*pow(1.-max(dot(N,V),0.),4.);
  vec3 c=reflectAt(vP,N,V,pud>pol?.0:.35);
  // rings where the drops land
  if(pud>.1){ vec2 q=fract(vP.xz*2.2)-.5; float h=hash12(floor(vP.xz*2.2)), t=fract(uTime*1.4+h); float r=abs(length(q)-t*.42); c+=smoothstep(.035,.0,r)*(1.-t)*.35*uSky.rgb*2.; }
  float a=clamp(m*(fr*1.5+.16),0.,.8); o=vec4(fogged(c,vP)*a,a);
}`;

/* Volumetric light. The view ray is marched through the sun's shadow map, so
 * shafts stand exactly where the trees and roofs leave gaps, and every lamp
 * gets the halo its distance and the mist deserve. */
export const RAYS_FS = HEAD + FRAME + NOISE + `
in vec2 vUV; uniform sampler2D uDepth; uniform sampler2DShadow uShadow; uniform vec4 uRay; out vec4 o;  // sun, lamps, mist
void main(){
  float d=texture(uDepth,vUV).r; vec4 w=uInvVP*vec4(vec3(vUV,d)*2.-1.,1.); vec3 P=w.xyz/w.w;
  vec3 v=P-uEye.xyz; float L=length(v); v/=L; vec3 s=vec3(0.);
  if(uRay.x>.001){
    float t0=max(0.,L-17.), n=14., dt=(L-t0)/n, j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float a=0.;
    for(float i=0.;i<n;i++){ vec3 q=uEye.xyz+v*(t0+(i+j)*dt); vec4 c=uLightVP*vec4(q,1.); vec3 u=c.xyz*.5+.5;
      float lit=(u.x<0.||u.y<0.||u.x>1.||u.y>1.)?1.:texture(uShadow,vec3(u.xy,u.z-.0015));
      float den=exp(-max(q.y,0.)*.34)*(.45+1.1*vnoise(q.xz*.55+vec2(uTime*.12,q.y*.6+uTime*.05))); a+=lit*den*dt; }
    float ph=.55+.9*pow(max(dot(v,uSunDir.xyz)*.5+.5,0.),3.); s+=uSunCol.rgb*a*ph*uRay.x*.013;
  }
  int n=int(uMisc.x); for(int i=0;i<12;i++){ if(i>=n) break; vec3 q=uLPos[i].xyz-uEye.xyz; float b=dot(q,v), c2=dot(q,q)-b*b+.05; float k=inversesqrt(c2);
    float g=k*(atan((L-b)*k)-atan(-b*k)); s+=uLCol[i].rgb*g*uRay.y*.012*smoothstep(uLPos[i].w*uLPos[i].w,0.,c2); }
  // ambient occlusion from the same depth: how much of the half-dome is filled in
  float z0=2.*uCam.x*uCam.y/(uCam.y+uCam.x-(d*2.-1.)*(uCam.y-uCam.x)), oc=0., rr=.55/z0, an=6.283*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))); 
  for(int i=0;i<10;i++){ float a=an+float(i)*2.4, q=sqrt((float(i)+.6)/10.)*rr; vec2 u=vUV+vec2(cos(a)*uScreen.y/uScreen.x,sin(a))*q*1.9; float zz=texture(uDepth,u).r; zz=2.*uCam.x*uCam.y/(uCam.y+uCam.x-(zz*2.-1.)*(uCam.y-uCam.x));
    float df=z0-zz; oc+=smoothstep(.05,.30,df)*smoothstep(1.7,.4,df); }
  o=vec4(s,1.-oc*.085);
}`;
export const RAYBLUR_FS = HEAD + `in vec2 vUV; uniform sampler2D uSrc; uniform vec2 uTexel; out vec4 o;
void main(){ vec4 s=vec4(0.); for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++) s+=texture(uSrc,vUV+vec2(x,y)*uTexel*1.3); o=s/25.; }`;
/* One pixel that remembers how bright the last second was. */
export const LUM_FS = HEAD + `in vec2 vUV; uniform sampler2D uSrc; uniform float uRate; out vec4 o;
void main(){ float s=0.; for(int y=0;y<6;y++) for(int x=0;x<6;x++){ vec3 c=texture(uSrc,(vec2(x,y)+.5)/6.).rgb; s+=log(dot(c,vec3(.2126,.7152,.0722))+.004); } o=vec4(exp(s/36.),0.,0.,uRate); }`;

/* ---- light you can see: portals, beams, shrine columns ---- */
export const BEAM_VS = HEAD + FRAME + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 iPos; layout(location=2) in vec4 iSize; layout(location=3) in vec4 iCol;
out vec2 vQ; out vec4 vCol; out float vKind;
void main(){ vec3 p=iPos.xyz; p.x+=(aQ.x-.5)*iSize.x; p.y+=aQ.y*iSize.y; vQ=aQ; vCol=iCol; vKind=iSize.z; gl_Position=uVP*vec4(p,1.); }`;
export const BEAM_FS = HEAD + FRAME + NOISE + `
in vec2 vQ; in vec4 vCol; in float vKind; out vec4 o;
void main(){ float x=abs(vQ.x-.5)*2.; float a=pow(1.-x,1.8)*pow(1.-vQ.y,1.4);
  a*=.72+.5*vnoise(vec2(vQ.x*9.+uTime*.2,vQ.y*3.-uTime*.8));
  if(vKind>.5) a=pow(max(0.,1.-length(vec2(x,vQ.y*2.-1.))),2.2);
  o=vec4(vCol.rgb*a*vCol.a,0.); }`;

/* ---- particles: entirely stateless, so weather costs the CPU nothing ---- */
export const PART_VS = HEAD + FRAME + NOISE + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 iSeed;
uniform vec4 uKind;   // kind, size, speed, alpha
uniform vec4 uBox;    // half extents xyz, slant
uniform vec3 uCamR, uCamU;
out vec2 vQ; out vec4 vS; out float vA; out vec3 vP;
void main(){
  int k=int(uKind.x); float t=uTime*uKind.z; vec3 B=uBox.xyz; vec3 r=iSeed.xyz; vec3 p; float s=uKind.w; vQ=aQ; vS=iSeed;
  vec3 v=vec3(uBox.w,-1.,0.);
  if(k==0) v=vec3(uBox.w*9.,-26.,0.);
  else if(k==1) v=vec3(uBox.w*2.,-1.9,.2);
  else if(k==2) v=vec3(1.5,-.8,.4);
  else if(k==3) v=vec3(.35,1.35,0.);
  else v=vec3(.16,.05,.05);
  p=r*B*2.+v*(t*(.7+.6*iSeed.w));
  if(k==1||k==2||k==4) p.xz+=vec2(sin(t*1.3+iSeed.w*40.),cos(t*1.1+iSeed.w*60.))*.5;
  if(k==5){ p=r*B*2.; p+=vec3(sin(t*.7+iSeed.w*50.),sin(t*.9+iSeed.x*30.)*.4,cos(t*.6+iSeed.y*50.))*1.1; }
  vec3 c=vec3(uFocus.x,uFocus.y+B.y*.72,uFocus.z+1.5);
  p=mod(p-c+B,2.*B)-B+c; vP=p;
  float size=uKind.y*(.65+.7*iSeed.w);
  vec3 X=uCamR*size,Y=uCamU*size;
  if(k==0){ vec3 d=normalize(v); Y=d*size*11.; X=uCamR*size*.32; }
  if(k==2){ float a=t*2.+iSeed.w*20.; X=uCamR*size*cos(a); Y=uCamU*size*(.4+.6*abs(sin(a*1.3))); }
  vA=s; if(k==5) vA*=smoothstep(.1,.9,sin(t*1.6+iSeed.w*90.)); if(k==3) vA*=.5+.5*sin(t*7.+iSeed.w*70.);
  vA*=smoothstep(-.1,.4,p.y);
  gl_Position=uVP*vec4(p+X*(aQ.x-.5)+Y*(aQ.y-.5),1.);
}`;
export const PART_FS = HEAD + FRAME + `
in vec2 vQ; in vec4 vS; in float vA; in vec3 vP; uniform vec4 uKind; uniform vec4 uCol; out vec4 o;
void main(){ int k=int(uKind.x); vec2 d=abs(vQ-.5)*2.; float a;
  if(k==0) a=(1.-d.x)*(1.-d.y); else if(k==2) a=step(max(d.x,d.y*1.4),.8); else if(k>=3) a=pow(max(0.,1.-length(d)),1.6); else a=step(length(d),.8);
  vec3 c=uCol.rgb; if(k==2) c*=.7+.6*vS.x; if(k<3&&k>=0) c*=uSky.rgb*1.1+uSunCol.rgb*.55+.05;
  a*=vA; if(a<.01) discard; o=vec4(c*a,uCol.a*a); }`;

/* ---- emitters: smoke, mist, embers, dust ---- */
export const EMIT_VS = HEAD + FRAME + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 iPos; layout(location=2) in vec4 iInfo; // kind, phase, rate, scale
uniform vec3 uCamR, uCamU; out vec2 vQ; out float vL; flat out float vKind; out float vR; out vec3 vP;
void main(){
  float k=iInfo.x, l=fract(uTime*iInfo.z+iInfo.y); vec3 p=iPos.xyz; float r=fract(iInfo.y*7.31), q=fract(iInfo.y*13.7), s;
  if(k<.5){ p+=vec3(l*l*1.9*uFocus.w+sin(l*7.+r*6.)*.12,l*2.3,0.); s=mix(.22,1.15,l); }
  else if(k<1.5){ p+=vec3((r-.5)*1.6,l*.75,.15+l*.7*q); s=mix(.25,1.,l); }
  else if(k<2.5){ p+=vec3((r-.5)*.35+sin(l*9.+q*8.)*.12,l*1.5,(q-.5)*.2); s=.055*(1.-l*.6); }
  else { p+=vec3((r-.5)*.75*l,l*.32,(q-.5)*.5*l); s=mix(.12,.42,l); if(uTime>iPos.w+.6) s=0.; l=clamp((uTime-iPos.w)/.6,0.,1.); }
  s*=iInfo.w; vQ=aQ; vL=l; vKind=k; vR=r; vP=p;
  gl_Position=uVP*vec4(p+uCamR*s*(aQ.x-.5)+uCamU*s*(aQ.y-.5),1.);
}`;
export const EMIT_FS = HEAD + FRAME + NOISE + LIGHT + `
in vec2 vQ; in float vL; flat in float vKind; in float vR; in vec3 vP; uniform sampler2D uDepth; out vec4 o;
float vz(float d){ return 2.*uCam.x*uCam.y/(uCam.y+uCam.x-(d*2.-1.)*(uCam.y-uCam.x)); }
void main(){ vec2 d=(vQ-.5)*2.; float r=length(d); float fade=sin(3.14159*clamp(vL,0.,1.));
  if(vKind>1.5&&vKind<2.5){ float a=step(max(abs(d.x),abs(d.y)),.9)*fade; o=vec4(vec3(3.2,1.25,.3)*a,0.); return; }
  // Three octaves turning at different speeds: a puff that curls instead of a disc that grows.
  float an=vL*1.6+vR*6.28, c=cos(an), s=sin(an); vec2 q=mat2(c,s,-s,c)*d;
  float n=fbm(q*1.5+vR*30.+vec2(0.,-uTime*.22)); n=.6*n+.4*fbm(q*3.4+vR*70.-uTime*.13+n*1.4);
  float body=smoothstep(1.,.15,r+(n-.42)*1.25);
  // soft where it meets the world, instead of a hard slice through a wall
  float soft=clamp((vz(texelFetch(uDepth,ivec2(gl_FragCoord.xy),0).r)-1./gl_FragCoord.w)*1.4,0.,1.);
  float a=body*fade*soft*(vKind<.5?.5:vKind<1.5?.4:.42); if(a<.004) discard;
  vec3 N=normalize(vec3(d+(n-.5)*1.1,.75)); N=normalize(vec3(N.x,N.y*.9+.25,N.z));
  vec3 al=vKind<.5?vec3(.60,.60,.66):vKind<1.5?vec3(.86,.94,1.):vec3(.60,.50,.38);
  float thru=pow(1.-body,2.)*.7;                                  // light bleeding through the thin edge
  vec3 L=al*(mix(uBounce.rgb,uSky.rgb,N.y*.5+.5)*1.15+uSunCol.rgb*(max(dot(N,uSunDir.xyz),0.)*.6+thru*.35)+pointLights(vP,N,.6)*.8);
  o=vec4(fogged(L,vP)*a,a); }`;

/* ---- post ---- */
export const QUAD_VS = HEAD + `out vec2 vUV; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUV=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;

/* Half-res colour with a signed blur radius in alpha. */
export const COC_FS = HEAD + `in vec2 vUV; uniform sampler2D uSrc, uDepth; uniform vec4 uDof; // near, far, focus, strength
out vec4 o; void main(){
  float z=texture(uDepth,vUV).r; float d=2.*uDof.x*uDof.y/(uDof.y+uDof.x-(z*2.-1.)*(uDof.y-uDof.x));
  float c=(d-uDof.z); c=c>0.?smoothstep(2.6,11.,c):-smoothstep(2.6,9.,-c);
  vec3 s=texture(uSrc,vUV).rgb; o=vec4(min(s,vec3(12.)),c*uDof.w); }`;
export const DOF_FS = HEAD + `in vec2 vUV; uniform sampler2D uSrc; uniform vec2 uTexel; out vec4 o;
void main(){ vec4 c0=texture(uSrc,vUV); vec3 s=c0.rgb; float w=1.; float mx=abs(c0.a);
  for(int i=1;i<19;i++){ float a=float(i)*2.39996, r=sqrt(float(i)/19.)*9.;
    vec4 t=texture(uSrc,vUV+vec2(cos(a),sin(a))*r*uTexel); float reach=abs(t.a)*9.;
    // In-focus pixels never bleed outward: that is what keeps the hero crisp.
    float k=smoothstep(r-1.5,r+.5,t.a<0.?reach:min(reach,max(abs(c0.a),0.)*9.+.6));
    k*=1.+dot(t.rgb,vec3(.3))*.6; s+=t.rgb*k; w+=k; if(t.a<0.) mx=max(mx,abs(t.a)*k*.8); }
  o=vec4(s/w,clamp(mx,0.,1.)); }`;
export const BRIGHT_FS = HEAD + `in vec2 vUV; uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uKnee; out vec4 o;
vec3 g(vec2 d){ return min(texture(uSrc,vUV+d*uTexel).rgb,vec3(10.)); }
void main(){ vec3 c=(g(vec2(-1,-1))+g(vec2(1,-1))+g(vec2(-1,1))+g(vec2(1,1)))*.25; float l=max(c.r,max(c.g,c.b));
  o=vec4(c*max(0.,l-uKnee)/max(l,1e-3),1.); }`;
export const DOWN_FS = HEAD + `in vec2 vUV; uniform sampler2D uSrc; uniform vec2 uTexel; out vec4 o;
vec3 g(float x,float y){ return texture(uSrc,vUV+vec2(x,y)*uTexel).rgb; }
void main(){ o=vec4(g(0.,0.)*.25+(g(-1.,-1.)+g(1.,-1.)+g(-1.,1.)+g(1.,1.))*.125+(g(-2.,0.)+g(2.,0.)+g(0.,2.)+g(0.,-2.))*.0625,1.); }`;
export const UP_FS = HEAD + `in vec2 vUV; uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uGain; out vec4 o;
vec3 g(float x,float y){ return texture(uSrc,vUV+vec2(x,y)*uTexel).rgb; }
void main(){ o=vec4((g(0.,0.)*4.+(g(-1.,0.)+g(1.,0.)+g(0.,1.)+g(0.,-1.))*2.+g(-1.,-1.)+g(1.,-1.)+g(-1.,1.)+g(1.,1.))/16.*uGain,1.); }`;
export const FINAL_FS = HEAD + FRAME + NOISE + `in vec2 vUV; uniform sampler2D uDepth; uniform mat4 uPrevVP; uniform float uBlurAmt; uniform sampler2D uSrc, uDof, uBloom, uRays, uLum; uniform vec4 uGrade; // exposure, saturation, vignette, bloom
uniform vec3 uShadowTint, uLightTint; uniform vec4 uFx; // time, flash, transition, shafts
uniform vec2 uRes; out vec4 o;
// ACES, the fitted RRT+ODT (Hill). Bright colours roll to white like film does.
vec3 aces(vec3 c){ const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
  c=A*(c*1.32); c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(B*c,0.,1.); }
void main(){
  vec2 uv=vUV, c=uv-.5; float tr=uFx.z;
  if(tr>0.){ float r=length(c*vec2(uRes.x/uRes.y,1.)); float a=tr*tr*5.*(1.-r); float s=sin(a),k=cos(a); c=mat2(k,s,-s,k)*c*(1.-tr*.55); uv=c+.5; }
  vec3 col=texture(uSrc,uv).rgb; if(uBlurAmt>.001){ // motion blur from the camera's own travel; the hero is excused from it
    float z=texture(uDepth,uv).r; vec4 w=uInvVP*vec4(vec3(uv,z)*2.-1.,1.); w/=w.w; vec4 q=uPrevVP*w; vec2 v=(uv-(q.xy/q.w*.5+.5))*uBlurAmt;
    v*=smoothstep(.05,.16,length((uv-uScreen.zw/uScreen.xy)*vec2(uRes.x/uRes.y,1.))); v=clamp(v,-.03,.03); if(dot(v,v)>1e-7){ for(int i=1;i<7;i++) col+=texture(uSrc,uv-v*float(i)/6.).rgb; col/=7.; } }
  vec4 d=texture(uDof,uv); col=mix(col,d.rgb,smoothstep(.08,.45,d.a));
  if(tr>0.){ vec3 s=col; for(int i=1;i<9;i++) s+=texture(uSrc,uv-c*float(i)*.022*tr).rgb; col=mix(col,s/9.,min(1.,tr*2.)); }
  col+=texture(uBloom,uv).rgb*uGrade.w;
  vec4 ry=texture(uRays,uv); col=col*mix(1.,ry.a,1.-smoothstep(1.,3.,max(col.r,max(col.g,col.b))))+ry.rgb;
  // the eye adapts, gently: a cave opens up, noon settles down
  float ad=clamp(pow(.15/max(texture(uLum,vec2(.5)).r,.01),.28),.82,1.35);
  col*=uGrade.x*ad; col=aces(col);
  float l=dot(col,vec3(.2126,.7152,.0722)); col=mix(vec3(l),col,uGrade.y);
  col*=mix(uShadowTint,uLightTint,smoothstep(0.,.7,l));
  vec2 v=vUV-.5; col*=1.-uGrade.z*smoothstep(.25,.95,dot(v,v)*2.6);
  col=pow(max(col,0.),vec3(1./2.2));
  col+=(hash12(gl_FragCoord.xy+fract(uFx.x)*91.)-.5)*.014;
  col=mix(col,vec3(1.,.97,.9),clamp(uFx.y,0.,1.)); if(tr>.7) col=mix(col,vec3(0.),smoothstep(.7,1.,tr));
  o=vec4(col,1.);
}`;
