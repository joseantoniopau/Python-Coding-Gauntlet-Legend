/* What each place feels like, as numbers.
 *
 * Light in linear colour. `sky` is ambient from above, `bounce` from below.
 * Outdoor places follow the clock; `indoor` places have their own fixed light
 * and lean on lamps, which is why a cavern is dark at noon. */
import { lerp, norm, smooth, clamp } from './gl.js';

const hex = (h) => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));

const OUT = { indoor: false, fog: 0.03, shafts: 0, sat: 1.08, clouds: 0.5, grass: 1,
              shadowTint: [0.94, 0.97, 1.08], lightTint: [1.04, 1.0, 0.95], tree: ['oak', 'pine'] };
const IN = { ...OUT, indoor: true, fog: 0.09, clouds: 0, grass: 0, sat: 1.06, sun: '#8fa0c8',
             sunPower: 0.55, sky: '#4a5478', bounce: '#2a2436', fogCol: '#1a1c2c', lamp: 1.0,
             shadowTint: [0.92, 0.95, 1.12], lightTint: [1.05, 1.0, 0.94] };

export const MOOD = {
  village:    { ...OUT, fogCol: '#dcc6a4', fog: 0.035, tree: ['oak', 'pine'], shafts: 0.10 },
  grass:      { ...OUT, fogCol: '#b8d4ec', tree: ['oak', 'oak', 'pine'] },
  highland:   { ...OUT, fogCol: '#ecc894', tree: ['autumn', 'autumn', 'pine'], lightTint: [1.08, 1.0, 0.9] },
  forest:     { ...OUT, fogCol: '#7fae8a', fog: 0.07, tree: ['oak', 'pine'], shafts: 0.34, clouds: 0.62 },
  deepforest: { ...OUT, fogCol: '#5a4f86', fog: 0.10, tree: ['mushroom', 'twisted', 'oak'], shafts: 0.26, dim: 0.62,
                shadowTint: [0.95, 0.9, 1.16] },
  canopy:     { ...OUT, fogCol: '#a4c892', fog: 0.06, tree: ['oak'], shafts: 0.36 },
  swamp:      { ...OUT, fogCol: '#6f8a68', fog: 0.13, tree: ['willow', 'willow', 'twisted'], dim: 0.72, sat: 1.02,
                shadowTint: [0.93, 1.03, 1.0] },
  mountain:   { ...OUT, fogCol: '#a8b8d4', fog: 0.07, tree: ['pine'], grass: 0.5 },
  wastes:     { ...OUT, fogCol: '#9a8f94', fog: 0.10, tree: ['twisted'], grass: 0.12, sat: 0.92, dim: 0.85 },
  ruins:      { ...OUT, fogCol: '#e0be84', fog: 0.06, tree: ['twisted', 'autumn'], grass: 0.35, shafts: 0.14,
                lightTint: [1.08, 1.01, 0.9] },
  arena:      { ...OUT, fogCol: '#f0d09c', fog: 0.045, tree: ['autumn'], grass: 0.1, lightTint: [1.08, 1.0, 0.9] },
  citadel:    { ...OUT, fogCol: '#8c86c8', fog: 0.07, tree: ['pine'], grass: 0.25, dim: 0.86 },
  tower:      { ...IN, sun: '#9cc4ff', sunPower: 0.8, sky: '#4c6a9c', fogCol: '#1c3050', shafts: 0.22, tree: ['pine'] },
  cave:       { ...IN, fogCol: '#141c30', tree: ['mushroom'] },
  mine:       { ...IN, sun: '#c89870', sky: '#5a4650', bounce: '#4a2418', fogCol: '#241614', tree: ['twisted'] },
  dungeon:    { ...IN, sunPower: 0.42, sky: '#424660', fogCol: '#12141e', tree: ['twisted'] },
  castle:     { ...IN, sun: '#a884e8', sunPower: 0.6, sky: '#4a3a70', bounce: '#30142c', fogCol: '#180f28', tree: ['twisted'] },
};

// hour, sun colour, sun power, sky, bounce, exposure
const DAY = [
  [0,    '#6f8fe0', 0.62, '#26376e', '#141a34', 1.18],
  [4.6,  '#6f8fe0', 0.60, '#2a3a70', '#181c36', 1.16],
  [6.2,  '#ff9a62', 1.9, '#6a6aa4', '#4a3640', 1.06],
  [8,    '#ffd090', 2.15, '#6484bc', '#4a4436', 0.9],
  [12,   '#ffeac4', 2.4, '#6c8fc8', '#4e4c40', 0.86],
  [16,   '#ffd088', 2.1, '#6a88c0', '#4c4438', 0.9],
  [18.2, '#ffa268', 1.6, '#8f97dc', '#4c4256', 1.12],
  [19.6, '#c06a88', 0.75, '#444a8c', '#2a2240', 1.12],
  [21.2, '#6f8fe0', 0.62, '#2a3c74', '#161c38', 1.18],
  [24,   '#6f8fe0', 0.62, '#26376e', '#141a34', 1.18],
];

export function moodAt(biome, hour, sky) {
  const m = MOOD[biome] || MOOD.grass;
  const h = ((hour % 24) + 24) % 24;
  let i = 0; while (i < DAY.length - 2 && DAY[i + 1][0] <= h) i++;
  const A = DAY[i], B = DAY[i + 1], k = clamp((h - A[0]) / (B[0] - A[0]), 0, 1);
  const mixC = (a, b) => hex(a).map((v, j) => lerp(v, hex(b)[j], k));
  const day = smooth(5.2, 7.4, h) * (1 - smooth(18.4, 20.6, h));
  let sun = mixC(A[1], B[1]), power = lerp(A[2], B[2], k), sk = mixC(A[3], B[3]), bo = mixC(A[4], B[4]);
  let exposure = lerp(A[5], B[5], k);
  // The sun crosses; at night the moon takes the same arc from the other side.
  const arc = day > 0.02 ? (h - 12) / 7 : ((h > 12 ? h - 24 : h)) / 7;
  let dir = norm([clamp(-arc * 0.95 - 0.28, -1.05, 1.05), 1.05 - Math.abs(arc) * 0.38, 0.62]);
  let night = 1 - day;
  if (m.indoor) {
    sun = hex(m.sun); power = m.sunPower; sk = hex(m.sky); bo = hex(m.bounce);
    dir = norm([-0.45, 1.1, 0.5]); night = m.lamp; exposure = 1.16;
  }
  const dim = m.dim || 1;
  const cond = (sky && sky.condition) || '';
  const dens = sky && typeof sky.density === 'number' ? sky.density : 0;
  const p = (sky && sky.particle) || '';
  const wet = !m.indoor && /rain|storm|thunder|drizzle|downpour|sleet/i.test(cond + ' ' + p) ? clamp(0.35 + dens * 0.65, 0, 1) : 0;
  const snow = !m.indoor && /snow|blizzard|frost/i.test(cond + ' ' + p) ? clamp(0.35 + dens * 0.6, 0, 0.95) : 0;
  const murk = /fog|mist|haze|gloom|ash/i.test(cond) ? 1 : 0;
  const over = m.indoor ? 0 : Math.max(wet * 0.62, snow * 0.3, murk * 0.4);
  const fogBase = hex(m.fogCol);
  const lum = m.indoor ? 1 : lerp(0.09, 0.8, day) * (1 - over * 0.35);
  const fogCol = fogBase.map((v, j) => lerp(v * lum, sk[j] * 0.8, m.indoor ? 0.15 : 0.42));
  return {
    base: m, night, day, wet, snow, dir, exposure,
    sun: sun.map(v => v * power * dim * (1 - over * 0.72)),
    sky: sk.map(v => v * dim * (m.indoor ? 1.5 : 1.05) * (1 - over * 0.1)),
    bounce: bo.map(v => v * dim * 1.1),
    fogCol, fog: m.fog * (1 + murk * 1.7 + wet * 0.8 + snow * 0.6),
    clouds: m.clouds * (1 - over) * lerp(0.35, 1, day),
    shadow: lerp(0.9, 0.45, over),
    shafts: 0, rays: (0.34 + m.shafts * 3.2) * (m.indoor ? 1.5 : lerp(0.7, 1, day)) * (1 - over * 0.75) * (1 + 0.8 * smooth(4.8, 6.4, h) * (1 - smooth(8, 10, h)) + 0.8 * smooth(16, 18, h) * (1 - smooth(19.4, 20.4, h))),
    sat: m.sat * (1 - over * 0.18), shadowTint: m.shadowTint, lightTint: m.lightTint,
  };
}

/* The weather's particle, named the way pixel.PARTICLE_STYLE names them. */
export function airFor(mood, sky, biome) {
  const p = ((sky && sky.particle) || '') + ' ' + ((sky && sky.condition) || '');
  const d = sky && typeof sky.density === 'number' ? sky.density : 0.25;
  const out = [];
  if (/rain|storm|drizzle/i.test(p)) out.push({ kind: 0, n: 700 * (0.3 + d), size: 0.075, speed: 1, alpha: 0.34, col: [0.75, 0.85, 1, 0], slant: -0.35 });
  else if (/snow|blizzard/i.test(p)) out.push({ kind: 1, n: 700 * (0.3 + d), size: 0.075, speed: 1, alpha: 0.95, col: [1, 1, 1, 1], slant: -0.4 });
  else if (/leaf|leaves|petal|wind/i.test(p)) out.push({ kind: 2, n: 90 * (0.4 + d), size: 0.13, speed: 1, alpha: 1, col: biome === 'highland' ? [0.75, 0.3, 0.06, 1] : [0.35, 0.5, 0.12, 1], slant: 0 });
  if (/ember|ash|fire|lava|cinder/i.test(p) || biome === 'mine' || biome === 'castle') {
    out.push({ kind: 3, n: 120 * (0.5 + d), size: 0.07, speed: 0.6, alpha: 1, col: biome === 'castle' ? [1.5, 0.6, 2.6, 0] : [2.8, 1.0, 0.25, 0], slant: 0 });
  }
  if (!out.length || !/rain|snow|storm/i.test(p)) out.push({ kind: 4, n: 150, size: 0.075, speed: 1, alpha: 0.2 + 0.18 * mood.day, col: [1, 0.9, 0.7, 0], slant: 0 });
  if (mood.night > 0.55 && ['village', 'grass', 'forest', 'deepforest', 'canopy', 'swamp', 'cave'].includes(biome) && !mood.wet) {
    out.push({ kind: 5, n: 70, size: 0.17, speed: 1, alpha: 1, col: biome === 'cave' ? [0.4, 1.2, 2.4, 0] : biome === 'deepforest' ? [1.6, 0.8, 2.6, 0] : [1.7, 2.1, 0.5, 0], slant: 0 });
  }
  return out;
}
