/* The small amount of GL plumbing the HD-2D renderers share. */

export function getGL(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false,
      stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  } catch (e) { return null; }
  if (!gl || typeof gl.createVertexArray !== 'function') return null;
  // Lighting is HDR end to end. Without a renderable half-float there is no
  // bloom and no exposure, and the classic renderer is the better picture.
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  gl.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  return gl;
}

export function program(gl, vs, fs, name = '') {
  const mk = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(`hd2d shader ${name}: ${gl.getShaderInfoLog(s)}`);
    }
    return s;
  };
  const p = gl.createProgram();
  const a = mk(gl.VERTEX_SHADER, vs), b = mk(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`hd2d link ${name}: ${gl.getProgramInfoLog(p)}`);
  }
  gl.deleteShader(a); gl.deleteShader(b);
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const loc = gl.getUniformLocation(p, info.name);
    if (loc) u[info.name.replace(/\[0\]$/, '')] = loc;
  }
  const bi = gl.getUniformBlockIndex(p, 'Frame');
  if (bi !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, bi, 0);
  return { p, u };
}

/* A colour target, optionally with a sampled depth texture. */
export function target(gl, w, h, { hdr = true, depth = false, linear = true } = {}) {
  const t = { w, h, fb: gl.createFramebuffer(), tex: gl.createTexture(), depth: null };
  gl.bindTexture(gl.TEXTURE_2D, t.tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, hdr ? gl.RGBA16F : gl.RGBA8, w, h);
  params(gl, gl.TEXTURE_2D, linear ? gl.LINEAR : gl.NEAREST, linear ? gl.LINEAR : gl.NEAREST, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
  if (depth) {
    t.depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t.depth);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
    params(gl, gl.TEXTURE_2D, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.depth, 0);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return t;
}

export function msaaTarget(gl, w, h, samples) {
  const t = { w, h, fb: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer() };
  gl.bindRenderbuffer(gl.RENDERBUFFER, t.c);
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, w, h);
  gl.bindRenderbuffer(gl.RENDERBUFFER, t.d);
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, t.c);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.d);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok) { freeTarget(gl, t); return null; }
  return t;
}

export function freeTarget(gl, t) {
  if (!t) return;
  if (t.fb) gl.deleteFramebuffer(t.fb);
  if (t.tex) gl.deleteTexture(t.tex);
  if (t.depth) gl.deleteTexture(t.depth);
  if (t.c) gl.deleteRenderbuffer(t.c);
  if (t.d) gl.deleteRenderbuffer(t.d);
}

export function params(gl, kind, min, mag, wrap) {
  gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, mag);
  gl.texParameteri(kind, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(kind, gl.TEXTURE_WRAP_T, wrap);
}

export function canvasTexture(gl, src, { srgb = true, mips = false, mag, wrap } = {}, tex = null) {
  const t = tex || gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
  const m = mag === undefined ? gl.NEAREST : mag;
  params(gl, gl.TEXTURE_2D, mips ? gl.LINEAR_MIPMAP_LINEAR : m, m, wrap || gl.CLAMP_TO_EDGE);
  return t;
}

/* Value noise as a tiling picture: 64 units across, eight texels to a unit. */
export function noiseTexture(gl) {
  const N = 512, d = new Uint8Array(N * N * 2), h = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967295; };
  const layer = (cells, seed) => { const g = new Float32Array(cells * cells), o = new Float32Array(N * N), s = N / cells; for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) g[y * cells + x] = h(x + seed * 131, y + seed * 57);
    for (let y = 0; y < N; y++) { const fy = y / s, j = Math.floor(fy); let v = fy - j; v = v * v * (3 - 2 * v); const r0 = j % cells * cells, r1 = (j + 1) % cells * cells; for (let x = 0; x < N; x++) { const fx = x / s, i = Math.floor(fx); let u = fx - i; u = u * u * (3 - 2 * u); const i1 = (i + 1) % cells; o[y * N + x] = (g[r0 + i] * (1 - u) + g[r0 + i1] * u) * (1 - v) + (g[r1 + i] * (1 - u) + g[r1 + i1] * u) * v; } } return o; };
  const a = layer(64, 1), b = layer(128, 2), c = layer(256, 3), e = layer(512, 4);
  for (let i = 0; i < N * N; i++) { d[i * 2] = 255 * (a[i] * .5 + b[i] * .25 + c[i] * .125 + e[i] * .0625) / .9375; d[i * 2 + 1] = 255 * a[i]; }
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, N, N, 0, gl.RG, gl.UNSIGNED_BYTE, d); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  params(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.REPEAT); return t;
}

/* ---- column-major 4x4 ---- */
export function mul(a, b, o = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
export function invert(m, o = new Float32Array(16)) {
  const b = [m[0] * m[5] - m[1] * m[4], m[0] * m[6] - m[2] * m[4], m[0] * m[7] - m[3] * m[4], m[1] * m[6] - m[2] * m[5], m[1] * m[7] - m[3] * m[5], m[2] * m[7] - m[3] * m[6],
    m[8] * m[13] - m[9] * m[12], m[8] * m[14] - m[10] * m[12], m[8] * m[15] - m[11] * m[12], m[9] * m[14] - m[10] * m[13], m[9] * m[15] - m[11] * m[13], m[10] * m[15] - m[11] * m[14]];
  const d = 1 / (b[0] * b[11] - b[1] * b[10] + b[2] * b[9] + b[3] * b[8] - b[4] * b[7] + b[5] * b[6]);
  o[0] = (m[5] * b[11] - m[6] * b[10] + m[7] * b[9]) * d; o[1] = (m[2] * b[10] - m[1] * b[11] - m[3] * b[9]) * d; o[2] = (m[13] * b[5] - m[14] * b[4] + m[15] * b[3]) * d; o[3] = (m[10] * b[4] - m[9] * b[5] - m[11] * b[3]) * d;
  o[4] = (m[6] * b[8] - m[4] * b[11] - m[7] * b[7]) * d; o[5] = (m[0] * b[11] - m[2] * b[8] + m[3] * b[7]) * d; o[6] = (m[14] * b[2] - m[12] * b[5] - m[15] * b[1]) * d; o[7] = (m[8] * b[5] - m[10] * b[2] + m[11] * b[1]) * d;
  o[8] = (m[4] * b[10] - m[5] * b[8] + m[7] * b[6]) * d; o[9] = (m[1] * b[8] - m[0] * b[10] - m[3] * b[6]) * d; o[10] = (m[12] * b[4] - m[13] * b[2] + m[15] * b[0]) * d; o[11] = (m[9] * b[2] - m[8] * b[4] - m[11] * b[0]) * d;
  o[12] = (m[5] * b[7] - m[4] * b[9] - m[6] * b[6]) * d; o[13] = (m[0] * b[9] - m[1] * b[7] + m[2] * b[6]) * d; o[14] = (m[13] * b[1] - m[12] * b[3] - m[14] * b[0]) * d; o[15] = (m[8] * b[3] - m[9] * b[1] + m[10] * b[0]) * d;
  return o;
}
export function perspective(fov, asp, n, f) {
  const t = 1 / Math.tan(fov / 2), o = new Float32Array(16);
  o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
  return o;
}
export function ortho(r, t, n, f) {
  const o = new Float32Array(16);
  o[0] = 1 / r; o[5] = 1 / t; o[10] = -2 / (f - n); o[14] = -(f + n) / (f - n); o[15] = 1;
  return o;
}
export function lookAt(e, c, up = [0, 1, 0]) {
  const z = norm([e[0] - c[0], e[1] - c[1], e[2] - c[2]]);
  const x = norm(cross(up, z)), y = cross(z, x);
  return { m: new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -dot(x, e), -dot(y, e), -dot(z, e), 1]), right: x, up: y, back: z };
}
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
