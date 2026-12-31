/* One particle system for the field and the fight, simulated on the GPU.
 *
 * The CPU writes a particle once, when it is born. After that the vertex shader
 * works out where it is from its age: launch, drag, gravity, turbulence, and a
 * bounce off the floor. Thousands can be in the air for the cost of one draw. */
import { program } from './gl.js';
export const P = { SPARK: 0, GLOW: 1, SMOKE: 2, SHARD: 3, LEAF: 4, RING: 5, CUBE: 6, STAR: 7, DROP: 8, BOLT: 9 };

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aQ; layout(location=1) in vec4 a0; layout(location=2) in vec4 a1; layout(location=3) in vec4 a2; layout(location=4) in vec4 a3;
uniform mat4 uPV; uniform vec3 uR, uU; uniform float uT, uUnit;
out vec2 vQ; out vec4 vC; flat out float vK; out float vL; flat out float vS;
float h(float n){ return fract(sin(n*91.7)*4375.5); }
void main(){
  float t=uT-a0.w, life=a1.w, l=t/life; float k=floor(a3.x+.5); vS=a3.w; vK=k; vL=clamp(l,0.,1.); vQ=aQ;
  if(t<0.||l>1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float dr=a3.z, g=a3.y, f=dr>.01?(1.-exp(-dr*t))/dr:t; vec3 v=a1.xyz*exp(-dr*t); vec3 p=a0.xyz+a1.xyz*f; float fl=fract(a2.w);
  p.y+=-.5*g*t*t*(dr>.01?1./(1.+dr*t*.5):1.); v.y-=g*t;
  float tb=(k==1.||k==2.||k==4.)?.35*uUnit:0.; p+=tb*l*vec3(sin(t*3.+vS*40.),cos(t*2.3+vS*70.)*.6,sin(t*2.7+vS*20.));
  // bounce: debris that falls through its own floor is folded back above it, a little lower each time
  float floorY=fl>.0?(fl*200.-100.)*uUnit:-1e6; if(p.y<floorY){ float d=floorY-p.y; p.y=floorY+abs(sin(d/uUnit*1.4))*.34*uUnit*exp(-d/uUnit*.55); v.y=0.; }
  float sz=floor(a2.w)*.001*uUnit; vec3 X=uR,Y=uU; float s=sz;
  if(k==0.||k==8.||k==9.){ vec3 d=v; float sp=length(d); d=sp>1e-4?d/sp:uU; vec3 sd=normalize(cross(d,cross(uR,uU))); X=sd*.34; Y=d*(1.+min(sp/uUnit*.32,7.)); s*=1.-l*.7; }
  else if(k==1.||k==7.) s*=sin(3.1416*pow(l,.6));
  else if(k==2.) s*=mix(.45,2.4,sqrt(l));
  else if(k==5.) s*=mix(.15,1.,1.-pow(1.-l,3.));
  else { float a=t*(4.+vS*9.)*exp(-dr*t*.5)+vS*6.28,c=cos(a),n=sin(a); X=uR*c+uU*n; Y=(uU*c-uR*n)*(k==4.?abs(cos(t*5.+vS*9.))*.8+.2:1.); s*=k==6.?1.-smoothstep(.75,1.,l):1.-l*.5; }
  vC=vec4(a2.rgb,1.); gl_Position=uPV*vec4(p+(X*(aQ.x-.5)+Y*(aQ.y-.5))*s,1.);
}`;
const FS = `#version 300 es
precision highp float; in vec2 vQ; in vec4 vC; flat in float vK; in float vL; flat in float vS; uniform vec3 uAmb; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ vec2 d=(vQ-.5)*2.; float r=length(d), e=1.-vL, a; vec3 c=vC.rgb;
  if(vK==0.||vK==9.){ a=pow(max(0.,1.-abs(d.x)),1.5)*pow(max(0.,1.-abs(d.y)),.7)*e; o=vec4(mix(c,vec3(1.),pow(max(0.,1.-r),2.)*.7)*a*2.6,0.); }
  else if(vK==1.){ a=pow(max(0.,1.-r),2.2)*e; o=vec4(c*a*2.2,0.); }
  else if(vK==7.){ float s=max(0.,1.-abs(d.x)*7.)*max(0.,1.-abs(d.y))+max(0.,1.-abs(d.y)*7.)*max(0.,1.-abs(d.x)); a=s+pow(max(0.,1.-r),3.); o=vec4(c*a*2.4*e,0.); }
  else if(vK==5.){ a=smoothstep(.16,0.,abs(r-.82))*e*e; o=vec4(c*a*2.4,0.); }
  else if(vK==2.){ float q=n(vQ*3.+vS*40.-vL*.8)*.65+n(vQ*7.+vS*90.)*.35; a=smoothstep(1.,.1,r+(q-.45)*1.1)*sin(3.1416*min(1.,vL*1.2))*.5; if(a<.003) discard; float lit=.55+.45*(d.y*.6-d.x*.3+(q-.5)*1.6); o=vec4(c*(uAmb*.8+.25)*lit*a,a); }
  else if(vK==8.){ a=max(0.,1.-r)*e; o=vec4(c*a*1.4,a*.4); }
  else if(vK==6.){ // a pixel, as a lit block: top, face, side
    float f=vQ.y>.74?1.32:vQ.x>.78?.58:1.; o=vec4(c*f*(uAmb+.35),1.); }
  else { a=vK==4.?step(abs(d.x)+abs(d.y)*.8,.85):step(abs(d.x)+abs(d.y),.9); if(a<.5) discard; o=vec4(c*(uAmb+.3)*(d.x+d.y>0.?1.25:.75),1.)*min(1.,e*3.); }
}`;
const N = 6144, F = 16;
export class Particles {
  constructor(gl, unit = 1) {
    this.gl = gl; this.unit = unit; this.head = 0; this.data = new Float32Array(N * F).fill(-1e3); this.lo = N; this.hi = -1; this.until = 0;
    this.p = program(gl, VS, FS, 'particles'); this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); const q = gl.createBuffer();
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, F * 4, i * 16); gl.vertexAttribDivisor(i + 1, 1); }
    gl.bindVertexArray(null);
  }
  /** size is in thousandths of a unit; floor, when given, is where debris lands. */
  one(t, kind, x, y, z, vx, vy, vz, life, r, g, b, size, grav = 0, drag = 0, floor = null) {
    const i = this.head; this.head = (this.head + 1) % N; const o = i * F, d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = t; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life; d[o + 8] = r; d[o + 9] = g; d[o + 10] = b;
    d[o + 11] = Math.max(1, Math.floor(size)) + (floor === null ? 0 : Math.min(0.999, Math.max(0.001, (floor / this.unit + 100) / 200)));
    d[o + 12] = kind; d[o + 13] = grav; d[o + 14] = drag; d[o + 15] = Math.random(); this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); this.until = Math.max(this.until, t + life);
  }
  draw(pv, right, up, t, amb = [0.6, 0.6, 0.7]) {
    const gl = this.gl;
    if (this.hi >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, this.lo * F * 4, this.data.subarray(this.lo * F, (this.hi + 1) * F)); this.lo = N; this.hi = -1; }
    if (t > this.until) return;
    const u = this.p.u; gl.useProgram(this.p.p); gl.uniformMatrix4fv(u.uPV, false, pv); gl.uniform3fv(u.uR, right); gl.uniform3fv(u.uU, up); gl.uniform1f(u.uT, t); gl.uniform1f(u.uUnit, this.unit); gl.uniform3fv(u.uAmb, amb);
    gl.bindVertexArray(this.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N); gl.bindVertexArray(null);
  }
}
