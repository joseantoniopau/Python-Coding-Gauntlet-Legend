/* The HD-2D world renderer.
 *
 * overworld.js still owns the game: movement, collision, markers, the hunt, the
 * King, every timer. This draws the same state as a lit miniature set. If WebGL2
 * is missing, a shader fails, or the context is lost, `ready` is false and
 * overworld.js paints its original 2D picture instead. F1 swaps between them. */
import * as S from './shaders.js';
import { getGL, program, target, msaaTarget, freeTarget, canvasTexture, params, mul, perspective, ortho, lookAt,
         norm, lerp, clamp, invert, noiseTexture } from './gl.js';
import { loadEnv, envTexture, FLAT_SH } from './env.js';
import { Particles, P as FX } from './particles.js';
import { buildWorld, VERT_FLOATS, WATER_Y } from './world.js';
import { loadPack, materialArray, Atlas } from './art.js';
import { moodAt, airFor } from './mood.js';
import { graphics, worldTime } from './prefs.js';
import { loadActors, actor, actorSheet, actorsReady, planOf, castVersion } from './actors.js';
import { loadGear, dress } from './wardrobe.js';
import { Life } from './life.js';

const T = 16, NL = 12, INST = 16;
/* `px` is how many pixels are really painted, whatever the screen has. The rest
 * is enlarged by the browser, and on pixel art nobody can tell. */
export const QUALITY = {
  low:    { px: 0.6e6, msaa: 0, shadow: 1024, taps: 4, reflect: false, dof: false, rays: 4 },
  medium: { px: 1.5e6, msaa: 2, shadow: 1536, taps: 6, reflect: true, dof: true, rays: 4 },
  high:   { px: 3.7e6, msaa: 4, shadow: 2048, taps: 9, reflect: true, dof: true, rays: 3 },
};
/* What "Automatic" moves along. It starts in the middle, or where this machine
 * settled last time, and goes by how long a frame really takes. */
const LADDER = [
  { px: 0.35e6, msaa: 0, shadow: 1024, taps: 3, reflect: false, dof: false, rays: 5 }, QUALITY.low,
  { px: 1.0e6, msaa: 0, shadow: 1024, taps: 5, reflect: true, dof: true, rays: 4 }, QUALITY.medium,
  { px: 2.4e6, msaa: 2, shadow: 2048, taps: 7, reflect: true, dof: true, rays: 4 },
];
const RUNG = 'gauntlet-hd-rung';

export class HD2D {
  static create(over) {
    try {
      const cv = document.createElement('canvas');
      const gl = getGL(cv); if (!gl) return null;
      return new HD2D(over, cv, gl);
    } catch (e) { console.warn('HD-2D unavailable, using classic graphics:', e.message); return null; }
  }

  constructor(over, cv, gl) {
    this.over = over; this.cv = cv; this.gl = gl;
    this.ready = false; this.lost = false; this.failed = false; this.on = true;
    cv.id = 'world-canvas-hd'; cv.setAttribute('aria-hidden', 'true');
    over.canvas.parentElement.insertBefore(cv, over.canvas);
    this.quality = 'high'; this.auto = true; this.zoom = 1; this.zoomT = 1; this.intro = 0;
    this.cam = null; this.flash = 0; this.transition = 0; this.dust = []; this.dustAt = 0; this.shakeV = 0;
    this.hourMode = 'clock'; this.hourFixed = null; this.settle = 2; this.over20 = 0; this.frames = 0; this.good = 0; this.top = LADDER.length - 1;
    let k = 2; try { k = Number(localStorage.getItem(RUNG) ?? 2); } catch (e) { /* storage is off */ } this.rung = clamp(Number.isInteger(k) ? k : 2, 0, this.top);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.ready = false; });
    cv.addEventListener('webglcontextrestored', () => { this.lost = false; this._init(); if (this.region) this.load(this.region); });
    this._init();
    Promise.all([loadPack(), loadActors().then(() => { dress(over._heroLook); return loadGear(); })]).then(([p]) => { this.pack = p; this._cast(); if (this.lost) return; this.mats = materialArray(gl, p); if (this.region) this.load(this.region); })
      .catch((e) => { this.failed = true; console.warn('HD-2D art pack:', e); });
  }

  _init() {
    const gl = this.gl;
    const P = (v, f, n) => program(gl, v, f, n);
    this.pr = {
      solid: P(S.SOLID_VS, S.SOLID_FS, 'solid'), bill: P(S.BILL_VS, S.BILL_FS, 'bill'),
      solidSh: P(S.SOLID_SH_VS, S.SOLID_SH_FS, 'solidSh'), billSh: P(S.BILL_SH_VS, S.BILL_SH_FS, 'billSh'),
      ground: P(S.GROUND_VS, S.GROUND_FS, 'ground'), bake: P(S.QUAD_VS, S.BAKE_FS, 'bake'), gloss: P(S.GROUND_VS, S.GLOSS_FS, 'gloss'), cast: P(S.CAST_VS, S.BILL_FS, 'cast'), castSh: P(S.CAST_SH_VS, S.BILL_SH_FS, 'castSh'),
      rays: P(S.QUAD_VS, S.RAYS_FS, 'rays'), rayblur: P(S.QUAD_VS, S.RAYBLUR_FS, 'rayblur'), lum: P(S.QUAD_VS, S.LUM_FS, 'lum'),
      water: P(S.WATER_VS, S.WATER_FS, 'water'), beam: P(S.BEAM_VS, S.BEAM_FS, 'beam'),
      part: P(S.PART_VS, S.PART_FS, 'part'), emit: P(S.EMIT_VS, S.EMIT_FS, 'emit'),
      coc: P(S.QUAD_VS, S.COC_FS, 'coc'), dof: P(S.QUAD_VS, S.DOF_FS, 'dof'), bright: P(S.QUAD_VS, S.BRIGHT_FS, 'bright'),
      down: P(S.QUAD_VS, S.DOWN_FS, 'down'), up: P(S.QUAD_VS, S.UP_FS, 'up'), final: P(S.QUAD_VS, S.FINAL_FS, 'final'),
    };
    this.noise = noiseTexture(gl); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D, this.noise); gl.activeTexture(gl.TEXTURE0);
    for (const q of Object.values(this.pr)) if (q.u.uNoiseT) { gl.useProgram(q.p); gl.uniform1i(q.u.uNoiseT, 10); }
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.asked = []; this.gpuMs = 0;
    this.ubo = gl.createBuffer(); this.frame = new Float32Array(16 * 2 + 9 * 4 + NL * 8 + 16 + 36 + 4);
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferData(gl.UNIFORM_BUFFER, this.frame.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.empty = gl.createVertexArray();
    this.geo = {
      solid: this._vao([3, 3, 2, 4, 3], false), water: this._vao([3, 3], false),
      bills: this._vao([4, 4, 4, 4], true), actors: this._vao([4, 4, 4, 4], true), cast: this._grid([4, 4, 4, 4, 4], 10, 12, 0, 1), ground: this._grid([2], 5, 5, 0, 1), anims: this._vao([4, 4, 4, 4], true),
      beams: this._vao([4, 4, 4], true), emit: this._vao([4, 4], true), seeds: this._vao([4], true),
    };
    this.fx = new Particles(gl, 1); this.time = 0; this.life = new Life(this);
    // The shadow map twice over: once compared, once read as plain depth.
    this.zSampler = gl.createSampler(); gl.samplerParameteri(this.zSampler, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.samplerParameteri(this.zSampler, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.samplerParameteri(this.zSampler, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.samplerParameteri(this.zSampler, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.samplerParameteri(this.zSampler, gl.TEXTURE_COMPARE_MODE, gl.NONE);
    this.tex = {}; this.sh = FLAT_SH; this.tex.env = envTexture(gl, null); this.lum = null;
    const seeds = new Float32Array(1000 * 4); let s = 1234567; for (let i = 0; i < seeds.length; i++) seeds[i] = (s = (s * 16807) % 2147483647) / 2147483647;
    this._fill('seeds', seeds, 4);
    // Sprites the game animates are painted here once a frame and lifted into 3D.
    this.sheet = document.createElement('canvas'); this.sheet.width = 1024; this.sheet.height = 512;
    this.sx = this.sheet.getContext('2d'); this.sx.imageSmoothingEnabled = false;
    this.sheetTex = canvasTexture(gl, this.sheet);
    this.motif = document.createElement('canvas'); this.motif.width = 768; this.motif.height = 544;
    this.mx = this.motif.getContext('2d'); this.motifTex = canvasTexture(gl, this.motif, { mag: gl.LINEAR });
    this.tg = {}; this.w = 0; this.q = null;
    if (this.pack) { this.mats = materialArray(gl, this.pack); this._cast(); }
  }

  _cast() {
    const gl = this.gl; if (!actorSheet() || this.lost) return;
    if (this.castTex && this.castV !== undefined) gl.deleteTexture(this.castTex); this.castV = castVersion();
    this.castTex = canvasTexture(gl, actorSheet(), { mips: true }); this.castW = actorSheet().width; this.castH = actorSheet().height;
    // Smooth when small, square-edged when large: a figure is drawn at about
    // one source pixel per screen pixel, so both ends matter.
    params(gl, gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.NEAREST, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 2);
  }

  _vao(layout, inst) {
    const gl = this.gl, g = { vao: gl.createVertexArray(), buf: gl.createBuffer(), n: 0, cap: 0 };
    gl.bindVertexArray(g.vao); let loc = 0;
    if (inst) { gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); loc = 1; }
    gl.bindBuffer(gl.ARRAY_BUFFER, g.buf);
    const stride = layout.reduce((a, b) => a + b, 0) * 4; let off = 0;
    for (const n of layout) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off); if (inst) gl.vertexAttribDivisor(loc, 1); off += n * 4; loc++; }
    gl.bindVertexArray(null); return g;
  }
  /* A fine grid drawn many times: terrain tiles, and figures with joints. */
  _grid(layout, nx, ny) {
    const gl = this.gl, g = { vao: gl.createVertexArray(), buf: gl.createBuffer(), n: 0, cap: 0 }, v = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) v.push((i + a) / nx, (j + b) / ny);
    g.verts = v.length / 2; const q = gl.createBuffer(); gl.bindVertexArray(g.vao); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, g.buf);
    const stride = layout.reduce((a, b) => a + b, 0) * 4; let off = 0, loc = 1;
    for (const n of layout) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(loc, 1); off += n * 4; loc++; }
    gl.bindVertexArray(null); return g;
  }
  _fill(name, data, per, dynamic = false) {
    const gl = this.gl, g = this.geo[name]; gl.bindBuffer(gl.ARRAY_BUFFER, g.buf);
    if (dynamic && data.byteLength <= g.cap) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    else { gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); g.cap = data.byteLength; }
    g.n = data.length / per;
  }

  get active() { return this.on && graphics.hd && this.ready && !this.lost && !this.failed; }

  load(region) {
    this.region = region; this.ready = false;
    const o = this.over; if (!o.scene || !this.pack || this.lost) return;
    try {
      const gl = this.gl, atlas = new Atlas(this.pack, o.scene.set);
      const w = this.world = buildWorld(o.scene, o.markers, atlas, { live: !!actor('obj/chest0') });
      this._fill('solid', w.mesh, VERT_FLOATS); this._fill('bills', w.bills, INST); this._fill('water', w.water, 6); this._fill('ground', w.patches, 2);
      if (this.tex.height) gl.deleteTexture(this.tex.height); const hm = w.hmap; this.tex.height = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex.height);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, hm.w, hm.h, 0, gl.RED, gl.FLOAT, hm.data); gl.generateMipmap(gl.TEXTURE_2D); params(gl, gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
      loadEnv(region.id).then((e) => { if (!e || this.region !== region || this.lost) return; this.sh = e.sh; gl.deleteTexture(this.tex.env); this.tex.env = envTexture(gl, e); });
      this._fill('beams', new Float32Array(w.beams.flat()), 12); this._fill('emit', new Float32Array(w.emitters.flat()), 8);
      for (const k of ['atlas', 'ground', 'cls']) if (this.tex[k]) gl.deleteTexture(this.tex[k]);
      this.tex.atlas = canvasTexture(gl, atlas.cv);
      this.tex.ground = canvasTexture(gl, w.ground, { mips: true });
      const t = this.tex.cls = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w.W, w.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, w.cls);
      params(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
      this._bake(); this.settle = 2;
      this.cam = null; this.intro = o.reducedMotion ? 0 : 1; this.motifAt = -1; this.ready = true;
      this._motifs = ['sliding_window_marsh', 'twin_pointer_pass', 'dp_ruins', 'binary_tree_canopy', 'graph_wastes', 'recursive_forest', 'stack_queue_mines', 'complexity_tower'].includes(region.id);
    } catch (e) { this.failed = true; console.warn('HD-2D world failed, using classic graphics:', e); }
  }

  resize(w, h, dpr) {
    this.cssW = w; this.cssH = h; this.dpr = dpr;
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px'; this.w = 0;
  }

  _targets() {
    const m = graphics.mode; this.auto = m === 'auto' && this.autoOK !== false; if (m !== 'auto' && QUALITY[m]) this.quality = m;
    const gl = this.gl, q = this.auto ? LADDER[this.rung] : QUALITY[this.quality] || QUALITY.high;
    const k = Math.min(this.dpr, Math.sqrt(q.px / Math.max(1, this.cssW * this.cssH))), w = Math.max(64, Math.round(this.cssW * k)), h = Math.max(64, Math.round(this.cssH * k));
    if (w === this.w && h === this.h && this.q === q) return;
    for (const t of Object.values(this.tg)) Array.isArray(t) ? t.forEach(x => freeTarget(gl, x)) : freeTarget(gl, t);
    this.w = w; this.h = h; this.q = q; this.cv.width = w; this.cv.height = h;
    const hw = w >> 1, hh = h >> 1, g = this.tg = {};
    g.scene = target(gl, w, h, { depth: true });
    if (q.msaa) g.ms = msaaTarget(gl, w, h, Math.min(q.msaa, gl.getParameter(gl.MAX_SAMPLES)));
    g.opaque = target(gl, w, h, { depth: true }); const rd = q.rays; g.rays = target(gl, Math.max(8, Math.floor(w / rd)), Math.max(8, Math.floor(h / rd))); g.raysB = target(gl, g.rays.w, g.rays.h); g.lum = target(gl, 1, 1); this.lumWarm = 0;
    g.coc = target(gl, hw, hh); g.dof = target(gl, hw, hh); g.bloom = [];
    for (let i = 0, a = hw, b = hh; i < 6 && a > 8 && b > 8; i++, a >>= 1, b >>= 1) g.bloom.push(target(gl, a, b));
    g.shadow = target(gl, q.shadow, q.shadow, { hdr: false, depth: true });
    gl.bindTexture(gl.TEXTURE_2D, g.shadow.depth); params(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  }

  hour(time) {
    if (this.hourFixed !== null) return this.hourFixed;
    this.hourMode = worldTime.mode;
    if (this.hourMode === 'cycle') return (9 + time / 60) % 24;      // a day every 24 minutes
    if (this.hourMode === 'dusk') return 18.7;
    if (this.hourMode === 'noon') return 11;
    if (this.hourMode === 'night') return 23;
    const d = new Date(); return d.getHours() + d.getMinutes() / 60;
  }

  puff(px, py, big = 1) {
    const x = px / T + 0.5, z = py / T + 0.95;
    this.dust[this.dustAt++ % 24] = [x, this.world ? this.world.heightAt(x, z) + 0.05 : 0, z, this.time || 0, 3, Math.random(), 0, big];
  }

  /* World position to CSS pixels, for anything in the page that points at it. */
  project(x, y, z) {
    const m = this.vp; if (!m) return null;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w <= 0) return null;
    return { x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.cssW,
             y: (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * this.cssH };
  }
  unproject(cx, cy) {                       // CSS pixels to the ground plane
    const f = this.cam && this.basis; if (!f) return null;
    const t = Math.tan(this.fov / 2), a = this.cssW / this.cssH;
    const nx = (cx / this.cssW * 2 - 1) * t * a, ny = (1 - cy / this.cssH * 2) * t;
    const d = [0, 1, 2].map(i => f.right[i] * nx + f.up[i] * ny - f.back[i]);
    const y = this.cam.y - 0.5, k = (y - this.eye[1]) / d[1];
    return { x: (this.eye[0] + d[0] * k) * T, y: (this.eye[2] + d[2] * k) * T };
  }

  _camera(dt) {
    const o = this.over, p = o.player, W = this.world;
    const hx = p.px / T + 0.5, hz = p.py / T + 0.94, hy = W.heightAt(hx, hz);
    this.hero = [hx, hy, hz];
    const lead = p.moving && !o.reducedMotion ? 0.75 : 0;
    const f = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[p.facing] || [0, 0];
    const tx = clamp(hx + f[0] * lead, 4, W.W - 4), tz = clamp(hz + f[1] * lead * 0.7, 4, W.H - 2.5), ty = hy + 0.62;
    if (!this.cam) this.cam = { x: tx, y: ty, z: tz };
    const k = o.reducedMotion ? 1 : 1 - Math.pow(0.012, dt);
    this.cam.x = lerp(this.cam.x, tx, k); this.cam.y = lerp(this.cam.y, ty, k * 0.7); this.cam.z = lerp(this.cam.z, tz, k);
    this.zoom = lerp(this.zoom, this.zoomT, 1 - Math.pow(0.002, dt));
    this.intro = Math.max(0, this.intro - dt / 2.1); const e = this.intro * this.intro * (3 - 2 * this.intro);
    this.fov = 26 * Math.PI / 180;
    const pitch = (40 + e * 14 + (this.zoom - 1) * 9) * Math.PI / 180, dist = (22 + e * 17) * this.zoom;
    const s = this.shakeV > 0.01 ? this.shakeV : 0; this.shakeV *= Math.pow(0.002, dt);
    const c = [this.cam.x + (Math.random() - 0.5) * s, this.cam.y + (Math.random() - 0.5) * s, this.cam.z - 0.35];
    this.eye = [c[0], c[1] + Math.sin(pitch) * dist, c[2] + Math.cos(pitch) * dist];
    this.near = 3; this.far = 90; this.pitch = pitch;
    const v = lookAt(this.eye, c); this.basis = v;
    this.prevVP = this.vp; this.vp = mul(perspective(this.fov, this.w / this.h, this.near, this.far), v.m);
    this.focusDist = -(v.m[2] * hx + v.m[6] * (hy + 0.6) + v.m[10] * hz + v.m[14]);
  }

  /* The ground the camera can see, in tiles: what overworld.js must gather. */
  view() {
    const w = this.world, c = this.cam || { x: 0, z: 0 }, r = 12 * this.zoom * Math.max(1, this.cssW / this.cssH * 0.72);
    return { x0: Math.max(0, Math.floor(c.x - r)), x1: Math.min(w.W, Math.ceil(c.x + r)), y0: Math.max(0, Math.floor(c.z - 15 * this.zoom)), y1: Math.min(w.H, Math.ceil(c.z + 9 * this.zoom)) };
  }

  _actors(objs) {
    if (this.castTex && this.castV !== castVersion()) this._cast();
    const x = this.sx, out = [], cast = []; const W = this.world;
    if (this._sheetUsed) x.clearRect(0, 0, 1024, 512); let cx = 1, cy = 1, row = 0;
    const lift = 1 / Math.cos(this.pitch) * 0.94;
    for (const o of objs) {
      const b = o.hd; if (!b || !o.draw) continue;
      const a = b.key && actorsReady() && this.castTex ? actor(b.key) || actor(b.key.replace(/@.$/, '')) || (b.alt && actor(b.alt)) : null;
      if (a) {
        const fx = b.x / T, fz = b.y / T - 0.04, tall = (a.tall || 1.7) * (b.scale || 1), hgt = tall * (a.rel || 1) * lift, bob = a.air ? a.air * tall + Math.sin(this.time * 2.4 + (b.seed || 0)) * 0.05 : 0;
        const c = b.tint || [1, 1, 1];
        cast.push(fx, W.heightAt(fx, fz) + bob + (b.air || 0), fz, -0.01 - ((b.seed || 0) % 7) / 7.1, tall * (a.rel || 1) * a.w / a.h * lift * 0.94, hgt, 0.02, (b.flip ? 1 : 0) + Math.min(0.98, b.fade || 0),
          a.x / this.castW, a.y / this.castH, (a.x + a.w) / this.castW, (a.y + a.h) / this.castH, c[0], c[1], c[2], Math.max(b.glow || 0, a.glow || 0), planOf(b.key.replace(/@.$/, '')), b.move || 0, b.act || 0, b.hurt || 0);
        continue;
      }
      const w = Math.min(1000, b.w), h = b.h;
      if (cx + w + 2 > 1024) { cx = 1; cy += row + 2; row = 0; } if (cy + h + 2 > 512) break;
      x.save(); x.beginPath(); x.rect(cx, cy, w, h); x.clip();
      // The sheet's row for the feet; `drop` rows below it are room for anything
      // drawn under the ground line.
      x.translate(cx - Math.round(b.x - w / 2), cy + h - (b.drop || 0) - Math.round(b.y));
      try { o.draw(x, o); } catch (e) { /* one bad sprite never costs a frame */ }
      x.restore(); x.globalAlpha = 1;
      const fx = b.x / T, fz = b.y / T - 0.04;
      out.push(fx, W.heightAt(fx, fz) + (b.air || 0), fz, 0, w / T, h / T * lift, (b.drop || 0) / T * lift, 0,
        cx / 1024, cy / 512, (cx + w) / 1024, (cy + h) / 512, 1, 1, 1, b.glow || 0);
      cx += w + 2; row = Math.max(row, h);
    }
    // Almost everything has a painting of its own now, and then there is nothing to lift.
    this._sheetUsed = out.length > 0;
    if (out.length) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.sheetTex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.sheet); }
    this._fill('actors', new Float32Array(out), INST, true); this._fill('cast', new Float32Array(cast), INST + 4, true);
  }

  _anims(t) {
    const out = [];
    for (const a of this.world.anims) {
      const f = Math.floor(t * (a.clock === 'flame' ? 11 : 2.6)) + a.phase, r = a.rects[f % a.rects.length]; if (!r) continue;
      out.push(a.x, a.y, a.z, 0, a.w, a.h, 0.04, 0, r[0], r[1], r[2], r[3], 1, 1, 1, a.em);
    }
    this._fill('anims', new Float32Array(out), INST, true);
  }

  _uniforms(mood, vp, mirror) {
    const f = this.frame, W = this.world, h = this.hero; let i = 0; const put = (...v) => { for (const q of v) f[i++] = q; };
    f.set(vp, 0); f.set(this.lvp, 16); i = 32;
    put(...this.eye, this.time); put(h[0], h[1], h[2], this.wind); put(...mood.dir, mood.shadow); put(...mood.sun, mood.clouds);
    put(...mood.sky, mood.wet); put(...mood.bounce, mood.snow); put(...mood.fogCol, mood.fog);
    const pts = this.lit; const hs = this.project(h[0], h[1] + 0.75, h[2]) || { x: 0, y: 0 };
    const sx = this.w / this.cssW;
    put(pts.length, WATER_Y, mirror ? 1 : 0, this.h * 0.145 / this.zoom); put(this.w, this.h, hs.x * sx, this.h - hs.y * sx);
    for (let k = 0; k < NL; k++) { const l = pts[k]; if (l) put(l.x, l.y, l.z, l.r); else put(0, 0, 0, 1); }
    const taps = this.q.taps; for (let k = 0; k < NL; k++) { const l = pts[k]; if (l) put(l.v[0], l.v[1], l.v[2], taps); else put(0, 0, 0, taps); }
    f.set(invert(vp), i); i += 16; f.set(this.sh, i); i += 36; put(this.near, this.far, W.mood.indoor ? 0.75 : 0.85, W.polish);
    const gl = this.gl; gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, f); void W;
  }

  _lights(mood) {
    const c = this.cam, all = [], n = mood.night, base = lerp(0.16, 1, n), t = this.over.reducedMotion ? 0 : this.time;
    for (const l of [...this.world.lights, ...(this.over.propLights || [])]) {
      const d = Math.hypot(l.x - c.x, l.z - c.z); if (d > 15 * this.zoom + l.r) continue;
      const fl = 1 + Math.sin(t * 9 + l.x * 7) * l.f + Math.sin(t * 23 + l.z * 5) * l.f * 0.5;
      all.push({ x: l.x, y: l.y, z: l.z, r: l.r, d, v: l.c.map(q => q * fl * (l.exit ? 0.9 : base)) });
    }
    for (const l of this.extra || []) all.push({ ...l, d: 0 });
    for (const l of (this.over.wild ? this.over.wild.lanterns() : [])) all.push({ ...l, d: Math.hypot(l.x - c.x, l.z - c.z) });
    all.sort((a, b) => a.d - b.d);
    // The hero carries a lantern once it is dark enough to want one.
    const h = this.hero, k = clamp((n - 0.35) * 1.5, 0, 1);
    this.lit = all.slice(0, k > 0 ? NL - 1 : NL);
    if (k > 0) this.lit.unshift({ x: h[0] + 0.35, y: h[1] + 1.15, z: h[2] + 0.75, r: 5.2, v: [1.5 * k, 0.98 * k, 0.5 * k] });
  }

  _bind(p, unit, kind, tex, name) { const gl = this.gl; if (!p.u[name]) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, tex); gl.uniform1i(p.u[name], unit); }

  _shadowTex(p) { const gl = this.gl; this._bind(p, 4, gl.TEXTURE_2D, this.tg.shadow.depth, 'uShadow'); this._bind(p, 5, gl.TEXTURE_2D, this.tg.shadow.depth, 'uShadowZ'); gl.bindSampler(5, p.u.uShadowZ ? this.zSampler : null); }
  _hmap(p) { const gl = this.gl; this._bind(p, 6, gl.TEXTURE_2D, this.tex.height, 'uHeight'); if (p.u.uHRect) gl.uniform4fv(p.u.uHRect, this.world.hmap.rect); }
  _patch() { const gl = this.gl, g = this.geo.ground; gl.bindVertexArray(g.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, g.verts, g.n); }

  _solids(mood) {
    const gl = this.gl, W = this.world, g = this.geo.solid, p = this.pr.solid; gl.useProgram(p.p);
    this._bind(p, 0, gl.TEXTURE_2D, this.tex.ground, 'uGround'); this._bind(p, 1, gl.TEXTURE_2D, this.tex.cls, 'uClass');
    this._bind(p, 2, gl.TEXTURE_2D, this.motifTex, 'uMotif'); this._bind(p, 3, gl.TEXTURE_2D_ARRAY, this.mats, 'uMats'); this._shadowTex(p); this._hmap(p);
    gl.uniform4f(p.u.uMap, W.W, W.H, this._motifs ? 1 : 0, 0.8); gl.uniform1f(p.u.uGlow, lerp(0.12, 1, mood.night)); gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, g.n);
  }
  /* Last of the opaque things, so whatever stands on it has already said which
   * of its pixels nobody will see. */
  _ground() {
    const gl = this.gl, W = this.world, p = this.pr.ground; gl.useProgram(p.p); this._bind(p, 0, gl.TEXTURE_2D, this.tex.bakeA, 'uBakeA'); this._bind(p, 1, gl.TEXTURE_2D, this.tex.bakeB, 'uBakeB');
    this._bind(p, 2, gl.TEXTURE_2D, this.motifTex, 'uMotif'); this._shadowTex(p); this._hmap(p); gl.uniform4f(p.u.uMap, W.W, W.H, this._motifs ? 1 : 0, 0.8); this._patch();
  }
  /* The region's floor, painted once. See BAKE_FS. */
  _bake() {
    const gl = this.gl, W = this.world, r = W.hmap.rect, light = graphics.mode === 'low' || (graphics.mode === 'auto' && this.rung < 2);
    const k = Math.min(light ? 36 : 64, gl.getParameter(gl.MAX_TEXTURE_SIZE) / Math.max(r[2], r[3]), 6144 / Math.max(r[2], r[3])), w = Math.floor(r[2] * k), h = Math.floor(r[3] * k), fb = gl.createFramebuffer(), levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
    gl.activeTexture(gl.TEXTURE0); for (const n of ['bakeA', 'bakeB']) { if (this.tex[n]) gl.deleteTexture(this.tex[n]); const t = this.tex[n] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h); params(gl, gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); if (gl.aniso) gl.texParameterf(gl.TEXTURE_2D, gl.aniso.TEXTURE_MAX_ANISOTROPY_EXT, light ? 2 : 4); }
    gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex.bakeA, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.tex.bakeB, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    const p = this.pr.bake; gl.useProgram(p.p); this._bind(p, 0, gl.TEXTURE_2D, this.tex.ground, 'uGround'); this._bind(p, 1, gl.TEXTURE_2D, this.tex.cls, 'uClass'); this._bind(p, 3, gl.TEXTURE_2D_ARRAY, this.mats, 'uMats'); this._hmap(p); gl.uniform4f(p.u.uMap, W.W, W.H, 0, 0.8);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, w, h); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
    gl.activeTexture(gl.TEXTURE0); for (const n of ['bakeA', 'bakeB']) { gl.bindTexture(gl.TEXTURE_2D, this.tex[n]); gl.generateMipmap(gl.TEXTURE_2D); }
  }
  _bills(see) {
    const gl = this.gl, p = this.pr.bill; gl.useProgram(p.p); this._shadowTex(p);
    for (const [n, tex, s] of [['bills', this.tex.atlas, see], ['anims', this.tex.atlas, see], ['actors', this.sheetTex, 0]]) {
      const g = this.geo[n]; if (!g.n) continue; this._bind(p, 0, gl.TEXTURE_2D, tex, 'uTex'); gl.uniform1f(p.u.uSee, s);
      gl.bindVertexArray(g.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.n);
    }
    const c = this.geo.cast; if (c.n) { const q = this.pr.cast; gl.useProgram(q.p); this._shadowTex(q); this._bind(q, 0, gl.TEXTURE_2D, this.castTex, 'uTex'); gl.uniform1f(q.u.uSee, 0); gl.bindVertexArray(c.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, c.verts, c.n); }
  }

  _pass(p, dst, src, set) {
    const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null); gl.viewport(0, 0, dst ? dst.w : this.w, dst ? dst.h : this.h);
    gl.useProgram(p.p); this._bind(p, 0, gl.TEXTURE_2D, src, 'uSrc'); if (set) set(p.u); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  update(dt) { this.dt = dt; }

  render() {
    const gl = this.gl, o = this.over, dt = this.dt || 0.016; this._ask();
    this._targets(); this.time = (this.time || 0) + (o.reducedMotion ? 0 : dt); const time = this.time;
    const W = this.world; this._camera(dt);
    const hour = this.hour(o.time), mood = this.mood = moodAt(W.biome, hour, o.sky);
    this.wind = o.reducedMotion ? 0 : 0.8 + mood.wet * 1.2 + mood.snow * 0.8; this._lights(mood);

    if (!o.reducedMotion) this.life.step(dt, mood);
    const objs = o._gatherObjects(this.view()); objs.sort((a, b) => a.sortY - b.sortY); o._objects = objs; this._actors(objs); this._anims(time);
    const d = this.dust.filter(Boolean); if (d.length) { const all = new Float32Array(W.emitters.length * 8 + d.length * 8); all.set(W.emitters.flat()); all.set(d.flat(), W.emitters.length * 8); this._fill('emit', all, 8, true); }
    if (this._motifs && (this.motifAt < 0 || time - this.motifAt > 0.09)) {
      this.motifAt = time; this.mx.clearRect(0, 0, 768, 544); o.drawMotif(this.mx);
      canvasTexture(gl, this.motif, { mag: gl.LINEAR }, this.motifTex);
    }

    // sun
    const R = 17 * this.zoom, L = mood.dir, c = this.cam, snap = 2 * R / this.q.shadow;
    const lc = [Math.round(c.x / snap) * snap, 0, Math.round((c.z - 1) / snap) * snap];
    this.lvp = mul(ortho(R, R, 1, 70), lookAt([lc[0] + L[0] * 34, L[1] * 34, lc[2] + L[2] * 34], lc).m);

    this._uniforms(mood, this.vp, false);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.tg.shadow.fb); gl.viewport(0, 0, this.q.shadow, this.q.shadow); gl.colorMask(false, false, false, false); gl.clear(gl.DEPTH_BUFFER_BIT);
    for (const u of [4, 5]) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3);
    gl.useProgram(this.pr.solidSh.p); gl.bindVertexArray(this.geo.solid.vao); gl.drawArrays(gl.TRIANGLES, 0, this.geo.solid.n);
    const bs = this.pr.billSh; gl.useProgram(bs.p);
    for (const [n, tex] of [['bills', this.tex.atlas], ['actors', this.sheetTex]]) { const g = this.geo[n]; if (!g.n) continue; this._bind(bs, 0, gl.TEXTURE_2D, tex, 'uTex'); gl.bindVertexArray(g.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.n); }
    { const c = this.geo.cast, p = this.pr.castSh; if (c.n) { gl.useProgram(p.p); this._bind(p, 0, gl.TEXTURE_2D, this.castTex, 'uTex'); gl.bindVertexArray(c.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, c.verts, c.n); } }
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true);

    const sky = mood.fogCol;
    const main = this.tg.ms || this.tg.scene; gl.bindFramebuffer(gl.FRAMEBUFFER, main.fb); gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(sky[0], sky[1], sky[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this._solids(mood); this._bills(1); this._ground();

    // The opaque picture is finished. Copy it, so what follows can look at it.
    const copy = (from, to) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fb); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); };
    if (this.tg.ms) copy(this.tg.ms, this.tg.scene); copy(this.tg.scene, this.tg.opaque);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.tg.scene.fb); gl.viewport(0, 0, this.w, this.h);
    gl.enable(gl.BLEND);
    const ssr = (p) => { this._bind(p, 7, gl.TEXTURE_2D, this.tg.opaque.tex, 'uOpaque'); this._bind(p, 8, gl.TEXTURE_2D, this.tg.opaque.depth, 'uDepth'); this._bind(p, 9, gl.TEXTURE_2D, this.tex.env, 'uEnv'); gl.uniform1f(p.u.uSSR, this.q.reflect ? 1 : 0); };
    if (mood.wet > 0.05 || W.polish > 0) {
      const p = this.pr.gloss; gl.useProgram(p.p); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1.5, -6);
      this._bind(p, 1, gl.TEXTURE_2D, this.tex.cls, 'uClass'); this._shadowTex(p); this._hmap(p); ssr(p); gl.uniform4f(p.u.uMap, W.W, W.H, 0, 0); this._patch(); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true);
    }
    if (this.geo.water.n) {
      const p = this.pr.water; gl.useProgram(p.p); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this._bind(p, 1, gl.TEXTURE_2D, this.tex.cls, 'uClass'); this._shadowTex(p); ssr(p);
      gl.uniform4f(p.u.uMap, W.W, W.H, 0, 0); const w = W.waterTint; gl.uniform4f(p.u.uWater, w[0], w[1], w[2], 0);
      gl.bindVertexArray(this.geo.water.vao); gl.drawArrays(gl.TRIANGLES, 0, this.geo.water.n);
    }
    gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const B = this.basis;
    if (this.geo.beams.n) { gl.useProgram(this.pr.beam.p); gl.bindVertexArray(this.geo.beams.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.geo.beams.n); }
    if (this.geo.emit.n) { const p = this.pr.emit; gl.useProgram(p.p); this._shadowTex(p); this._bind(p, 8, gl.TEXTURE_2D, this.tg.opaque.depth, 'uDepth'); gl.uniform3fv(p.u.uCamR, B.right); gl.uniform3fv(p.u.uCamU, B.up); gl.bindVertexArray(this.geo.emit.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.geo.emit.n); }
    { const p = this.pr.part; gl.useProgram(p.p); gl.uniform3fv(p.u.uCamR, B.right); gl.uniform3fv(p.u.uCamU, B.up); gl.bindVertexArray(this.geo.seeds.vao);
      for (const a of airFor(mood, o.sky, W.biome)) { gl.uniform4f(p.u.uKind, a.kind, a.size, a.speed, a.alpha); gl.uniform4f(p.u.uBox, 14 * this.zoom, 6, 11 * this.zoom, a.slant); gl.uniform4fv(p.u.uCol, a.col); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(1000, Math.round(a.n))); } }
    this.fx.draw(this.vp, B.right, B.up, time, mood.sky.map((v, i) => v * 0.9 + mood.sun[i] * 0.3));
    gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);

    this._post(mood, dt);
    if (this.asking) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.asked.push(this.asking); this.asking = null; }
    this._govern();
  }

  _post(mood, dt) {
    const gl = this.gl, g = this.tg, P = this.pr; gl.bindSampler(5, null);
    this._pass(P.rays, g.rays, g.opaque.tex, (u) => { this._bind(P.rays, 1, gl.TEXTURE_2D, g.opaque.depth, 'uDepth'); this._bind(P.rays, 4, gl.TEXTURE_2D, g.shadow.depth, 'uShadow'); gl.uniform4f(u.uRay, mood.rays, lerp(0.25, 1, mood.night), 0, 0); });
    this._pass(P.rayblur, g.raysB, g.rays.tex, (u) => gl.uniform2f(u.uTexel, 1 / g.rays.w, 1 / g.rays.h));
    this._pass(P.coc, g.coc, g.scene.tex, (u) => { gl.uniform4f(u.uDof, this.near, this.far, this.focusDist, this.q.dof ? 1 : 0); this._bind(P.coc, 1, gl.TEXTURE_2D, g.scene.depth, 'uDepth'); });
    if (this.q.dof) this._pass(P.dof, g.dof, g.coc.tex, (u) => gl.uniform2f(u.uTexel, 1 / g.coc.w, 1 / g.coc.h));
    const b = g.bloom;
    this._pass(P.bright, b[0], g.scene.tex, (u) => { gl.uniform2f(u.uTexel, 1 / this.w, 1 / this.h); gl.uniform1f(u.uKnee, lerp(1.05, 0.62, mood.night)); });
    for (let i = 1; i < b.length; i++) this._pass(P.down, b[i], b[i - 1].tex, (u) => gl.uniform2f(u.uTexel, 1 / b[i - 1].w, 1 / b[i - 1].h));
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); this.lumWarm++;
    this._pass(P.lum, g.lum, g.coc.tex, (u) => gl.uniform1f(u.uRate, this.lumWarm < 4 || this.over.reducedMotion ? 1 : 1 - Math.pow(0.25, dt)));
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = b.length - 1; i > 0; i--) this._pass(P.up, b[i - 1], b[i].tex, (u) => { gl.uniform2f(u.uTexel, 1 / b[i].w, 1 / b[i].h); gl.uniform1f(u.uGain, 0.82); });
    gl.disable(gl.BLEND);
    this.flash = Math.max(0, this.flash - dt * 2.6);
    this._pass(P.final, null, g.scene.tex, (u) => {
      this._bind(P.final, 1, gl.TEXTURE_2D, this.q.dof ? g.dof.tex : g.coc.tex, 'uDof'); this._bind(P.final, 2, gl.TEXTURE_2D, b[0].tex, 'uBloom');
      this._bind(P.final, 3, gl.TEXTURE_2D, g.raysB.tex, 'uRays'); this._bind(P.final, 6, gl.TEXTURE_2D, g.lum.tex, 'uLum'); this._bind(P.final, 8, gl.TEXTURE_2D, g.scene.depth, 'uDepth');
      gl.uniformMatrix4fv(u.uPrevVP, false, this.prevVP || this.vp); gl.uniform1f(u.uBlurAmt, this.over.reducedMotion || !this.q.dof ? 0 : clamp(0.012 / Math.max(dt, 0.008), 0, 1.2));
      gl.uniform4f(u.uGrade, mood.exposure, mood.sat, 0.52, lerp(0.2, 0.34, mood.night)); gl.uniform3fv(u.uShadowTint, mood.shadowTint); gl.uniform3fv(u.uLightTint, mood.lightTint);
      gl.uniform4f(u.uFx, this.time, Math.max(this.flash, this.over.flash > 0 ? this.over.flash * 0.3 : 0), this.transition, mood.shafts); gl.uniform2f(u.uRes, this.w, this.h);
    });
  }

  /* How long the graphics card itself took, where the browser will say. */
  _ask() {
    const gl = this.gl, T = this.timer; if (!T || !this.auto) return;
    if (this.asked.length && gl.getQueryParameter(this.asked[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.asked.shift(); if (!gl.getParameter(T.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gpuMs = this.gpuMs ? lerp(this.gpuMs, ms, 0.15) : ms; } gl.deleteQuery(q); }
    if (this.asked.length < 2) { this.asking = gl.createQuery(); gl.beginQuery(T.TIME_ELAPSED_EXT, this.asking); }
  }

  /* Automatic quality. Down within a second when frames run long, by two rungs
   * when they run very long. Up only when there is clearly room, and never back
   * to a rung that has already failed. What it settles on is remembered. */
  _govern() {
    // By the wall clock: a machine drawing three frames a second needs help sooner, not later.
    const now = performance.now(), ms = now - (this.govAt || now); this.govAt = now; if (!this.auto || ms > 3000) return;
    if (this.settle > 0) { this.settle -= ms / 1000; this.winAt = now; return; }
    this.frames++; if (ms > 20.5) this.over20++; if (ms > 34) this.over34 = (this.over34 || 0) + 1;
    if (this.frames < 45 && !(now - this.winAt > 1200 && this.frames > 2)) return; this.winAt = now; const late = this.over20 / this.frames, very = (this.over34 || 0) / this.frames; this.frames = this.over20 = this.over34 = 0;
    if ((late > 0.4 || this.gpuMs > 14) && this.rung > 0) { this.top = Math.max(0, this.rung - 1); this._step(very > 0.5 ? -2 : -1); return; }
    this.good = late < 0.08 ? this.good + 1 : 0;
    if (this.rung < this.top && (this.gpuMs ? this.gpuMs < 6 && this.good >= 4 : this.good >= 14)) this._step(1);
  }
  _step(n) { this.rung = clamp(this.rung + n, 0, LADDER.length - 1); this.settle = 0.6; this.good = 0; this.gpuMs = 0; try { localStorage.setItem(RUNG, String(this.rung)); } catch (e) { /* storage is off */ } }
}
export { norm };
