/* The region's painting, used as an HDRI.
 *
 * A panorama is a picture of what surrounds the player, which is exactly what
 * an environment map is. Its sky is wrapped over the top half of the sphere and
 * its floor under the bottom, highlights are pushed back up past white, and two
 * things come out: nine irradiance coefficients for ambient light, and a small
 * blurred sphere for reflections that miss the screen. */
import { params } from './gl.js';
const W = 128, H = 64;
const cache = new Map();

function load(id) {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = `/art/hd/${id}.webp`; });
}

export function loadEnv(id) {
  if (!cache.has(id)) cache.set(id, load(id).then((img) => (img ? bake(img) : null)).catch(() => null));
  return cache.get(id);
}

function bake(img) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
  // Mirrored halves, so the seam behind the camera is not a seam.
  const hz = 0.6, put = (flip) => {
    x.save(); if (flip) { x.translate(W, 0); x.scale(-1, 1); }
    x.drawImage(img, 0, 0, img.width, img.height * hz, 0, 0, W / 2 + 1, H / 2);
    x.drawImage(img, 0, img.height * hz, img.width, img.height * (1 - hz), 0, H / 2, W / 2 + 1, H / 2); x.restore();
  };
  put(false); put(true);
  const px = x.getImageData(0, 0, W, H).data, hdr = new Float32Array(W * H * 4), sh = new Float32Array(36);
  let wsum = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = (j * W + i) * 4, rgb = [0, 1, 2].map(n => Math.pow(px[k + n] / 255, 2.2)), m = Math.max(...rgb), boost = 1 + 7 * Math.pow(m, 5);
    for (let n = 0; n < 3; n++) hdr[k + n] = rgb[n] * boost; hdr[k + 3] = 1;
    const th = (0.5 - (j + 0.5) / H) * Math.PI, ph = ((i + 0.5) / W - 0.5) * Math.PI * 2, y = Math.sin(th), r = Math.cos(th), X = Math.sin(ph) * r, Z = -Math.cos(ph) * r;
    const B = [0.282095, 0.488603 * y, 0.488603 * Z, 0.488603 * X, 1.092548 * X * y, 1.092548 * y * Z, 0.315392 * (3 * Z * Z - 1), 1.092548 * X * Z, 0.546274 * (X * X - y * y)];
    wsum += r; for (let b = 0; b < 9; b++) for (let n = 0; n < 3; n++) sh[b * 4 + n] += hdr[k + n] * B[b] * r;
  }
  // Cosine lobe, then scaled so the average direction reads 1: the clock sets
  // how bright the day is, the painting sets its colour and where it comes from.
  const A = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25], norm = 4 * Math.PI / wsum;
  const lum = (sh[0] * 0.2126 + sh[1] * 0.7152 + sh[2] * 0.0722) * norm * 0.282095 || 1;
  for (let b = 0; b < 9; b++) for (let n = 0; n < 3; n++) sh[b * 4 + n] *= norm * A[b] / lum;
  for (let n = 0; n < 3; n++) sh[n] = sh[n] * 0.7 + 0.3 / 0.282095;             // never a full colour cast
  for (let k = 0; k < hdr.length; k += 4) for (let n = 0; n < 3; n++) hdr[k + n] = Math.min(24, hdr[k + n] / lum);
  return { sh, hdr, w: W, h: H };
}

export function envTexture(gl, env) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.FLOAT, env ? env.hdr : new Float32Array(W * H * 4).fill(1));
  gl.generateMipmap(gl.TEXTURE_2D); params(gl, gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); return t;
}
export const FLAT_SH = (() => { const s = new Float32Array(36); s[0] = s[1] = s[2] = 1 / 0.282095; return s; })();
