/* What the hero is wearing, on the hero.
 *
 * gear.webp holds four suits cut into head, body, hands and boots over the same
 * eighteen poses, plus every weapon and shield as its own painting. When the
 * equipment changes, the whole set of poses is dressed once: body, boots, head,
 * then the weapon at that pose's fist, then the fist closed over its grip. The
 * result goes into the cast sheet as `hero/you/...`, so the field, the fight and
 * the cutscenes all light, shade and animate the equipped figure with no idea
 * that it was assembled. */
import { wear, SHINE } from './actors.js';
const BASE = '/art/hd/';
let icons = null, iconSheet = null;
let meta = null, sheet = null, pending = null, worn = '', last = null;

export function loadGear() {
  if (pending) return pending;
  if (typeof Image === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(false);
  pending = Promise.all([
    Promise.resolve().then(() => fetch(BASE + 'gear.json')).then(r => (r.ok ? r.json() : null)).catch(() => null),
    new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = BASE + 'gear.webp'; }),
  ]).then(([m, i]) => { if (m && i) { meta = m; sheet = i; } if (meta && last) dress(last); return !!meta; });
  return pending;
}
/* THE SIX, EACH IN ITS OWN ARMOUR. gear-<class>.webp has what that class looks
 * like in its set and in a legend, and as the other of its two bodies, over the
 * same eighteen poses. Only the class being played is ever fetched. */
export const SIX = ['analyst', 'berserker', 'archivist', 'warden', 'artificer', 'seer'];
const own = new Map();
export function loadClass(cls) {
  if (own.has(cls)) return own.get(cls); if (!SIX.includes(cls) || typeof Image === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(false);
  const got = Promise.all([loadGear(), Promise.resolve().then(() => fetch(`${BASE}gear-${cls}.json`)).then(r => (r.ok ? r.json() : null)).catch(() => null),
    new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = `${BASE}gear-${cls}.webp`; })]).then(([ok, m, i]) => {
    if (!ok || !m || !i) return false;
    for (const pose in m) for (const suit in m[pose]) { const parts = meta.poses[pose].parts[cls + suit] = m[pose][suit]; for (const k in parts) parts[k].src = i; }
    worn = ''; if (last) dress(last); return true;
  });
  own.set(cls, got); return got;
}
/* EVERY OTHER PIECE, EACH ITS OWN PAINTING. gear-worn.webp has each helm, coat,
 * glove and boot that is not part of a class set, over the same eighteen poses with
 * nobody inside it. It is laid over whoever is wearing it, in their own clothes, so
 * no two pieces look alike and no one turns into somebody else. */
let wornPending = null, own2 = null;
export function loadWorn() {
  if (wornPending) return wornPending; if (typeof Image === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(false);
  wornPending = Promise.all([loadGear(), Promise.resolve().then(() => fetch(BASE + 'gear-worn.json')).then(r => (r.ok ? r.json() : null)).catch(() => null),
    new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = BASE + 'gear-worn.webp'; })]).then(([ok, m, i]) => {
    if (!ok || !m || !i) return false; for (const pose in m) for (const id in m[pose]) m[pose][id].src = i;
    own2 = m; worn = ''; if (last) dress(last); return true;
  });
  return wornPending;
}
const painted = (pose, id) => (own2 && id && own2[pose] && own2[pose][id]) || null;
/* These sit on the head and leave the hair showing. Everything else covers it. */
const CLOSED = new Set(['nullbane_helm', 'memoist_visor', 'ward_poison', 'warden_helm']);
const OPEN = new Set(['testsmith_monocle', 'chrono_crown', 'silent_crown', 'frozen_wick', 'lit_tine']);
/* Which painting a slot is worn in. The Analyst was painted first and the plain
 * steel, epic and legendary suits are theirs; everybody else has their own, so
 * nobody turns into somebody else by putting on a helmet. */
const SET = { calculus: 'analyst', warpath: 'berserker', unerased: 'archivist', bulwark: 'warden', forgewright: 'artificer', clearsight: 'seer' };
function suitOf(tier, cls, body, id = '') {
  const has = (k) => meta && meta.poses.ready.parts[k], pick = (k, or) => (has(k) ? k : or), plain = cls && cls !== 'analyst' && has(cls) ? cls : 'base';
  // The Warden and the Seer were painted as women first, the other four as men.
  const other = (body === 'b') !== (cls === 'warden' || cls === 'seer');
  if (tier === 'base') return other ? pick(cls + 'b', plain) : plain;
  if (cls && SET[String(id).split('_')[0]] === cls) return pick(cls + '2' + (other ? 'm' : ''), pick(cls + '2', tier));
  if (!cls || cls === 'analyst') return tier;
  const n = tier === 'steel' ? '2' : '3'; return pick(cls + n + (other ? 'm' : ''), pick(cls + n, tier));
}

/* The small things nobody wears on a figure: rings, charms, potions. */
let iconPending = null;
export function loadIcons() {
  if (iconPending) return iconPending; if (typeof Image === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(false);
  iconPending = Promise.all([loadWorn(), Promise.resolve().then(() => fetch(BASE + 'icons.json')).then(r => (r.ok ? r.json() : null)).catch(() => null),
    new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = BASE + 'icons.webp'; })]).then(([, m, i]) => { if (m && i) { icons = m; iconSheet = i; } return !!icons; });
  return iconPending;
}
const TRINKET = [[/scroll|slate|ledger|quill|tome|codex/, 'scroll'], [/lamp|lantern/, 'lantern'], [/gear|compass|chrono|frame|rivet|hour|whetstone/, 'gear'], [/dart|tine|thorn|tooth|claw|shard/, 'thorn'], [/trophy|sigil|coin|seal|key|plate|bar|tile|corner|medal/, 'trophy'], [/lens|probe|rod|monocle/, 'lens'], [/orb|relic|insight|oracle/, 'orb']];
/** A picture of an item, as {sheet, r, tilt}: the piece itself where it is one
 *  the figure can wear, so the bag shows what putting it on will look like. */
export function itemArt(item) {
  if (!item || !meta || !sheet) return null;
  const id = `${item.id || ''} ${item.name || ''}`.toLowerCase(), rare = item.rarity, grade = GRADE[rare] || 0;
  if (item.slot === 'weapon') {
    const f = item.forge || null, line = Object.keys(LINE).find(k => id.includes(k) || (f && (f.blade === k || f.line === k || f.weapon === k))), kind = line || (KIND[item.icon] ? item.icon : 'sword'), g = f && f.tier ? (f.tier >= 7 ? 2 : f.tier >= 4 ? 1 : 0) : grade, t = (f && forgedArt(line, f.tier)) || thing('u_' + item.id) || thing(`${kind}${g}`) || thing(`sword${g}`); return t && { sheet, r: t.r, tilt: Math.PI / 4 };
  }
  const part = { head: 'head', chest: 'body', hands: 'hands', feet: 'boots' }[item.slot];
  if (part) { const o = painted(part === 'head' ? 'ready' : 'down/1', item.id); if (o) return { sheet: o.src, r: part === 'hands' ? [o[0], o[1], Math.round(o[2] * .3), o[3]] : o.slice(0, 4) };
    const pose = meta.poses['down/1'], p = pose && pose.parts, q = p && ((p[suitOf(SUIT[rare] || 'base', (last || {}).sprite || '', (last || {}).body, item.id)] || p.base)[part] || p.base[part]); if (!q) return null; const cut = part === 'body' ? .72 : 1; return { sheet: q.src || sheet, r: [q[0], q[1], part === 'hands' ? Math.round(q[2] * .3) : q[2], Math.round(q[3] * cut)] }; }
  if (item.slot === 'cloak') { const t = thing((CLOAK[item.id] || 'cloak0') + 'b'); return t && { sheet, r: t.r }; }
  if (item.slot === 'offhand' && thing('u_' + item.id)) return { sheet, r: thing('u_' + item.id).r };
  if (item.slot === 'offhand' && item.icon === 'shield' && !/lens/.test(id)) { const t = thing(`shield${grade}`); return t && { sheet, r: t.r }; }
  if (!icons) return null;
  const name = item.slot === 'use' ? (/stamina|vigour|health|heal|red/.test(id) ? 'red' : /scroll|probe/.test(id) ? 'scroll' : /whetstone/.test(id) ? 'gear' : /ward/.test(id) ? 'trophy' : 'blue')
    : /^ring/.test(item.slot || '') ? (grade ? 'ruby' : 'sapphire') : (TRINKET.find(([re]) => re.test(id)) || [0, 'amulet'])[1];
  return icons[name] && { sheet: iconSheet, r: icons[name] };
}
/* Cloaks hang from the neck of every pose: the back of the cloth when you can see
 * it, the side of it streaming behind when you cannot. */
const CLOAK = { travellers_cloak: 'cloak0', crimson_mantle: 'cloak1', starfall_cloak: 'cloak2', leafwarden_cloak: 'cloak3', phoenix_mantle: 'cloak4', runebound_shroud: 'cloak5' };
export const thing = (name) => (meta && meta.things[name]) || null;
/** A class weapon at one of its nine forge ranks. */
const forgedArt = (line, tier) => (line && Number.isFinite(tier) ? thing(`f_${line}_${Math.max(1, Math.min(9, tier))}`) : null);
export const gearSheet = () => sheet;

const SUIT = { UNCOMMON: 'steel', RARE: 'steel', EPIC: 'epic', LEGENDARY: 'legend', MYTHIC: 'legend', ARTIFACT: 'legend' };
const GRADE = { UNCOMMON: 1, RARE: 1, EPIC: 2, LEGENDARY: 2, MYTHIC: 2, ARTIFACT: 2 };
/* Length against a 176-pixel hero, where the fist closes (0 is the tip), and
 * the angles a kind of weapon is held at when it differs from a sword. Every
 * weapon is painted point up with its cutting edge on the right, which is the side
 * that meets the enemy; `edge` turns it over when it is drawn back past the body. */
const KIND = {
  sword: { l: 104, g: .83 }, sabers: { l: 92, g: .82, pair: true, edge: true }, dagger: { l: 62, g: .82 },
  axe: { l: 116, g: .6, two: true, a: { ready: -38, strike: 6, guard: -34, victory: -98 } },
  hammer: { l: 116, g: .6, two: true, a: { ready: -38, strike: 8, guard: -34, victory: -98 } },
  spear: { l: 184, g: .68, two: true, a: { ready: -22, strike: -8, guard: -58, cast: 138, victory: -96 } },
  lance: { l: 176, g: .86, two: true, a: { ready: -18, strike: -6, guard: -56, cast: 138, victory: -96 } },
  staff: { l: 158, g: .6, two: true, a: { ready: -82, strike: -24, guard: -74, cast: -97, hurt: -64, victory: -95 } },
  bow: { l: 126, g: .5, two: true, a: { ready: -80, strike: -90, guard: -90, cast: -98, hurt: -66, victory: -98 } },
  relic: { l: 74, g: .8, a: { ready: -80, strike: -50, guard: -80, cast: -98, hurt: -60, victory: -95 } },
};
const LINE = {
  analysts_calipers: { l: 112, g: .85 }, draft_axe: { ...KIND.axe, l: 122, edge: true }, recall_chain: { l: 112, g: .9, a: { ready: 40 } },
  boundary_maul: { ...KIND.hammer, l: 124 }, toolwrights_spanner: { ...KIND.hammer, l: 112 }, tracing_needle: { l: 118, g: .88 },
};

/* ---------------------------------------------------- what a legend looks like
 * Every legendary and mythic thing has a colour of its own. It tints the piece,
 * lights the air around whoever wears it, and is what the weapon leaves behind
 * it when it moves. */
const HUE = { linear_edge: ['#8fe9ff', 0], sourceforged_edge: ['#ffd76a', 0], hashblade_eternal: ['#ff9d4a', 0], paid_once_relic: ['#c79bff', 0], quicksilver_edge: ['#e4f4ff', 0], phoenix_feather: ['#ff7a3c', 0], read_failure_lens: ['#9fd8ff', 0], prised_tile: ['#ffcf5a', 0], eighth_bar: ['#d8a060', 0],
  silent_crown: ['#a9b4ff', 225], the_silent_crown: ['#a9b4ff', 225], armorers_last_plate: ['#ffb45c', 28], forgekeepers_grips: ['#ff9a4a', 20], unsalvaged_plate: ['#9be07f', 105], struck_label: ['#ff8ad8', 300], lit_tine: ['#ffe27a', 45], obliging_hand: ['#ff4f6a', 330], phoenix_mantle: ['#ffb45c', 0], runebound_shroud: ['#b48aff', 0] };
const FINE = { LEGENDARY: '#ffcf6a', MYTHIC: '#ff7ab0', ARTIFACT: '#ff7ab0' };
export function legendOf(item) { if (!item || !FINE[item.rarity]) return null; const h = HUE[item.id] || Object.entries(HUE).find(([k]) => String(item.id).includes(k))?.[1]; return { id: item.id, colour: h ? h[0] : FINE[item.rarity], hue: h ? h[1] : 0, mythic: item.rarity !== 'LEGENDARY' }; }
/** { weapon, pieces: [colours], full } for whatever is being worn. */
export function flair(look) {
  const o = look || {}, g = o._worn || {}, rung = (o._weapon || {}).rung, held = legendOf(o._held) || (Number.isFinite(rung) && rung >= 6 ? { id: 'forged', colour: rung >= 8 ? '#ff7ab0' : '#ffcf6a', hue: 0, mythic: rung >= 8 } : null);
  const body = ['head', 'chest', 'hands', 'feet'].map(k => legendOf(g[k])).filter(Boolean), small = ['offhand', 'trinket', 'ring1', 'ring2', 'cloak'].map(k => legendOf(g[k])).filter(Boolean);
  return { weapon: held, pieces: [...body, ...small].map(q => q.colour), worn: body.length, full: body.length === 4, any: !!(held || body.length || small.length), trinket: g.trinket ? (legendOf(g.trinket) || { colour: '#9fc4ff' }).colour : '', ring: g.ring1 || g.ring2 ? (legendOf(g.ring1) || legendOf(g.ring2) || { colour: '#ffe2a0' }).colour : '' };
}
/** A band of light walking across a figure, cut to its outline. */
const sheen = new WeakMap();
export function shine(img, t, colour) {
  let c = sheen.get(img); if (!c) { c = canvas(img.width, img.height); sheen.set(img, c); }
  const x = c.getContext('2d'), k = (t * .42 % 1.6) * 1.5 - .3; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, c.width, c.height); if (k > 1.3) return null;
  x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; const g = x.createLinearGradient(c.width * (k - .22), c.height * .2, c.width * (k + .12), c.height * .8); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, colour); g.addColorStop(.56, '#fff'); g.addColorStop(.62, colour); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height); return c;
}

SHINE.of = shine;

/** The outfit as ids: everything the pictures depend on and nothing else. */
export function outfit(look) {
  const o = look || {}, w = o._weapon || {}, g = o._worn || {}, tier = {}, smith = ((o._gear || {}).weapon || {}).forge || {};
  for (const p of o._pieces || []) if (p && p.piece) tier[p.piece] = Number(p.at) || 0;
  const plate = (tier.legendary || 0) > 0;
  const suit = (slot) => (plate ? 'legend' : SUIT[g[slot] && g[slot].rarity] || 'base');
  const names = ['Rusted', 'Honed', 'Tempered', 'Runed', 'Legendary', 'Mythic'];
  const forged = Number.isFinite(w.rung), rung = forged ? w.rung : Math.max(0, names.indexOf(String(w.name || '')));
  // A found weapon is graded by rarity, exactly as its picture in the bag is.
  const grade = forged ? (rung >= 4 ? 2 : rung >= 2 ? 1 : 0) : [0, 1, 1, 2, 2, 2][rung] || 0, line = LINE[w.line] ? w.line : '';
  const rank = line ? Number(smith.tier) || [1, 2, 4, 6, 8, 9][rung] || 1 : 0;
  const kind = line || (KIND[o.weapon] ? o.weapon : 'sword');
  const uniq = o._held && meta && meta.things['u_' + o._held.id] ? 'u_' + o._held.id : '', off = g.offhand && meta && meta.things['u_' + g.offhand.id] ? 'u_' + g.offhand.id : '';
  const hue = (slot) => (legendOf(g[slot]) || { hue: 0 }).hue;
  const cloak = g.cloak ? CLOAK[g.cloak.id] || 'cloak0' : '';
  return { rank, uniq, off, cloak, hue: { head: hue('head'), body: hue('chest'), hands: hue('hands'), boots: hue('feet') }, pal: o.palette || '', cls: SIX.includes(o.sprite) ? o.sprite : '', sex: o.body === 'b' ? 'b' : 'a', ids: ['head', 'chest', 'hands', 'feet'].map(k => (g[k] || {}).id || ''), head: suit('head'), body: suit('chest'), hands: suit('hands'), boots: suit('feet'), kind, line, grade,
    shield: o.shieldless || (LINE[kind] || KIND[kind]).two ? -1 : plate ? 2 : g.offhand && g.offhand.icon === 'shield' && !/lens/.test(g.offhand.id) ? GRADE[g.offhand.rarity] || 0 : -1,
    armed: o.weapon !== null && o.unarmed !== true,
    wear: { head: tier.helmet ?? 100, body: tier.chestplate ?? 100, hands: tier.gauntlets ?? 100, boots: tier.boots ?? 100, shield: tier.shield ?? 100 } };
}

const LIT = { chest0o: .12, chest1: .04, chest1o: .16, chest2: .02, chest2o: .2, shrine: .14, portalo: .2, lamppost: .2, niche: .2 };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').imageSmoothingEnabled = false; return c; };

/* A battered piece is duller and scored across, in its own silhouette. */
/* Most of the suits were painted with a cape of their own. When you put a cloak
 * on, that cape is its front: same cut, dyed to match what hangs behind. */
const CAPE = { base: [186, 236, .2], steel: [190, 236, .28], epic: [255, 305, .3], legend: [340, 376, .5], warden: [90, 170, .3], seer: [245, 300, .22],
  warden2: [90, 170, .2, 1], warden3: [90, 170, .2, 1], seer3: [235, 300, .2, 1], seer3m: [235, 300, .2, 1], analyst2: [180, 240, .15, 1], analystb: [186, 236, .2], wardenb: [90, 170, .3], seerb: [245, 300, .22] };
/* Where the armour is the colour of its own cape, only the cloth behind the body
 * is dyed: this is which side of the spine that is, pose by pose. */
const BEHIND = { down: (dx, w) => Math.abs(dx) > w * .2, left: (dx, w) => dx > w * .02, up: () => true };
const DYE = { cloak0: ['#2e2118', '#7a5c3e', '#b59468'], cloak1: ['#3a0a10', '#a01c26', '#e0584a'], cloak2: ['#101c3a', '#2a4684', '#7fa0d8'], cloak3: ['#12301a', '#336e34', '#7cb85a'], cloak4: ['#8a5a34', '#e8d8b8', '#fffaea'], cloak5: ['#0e0c14', '#2c2838', '#8a5ad0'] };
function dyed(c, suit, cloak, side) {
  const w = CAPE[suit], ramp = (DYE[cloak] || []).map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))); if (!w || ramp.length < 3) return;
  const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height), q = d.data;
  for (let i = 0; i < q.length; i += 4) {
    if (!q[i + 3]) continue; if (w[3] && side && !side((i / 4) % c.width, Math.floor(i / 4 / c.width))) continue; const [r, g, b] = [q[i], q[i + 1], q[i + 2]], hi = Math.max(r, g, b), lo = Math.min(r, g, b), s = hi ? (hi - lo) / hi : 0; if (s < w[2] || hi < 26) continue;
    let h = hi === r ? (g - b) / (hi - lo || 1) : hi === g ? 2 + (b - r) / (hi - lo || 1) : 4 + (r - g) / (hi - lo || 1); h = (h * 60 + 360) % 360; if (!((h >= w[0] && h <= w[1]) || (h + 360 <= w[1]))) continue;
    const l = Math.min(1, hi / 205), k = l < .5 ? l * 2 : l * 2 - 1, m = l < .5 ? [ramp[0], ramp[1]] : [ramp[1], ramp[2]]; for (let j = 0; j < 3; j++) q[i + j] = m[0][j] + (m[1][j] - m[0][j]) * k;
  }
  x.putImageData(d, 0, 0);
}
const PIECE = ['head', 'body', 'hands', 'boots'];
function battered(r, hurt, turn = 0, suit = '', cloak = '', plain = false, side = null) {
  const c = canvas(r[2], r[3]), x = c.getContext('2d'); if (turn) x.filter = `hue-rotate(${turn}deg) saturate(1.15)`; else if (plain) x.filter = 'saturate(.72) brightness(.94)'; x.drawImage(r.src || sheet, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]); x.filter = 'none';
  if (cloak) dyed(c, suit, cloak, side);
  if (hurt <= 0) return c;
  x.globalCompositeOperation = 'source-atop'; x.fillStyle = `rgba(38,28,24,${0.42 * hurt})`; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = `rgba(14,10,10,${0.75 * hurt})`; const n = Math.round(3 + hurt * 7);
  for (let i = 0; i < n; i++) { let a = (i * 0.618 % 1) * c.width, b = (i * 0.381 % 1) * c.height; for (let k = 0; k < 5; k++) { x.fillRect(Math.round(a), Math.round(b), 2, 2); a += 2; b += (i % 2 ? 2 : -2); } }
  return c;
}

/* A head inside a helm: whatever hair would stick out of it is tucked in. An open
 * helm keeps everything on the side the face looks out of. */
function under(q, o, face, shut) {
  const c = canvas(q[0].width, q[0].height), x = c.getContext('2d'); x.drawImage(q[0], 0, 0);
  const t = canvas(o[2], o[3]), y = t.getContext('2d'); y.drawImage(o.src, o[0], o[1], o[2], o[3], 0, 0, o[2], o[3]);
  const a = y.getImageData(0, 0, o[2], o[3]).data, d = x.getImageData(0, 0, c.width, c.height), dx = q[1] - o[4], dy = q[2] - o[5], left = !shut && face === 'left', right = !shut && !['down', 'left', 'up'].includes(face), top = new Int16Array(o[2]).fill(9999);
  for (let i = 0; i < o[2]; i++) for (let v = 0; v < o[3]; v++) if (a[(v * o[2] + i) * 4 + 3] > 40) { top[i] = v; break; }
  for (let j = 0; j < c.height; j++) {
    const v = j + dy; if (v >= o[3]) break; let lo = 1e9, hi = -1; if (v >= 0) for (let i = 0; i < o[2]; i++) if (a[(v * o[2] + i) * 4 + 3] > 40) { if (i < lo) lo = i; hi = i; }
    for (let i = 0; i < c.width; i++) if (i + dx < (left ? 0 : lo) || i + dx > (right ? o[2] : hi) || top[Math.max(0, Math.min(o[2] - 1, i + dx))] > v) d.data[(j * c.width + i) * 4 + 3] = 0;
  }
  x.putImageData(d, 0, 0); return c;
}

/** Dress every pose. Cheap to call: the same outfit is only ever built once. */
export function dress(look) {
  last = look || {}; if (!meta || !sheet) return false;
  const f = outfit(last), key = JSON.stringify(f); if (f.cls) void loadClass(f.cls); if (f.ids.some(i => i && !SET[i.split('_')[0]])) void loadWorn(); if (key === worn) return true;
  const spec = { ...(f.line ? LINE[f.line] : KIND[f.kind]) }; if (f.rank) spec.l += f.rank * 2 - 6;
  const art = f.armed ? forgedArt(f.line, f.rank) || (f.uniq && thing(f.uniq)) || thing(`${f.kind}${f.grade}`) || thing(`sword${f.grade}`) : null;
  const shield = f.off ? thing(f.off) : f.shield >= 0 ? thing(`shield${f.shield}`) : null, out = {}, cut = {};
  const piece = (pose, part) => {
    const p = meta.poses[pose].parts, id0 = f.ids[PIECE.indexOf(part)], mine = own2 && own2.ready[id0] ? 'base' : f[part], own = suitOf(mine, f.cls, f.sex, f.ids[PIECE.indexOf(part)]), r = (p[own] || p.base)[part] || p.base[part]; if (!r) return null;
    const id = own + r.join() + part, theirs = /3m?$/.test(own), turn = mine === 'legend' && !(theirs && part === 'head') ? f.hue[part] : 0; return [cut[id] || (cut[id] = battered(r, mine === 'base' && (part === 'head' || part === 'hands') ? 0 : Math.max(0, 1 - f.wear[part] / 75), turn, own, part === 'body' ? f.cloak : '', theirs && mine === 'epic', (i, j) => { const q = meta.poses[pose], dx = i + r[4] - q.spine[0]; return j > r[3] * .3 && (BEHIND[pose.split('/')[0]] || ((d, w) => d < -w * .1))(dx, q.w); })), r[4], r[5]];
  };
  for (const pose in meta.poses) {
    const p = meta.poses[pose], walk = pose.includes('/'), face = pose.split('/')[0], pad = 120;
    const c = canvas(p.w + pad * 2, p.foot + pad), x = c.getContext('2d'), ox = pad, oy = pad, glint = {};
    const lay = (part) => {
      const q = piece(pose, part), id = f.ids[PIECE.indexOf(part)], o = painted(pose, id);
      if (q) x.drawImage(o && part === 'head' && !OPEN.has(id) ? under(q, o, face, CLOSED.has(id)) : q[0], ox + q[1], oy + q[2]);
      if (o) { const k = id + pose; x.drawImage(cut[k] || (cut[k] = battered(o, Math.max(0, 1 - f.wear[part] / 75))), ox + o[4], oy + o[5]); }
    };
    // The painting points straight up; `deg` is where the point should go.
    const blade = (hx, hy, deg, g, k = 1) => {
      if (!art) return; const r = art.r, back = spec.edge && deg > 90 && face !== 'left', h = spec.l * k, w = h * r[2] / r[3], a = (deg + 90) * Math.PI / 180;
      x.save(); x.translate(ox + hx, oy + hy); x.rotate(a); if (back) x.scale(-1, 1); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(sheet, r[0], r[1], r[2], r[3], -w / 2, -h * g, w, h); x.restore();
      if (!walk) { glint.hand = [ox + hx, oy + hy]; glint.tip = [ox + hx + Math.sin(a) * h * g, oy + hy - Math.cos(a) * h * g]; }
    };
    const guard = (hx, hy, k = 1) => { if (!shield) return; const r = shield.r, h = 66 * k, w = h * r[2] / r[3]; x.save(); if (f.wear.shield < 60) x.filter = 'brightness(.7) saturate(.6)'; x.imageSmoothingEnabled = true; x.drawImage(sheet, r[0], r[1], r[2], r[3], ox + hx - w / 2, oy + hy - h / 2, w, h); x.restore(); };
    const step = Number(pose.split('/')[1]) || 0, sway = walk ? [-3, 1, 3, 1][step] : { ready: 3, cast: 9, strike: 17, guard: -4, hurt: -10, victory: 6 }[pose] || 0;
    const cloth = (side, dir, deg, dx = 0, dy = 0) => {
      const t = f.cloak && thing(f.cloak + (side ? 's' : 'b')); if (!t) return; const [sx, sy] = p.spine, ny = sy - (walk ? 30 : 30) + dy, h = Math.max(40, p.foot - ny - 6), k = h / t.r[3], w = t.r[2] * k;
      x.save(); x.translate(ox + sx + dx, oy + ny); x.scale(dir, 1); x.rotate(deg * Math.PI / 180); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(sheet, t.r[0], t.r[1], t.r[2], t.r[3], side ? -w * .16 : -w / 2, 0, w, h); x.restore();
    };
    if (!walk) cloth(true, -1, -sway); else if (face === 'down') cloth(false, 1, sway * .6); else if (face === 'left') cloth(true, 1, sway);
    if (walk) {
      const [sx, sy] = p.spine, long = spec.l > 130 ? 0.86 : 0.92;
      if (face === 'down') { blade(sx - 4, sy - 12, 124, .5, long); if (spec.pair) blade(sx + 4, sy - 12, 56, .5, long); }
      lay('body'); lay('boots');
      if (face === 'left') blade(sx + 12, sy + 8, 104, .5, long * .94);
      if (face === 'up') cloth(false, 1, sway * .6);
      if (face === 'up') { blade(sx, sy + 10, 52, .5, long); if (spec.pair) blade(sx, sy + 10, 128, .5, long); guard(sx, sy + 22, .92); }
      lay('head'); lay('hands');
    } else {
      const q = p.weapon, deg = (spec.a && spec.a[pose]) ?? q[2];
      if (spec.pair && p.shield) blade(p.shield[0], p.shield[1] + 6, deg + 18, spec.g, .92);
      lay('body'); lay('boots'); lay('head'); blade(q[0], q[1], deg, spec.g); lay('hands');
      if (p.shield && !spec.pair) guard(p.shield[0], p.shield[1]);
    }
    // Trim, but keep the body's middle in the middle: that is what stands on the mark.
    const d = x.getImageData(0, 0, c.width, c.height).data; let half = 8, top = c.height; const mid = ox + p.mid;
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) if (d[(j * c.width + i) * 4 + 3] > 40) { half = Math.max(half, Math.abs(i - mid) + 1); if (j < top) top = j; }
    const W = Math.min(half * 2, 2 * Math.min(mid, c.width - mid)), H = c.height - top, L = mid - W / 2, t = canvas(Math.round(W), H); t.getContext('2d').drawImage(c, -L, -top);
    const rel = H / 176, m = { tall: 1.8, rel, w: t.width, h: H };
    for (const k in glint) m[k] = [(glint[k][0] - L) / W, (glint[k][1] - top) / H];
    if (f.grade) m.edge = f.grade === 2 ? [1, .62, .2] : [.66, .5, 1];
    out[`hero/you/${pose}`] = { m, img: t };
  }
  // Chests, shrines and the rest are figures too, so they cast and catch light.
  for (const n in meta.things) { const q = meta.things[n]; if (!q.tall) continue; const c = canvas(q.r[2], q.r[3]); c.getContext('2d').drawImage(sheet, q.r[0], q.r[1], q.r[2], q.r[3], 0, 0, q.r[2], q.r[3]); out[`obj/${n}`] = { m: { tall: q.tall, w: q.r[2], h: q.r[3], glow: LIT[n] || 0 }, img: c }; }
  worn = key; wear(out); return true;
}

/** One of the six standing ready, in what it starts in, its set, or a legend. */
export function classFigure(cls, body = 'a', tier = 'base', weapon = 'sword', height = 290, starter = '') {
  const p = meta && sheet && meta.poses.ready; if (!p) return null; const suit = suitOf({ set: 'steel', legend: 'legend' }[tier] || 'base', cls, body, tier === 'set' ? Object.keys(SET).find(k => SET[k] === cls) + '_' : ''), q = p.parts[suit]; if (!q) return null;
  const pad = 96, c = canvas(p.w + pad * 2, p.foot + pad), x = c.getContext('2d'), lay = (k) => { const r = q[k] || p.parts.base[k]; if (r) x.drawImage(r.src || sheet, r[0], r[1], r[2], r[3], pad + r[4], pad + r[5], r[2], r[3]); };
  const w = LINE[weapon] || KIND[weapon] ? weapon : 'sword', spec = LINE[w] || KIND[w], off = starter && !KIND[weapon] ? thing('u_' + starter) : null, t = (tier === 'base' ? thing(off ? 'u_rusty_blade' : 'u_' + starter) : forgedArt(w, tier === 'set' ? 6 : 9)) || thing(w + (tier === 'base' ? 0 : tier === 'set' ? 1 : 2));
  const blade = (hx, hy, deg, k = 1) => { if (!t) return; const h = spec.l * k, wide = h * t.r[2] / t.r[3]; x.save(); x.translate(pad + hx, pad + hy); x.rotate((deg + 90) * Math.PI / 180); x.imageSmoothingEnabled = true; x.drawImage(sheet, t.r[0], t.r[1], t.r[2], t.r[3], -wide / 2, -h * spec.g, wide, h); x.restore(); };
  const at = p.weapon, deg = (spec.a && spec.a.ready) ?? at[2]; if (spec.pair && p.shield) blade(p.shield[0], p.shield[1] + 6, deg + 18, .92); lay('body'); lay('boots'); lay('head'); blade(at[0], at[1], deg); lay('hands');
  if (off && tier === 'base' && p.shield) { const h = 66, wide = h * off.r[2] / off.r[3]; x.imageSmoothingEnabled = true; x.drawImage(sheet, ...off.r, pad + p.shield[0] - wide / 2, pad + p.shield[1] - h / 2, wide, h); }
  c.style.cssText = `height:${height}px;image-rendering:pixelated`; return c;
}

/** Head and shoulders of one of the six, off the same sheet the hero is dressed from. */
export function classFace(cls, size = 72, body = '') {
  const p = meta && sheet && meta.poses['down/1']; if (!p) return null; const own = p.parts[suitOf('base', cls, body)] || p.parts.base, c = canvas(size * 2, size * 2), x = c.getContext('2d');
  const b = own.body || p.parts.base.body, h = own.head || p.parts.base.head, k = size * 2 / 78, ox = size - (h[4] + h[2] / 2) * k, oy = 8 - h[5] * k;
  for (const r of [b, h]) x.drawImage(r.src || sheet, r[0], r[1], r[2], r[3], ox + r[4] * k, oy + r[5] * k, r[2] * k, r[3] * k);
  c.style.cssText = `width:${size}px;height:${size}px;image-rendering:pixelated;border:1px solid var(--line);border-radius:4px;background:radial-gradient(circle at 50% 35%,#3b4a6a,#141a2c)`; return c;
}
