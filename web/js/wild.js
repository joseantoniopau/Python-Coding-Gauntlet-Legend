/* THE WILD: what the creatures on the map do when nobody has asked them.
 *
 * They used to stand on their tiles like signposts. Now each one has a level
 * and a temper, both decided by the server (gauntlet/adventure.py):
 *
 *   hunt   comes after you while you are the lower level
 *   bold   does, but only if you walk right up to it
 *   calm   stands its ground
 *   shy    keeps its distance
 *
 * Reach its level and it stays where it is, though the big ones still make sure
 * you have noticed them.
 *
 * WALKING AWAY ALWAYS WORKS. Nothing here is faster than a walk, everything
 * gives up at the end of its leash, nothing starts when you are nearly out of
 * stamina, and there is a breath of peace after every fight and every doorway. */
import { P } from './hd2d/particles.js';
import * as monsterart from './monsterart.js';
import * as tiles from './tiles.js';
import { planOf } from './hd2d/actors.js';

const T = 16, SPEED = { hunt: 86, bold: 74, shy: 92, calm: 0 }, SIGHT = { hunt: 5.6, bold: 2.7, shy: 3.3, calm: 0 };
const LEASH = 10, CHASE_FOR = 7, REST = 6, REACT = 2.9, LOW = .25;
const TINT = { FIRE: [2.4, .9, .25], COLD: [.7, 1.4, 2.4], POISON: [.6, 1.9, .4], LIGHTNING: [2.2, 2.0, .7], VOID: [1.3, .5, 2.2], BRUTE: [1.2, 1.0, .8], NEUTRAL: [1.7, 1.5, 1.0] };
const CSS = { FIRE: '#ff9a5c', COLD: '#8fd4ff', POISON: '#9be07f', LIGHTNING: '#ffe27a', VOID: '#c79bff', BRUTE: '#d9b48c', NEUTRAL: '#efe8da' };
// Behaviour rolls its own dice, so the same field walked the same way is the same
// field: the drawing checks compare two runs pixel for pixel.
let S = 1, dice = false; const R = () => { if (!dice) return Math.random(); S = (S * 16807) % 2147483647; return S / 2147483647; };
const sp = (v) => (R() - .5) * 2 * v;

export class Wild {
  constructor(over) { this.over = over; this.book = {}; this.grace = 2; this.mobs = new Map(); this.folk = new Map(); this.thief = null; this.time = 0; this.onMeet = null; this.onSpot = null; this.fxAt = 0; this.tags = []; this.allowed = () => true; }

  /** From the state payload: who is here, how strong, and what they are like. */
  sync(row, me) {
    this.book = row || {}; this.me = me || { level: 1, stamina: 1, stamina_max: 1 };
    const o = this.over, rid = o.region && o.region.id, nem = this.book.nemesis; if (!rid) return;
    for (const m of o.markers) if (m.nemesis) { m.nemesis = null; }
    if (nem && nem.region === rid) { const free = o.markers.filter(m => m.kind === 'encounter' && !o.solvedNodes.has(m.id)); const m = free[free.length - 1]; if (m) m.nemesis = nem; }
  }
  enter() { this.seed = 4242; this.vents = null; this.slow = 0; this.mobs.clear(); this.folk.clear(); this.thief = null; this.grace = 2.6; }
  calm(s = 4) { this.grace = Math.max(this.grace, s); for (const m of this.mobs.values()) if (m.mode === 'chase' || m.mode === 'alert') { m.mode = 'home'; m.rest = REST; } }

  key(m) { return m.nemesis ? m.nemesis.key : monsterart.markerCreature(this.over.region && this.over.region.id, m); }
  kind(m) { return m.nemesis ? 'nemesis' : m.kind; }
  row(key) { const r = (this.book.creatures || {})[key]; return r ? { name: r[0], element: r[1], temper: r[2], style: r[3] } : { name: monsterart.creatureName(key), element: 'NEUTRAL', temper: 'calm', style: 'fill' }; }
  level(m) { return m.nemesis ? m.nemesis.level : (this.book.here || {})[m.id] || (this.book.levels || {})[(this.over.region || {}).id] || 1; }
  heavy(m, key) { return this.kind(m) !== 'encounter' || planOf('mob/' + key) === 5; }

  /** Where it is standing now, in map pixels, whether or not it has moved. */
  at(m) { const s = this.mobs.get(m.id); return s ? [s.px, s.py] : [m.x * T, m.y * T]; }
  state(m) { return this.mobs.get(m.id) || null; }
  /** The unsolved creature close enough to touch, if any. */
  touching(px, py, reach = 13) {
    let best = null, bd = reach;
    for (const m of this.over.markers) { if ((m.kind !== 'encounter' && m.kind !== 'elite') || this.over.solvedNodes.has(m.id)) continue; const [x, y] = this.at(m), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = m; } }
    return best;
  }
  asked(m) { return { key: this.key(m), kind: this.kind(m), marker: m.id }; }

  walk(s, dx, dy) {
    const o = this.over, ok = (x, y) => { const tx = Math.floor((x + 8) / T), ty = Math.floor((y + 11) / T); return tx > 1 && ty > 1 && tx < 46 && ty < 32 && !o.solid(tx, ty); };
    let went = false; if (dx && ok(s.px + dx, s.py)) { s.px += dx; went = true; } if (dy && ok(s.px, s.py + dy)) { s.py += dy; went = true; }
    if (Math.abs(dx) > .02) s.face = dx > 0 ? 1 : -1; return went;
  }

  update(dt) { S = this.seed || 1; dice = true; try { this._update(dt); } finally { this.seed = S; dice = false; } }
  _update(dt) {
    const o = this.over, p = o.player; if (!o.markers) return; this.time += dt; this.grace -= dt; const still = o.reducedMotion; this._folk(dt, p, still); this._vents(dt, p); if (this.thief) this._thief(dt, p);
    const me = this.me || { level: 1 }, weak = me.stamina_max && me.stamina / me.stamina_max < LOW, may = this.grace <= 0 && !weak && this.allowed();
    for (const m of o.markers) {
      if ((m.kind !== 'encounter' && m.kind !== 'elite') || o.solvedNodes.has(m.id)) continue;
      const hx = m.x * T, hy = m.y * T; let s = this.mobs.get(m.id);
      const far = Math.max(Math.abs(hx - p.px), Math.abs(hy - p.py)) / T; if (far > 17) { if (s) this.mobs.delete(m.id); continue; }
      if (!s) this.mobs.set(m.id, s = { px: hx, py: hy, face: m.x % 2 ? 1 : -1, mode: 'idle', t: 1 + R() * 3, hop: 0, act: 0, move: 0, rest: 0, cool: 0, key: this.key(m) });
      s.key = this.key(m); const row = this.row(s.key), lv = this.level(m), dx = p.px - s.px, dy = p.py - s.py, d = Math.hypot(dx, dy) / T || .01, home = Math.hypot(s.px - hx, s.py - hy) / T;
      s.t -= dt; s.rest -= dt; s.cool -= dt; s.move += ((s.go || 0) - s.move) * Math.min(1, dt * 8); s.go = 0; s.act *= Math.max(0, 1 - dt * 5);
      if (s.jump !== undefined) { s.jump += dt / .52; s.hop = Math.sin(Math.min(1, s.jump) * Math.PI) * (s.big ? .5 : .34); if (s.jump >= 1) { delete s.jump; s.hop = 0; this.land(s); if (s.again-- > 0) s.jump = 0; } }
      const above = lv > (me.level || 1), sight = SIGHT[row.temper] * (this.kind(m) === 'encounter' ? 1 : 1.2), sees = d < sight;
      if (s.mode === 'chase') {
        s.chasing += dt; if (!may || home > LEASH || s.chasing > CHASE_FOR || d > sight * 2.1) { s.mode = 'home'; s.rest = REST; s.mark = '…'; s.markT = 1; }
        else { const v = (SPEED[row.temper] || 74) * (m.kind === 'elite' ? .94 : 1) * dt / (d * T); s.go = 1; if (d * T > 11) this.walk(s, dx * v, dy * v); else { s.act = 1; if (this.onMeet) { this.grace = 5; s.mode = 'home'; s.rest = REST; this.onMeet(m); return; } } if (d < 1.9) s.act = Math.max(s.act, .7); }
      } else if (s.mode === 'alert') { s.face = dx > 0 ? 1 : -1; if (s.t <= 0) { if (sees || d < sight * 1.4) { s.mode = 'chase'; s.chasing = 0; } else { s.mode = 'home'; } } }
      else if (s.mode === 'flee') { s.go = 1; const v = SPEED.shy * dt / (d * T); if (!this.walk(s, -dx * v, -dy * v)) this.walk(s, dy * v, -dx * v); if (d > 5.5 || home > 6 || s.t <= 0) { s.mode = 'idle'; s.t = 3; s.rest = 1.5; s.wary = 1; } }
      else {
        if (row.temper === 'shy' && sees && s.rest <= 0 && (me.level || 1) >= lv) { s.mode = 'flee'; s.t = 2.4; s.mark = '!'; s.markT = .6; }
        else if ((row.temper === 'hunt' || row.temper === 'bold') && above && sees && may && s.rest <= 0) { s.mode = 'alert'; s.t = .55; s.mark = '!'; s.markT = 1.1; if (!still) { s.jump = 0; s.again = 0; s.big = false; } if (this.onSpot) this.onSpot(m, s.key, row); }
        else if (d < REACT && s.cool <= 0) { s.cool = 4 + R() * 2; s.face = dx > 0 ? 1 : -1; if (!still) { s.big = this.heavy(m, s.key); s.jump = 0; s.again = s.big ? 1 : 0; } if (s.big && this.onSpot) this.onSpot(m, s.key, row, true); }
        else if (s.wary && s.t <= 0) { if (d > 6) { s.wary = 0; s.mode = 'home'; } else s.t = 1; }
        else if (s.mode === 'home' || s.mode === 'wander') {
          const tx = s.mode === 'home' ? hx : s.wx, ty = s.mode === 'home' ? hy : s.wy, ex = tx - s.px, ey = ty - s.py, e = Math.hypot(ex, ey), v = (s.mode === 'home' ? 52 : 24) * dt;
          if (e < 1.5 || (s.mode === 'wander' && s.t <= 0)) { s.mode = 'idle'; s.t = 1.5 + R() * 4; if (e < 1.5) { s.px = tx; s.py = ty; } } else { s.go = .6; if (!this.walk(s, ex / e * Math.min(v, e), ey / e * Math.min(v, e))) { if (s.mode === 'home' && home > .1 && (s.stuck = (s.stuck || 0) + dt) > 2) { s.px = hx; s.py = hy; s.stuck = 0; } else if (s.mode === 'wander') s.t = 0; } }
        } else if (s.t <= 0 && !still && d > 2.2 && row.temper !== 'calm') { const a = R() * 6.283, r = (.8 + R() * 1.5) * T; s.mode = 'wander'; s.wx = hx + Math.cos(a) * r; s.wy = hy + Math.sin(a) * r * .7; s.t = 3; }
      }
      if (s.markT > 0) s.markT -= dt;
    }
  }

  /** THE GROUND HAS OPINIONS TOO, and they are the region's own: fire in the
   *  mines, ice in the mountains, spores in the marsh. Each spot says so for more
   *  than a second before it goes. Being caught costs no health. It takes your
   *  legs for a moment, which is exactly long enough for something to reach you. */
  _vents(dt, p) {
    const o = this.over, rid = o.region && o.region.id, book = this.book.creatures; this.slow = Math.max(0, (this.slow || 0) - dt); if (!rid || !book || (this.book.levels || {})[rid] < 3) return;
    if (!this.vents) {
      const tally = {}; for (const m of o.markers) if (m.kind === 'encounter') { const e = this.row(this.key(m)).element; tally[e] = (tally[e] || 0) + (e === 'NEUTRAL' ? .2 : 1); }
      const el = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0] || 'NEUTRAL', free = []; let h = 7; for (const c of rid) h = (h * 31 + c.charCodeAt(0)) % 100003;
      for (let y = 4; y < 30; y++) for (let x = 6; x < 42; x++) if (!o.solid(x, y) && !o.markers.some(m => Math.abs(m.x - x) < 3 && Math.abs(m.y - y) < 3)) free.push([x, y]);
      this.vents = []; for (let i = 0; i < 7 && free.length; i++) { h = (h * 7919 + 13) % 1000003; const [x, y] = free[h % free.length]; if (this.vents.every(v => Math.hypot(v.x - x, v.y - y) > 5)) this.vents.push({ x, y, el, t: (h % 40) / 10, on: 0 }); }
    }
    for (const v of this.vents) {
      const was = v.t; v.t = (v.t + dt) % 5.2; v.warn = v.t > 3.2 && v.t < 4.6; const go = was < 4.6 && v.t >= 4.6; v.on = v.t >= 4.6;
      if (go) { v.fire = 1; if (this.allowed() && Math.hypot(p.px / T - v.x, p.py / T - v.y) < 1.15) { this.slow = 1.6; if (o.hd) o.hd.shakeV = Math.max(o.hd.shakeV || 0, .1); if (this.onVent) this.onVent(v.el); } }
    }
  }

  /** People have a day. They potter about near home while it is light. When it
   *  is not they walk back with a lantern and go in, and come to the door if you
   *  do: nobody who has something to say is ever out of reach. */
  _folk(dt, p, still) {
    const o = this.over, night = ((o.hd && o.hd.mood) || {}).night > .55 && !((o.hd.mood.base || {}).indoor); this.dark = night;
    for (const m of o.markers) {
      if (m.kind !== 'npc') continue; const hx = m.x * T, hy = m.y * T; let s = this.folk.get(m.id);
      if (!s) this.folk.set(m.id, s = { px: hx, py: hy, face: 1, t: 1 + R() * 4, mode: 'idle', move: 0 });
      const dx = p.px - s.px, dy = p.py - s.py, d = Math.hypot(dx, dy) / T; s.t -= dt; let go = 0;
      if (d < 1.7) { if (Math.abs(dx) > 2) s.face = dx > 0 ? 1 : -1; }              // somebody wants a word
      else if (still) { s.px = hx; s.py = hy; }
      else if (s.mode === 'walk') {
        const ex = s.wx - s.px, ey = s.wy - s.py, e = Math.hypot(ex, ey), v = 30 * dt;
        if (e < 1.2 || s.t < 0) { s.mode = 'idle'; s.t = 2 + R() * 6; } else { go = 1; if (!this.walk(s, ex / e * Math.min(e, v), ey / e * Math.min(e, v))) s.t = -1; }
      } else if (night ? Math.hypot(s.px - hx, s.py - hy) > 2 && s.t < 3 : s.t < 0) { const a = R() * 6.283, r = (1 + R() * 2.4) * T; s.mode = 'walk'; s.wx = night ? hx : hx + Math.cos(a) * r; s.wy = night ? hy : hy + Math.abs(Math.sin(a)) * r * .8; s.t = night ? 12 : 6; }
      const inside = night && !still && d > 2.3 && s.mode === 'idle' && Math.hypot(s.px - hx, s.py - hy) <= 2; s.home = inside ? (s.home || 0) + dt : 0;
      s.in = Math.max(0, Math.min(1, (s.in || 0) + (s.home > 1.6 ? dt * 1.6 : -dt * 3)));
      s.move += (go - s.move) * Math.min(1, dt * 8);
    }
  }
  person(m) { return this.folk.get(m.id) || { px: m.x * T, py: m.y * T, face: 1, move: 0 }; }
  /** The villager within reach, wherever the day has taken them. */
  near(px, py, reach = 20) { let best = null, bd = reach; for (const m of this.over.markers) { if (m.kind !== 'npc') continue; const s = this.person(m), d = Math.hypot(s.px - px, s.py - py); if (d < bd) { bd = d; best = m; } } return best; }
  lanterns() { if (!this.dark) return []; const out = []; for (const s of this.folk.values()) if ((s.in || 0) < .6) out.push({ x: s.px / T + .5 + s.face * .3, y: 1.1, z: s.py / T + 1.1, r: 3.2, v: [.75, .48, .22] }); return out; }

  /** Somebody is being carried off. It is slower than you, and it is not going
   *  to stop: catch it before it reaches the edge of the map. */
  flee(row, done) {
    const o = this.over, p = o.player, right = p.x < 24, out = this.way(p.x, p.y, right ? (x) => x >= 44 : (x) => x <= 3) || this.way(p.x, p.y, null);
    if (!out || out.length < 9) { done(false, { px: p.px, py: p.py }); return; }
    const at = out[5]; this.thief = { px: at[0] * T, py: at[1] * T, face: right ? 1 : -1, t: 16, row, done, path: out.slice(6), move: 1 }; this.grace = 20;
  }
  /** The shortest walk from here to somewhere, or the longest there is. */
  way(x0, y0, there) {
    const o = this.over, from = new Map([[`${x0},${y0}`, null]]), q = [[x0, y0]]; let last = q[0], hit = null;
    for (let i = 0; i < q.length && !hit; i++) { const [x, y] = last = q[i]; if (there && there(x) && i) { hit = last; break; } for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b, k = `${X},${Y}`; if (X < 2 || Y < 2 || X > 45 || Y > 31 || from.has(k) || o.solid(X, Y)) continue; from.set(k, last); q.push([X, Y]); } }
    if (there && !hit) return null; const path = []; for (let c = hit || last; c; c = from.get(`${c[0]},${c[1]}`)) path.unshift(c); return path;
  }
  _thief(dt, p) {
    const s = this.thief; s.t -= dt; this.grace = Math.max(this.grace, 3); let v = Math.max(52, 92 - (16 - s.t) * 9) * dt; // it is carrying somebody: it tires
   
    while (v > 0 && s.path.length) { const [x, y] = s.path[0], ex = x * T - s.px, ey = y * T - s.py, e = Math.hypot(ex, ey); if (e <= v) { s.px = x * T; s.py = y * T; v -= e; s.path.shift(); } else { s.px += ex / e * v; s.py += ey / e * v; if (Math.abs(ex) > 1) s.face = ex > 0 ? 1 : -1; v = 0; } }
    const d = Math.hypot(s.px - p.px, s.py - p.py), end = d < 15 ? true : s.t <= 0 || !s.path.length ? false : null;
    if (end !== null) { this.thief = null; this.grace = 4; s.done(end, s); }
  }

  land(s) {
    const hd = this.over.hd, L = hd && hd.active && hd.life; if (!L) return; const x = s.px / T + .5, z = s.py / T + .92, y = L.y(x, z), n = s.big ? 26 : 7;
    L.burst(P.SMOKE, n, x, y + .06, z, s.big ? 2.3 : 1.1, .35, s.big ? 1.1 : .6, [.78, .7, .58], s.big ? 620 : 260, .2);
    if (s.big) { L.one(P.RING, x, y + .1, z, 0, 0, 0, .55, 1.5, 1.2, .8, 2300); L.burst(P.CUBE, 14, x, y + .1, z, 1.7, 2.6, .9, [.42, .36, .3], 90, 8, y); hd.shakeV = Math.max(hd.shakeV || 0, .11); if (this.onLand) this.onLand(); }
  }

  /** What the air does around them. Called by the HD life pass, ten times a second. */
  fx(L) {
    const o = this.over, p = o.player, t = this.time;
    for (const m of o.markers) {
      const s = this.mobs.get(m.id); if (!s) continue; const d = Math.max(Math.abs(s.px - p.px), Math.abs(s.py - p.py)) / T; if (d > 11) continue;
      const row = this.row(s.key), c = TINT[row.element] || TINT.NEUTRAL, x = s.px / T + .5, z = s.py / T + .9, y = L.y(x, z) + s.hop, big = this.kind(m) !== 'encounter', w = big ? 1.5 : .7;
      if (row.element === 'FIRE') { if (R() < (big ? .8 : .45)) L.one(P.SPARK, x + sp(w * .5), y + R() * w, z, sp(.2), .8 + R() * .7, 0, 1.1, 2.6, 1.0, .3, big ? 34 : 24, -.3, .4); if (big && R() < .25) L.one(P.SMOKE, x + sp(.4), y + w, z, sp(.1), .5, 0, 1.6, .25, .2, .18, 420, -.1, .3); }
      else if (row.element === 'COLD') { if (R() < .3) L.one(P.SMOKE, x + s.face * w * .4, y + w * .55, z + .05, s.face * .35, .05, 0, 1.2, .9, 1.05, 1.25, big ? 320 : 170, -.05, .8); if (R() < .35) L.one(P.GLOW, x + sp(w), y + w * 1.2, z, 0, -.35, 0, 1.5, .7, 1.3, 2.2, 34, 0, .1); }
      else if (row.element === 'POISON') { if (R() < .32) L.one(P.GLOW, x + sp(w * .6), y + .1, z, sp(.05), .35 + R() * .3, 0, 1.7, .5, 1.6, .35, 50 + R() * 50, -.05, .3); }
      else if (row.element === 'LIGHTNING') { if (R() < .3) L.burst(P.SPARK, big ? 5 : 2, x + sp(w * .5), y + R() * w, z, 1.5, 1.1, .3, c, 24, 2); }
      else if (row.element === 'VOID') { if (R() < .5) L.one(P.SMOKE, x + sp(w * .5), y + .1 + R() * w * .4, z, sp(.12), .3, 0, 1.7, .16, .08, .24, big ? 520 : 300, -.08, .3); }
      else if (row.element === 'BRUTE') { if (s.move > .3 && R() < .5) L.burst(P.SMOKE, 2, x, y + .04, z, .4, .2, .7, [.6, .52, .42], 220, .2); }
      // The ones that cast: runes on a slow wheel, and a thread of light between.
      if (row.style === 'read') for (let i = 0; i < (big ? 4 : 2); i++) { const a = t * 2.1 + i * 6.283 / (big ? 4 : 2) + m.x, q = w * .85; L.one(i % 2 ? P.STAR : P.GLOW, x + Math.cos(a) * q, y + w * .62 + Math.sin(t * 1.7 + i) * .12, z + Math.sin(a) * q * .55, Math.cos(a + 1.57) * .5, 0, Math.sin(a + 1.57) * .3, .55, c[0], c[1], c[2], i % 2 ? 130 : 84, 0, 1); }
      if (big && ((this.fxAt + m.x) | 0) % 14 === 0) L.one(P.RING, x, y + .06, z, 0, 0, 0, 1.1, c[0] * .6, c[1] * .6, c[2] * .6, 2100);
      if (m.nemesis && R() < .6) L.one(P.SPARK, x + sp(.6), y + .1, z, 0, 1.3, 0, .9, 3, .3, .3, 34, -.4, .2);
      if (s.mode === 'chase' && R() < .7) L.burst(P.SMOKE, 1, x - s.face * .2, y + .04, z, .3, .15, .6, [.7, .62, .5], 200, .2);
    }
    for (const v of this.vents || []) {
      if (Math.abs(v.x - p.px / T) > 11 || Math.abs(v.y - p.py / T) > 9) continue; const c = TINT[v.el] || TINT.NEUTRAL, x = v.x + .5, z = v.y + .8, y = L.y(x, z);
      if (v.warn && this.fxAt % 3 === 0) L.one(P.RING, x, y + .06, z, 0, 0, 0, .7, c[0] * .5, c[1] * .5, c[2] * .5, 1500); else if (R() < .12) L.one(P.GLOW, x + sp(.5), y + .05, z, 0, .3, 0, 1.1, c[0] * .6, c[1] * .6, c[2] * .6, 60);
      if (v.fire) { v.fire = 0; const cold = v.el === 'COLD' || v.el === 'BRUTE' || v.el === 'NEUTRAL'; L.burst(cold ? P.CUBE : P.SPARK, 34, x, y + .1, z, 1.1, 5, 1, c.map(q => q * (cold ? .5 : 1)), cold ? 70 : 40, 8, y); L.burst(P.SMOKE, 9, x, y + .1, z, .7, 1.6, 1.2, c.map(q => q * .35), 480, -.2); L.light(x, y + 1, z, 5, c.map(q => q * .8), .8); }
    }
    if (this.slow > 0) { const c = TINT[(this.vents[0] || {}).el] || TINT.NEUTRAL; L.one(P.GLOW, p.px / T + .5 + sp(.4), L.y(p.px / T + .5, p.py / T + .9) + R(), p.py / T + .95, 0, .3, 0, .7, c[0], c[1], c[2], 70); }
    const th = this.thief; if (th) { const x = th.px / T + .5, z = th.py / T + .9, y = L.y(x, z); L.burst(P.SMOKE, 2, x, y + .3, z, .5, .5, 1.1, [.2, .7, .4], 420, -.1); L.one(P.SPARK, x + sp(.5), y + R(), z, sp(.3), .7, 0, 1, .4, 2.4, .9, 36, -.2, .3); }
    this.fxAt++;
  }

  /** Levels over heads, and the mark when one of them has seen you. */
  paintTags(host) {
    const o = this.over, hd = o.hd, live = host && hd && hd.active; if (!host) return; let n = 0;
    if (live && this.allowed()) for (const m of o.markers) {
      const s = this.mobs.get(m.id); if (!s) continue; const d = Math.hypot(s.px - o.player.px, s.py - o.player.py) / T; if (d > 8.5) continue;
      const x = s.px / T + .5, z = s.py / T + .9, big = this.kind(m) !== 'encounter', at = hd.project(x, hd.life.y(x, z) + s.hop + (big ? 3.1 : 2.25), z); if (!at) continue;
      let el = this.tags[n]; if (!el) { el = document.createElement('div'); el.className = 'wt'; host.appendChild(el); this.tags[n] = el; } n++;
      const lv = this.level(m), gap = lv - ((this.me && this.me.level) || 1), row = this.row(s.key), text = `${s.markT > 0 ? `<b class="mk">${s.mark}</b>` : ''}<span class="lv ${gap >= 5 ? 'dread' : gap > 0 ? 'above' : gap < -4 ? 'below' : ''}">${m.nemesis ? `☠ ${m.nemesis.name} ` : m.kind === 'elite' ? '★ ' : ''}Lv ${lv}</span>${d < 3.4 ? `<i style="color:${CSS[row.element] || '#fff'}">${row.name}</i>` : ''}`;
      if (el._t !== text) { el.innerHTML = text; el._t = text; } el.style.transform = `translate(${Math.round(at.x)}px,${Math.round(at.y)}px) translate(-50%,-100%)`; el.style.opacity = d > 7 ? 8.5 - d : 1; el.hidden = false;
    }
    for (let i = n; i < this.tags.length; i++) this.tags[i].hidden = true;
  }
}

/* ---------------------------------------------------------------- the map */
const INK = { encounter: '#ff7a5c', elite: '#ff4f9a', chest: '#ffd36a', shrine: '#7fd4ff', boss: '#ff2f4f', npc: '#9be07f', exit: '#fff4c0', cache: '#c79bff', bridge: '#c79bff' };
export function paintMinimap(cv, over, wild) {
  const s = over.scene; if (!cv || !s) return; const k = 3, W = s.grid[0].length, H = s.grid.length, C = tiles.TERRAIN, x = cv.getContext('2d');
  if (cv._for !== s.grid || cv.width !== W * k) {
    cv.width = W * k; cv.height = H * k; const b = cv._base = document.createElement('canvas'); b.width = W * k; b.height = H * k; const g = b.getContext('2d');
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const c = s.grid[j][i]; g.fillStyle = c === C.WATER ? '#2f5f9c' : c === C.LAVA ? '#c2502a' : c === C.PATH || c === C.BRIDGE ? '#a08a62' : tiles.isSolid(c) ? '#141a22' : '#3c5340'; g.fillRect(i * k, j * k, k, k); } cv._for = s.grid;
  }
  x.clearRect(0, 0, cv.width, cv.height); x.globalAlpha = .9; x.drawImage(cv._base, 0, 0); x.globalAlpha = 1;
  const dot = (px, py, r, c) => { x.fillStyle = '#0b0d16'; x.fillRect(px - r - 1, py - r - 1, r * 2 + 2, r * 2 + 2); x.fillStyle = c; x.fillRect(px - r, py - r, r * 2, r * 2); };
  for (const m of over.markers) { const c = m.nemesis ? '#ff2f2f' : INK[m.kind]; if (!c || over.solvedNodes.has(m.id) || m.opened || m.used) continue; const [mx, my] = m.kind === 'encounter' || m.kind === 'elite' ? wild.at(m) : [m.x * T, m.y * T]; dot(mx / T * k + 1, my / T * k + 1, m.kind === 'encounter' || m.kind === 'npc' ? 1.5 : 2.5, c); }
  const p = over.player, px = p.px / T * k + 1, py = p.py / T * k + 1, b = 2.5 + Math.sin(over.time * 5) * .8; x.fillStyle = '#fff'; x.beginPath(); x.arc(px, py, b + 1.5, 0, 7); x.fill(); x.fillStyle = '#3aa0ff'; x.beginPath(); x.arc(px, py, b, 0, 7); x.fill();
}
