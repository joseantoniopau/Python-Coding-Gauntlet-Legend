/* Turns a tile map into a diorama.
 *
 * The map, its collision and every id on it still belong to overworld.js. This
 * file only reads them: the grid becomes ground with height, cliffs become
 * rock, water sinks into a bed, houses get walls and a roof. One unit is one
 * tile; x runs east, z runs south, y is up. */
import * as tiles from '../tiles.js';
import { MOOD } from './mood.js';

const T = tiles.TILE_SIZE;
const C = tiles.TERRAIN;
export const M = 13;                      // tiles of scenery beyond the map edge
export const WATER_Y = -0.17;
export const MAT = { GRASS: 0, PATH: 1, STONE: 2, SAND: 3, CLIFF: 4, ROOF: 5, TIMBER: 6, MASON: 7, PLANK: 8, PLAIN: 9 };
export const MAT_COUNT = 10;

const h2 = (x, y, s = 0) => {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519);
  n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const vn = (x, y, s = 0) => {
  const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j;
  f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  const a = h2(i, j, s), b = h2(i + 1, j, s), c = h2(i, j + 1, s), d = h2(i + 1, j + 1, s);
  return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g;
};

/* A growing vertex buffer: pos3 nor3 uv2 mat4 tint3. */
class Mesh {
  constructor() { this.v = []; }
  vert(p, n, u, v, m, t) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v, m[0], m[1], m[2], m[3], t[0], t[1], t[2]); }
  tri(a, b, c, n, ua, ub, uc, m, t) { this.vert(a, n, ua[0], ua[1], m, t); this.vert(b, n, ub[0], ub[1], m, t); this.vert(c, n, uc[0], uc[1], m, t); }
  quad(a, b, c, d, n, ua, ub, uc, ud, m, t) { this.tri(a, b, c, n, ua, ub, uc, m, t); this.tri(a, c, d, n, ua, uc, ud, m, t); }
  box(x0, y0, z0, x1, y1, z1, m, t, uv = 0.5) {
    const q = (a, b, c, d, n, w, h) => this.quad(a, b, c, d, n, [0, h * uv], [w * uv, h * uv], [w * uv, 0], [0, 0], m, t);
    const X = x1 - x0, Y = y1 - y0, Z = z1 - z0;
    q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], X, Y);
    q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], X, Y);
    q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], Z, Y);
    q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], Z, Y);
    q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], X, Z);
  }
}
export const VERT_FLOATS = 15;

export function buildWorld(scene, markers, art, opts = {}) {
  const { grid, w: W, h: H, biome, seed } = scene;
  const mood = MOOD[biome] || MOOD.grass;
  const rocky = grid[0][0] === C.CLIFF;
  const S = seed | 0;
  const cx = W + 2 * M, cy = H + 2 * M;

  /* ---- what is where, including the land beyond the edge ---- */
  const code = (x, y) => {
    if (x >= 0 && y >= 0 && x < W && y < H) return grid[y][x];
    const out = Math.max(-x, -y, x - W + 1, y - H + 1);
    if (rocky) return C.CLIFF;
    if (out < 3) return C.TREE;
    return vn(x * 0.21, y * 0.21, S + 5) > 0.40 ? C.TREE : C.GRASS;
  };
  const isWet = (c) => c === C.WATER || c === C.LAVA || c === C.BRIDGE;
  const houses = markers.filter(m => m.kind === 'building');

  /* ---- ground height, at tile corners ---- */
  const hw = cx + 1, hh = cy + 1;
  const hgt = new Float32Array(hw * hh);
  const amp = rocky ? 0.24 : biome === 'highland' || biome === 'mountain' ? 1.15 : biome === 'village' ? 0.55 : 0.85;
  for (let j = 0; j < hh; j++) for (let i = 0; i < hw; i++) {
    const x = i - M, y = j - M;
    let wet = 0, path = 0, all = 0;
    for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
      const c = code(x + dx, y + dy);
      if (isWet(c)) wet++;
      if (c === C.PATH || c === C.BRIDGE || c === C.SHRINE) path++;
      all++;
    }
    let v = (vn(x * 0.17, y * 0.17, S) - 0.42) * 2 * amp + (vn(x * 0.5, y * 0.5, S + 1) - 0.5) * 0.12;
    // ease every slope down to the water's edge
    let near = 9;
    for (let dy = -3; dy <= 2; dy++) for (let dx = -3; dx <= 2; dx++) if (isWet(code(x + dx, y + dy))) near = Math.min(near, Math.hypot(dx + 0.5, dy + 0.5));
    v *= Math.min(1, Math.max(0, (near - 0.7) / 2.6));
    if (path) v *= 0.8;
    if (wet === all) v = -0.62; else if (wet) v = -0.03;
    hgt[j * hw + i] = v;
  }
  for (const m of houses) {       // houses stand level
    let s = 0; const k = [];
    for (let y = -1; y <= 3; y++) for (let x = -1; x <= 3; x++) k.push((m.y + y + M) * hw + m.x + x + M);
    for (const i of k) s += hgt[i] || 0; s /= k.length;
    for (const i of k) if (hgt[i] > -0.02) hgt[i] = s;
  }
  /* ---- the heightmap: eight samples a tile, smooth between corners, with the
   * wear of the world added: wheel ruts in the road, lumps in the turf ---- */
  const R = 8, mw = cx * R + 1, mh = cy * R + 1, hmap = new Float32Array(mw * mh);
  const at0 = (x, y) => hgt[Math.min(hh - 1, Math.max(0, y)) * hw + Math.min(hw - 1, Math.max(0, x))];
  const cub = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
    const gx0 = i / R, gy0 = j / R, x = Math.min(cx - 1, Math.floor(gx0)), y = Math.min(cy - 1, Math.floor(gy0)), u = gx0 - x, v = gy0 - y;
    const row = (q) => cub(at0(x - 1, y + q), at0(x, y + q), at0(x + 1, y + q), at0(x + 2, y + q), u);
    let h = cub(row(-1), row(0), row(1), row(2), v);
    const wx = gx0 - M, wy = gy0 - M, c = code(Math.floor(wx), Math.floor(wy));
    if (h > -0.02) {
      if (c === C.PATH) h += -0.05 + (vn(wx * 2.3, wy * 2.3, S + 7) - 0.5) * 0.05;
      else if (c === C.GRASS || c === C.TREE) h += (vn(wx * 1.7, wy * 1.7, S + 8) - 0.5) * 0.13 + (vn(wx * 4.1, wy * 4.1, S + 9) - 0.5) * 0.05;
      else h += (vn(wx * 3.1, wy * 3.1, S + 10) - 0.5) * 0.045;
    }
    hmap[j * mw + i] = h;
  }
  const sample = (fx, fz) => {
    const x = Math.min(mw - 1.001, Math.max(0, (fx + M) * R)), y = Math.min(mh - 1.001, Math.max(0, (fz + M) * R)), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, k = j * mw + i;
    return (hmap[k] * (1 - a) + hmap[k + 1] * a) * (1 - b) + (hmap[k + mw] * (1 - a) + hmap[k + mw + 1] * a) * b;
  };
  const corner = (x, y) => sample(x, y);
  const heightAt = (fx, fz) => (code(Math.floor(fx), Math.floor(fz)) === C.BRIDGE ? 0.07 : sample(fx, fz));

  /* ---- the painted map, straight from tiles.js, plus its material mask ---- */
  const ground = document.createElement('canvas');
  ground.width = W * T; ground.height = H * T;
  const gx = ground.getContext('2d', { willReadFrequently: true });
  gx.imageSmoothingEnabled = false;
  tiles.drawGround(gx, scene, { x0: 0, y0: 0, x1: W, y1: H }, 0);
  const px = gx.getImageData(0, 0, ground.width, ground.height).data;
  const lin = (v) => Math.pow(v / 255, 2.2);
  const colourOf = (x, y) => {
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = 2; j < T; j += 4) for (let i = 2; i < T; i += 4) { const k = ((y * T + j) * W * T + x * T + i) * 4; r += px[k]; g += px[k + 1]; b += px[k + 2]; n++; }
    return [lin(r / n), lin(g / n), lin(b / n)];
  };
  const avg = {};
  const cells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = grid[y][x], q = colourOf(x, y); cells.push(q);
    const a = avg[c] || (avg[c] = [0, 0, 0, 0]); a[0] += q[0]; a[1] += q[1]; a[2] += q[2]; a[3]++;
  }
  const mean = (c, d) => (avg[c] ? avg[c].slice(0, 3).map(v => v / avg[c][3]) : d);
  const grassMean = mean(C.GRASS, [0.1, 0.2, 0.06]);
  // Beds and rock tops are painted over with neighbouring ground so the shader
  // never samples a flat blue tile under real water.
  const cls = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = grid[y][x], k = (y * W + x) * 4;
    cls[k] = isWet(c) ? 255 : 0;
    cls[k + 1] = c === C.PATH || c === C.CHEST ? 255 : 0;
    cls[k + 2] = c === C.STONE || c === C.CLIFF || c === C.SHRINE || (rocky && c === C.GRASS) ? 255 : 0;
    cls[k + 3] = c === C.SAND || (c === C.GRASS && ['arena', 'wastes'].includes(biome)) ? 255 : 0;
    if (isWet(c)) {
      gx.fillStyle = c === C.LAVA ? '#2a1410' : '#6a624a'; gx.fillRect(x * T, y * T, T, T);
    } else if (c === C.CLIFF || c === C.BUILDING) {
      const g = grassMean.map(v => Math.round(Math.pow(v, 1 / 2.2) * 255 * (c === C.CLIFF ? 0.7 : 0.9)));
      gx.fillStyle = `rgb(${g[0]},${g[1]},${g[2]})`; gx.fillRect(x * T, y * T, T, T);
    }
  }

  const mesh = new Mesh();

  /* ---- cliffs ---- */
  const dist = new Map();
  const cd = (x, y) => {
    if (code(x, y) !== C.CLIFF) return 0;
    const key = y * 512 + x; if (dist.has(key)) return dist.get(key);
    let d = 5;
    for (let r = 1; r <= 4 && d === 5; r++) for (let i = -r; i <= r && d === 5; i++) {
      if (code(x + i, y - r) !== C.CLIFF || code(x + i, y + r) !== C.CLIFF || code(x - r, y + i) !== C.CLIFF || code(x + r, y + i) !== C.CLIFF) d = r;
    }
    dist.set(key, d); return d;
  };
  const top = (x, y) => {
    const d = cd(x, y); if (!d) return -1;
    let v = 0.95 + 0.72 * Math.min(d - 1, 3) + Math.floor(h2(x >> 1, y >> 1, S + 3) * 3) * 0.24;
    if (y > H - 4) v = Math.min(v, 0.8);          // never wall off the camera
    return v;
  };
  const cliffTint = mean(C.CLIFF, mean(C.STONE, [0.16, 0.15, 0.15])).map(v => Math.max(0.02, v * 1.5));
  const cliffTop = cliffTint.map((v, i) => v * 0.45 + grassMean[i] * (rocky ? 0.35 : 0.75));
  const jit = (x, y, s) => (h2(x, y, S + s) - 0.5);
  const rock = [MAT.CLIFF, 1, 0, 0];
  const TC = (x, y, v) => [x + jit(x, y, 11) * 0.3, v + jit(x, y, 13) * 0.22, y + jit(x, y, 12) * 0.3];
  for (let y = -M; y < H + M; y++) for (let x = -M; x < W + M; x++) {
    const a = top(x, y); if (a < 0) continue;
    mesh.quad(TC(x, y + 1, a), TC(x + 1, y + 1, a), TC(x + 1, y, a), TC(x, y, a), [0, 1, 0],
      [x * 0.4, y * 0.4 + 0.4], [x * 0.4 + 0.4, y * 0.4 + 0.4], [x * 0.4 + 0.4, y * 0.4], [x * 0.4, y * 0.4], [MAT.CLIFF, 1, 0, 0], cliffTop);
    for (const [dx, dy, ax, ay, bx, by] of [[0, 1, 0, 1, 1, 1], [0, -1, 1, 0, 0, 0], [1, 0, 1, 1, 1, 0], [-1, 0, 0, 0, 0, 1]]) {
      const b = top(x + dx, y + dy); if (b >= a) continue;
      const X0 = x + ax, Z0 = y + ay, X1 = x + bx, Z1 = y + by;
      const f0 = b < 0 ? corner(X0, Z0) - 0.25 : b - 0.15, f1 = b < 0 ? corner(X1, Z1) - 0.25 : b - 0.15;
      const rows = Math.max(1, Math.round((a - Math.min(f0, f1)) / 0.55));
      const P = (X, Z, f, r) => {
        const t = r / rows; const q = TC(X, Z, a); const yy = q[1] * (1 - t) + f * t;
        const push = r === 0 ? 0 : 0.1 * t + 0.2 * h2(X * 7 + r, Z * 5 + r * 3, S + 17);
        return [q[0] + dx * push + (dy ? jit(X * 3 + r, Z, 19) * 0.2 : 0), yy, q[2] + dy * push + (dx ? jit(X, Z * 3 + r, 21) * 0.2 : 0)];
      };
      for (let r = 0; r < rows; r++) {
        const u = (dx ? y : x) * 0.5, v0 = r / rows * (a - f0) * 0.5, v1 = (r + 1) / rows * (a - f0) * 0.5;
        const sgn = (ax < bx || ay > by) ? 1 : -1;
        mesh.quad(P(X0, Z0, f0, r + 1), P(X1, Z1, f1, r + 1), P(X1, Z1, f1, r), P(X0, Z0, f0, r), [dx, 0.15, dy],
          [u, v1], [u + 0.5 * sgn, v1], [u + 0.5 * sgn, v0], [u, v0], rock, cliffTint);
      }
    }
  }

  /* ---- ground: which tiles the heightmap patch is stamped on ---- */
  const patches = [];
  for (let y = -M; y < H + M; y++) for (let x = -M; x < W + M; x++) if (cd(x, y) <= 1) patches.push(x, y);

  /* ---- bridges ---- */
  const wood = [MAT.PLANK, 0, 0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (grid[y][x] !== C.BRIDGE) continue;
    const ns = isWet(code(x, y - 1)) && isWet(code(x, y + 1));
    mesh.box(x - 0.03, -0.1, y - 0.03, x + 1.03, 0.07, y + 1.03, wood, [0.95, 0.9, 0.85]);
    if (code(x, y - 1) === C.WATER) { mesh.box(x, 0.34, y + 0.02, x + 1, 0.4, y + 0.08, wood, [0.8, 0.7, 0.6]); mesh.box(x + 0.44, -0.6, y, x + 0.54, 0.46, y + 0.1, wood, [0.8, 0.7, 0.6]); }
    if (code(x, y + 1) === C.WATER) { mesh.box(x, 0.34, y + 0.92, x + 1, 0.4, y + 0.98, wood, [0.8, 0.7, 0.6]); mesh.box(x + 0.44, -0.6, y + 0.9, x + 0.54, 0.46, y + 1.0, wood, [0.8, 0.7, 0.6]); }
    void ns;
  }

  /* ---- houses ---- */
  const lights = [], emitters = [];
  const stoneBiome = ['citadel', 'castle', 'dungeon', 'cave', 'mine', 'tower', 'highland', 'arena', 'ruins'].includes(biome);
  const roofTints = { village: [[1, 0.62, 0.5], [0.62, 0.78, 1.1], [0.95, 0.75, 0.55]], highland: [[1.1, 0.72, 0.45]], citadel: [[0.6, 0.62, 1.15]], castle: [[0.7, 0.5, 0.95]], arena: [[1.1, 0.6, 0.45]] };
  const tints = roofTints[biome] || [[0.8, 0.85, 1.0]];
  houses.forEach((m, hi) => {
    const v = m.variant % 4, x0 = m.x - 0.28, x1 = m.x + 2.28, z0 = m.y - 0.75, z1 = m.y + 1.72;
    const tier = m.tier || 0, lit = tier >= 1 ? 1 : 0.25;
    const y0 = corner(m.x + 1, m.y + 1) - 0.12;
    const tower = v === 3;
    const wh = tower ? 4.3 : v === 1 ? 2.2 : 2.35, y1 = y0 + wh;
    const wall = [stoneBiome || tower ? MAT.MASON : MAT.TIMBER, 0, 3.4 * lit, 0], plain = [stoneBiome || tower ? MAT.MASON : MAT.TIMBER, 0, 2.2 * lit, 0];
    const wt = tier >= 2 ? [1, 1, 1] : tier === 1 ? [0.8, 0.8, 0.84] : [0.6, 0.6, 0.66];
    const rt = tints[hi % tints.length].map((c, i) => c * wt[i]);
    const roof = [MAT.ROOF, 1, 0, 0], gable = [stoneBiome ? MAT.MASON : MAT.PLAIN, 0, 0, 0];
    const vs = tower ? 1.7 : 1;                 // storeys of facade
    const side = (a, b, n, mat) => mesh.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], n, [0, vs], [1, vs], [1, 0], [0, 0], mat, wt);
    side([x0, z1], [x1, z1], [0, 0, 1], wall); side([x1, z0], [x0, z0], [0, 0, -1], plain);
    side([x1, z1], [x1, z0], [1, 0, 0], plain); side([x0, z0], [x0, z1], [-1, 0, 0], plain);
    const o = 0.2, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, broken = tier === 0;
    const slope = (A, B, Cc, D, n) => {          // eaves A-B up to ridge D-C, in strips so ruins can have holes
      const len = Math.hypot(B[0] - A[0], B[2] - A[2]), up = Math.hypot(D[0] - A[0], D[1] - A[1], D[2] - A[2]);
      const nu = broken ? 5 : 1, nv = broken ? 3 : 1;
      const L = (s, t) => [0, 1, 2].map(i => (A[i] * (1 - s) + B[i] * s) * (1 - t) + (D[i] * (1 - s) + Cc[i] * s) * t);
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        if (broken && h2(i + hi * 9, j, S + 40) > 0.62) continue;
        const s0 = i / nu, s1 = (i + 1) / nu, t0 = j / nv, t1 = (j + 1) / nv;
        mesh.quad(L(s0, t0), L(s1, t0), L(s1, t1), L(s0, t1), n, [s0 * len * 0.6, (1 - t0) * up * 0.6], [s1 * len * 0.6, (1 - t0) * up * 0.6], [s1 * len * 0.6, (1 - t1) * up * 0.6], [s0 * len * 0.6, (1 - t1) * up * 0.6], roof, rt);
      }
    };
    let peak;
    if (tower) {
      peak = y1 + 2.0; const P = [xm, peak, zm], e = y1 - 0.08;
      const a = [x0 - o, e, z1 + o], b = [x1 + o, e, z1 + o], c = [x1 + o, e, z0 - o], d = [x0 - o, e, z0 - o];
      for (const [p, q, n] of [[a, b, [0, 0.6, 0.8]], [b, c, [0.8, 0.6, 0]], [c, d, [0, 0.6, -0.8]], [d, a, [-0.8, 0.6, 0]]]) mesh.tri(p, q, P, n, [0, 1.1], [1.3, 1.1], [0.65, 0], roof, rt);
    } else if (v === 0 || v === 2) {             // gable towards the camera
      peak = y1 + 1.55; const e = y1 - 0.26;
      slope([x0 - o, e, z1 + o], [x0 - o, e, z0 - o], [xm, peak, z0 - o], [xm, peak, z1 + o], [-0.75, 0.66, 0]);
      slope([x1 + o, e, z0 - o], [x1 + o, e, z1 + o], [xm, peak, z1 + o], [xm, peak, z0 - o], [0.75, 0.66, 0]);
      mesh.tri([x0, y1, z1], [x1, y1, z1], [xm, peak - 0.1, z1], [0, 0, 1], [0, 0.5], [1, 0.5], [0.5, 0], gable, wt);
      mesh.tri([x1, y1, z0], [x0, y1, z0], [xm, peak - 0.1, z0], [0, 0, -1], [0, 0.5], [1, 0.5], [0.5, 0], gable, wt);
      // barge boards along the gable
      for (const s of [-1, 1]) { const ex = s < 0 ? x0 - o : x1 + o; mesh.quad([ex, e - 0.08, z1 + o + 0.02], [xm, peak - 0.08, z1 + o + 0.02], [xm, peak + 0.06, z1 + o + 0.02], [ex, e + 0.06, z1 + o + 0.02], [0, 0, 1], [0, 0.1], [1, 0.1], [1, 0], [0, 0], wood, wt.map(c => c * 0.7)); }
    } else {                                     // ridge along the street
      peak = y1 + 1.45; const e = y1 - 0.24;
      slope([x0 - o, e, z1 + o + 0.1], [x1 + o, e, z1 + o + 0.1], [x1 + o, peak, zm], [x0 - o, peak, zm], [0, 0.7, 0.7]);
      slope([x1 + o, e, z0 - o], [x0 - o, e, z0 - o], [x0 - o, peak, zm], [x1 + o, peak, zm], [0, 0.7, -0.7]);
      mesh.tri([x1, y1, z1], [x1, y1, z0], [x1, peak - 0.1, zm], [1, 0, 0], [0, 0.5], [1, 0.5], [0.5, 0], gable, wt);
      mesh.tri([x0, y1, z0], [x0, y1, z1], [x0, peak - 0.1, zm], [-1, 0, 0], [0, 0.5], [1, 0.5], [0.5, 0], gable, wt);
    }
    // door, step, lintel lamp
    mesh.box(xm - 0.36, y0, z1 - 0.02, xm + 0.36, y0 + 1.36, z1 + 0.05, wood, [0.62, 0.42, 0.34], 0.62);
    mesh.box(xm - 0.46, y0, z1, xm - 0.36, y0 + 1.46, z1 + 0.09, wood, [0.42, 0.3, 0.25], 0.5); mesh.box(xm + 0.36, y0, z1, xm + 0.46, y0 + 1.46, z1 + 0.09, wood, [0.42, 0.3, 0.25], 0.5); mesh.box(xm - 0.52, y0 + 1.36, z1, xm + 0.52, y0 + 1.5, z1 + 0.12, wood, [0.42, 0.3, 0.25], 0.5);
    mesh.box(xm - 0.5, y0 - 0.1, z1, xm + 0.5, y0 + 0.19, z1 + 0.24, [MAT.MASON, 0, 0, 0], [0.9, 0.9, 0.9], 0.3);
    mesh.box(xm + 0.55, y0 + 1.16, z1 + 0.02, xm + 0.69, y0 + 1.4, z1 + 0.16, [MAT.PLANK, 0, 0, 0], [0.4, 0.3, 0.3]);
    if (!tower) {
      const qx = x0 + 0.36, qz = zm - 0.3; mesh.box(qx, y1, qz, qx + 0.34, peak + 0.22, qz + 0.34, [MAT.MASON, 0, 0, 0], [0.9, 0.85, 0.8], 0.45);
      if (tier >= 1) for (let i = 0; i < 7; i++) emitters.push([qx + 0.17, peak + 0.25, qz + 0.17, 0, 0, i / 7 + hi * 0.13, 0.17, 1]);
    }
    if (tier >= 1) {
      lights.push({ x: xm - 0.45, y: y0 + 1.0, z: z1 + 0.6, r: 3.4, c: [2.3, 1.15, 0.42], f: 0.05 });
      lights.push({ x: xm + 0.6, y: y0 + 1.35, z: z1 + 0.45, r: 4.2, c: [2.6, 1.35, 0.5], f: 0.12 });
    }
    if (tier <= 1) for (let i = 0; i < 4; i++) { const a = h2(i, hi, S + 60), b = h2(i, hi, S + 61); mesh.box(x0 - 0.3 + a * 2.2, y0, z1 + 0.1 + b * 0.3, x0 - 0.1 + a * 2.2, y0 + 0.2 + b * 0.18, z1 + 0.32 + b * 0.3, [MAT.MASON, 0, 0, 0], [0.8, 0.8, 0.8], 0.4); }
  });

  /* ---- water and lava ---- */
  const water = [];
  const falls = [];
  let hasWater = false, hasLava = false;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = grid[y][x]; if (!isWet(c)) continue;
    const lava = c === C.LAVA; if (lava) hasLava = true; else hasWater = true;
    const k = lava ? 1 : 0, Y = WATER_Y, e = 0.02;
    const q = [[x - e, Y, y + 1 + e], [x + 1 + e, Y, y + 1 + e], [x + 1 + e, Y, y - e], [x - e, Y, y - e]];
    for (const i of [0, 1, 2, 0, 2, 3]) water.push(...q[i], 0, 0, k);
    if (lava && (x + y) % 2 === 0) lights.push({ x: x + 0.5, y: 0.35, z: y + 0.5, r: 3.6, c: [2.4, 0.75, 0.16], f: 0.14 });
    if (!lava && c === C.WATER && code(x, y - 1) === C.CLIFF && h2(x >> 1, y, S + 70) > 0.35) {
      const t = top(x, y - 1); const z = y + 0.22;
      const f = [[x, Y, z + 0.12], [x + 1, Y, z + 0.12], [x + 1, t + 0.1, z - 0.42], [x, t + 0.1, z - 0.42]];
      const uv = [[x, 0], [x + 1, 0], [x + 1, t], [x, t]];
      for (const i of [0, 1, 2, 0, 2, 3]) falls.push(...f[i], uv[i][0], uv[i][1], 2);
      for (let i = 0; i < 4; i++) emitters.push([x + 0.5, Y, z + 0.15, 0, 1, i / 4 + h2(x, y, 3), 0.45, 0.9]);
    }
  }
  const lavaCount = lights.length > 60;
  if (lavaCount) lights.splice(60);

  /* ---- standing scenery ---- */
  const bills = [];
  const put = (rect, x, y, z, w, h, sway, tint = [1, 1, 1], em = 0, sink = 0, flip = 0) => {
    if (!rect) return;
    bills.push(x, y, z, sway, w, h, sink, flip, rect[0], rect[1], rect[2], rect[3], tint[0], tint[1], tint[2], em);
  };
  const kinds = mood.tree;
  const clear = new Set(markers.map(m => m.y * 1000 + m.x));
  for (let y = -M; y < H + M; y++) for (let x = -M; x < W + M; x++) {
    const c = code(x, y);
    const inside = x >= 0 && y >= 0 && x < W && y < H;
    if (c === C.TREE) {
      const r = h2(x, y, S + 80), k = kinds[Math.floor(h2(x >> 1, y >> 1, S + 81) * 0.55 * kinds.length + r * 0.45 * kinds.length) % kinds.length];
      const t = art.tree(k, Math.floor(r * 97)); if (!t) continue;
      const s = (0.86 + h2(x, y, S + 82) * 0.42) * (inside ? 1 : 1.12) * (y > H - 3 ? 0.82 : 1);
      const fx = x + 0.5 + jit(x, y, 83) * 0.42, fz = y + 0.72 + jit(x, y, 84) * 0.3;
      const sh = 0.86 + h2(x, y, S + 85) * 0.26;
      put(t.rect, fx, heightAt(fx, fz), fz, t.w * s, t.h * s, 0.55, [sh, sh * (0.96 + r * 0.08), sh * 0.96], t.glow || 0, 0.06, r > 0.5 ? 1 : 0);
      if (t.glow) lights.length < 60 && h2(x, y, 5) > 0.75 && lights.push({ x: fx, y: 1.3, z: fz + 0.4, r: 3.4, c: t.light, f: 0.08 });
      if (inside && h2(x, y, S + 86) > 0.55 && mood.grass > 0) { const b = art.prop('bush'); if (b) put(b.rect, fx + jit(x, y, 87), heightAt(fx, fz + 0.2), fz + 0.25, b.w, b.h, 0.4); }
      continue;
    }
    if (c === C.CLIFF && !rocky && h2(x, y, S + 88) > 0.7) { const t = art.tree('pine', x); if (t) put(t.rect, x + 0.5, top(x, y), y + 0.5, t.w * 0.7, t.h * 0.7, 0.4); }
    // blades of grass, coloured by the exact tile they grow from
    if (c === C.GRASS && mood.grass > 0) {
      const base = inside ? cells[y * W + x] : grassMean;
      const n = Math.round((clear.has(y * 1000 + x) ? 1 : 5) * mood.grass * Math.max(0.1, 2.1 * vn(x * 0.33, y * 0.33, S + 90) - 0.25));
      for (let i = 0; i < n; i++) {
        const fx = x + h2(x * 31 + i, y, S + 91), fz = y + h2(x, y * 31 + i, S + 92), v = 0.8 + h2(x + i, y + i, S + 93) * 0.42;
        const s = 0.42 + h2(x + i * 7, y, S + 94) * 0.3;
        put(art.blade(Math.floor(h2(i, x, y) * 4)), fx, heightAt(fx, fz), fz, s, s * 0.8, 2, base.map(q => q * v * 1.12), 0, 0.02, i & 1);
      }
      if (mood.grass >= 1 && h2(x, y, S + 95) > 0.86) for (let i = 0; i < 3; i++) {
        const fx = x + h2(x, i, S + 96), fz = y + h2(y, i, S + 97);
        put(art.flower(Math.floor(h2(x, y, S + 98) * 4)), fx, heightAt(fx, fz), fz, 0.3, 0.38, 2, [1, 1, 1], 0.04, 0);
      }
    }
  }
  for (const d of [...scene.decor, ...scene.objects]) {
    if (!d.img || d.kind === 'tree' || d.kind === 'building' || ((d.kind === 'chest' || d.kind === 'shrine') && opts.live)) continue;
    const r = art.canvas(d.img); const w = d.img.width / T, h = d.img.height / T;
    const fx = d.x + (d.ox + d.img.width / 2) / T, fz = Math.min(d.y + 0.98, d.y + (d.oy + d.img.height) / T);
    const glow = d.kind === 'crystal' ? 0.9 : d.kind === 'shrine' ? 0.35 : 0;
    const hd = art.prop({ mushroom: 'mushrooms' }[d.kind] || d.kind);
    if (hd) { const s = 0.85 + h2(d.x, d.y, S + 99) * 0.4; put(hd.rect, fx, heightAt(fx, fz), fz, hd.w * s, hd.h * s, d.kind === 'bush' ? 0.4 : 0, [1, 1, 1], hd.glow, 0.04, h2(d.y, d.x, S) > 0.5 ? 1 : 0); continue; }
    put(r, fx, heightAt(fx, fz), fz, w, h * 1.12, d.kind === 'bush' ? 0.3 : 0, [1, 1, 1], glow, 0.05);
  }
  const accent = (s) => { const q = String(s).split(',').map(v => lin(+v)); const m = Math.max(...q, 0.05); return q.map(v => v / m); };
  const beams = [];
  for (const l of scene.lights) {
    const x = l.x / T, z = l.y / T, cx0 = Math.floor(x), cz = Math.floor(z);
    if (code(cx0, cz) === C.BUILDING || code(cx0, cz + 1) === C.BUILDING || code(cx0, cz) === C.LAVA) continue;
    const a = accent(l.colour); const shrine = code(cx0, cz) === C.SHRINE || code(cx0, cz + 1) === C.SHRINE;
    lights.push({ x, y: heightAt(x, z) + 0.8, z: z + 0.45, r: l.r / T * 2.6, c: a.map(v => v * (shrine ? 2.6 : 2.0)), f: l.flicker });
    if (shrine) beams.push([x, heightAt(x, z) + 0.3, z + 0.3, 0, 1.5, 3.4, 0, 0, a[0], a[1], a[2], 0.55]);
  }
  const anims = [];
  for (const it of scene.flora) {
    if (it.kind !== 'fire' && it.kind !== 'banner' && it.kind !== 'reed') continue;
    const bank = scene.set[it.kind]; const strip = bank && bank[it.variant % bank.length]; if (!strip || !strip.length) continue;
    const img = strip[0]; const fx = it.x + (it.ox + img.width / 2) / T, fz = Math.min(it.y + 0.98, it.y + (it.oy + img.height) / T);
    anims.push({ rects: strip.map(i => art.canvas(i)), clock: it.clock, phase: it.phase, x: fx, y: heightAt(fx, fz), z: fz, w: img.width / T, h: img.height / T * 1.12, em: it.kind === 'fire' ? 1.6 : 0 });
    if (it.kind === 'fire') for (let i = 0; i < 3; i++) emitters.push([fx, heightAt(fx, fz) + 0.6, fz, 0, 2, i / 3 + h2(it.x, it.y, 1), 0.5, 1]);
  }
  for (const m of markers) if (m.kind === 'exit') {
    lights.push({ x: m.x + 0.5, y: 1.0, z: m.y + 0.8, r: 4.5, c: [2.2, 1.6, 0.7], f: 0.05, exit: true });
    beams.push([m.x + 0.5, heightAt(m.x + 0.5, m.y + 0.5), m.y + 0.5, 0, 1.7, 3.0, 0, 1, 1.0, 0.72, 0.32, 0.9]);
  }

  return { W, H, biome, patches: new Float32Array(patches), hmap: { data: hmap, w: mw, h: mh, rect: [-M - 0.5 / R, -M - 0.5 / R, mw / R, mh / R] }, polish: { castle: 0.75, citadel: 0.6, tower: 0.65, cave: 0.35, dungeon: 0.3 }[biome] || 0, mood, ground, cls, mesh: new Float32Array(mesh.v), bills: new Float32Array(bills),
    water: new Float32Array(water.concat(falls)), hasWater, hasLava, lights, emitters, beams, anims, heightAt,
    waterTint: mean(C.WATER, [0.05, 0.16, 0.25]) };
}
