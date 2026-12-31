/* The HD cast: every hero, townsperson, companion, monster and boss.
 *
 * web/art/hd/actors.webp is one atlas and actors.json says where each figure
 * is. A figure is looked up by the SAME key the original pixel modules use, so
 * a creature the bestiary knows about finds its HD body without anything here
 * keeping a second roster. A key the atlas does not have returns null and the
 * caller draws the original sprite, which is also what classic mode does.
 *
 * The paintings are still frames. The life in them is made here: breath, weight
 * and drift, sliced across the figure so the feet stay planted. */
const BASE = '/art/hd/';
let meta = null, sheet = null, pending = null;
const cuts = new Map(), whites = new Map();
let enabled = true;

export function loadActors() {
  if (pending) return pending;
  if (typeof Image === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(false);
  pending = Promise.all([
    Promise.resolve().then(() => fetch(BASE + 'actors.json')).then(r => (r.ok ? r.json() : null)).catch(() => null),
    new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = BASE + 'actors.webp'; }),
  ]).then(([m, i]) => { if (m && i) { meta = m; sheet = i; paint = i; if (waiting) wear(waiting); } return !!meta; });
  return pending;
}
/* The wardrobe hands over a dressed hero; he is added below the printed cast. */
let paint = null, waiting = null, version = 0;
export const SHINE = { of: null };      // wardrobe.js lends its sheen; importing it would be a circle
export const castVersion = () => version;
export function wear(figures) {
  waiting = figures; if (!meta || !paint) return;
  const W = paint.width; let x = 2, y = paint.height + 2, row = 0; const at = [];
  for (const k in figures) { const f = figures[k].img; if (x + f.width + 4 > W) { x = 2; y += row + 4; row = 0; } at.push([k, x, y]); x += f.width + 4; row = Math.max(row, f.height); }
  const c = document.createElement('canvas'); c.width = W; c.height = y + row + 2; const g = c.getContext('2d'); g.drawImage(paint, 0, 0);
  for (const [k, px, py] of at) { g.drawImage(figures[k].img, px, py); meta[k] = { ...figures[k].m, x: px, y: py }; cuts.delete(k); whites.delete(k); }
  sheet = c; version++;
}
export function setActorsEnabled(on) { enabled = !!on; }
export function actorsReady() { return enabled && !!meta; }
export function actorSheet() { return sheet; }

/** { x, y, w, h, tall, air, glow } or null. `tall` is height in map tiles. */
export function actor(key) { return (enabled && meta && meta[key]) || null; }

export function heroKey(look, facing, frame, moving) {
  if (meta && meta['hero/you/down/0']) return `hero/you/${facing === 'right' ? 'left' : facing}/${moving ? frame % 4 : 1}`;
  const cls = (look && (look.class_id || look.sprite)) || 'analyst';
  const b = look && look.body === 'b' ? `${cls}_b` : cls;
  const base = meta && (meta[`hero/${b}/down/0`] ? b : meta[`hero/${cls}/down/0`] ? cls : 'analyst');
  const f = facing === 'right' ? 'left' : facing;          // the profile is mirrored
  return `hero/${base}/${f}/${moving ? frame % 4 : 1}`;
}
export function heroPose(look, pose) {
  if (meta && meta[`hero/you/${pose}`]) return `hero/you/${pose}`;
  const cls = (look && (look.class_id || look.sprite)) || 'analyst';
  for (const c of [look && look.body === 'b' ? `${cls}_b` : cls, cls, 'analyst']) {
    if (meta && meta[`hero/${c}/${pose}`]) return `hero/${c}/${pose}`;
  }
  return '';
}

/* Cut a figure out once, enlarged by a whole number so the later fit to the
 * stage never shows uneven pixels. */
function cut(key) {
  if (cuts.has(key)) return cuts.get(key);
  const a = actor(key); if (!a) return null;
  const c = document.createElement('canvas'); c.width = a.w * 2; c.height = a.h * 2;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
  x.drawImage(sheet, a.x, a.y, a.w, a.h, 0, 0, c.width, c.height);
  cuts.set(key, c); return c;
}
function white(key) {
  if (whites.has(key)) return whites.get(key);
  const s = cut(key); if (!s) return null;
  const c = document.createElement('canvas'); c.width = s.width; c.height = s.height;
  const x = c.getContext('2d'); x.drawImage(s, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  whites.set(key, c); return c;
}

/** Draw a figure standing on (x, y), `height` units tall. Returns its box.
 *
 *  Life is horizontal slices: a slice higher up the body moves further, the
 *  bottom one does not move at all, so nothing slides on the ground. */
export function drawActor(ctx, key, x, y, height, { time = 0, still = false, flash = 0, alpha = 1, flip = false, lean = 0, squash = 0, seed = 0, life = 1, shine = '' } = {}) {
  const a = actor(key), img = a && cut(key); if (!img) return null;
  const w = height * a.w / a.h, t = time + seed * 1.7, air = (a.air || 0) * height;
  const breath = still ? 0 : Math.sin(t * 2.1) * 0.5 + 0.5;
  const rise = (still ? 0 : breath * 0.022 * life) - squash;
  const sway = still ? 0 : Math.sin(t * 1.25) * 0.011 * life * height;
  const hover = air ? air + (still ? 0 : Math.sin(t * 2.4) * height * 0.035) : 0;
  const H = height * (1 + rise), W = w * (1 - rise * 0.5), n = still && !lean ? 1 : 14;
  ctx.save();
  ctx.globalAlpha *= alpha; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.translate(x, y - hover); if (flip) ctx.scale(-1, 1);
  const pass = (src) => {
    for (let i = 0; i < n; i++) {
      const k = 1 - (i + 0.5) / n, sy = i / n * src.height, sh = src.height / n;
      const dx = (sway + lean * height) * k * k * (flip ? -1 : 1);
      // half a source row of overlap hides the seam between slices
      ctx.drawImage(src, 0, sy, src.width, Math.min(sh + 0.6, src.height - sy), -W / 2 + dx, -H + i / n * H, W, H / n + 0.6 * H / src.height);
    }
  };
  pass(img);
  if (shine) { const s = SHINE.of && SHINE.of(img, time, shine); if (s) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= .75; pass(s); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = 'source-over'; } }
  if (flash > 0.01) { ctx.globalAlpha *= Math.min(1, flash); pass(white(key)); }
  ctx.restore();
  return { x: x - W / 2, y: y - hover - H, w: W, h: H, img, key };
}

/* Body plans, as shaders.js WARP numbers them. */
const PLAN = {
  1: 'emberwing ashmoth arcshrike dartwren vaultbat cinder_phoenix crow snowshrike',
  2: 'cinderhound rimewolf spinetoad stormram gravehound tuftling leafmonkey sandjackal lattice_stag thunderhorn behemoth jaguar llama raptor axolotl boar beast tortoise webstalker icemantis chiselmite gildscarab stiltheron drillgrub dragon bough_stalker strayling',
  3: 'slagworm coilworm fieldadder snake hydra wyrm interpreter spirewyrm octopus slagmother',
  4: 'shade lich wraith necromancer sanddervish unreturning fenlight memoriam straywisp nautilus margin_walker relighter bonecrown the_unnamed',
  5: 'frostcairn gravelape plinthguard rodwalker tilewight titan colossus golem ent knight automaton demon hoarcolossus kilnwalker mirelord rimewarden sand_champion storm_ordinal zeroth_weight thresher the_doubling',
  6: 'skullswarm fourth_orientation', 7: 'lashvine sporecrown',
};
const PLANS = {}; for (const k in PLAN) for (const n of PLAN[k].split(' ')) PLANS[n] = +k;
export const planOf = (key) => (key.startsWith('obj/') || key.startsWith('king/') ? 8 : PLANS[String(key).split('/')[1]] || 0);
