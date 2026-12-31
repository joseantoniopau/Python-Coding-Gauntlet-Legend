/* The art pack and the sprite atlas.
 *
 * The pack (web/art/hd) holds world materials and trees painted for this game.
 * Every piece has a drawn fallback, so a missing file costs detail and nothing
 * else: the game still runs with the folder deleted. */
import { MAT_COUNT } from './world.js';
import { params } from './gl.js';

const BASE = '/art/hd/';
const LAYER = 256;

function loadImage(src) {
  return new Promise((res) => {
    const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src;
  });
}

export async function loadPack() {
  const [materials, trees, meta] = await Promise.all([
    loadImage(BASE + 'materials.webp'), loadImage(BASE + 'trees.webp'),
    Promise.resolve().then(() => fetch(BASE + 'trees.json')).then(r => (r.ok ? r.json() : null)).catch(() => null)]);
  return { materials, trees: trees && meta ? trees : null, meta };
}

/* Ten 256px layers. Ground layers carry detail around mid-grey, so the region's
 * own palette decides the colour; the rest are full colour. The strip's second
 * row is a mask of lit glass. */
export function materialArray(gl, pack) {
  const data = new Uint8Array(LAYER * LAYER * 4 * MAT_COUNT);
  const c = document.createElement('canvas'); c.width = LAYER * MAT_COUNT; c.height = LAYER * 2;
  const x = c.getContext('2d', { willReadFrequently: true });
  let ok = false;
  if (pack.materials) { x.drawImage(pack.materials, 0, 0, c.width, c.height); ok = true; }
  const src = ok ? x.getImageData(0, 0, c.width, c.height).data : null;
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let l = 0; l < MAT_COUNT; l++) for (let j = 0; j < LAYER; j++) for (let i = 0; i < LAYER; i++) {
    const o = (l * LAYER * LAYER + j * LAYER + i) * 4;
    if (src) {
      const k = (j * c.width + l * LAYER + i) * 4, m = ((j + LAYER) * c.width + l * LAYER + i) * 4;
      data[o] = src[k]; data[o + 1] = src[k + 1]; data[o + 2] = src[k + 2]; data[o + 3] = src[m];
    } else {
      const v = 110 + (((i >> 3) * 73 ^ (j >> 3) * 151) % 40) + rnd() * 12;
      data[o] = v; data[o + 1] = v; data[o + 2] = v; data[o + 3] = 0;
    }
  }
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, LAYER, LAYER, MAT_COUNT, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  params(gl, gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.NEAREST, gl.REPEAT);
  if (gl.aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, gl.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  return t;
}

export class Atlas {
  constructor(pack, set) {
    this.size = 2048;
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = this.size;
    this.x = this.cv.getContext('2d'); this.x.imageSmoothingEnabled = false;
    this.px = 2; this.py = 2; this.row = 0; this.map = new Map(); this.pack = pack; this.set = set; this.trees = {};
    this.blades = [0, 1, 2, 3].map(i => this._drawn(16, 14, (g) => {
      let s = 11 + i * 37; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let b = 0; b < 6 + i; b++) {
        const bx = 2 + Math.floor(r() * 12), hh = 6 + Math.floor(r() * 7), lean = r() * 2.4 - 1.2;
        for (let y = 0; y < hh; y++) {
          const v = Math.floor(120 + 135 * (y / hh)); g.fillStyle = `rgb(${v},${v},${Math.floor(v * 0.86)})`;
          g.fillRect(Math.max(0, Math.min(15, Math.round(bx + lean * (y / hh) * (y / hh) * 3))), 13 - y, 1, 1);
        }
      }
    }));
    this.flowers = [['#fff3f8', '#f4c23c'], ['#ffd34a', '#d8821e'], ['#e66a7c', '#ffe08a'], ['#8f9cff', '#fff0b0']].map(([p, q]) => this._drawn(7, 10, (g) => {
      g.fillStyle = '#3f7a34'; g.fillRect(3, 4, 1, 6); g.fillRect(4, 7, 1, 1);
      g.fillStyle = p; g.fillRect(2, 1, 3, 3); g.fillRect(3, 0, 1, 5); g.fillRect(1, 2, 5, 1); g.fillStyle = q; g.fillRect(3, 2, 1, 1);
    }));
    this.bush = set.bush ? this.canvas(Array.isArray(set.bush) ? set.bush[0] : set.bush) : null;
  }

  _slot(w, h) {
    if (this.px + w + 2 > this.size) { this.px = 2; this.py += this.row + 2; this.row = 0; }
    if (this.py + h + 2 > this.size) return null;
    const s = [this.px, this.py]; this.px += w + 2; this.row = Math.max(this.row, h); return s;
  }
  _uv(s, w, h) { const z = this.size; return [s[0] / z, s[1] / z, (s[0] + w) / z, (s[1] + h) / z]; }
  _drawn(w, h, fn) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d')); return this.canvas(c);
  }
  canvas(img) {
    if (this.map.has(img)) return this.map.get(img);
    const s = this._slot(img.width, img.height); if (!s) return null;
    this.x.drawImage(img, s[0], s[1]);
    const r = this._uv(s, img.width, img.height); this.map.set(img, r); return r;
  }
  blade(i) { return this.blades[i & 3]; }
  flower(i) { return this.flowers[i & 3]; }
  sprite(k) { return this[k] || null; }
  /* A small prop from the pack, or null and the caller draws the old sprite. */
  prop(kind) { return this.pack.trees && this.pack.meta[kind] ? this.tree(kind, 0) : null; }
  tree(kind, n) {
    const m = this.pack.trees && this.pack.meta[kind];
    if (m) {
      if (!this.trees[kind]) {
        const s = this._slot(m.w, m.h); if (!s) return null;
        this.x.drawImage(this.pack.trees, m.x, m.y, m.w, m.h, s[0], s[1], m.w, m.h);
        this.trees[kind] = { rect: this._uv(s, m.w, m.h), h: m.tall, w: m.tall * m.w / m.h, glow: m.glow || 0, light: m.light };
      }
      return this.trees[kind];
    }
    const bank = this.set.tree; if (!bank || !bank.length) return null;
    const img = bank[n % bank.length]; const r = this.canvas(img);
    return r && { rect: r, w: img.width / 16 * 1.35, h: img.height / 16 * 1.5, glow: 0 };
  }
}
