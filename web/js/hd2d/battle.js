/* The HD-2D battle stage.
 *
 * A painted panorama for the region, treated as a set rather than a picture:
 * the floor slides under the fighters, the distance hangs back, the far end is
 * out of focus, and whatever the fight does — a spell, a hit, a burning hound —
 * throws its own light onto the ground. fx.js still owns the fight and paints
 * the fighters, numbers and gauges on its own canvas in front. */
import { getGL, program, target, freeTarget, canvasTexture, params, lerp, clamp } from './gl.js';
import { QUAD_VS, BRIGHT_FS, DOWN_FS, UP_FS } from './shaders.js';

const FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform sampler2D uArt, uBloom, uFx;
uniform vec4 uView;    // canvas aspect, art aspect, zoom, time
uniform vec4 uCam;     // pan x, pan y, focus x, horizon
uniform vec4 uMood;    // night, wet, flash, boss
uniform vec3 uTint, uHit; uniform vec4 uHitAt; uniform float uPass;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
vec3 art(vec2 p,float l){ return pow(textureLod(uArt,clamp(p,vec2(.001),vec2(.999)),l).rgb,vec3(2.2)); }
void main(){
  vec2 uv=vec2(vUV.x,1.-vUV.y);
  // cover-fit, anchored low so the floor is always there to stand on
  vec2 s=uView.x>uView.y?vec2(1.,uView.y/uView.x):vec2(uView.x/uView.y,1.); s/=uView.z;
  vec2 p=vec2(uCam.z,.0)+vec2((uv.x-.5)*s.x,0.); p.y=1.-s.y*.97+uv.y*s.y-.012;
  float hz=uCam.w, fl=clamp((p.y-hz)/(1.-hz),0.,1.);
  float dep=p.y>hz?mix(.30,1.25,fl):mix(.12,.30,smoothstep(.0,hz,p.y));
  float edge=smoothstep(.30,.50,abs(p.x-.5)); dep=mix(dep,1.5,edge*.7);   // painted wings are nearest
  p.x+=uCam.x*dep; p.y+=uCam.y*(dep-.3);
  float far=1.-smoothstep(hz-.12,hz+.16,p.y), near=smoothstep(.93,1.02,p.y)+edge*.55;
  float blur=far*2.1+near*2.6;
  vec3 c=art(p,blur);
  if(blur>.4){ float r=.0011*exp2(blur); c=c*.34+(art(p+vec2(r,r*.6),blur)+art(p+vec2(-r,r*.6),blur)+art(p+vec2(r*.7,-r),blur)+art(p-vec2(r*.7,r),blur))*.165; }
  c=mix(c,c*c*1.6+c*.12,.42);                                             // a little contrast back
  float lum=dot(c,vec3(.3,.6,.1));
  // night: everything drops except what was painted as a light
  float lamp=smoothstep(.30,.75,c.r-c.b*.8);
  vec3 moon=c*vec3(.26,.36,.72)*.62; c=mix(c,mix(moon,c*1.35,lamp),uMood.x);
  c*=mix(vec3(1.),uTint*1.5,.16);
  if(uPass<.5){ o=vec4(c*smoothstep(.55,1.2,lum+uMood.x*lamp),1.); return; }
  // the fighters' pool of light, and a hit's
  vec2 g=(uv-vec2(uHitAt.z,.80))*vec2(uView.x*.55,2.1);
  c*=.74+.62*exp(-dot(g,g)*1.5);
  if(uHitAt.w>0.){ vec2 q=(uv-uHitAt.xy)*vec2(uView.x,1.); float a=exp(-dot(q,q)*5.); c+=uHit*(a*.9+a*fl*1.3)*uHitAt.w*(.25+lum*2.2); }
  // mist lying on the floor line, and light through it
  float m=n(vec2(p.x*7.+uView.w*.05,p.y*9.))*n(vec2(p.x*15.-uView.w*.07,p.y*16.+4.)); m*=exp(-pow((p.y-hz-.05)*9.,2.));
  c+=mix(uTint,vec3(.7,.8,1.),.5)*m*.32*(1.-uMood.x*.6);
  float ray=n(vec2((uv.x+uv.y*.55)*6.+uView.w*.03,uView.w*.05)); c+=uTint*smoothstep(.55,.95,ray)*pow(1.-uv.y,1.8)*.10*(1.-uMood.x);
  c*=1.-uMood.y*.28;
  vec4 f=texture(uFx,vUV); c+=texture(uBloom,vUV).rgb*.55;
  // the fighters' reflection when the floor is wet
  if(uMood.y>.05&&uv.y>.79){ vec4 r=texture(uFx,vec2(vUV.x+n(uv*40.+uView.w)*.004,1.-(1.58-uv.y))); c=mix(c,pow(r.rgb,vec3(2.2)),r.a*uMood.y*.28*(1.-smoothstep(.79,.95,uv.y))); }
  c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
  vec2 v=uv-.5; c*=1.-smoothstep(.16,.62,dot(v,v)*1.35)*.62; c*=1.-.30*uMood.w*smoothstep(.1,.5,dot(v,v));
  c=pow(c,vec3(1./2.2)); c=mix(c,vec3(1.,.97,.92),uMood.z*.55); c+=(h(gl_FragCoord.xy+fract(uView.w)*60.)-.5)*.014;
  o=vec4(c,1.);
}`;
/* Bloom reads the panorama's lights and the fx canvas together, so a fireball
 * and a painted lantern glow by the same rule. */
const MIX_FS = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uSrc, uFx; out vec4 o;
void main(){ vec3 a=texture(uSrc,vUV).rgb*1.2; vec4 f=texture(uFx,vUV); vec3 b=pow(f.rgb,vec3(2.2)); float l=max(b.r,max(b.g,b.b)), sat=l-min(b.r,min(b.g,b.b));
  o=vec4(a+b*f.a*smoothstep(.35,.95,l)*(.35+sat*1.1),1.); }`;

const HORIZON = { python_village: 0.62, fields_of_syntax: 0.6, array_caverns: 0.62 };
const images = new Map();
function load(id) {
  if (!images.has(id)) images.set(id, new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = `/art/hd/${id}.webp`; }));
  return images.get(id);
}
/** Fetch a region's panorama before the fight that needs it. */
export function warmBackdrop(id) { if (id && typeof Image !== 'undefined') load(id); }

export class BattleStageHD {
  static create(host) {
    try { const cv = document.createElement('canvas'); const gl = getGL(cv); return gl ? new BattleStageHD(host, cv, gl) : null; }
    catch (e) { console.warn('HD battle stage unavailable:', e.message); return null; }
  }
  constructor(host, cv, gl) {
    this.cv = cv; this.gl = gl; cv.className = 'fx-hd'; host.insertBefore(cv, host.firstChild);
    this.ready = false; this.lost = false; this.hit = 0; this.hitAt = [0.6, 0.6]; this.hitCol = [1, 0.7, 0.3]; this.zoom = 1.12; this.pan = 0; this.flash = 0; this.id = '';
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.ready = false; });
    cv.addEventListener('webglcontextrestored', () => { this.lost = false; this._init(); if (this.id) this.scene(this.id, this.opts); });
    this._init();
  }
  _init() {
    const gl = this.gl; this.p = { main: program(gl, QUAD_VS, FS, 'battle'), mix: program(gl, QUAD_VS, MIX_FS, 'mix'), bright: program(gl, QUAD_VS, BRIGHT_FS, 'b'), down: program(gl, QUAD_VS, DOWN_FS, 'd'), up: program(gl, QUAD_VS, UP_FS, 'u') };
    this.vao = gl.createVertexArray(); this.fx = gl.createTexture(); this.t = null; this.w = 0; this.art = null;
  }
  scene(id, opts = {}) {
    this.id = id; this.opts = opts; this.ready = false; this.zoom = 1.34; this.pan = opts.boss ? 0.05 : 0.03;
    return load(id).then((img) => {
      if (!img || this.id !== id || this.lost) return false;
      const gl = this.gl; if (this.art) gl.deleteTexture(this.art);
      this.art = canvasTexture(gl, img, { srgb: false, mips: true, mag: gl.LINEAR }); params(gl, gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
      this.aspect = img.width / img.height; this.ready = true; return true;
    });
  }
  resize(w, h) {
    if (this.w === w && this.h === h) return; const gl = this.gl; this.w = w; this.h = h; this.cv.width = w; this.cv.height = h;
    if (this.t) this.t.forEach(x => freeTarget(gl, x)); this.t = [];
    for (let i = 0, a = w >> 1, b = h >> 1; i < 6 && a > 6 && b > 6; i++, a >>= 1, b >>= 1) this.t.push(target(gl, a, b));
    this.pre = this.t.length ? target(gl, w >> 1, h >> 1) : null; if (this.pre) this.t.push(this.pre);
  }
  /** A burst of light at a stage point, 0..1 across the canvas. */
  strike(x, y, col, power = 1) { this.hitAt = [x, y]; this.hitCol = col; this.hit = Math.max(this.hit, power); }

  render(fxCanvas, { dt = 0.016, time = 0, camX = 0, camY = 0, camZoom = 1, night = 0, wet = 0, flash = 0, boss = false, tint = [1, 0.85, 0.6], centre = 0.5, still = false }) {
    if (!this.ready || this.lost || !this.pre) return false;
    const gl = this.gl, k = still ? 1 : 1 - Math.pow(0.10, dt), P = this.p; const up = this.t.slice(0, -1);
    this.zoom = lerp(this.zoom, 1.1 * camZoom, k); this.pan = lerp(this.pan, 0, k * 0.8);
    this.hit = still ? 0 : Math.max(0, this.hit - dt * 2.4);
    const breathe = still ? 0 : Math.sin(time * 0.21) * 0.006;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.fx);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fxCanvas); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    params(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    const go = (p, dst, set) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null); gl.viewport(0, 0, dst ? dst.w : this.w, dst ? dst.h : this.h); gl.useProgram(p.p); set(p.u); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const tex = (unit, t, loc) => { if (!loc) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
    const main = (pass) => (u) => {
      tex(0, this.art, u.uArt); tex(1, pass ? up[0].tex : this.art, u.uBloom); tex(2, this.fx, u.uFx); gl.uniform1f(u.uPass, pass);
      gl.uniform4f(u.uView, this.w / this.h, this.aspect, this.zoom, still ? 0 : time);
      gl.uniform4f(u.uCam, camX * 0.0011 + breathe + this.pan, camY * 0.0006, 0.5, HORIZON[this.id] || 0.63);
      gl.uniform4f(u.uMood, night, wet, flash, boss ? 1 : 0); gl.uniform3fv(u.uTint, tint); gl.uniform3fv(u.uHit, this.hitCol); gl.uniform4f(u.uHitAt, this.hitAt[0], this.hitAt[1], centre, this.hit);
    };
    go(P.main, this.pre, main(0));
    go(P.mix, up[0], (u) => { tex(0, this.pre.tex, u.uSrc); tex(2, this.fx, u.uFx); });
    for (let i = 1; i < up.length; i++) go(P.down, up[i], (u) => { tex(0, up[i - 1].tex, u.uSrc); gl.uniform2f(u.uTexel, 1 / up[i - 1].w, 1 / up[i - 1].h); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = up.length - 1; i > 0; i--) go(P.up, up[i - 1], (u) => { tex(0, up[i].tex, u.uSrc); gl.uniform2f(u.uTexel, 1 / up[i].w, 1 / up[i].h); gl.uniform1f(u.uGain, 0.8); });
    gl.disable(gl.BLEND);
    go(P.main, null, main(1)); return true;
  }
  destroy() { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); this.cv.remove(); }
}
export { clamp };
