/* The world answering back.
 *
 * Nothing here decides anything. It watches what overworld.js has already done
 * (a step taken, a chest opened, a door reached) and lets the ground, the air
 * and the light react, with particles the GPU carries on its own once lit. */
import { P } from './particles.js';
import { flair } from './wardrobe.js';
const R = Math.random, T = 16, sp = (v) => (R() - .5) * 2 * v;
const rgb = (h) => [1, 3, 5].map(i => parseInt(String(h).slice(i, i + 2), 16) / 255 || 0);
export class Life {
  constructor(hd) { this.hd = hd; this.walked = 0; this.px = null; this.next = 0; this.bolt = 6 + R() * 8; this.air = 0; this.lights = []; }
  y(x, z) { const w = this.hd.world; return w ? w.heightAt(x, z) : 0; }
  code(x, z) { const s = this.hd.over.scene, r = s && s.grid[Math.floor(z)]; return r ? r[Math.floor(x)] : -1; }
  one(...a) { this.hd.fx.one(this.hd.time, ...a); }
  burst(kind, n, x, y, z, v, up, life, c, size, g = 6, floor = null) { for (let i = 0; i < n; i++) { const a = R() * 6.283, q = v * (.4 + R() * .8); this.one(kind, x + sp(.12), y + R() * .2, z + sp(.08), Math.cos(a) * q, up * (.5 + R() * .8), Math.sin(a) * q * .7, life * (.6 + R() * .7), c[0], c[1], c[2], size * (.6 + R() * .8), g, 1.2, floor); } }
  light(x, y, z, r, c, dur) { this.lights.push({ x, y, z, r, c, t: this.hd.time, dur }); }

  flairOf(look) { if (this.lk !== look) { this.lk = look; try { this.fl = flair(look); } catch (e) { this.fl = null; } } return this.fl || { any: false, pieces: [], worn: 0 }; }

  /* Called by the game when something happens at a place. Map tiles. */
  event(kind, x, z, o = {}) {
    const y = this.y(x, z);
    if (kind === 'chest') {
      const c = [[1.9, 1.35, .5], [1.0, .75, 2.2], [2.4, 1.1, .25]][o.tier || 0]; this.light(x, y + .8, z + .3, 5, c.map(v => v * .9), 2.2);
      this.burst(P.SPARK, 60, x, y + .55, z + .1, 1.6, 4.2, 1.3, c, 42, 7, y); this.burst(P.GLOW, 26, x, y + .5, z + .1, .5, 1.5, 1.9, c, 120, -.4); this.burst(P.STAR, 14, x, y + .8, z + .1, .9, 1.6, 1.5, [2.4, 2.2, 1.6], 120, .4);
      this.burst(P.SMOKE, 10, x, y + .1, z + .15, .9, .35, 1.1, [.8, .7, .55], 420, 0);
    } else if (kind === 'shrine') { const c = [.5, 1.5, 2.6]; this.light(x, y + 1, z + .3, 6, c.map(v => v * .7), 2.6); this.burst(P.GLOW, 60, x, y + .1, z + .1, .7, 2.6, 2.2, c, 110, -1.2); this.burst(P.STAR, 22, x, y + 1, z, 1, 1.2, 1.8, [1.8, 2.3, 2.8], 130, -.3); }
    else if (kind === 'fight') { this.one(P.RING, x, y + .3, z, 0, 0, 0, .5, 2.6, 1.6, .8, 2400); this.burst(P.SPARK, 40, x, y + .7, z, 3, 2.4, .7, [2.6, 1.7, .7], 46, 6, y); this.hd.flash = Math.max(this.hd.flash, .35); this.hd.shakeV = .12; }
    else if (kind === 'smash') { this.burst(P.CUBE, 26, x, y + .3, z, 2, 3, 1.2, [.5, .32, .16], 120, 8, y); this.burst(P.SMOKE, 8, x, y + .1, z, .8, .3, .8, [.7, .6, .45], 320, 0); this.burst(P.STAR, 4, x, y + .6, z, .5, 1.4, .9, [2.4, 2, .8], 120, 1); }
    else if (kind === 'cache') { const c = [1.3, .7, 2.4]; this.light(x, y + 1, z + .3, 6, c, 2.4); this.burst(P.STAR, 40, x, y + .5, z, 1.2, 3, 1.6, c, 130, 1.5); this.burst(P.GLOW, 40, x, y + .2, z, .8, 2.4, 2, c, 110, -.8); }
    else if (kind === 'bump') this.burst(P.LEAF, 7, x, y + 1.2, z, .5, .5, 1.6, [.35, .5, .16], 90, 1.4, y);
  }

  step(dt, mood) {
    const h = this.hd, o = h.over, p = o.player, t = h.time, x = p.px / T + .5, z = p.py / T + .9, y = this.y(x, z); this.air -= dt;
    // Feet: dust off the road, blades out of the grass, water out of a puddle.
    if (this.px !== null && p.moving) {
      this.walked += Math.hypot(p.px - this.px, p.py - this.pz) / T;
      if (this.walked > .46) {
        this.walked = 0; const g = this.code(x, z), wet = mood.wet > .3, grass = g === 0 && mood.base.grass > 0, vx = -(p.px - this.px) / T / Math.max(dt, .004) * .1;
        if (wet) this.burst(P.DROP, 8, x, y + .05, z, .8, 1.5, .45, [.7, .85, 1.1], 40, 9, y);
        else if (mood.snow > .3) this.burst(P.SMOKE, 3, x, y + .06, z, .3, .3, .8, [.95, 1, 1.1], 300, .3);
        else if (grass) for (let i = 0; i < 4; i++) this.one(P.LEAF, x + sp(.25), y + .08, z + sp(.1), sp(.6), .9 + R(), sp(.3), .9, .30 + R() * .1, .44, .12, 46, 3.4, 1.5, y);
        else for (let i = 0; i < 3; i++) this.one(P.SMOKE, x + sp(.12), y + .05, z + sp(.05), vx + sp(.18), .22 + R() * .16, sp(.1), .85, .62, .5, .36, 240 + R() * 130, -.05, 1.5);
      }
    }
    this.px = p.px; this.pz = p.py;
    // What the best things you own do as you walk: they mark the ground, and the
    // full set never quite stops burning.
    const F = this.flairOf(o._heroLook);
    if ((F.any || F.trinket) && !o.reducedMotion) {
      const col = (h) => rgb(h).map(v => v * 2.3);
      if (p.moving && F.worn && (this.steps = (this.steps || 0) + dt) > .2) { this.steps = 0; this.left = !this.left; const c = col(F.pieces[0]), side = this.left ? .1 : -.1; this.one(P.RING, x + (p.facing === 'left' || p.facing === 'right' ? 0 : side), y + .05, z + (p.facing === 'left' || p.facing === 'right' ? side : 0), 0, 0, 0, 1.5, c[0] * .5, c[1] * .5, c[2] * .5, 260); this.one(P.GLOW, x + side, y + .07, z, 0, .1, 0, 1.4, c[0], c[1], c[2], 90, -.05, .2); }
      if (F.any && R() < dt * (2 + F.pieces.length * 2)) { const c = col(F.pieces[(R() * F.pieces.length) | 0] || F.weapon.colour); this.one(P.STAR, x + sp(.4), y + .2 + R() * 1.1, z + .06, 0, .3, 0, .9, c[0], c[1], c[2], 90, -.1, .1); }
      if (F.full && R() < dt * 26) { const c = col(F.pieces[0]), a = t * 3 + (R() > .5 ? Math.PI : 0); this.one(P.SPARK, x + Math.cos(a) * .5, y + .05, z + Math.sin(a) * .28, 0, 1.1, 0, 1.1, c[0], c[1], c[2], 30, -.5, .2); }
      if (F.trinket && R() < dt * 5) { const c = col(F.trinket), a = t * 2.2; this.one(P.GLOW, x + Math.cos(a) * .42, y + .95, z + Math.sin(a) * .25, 0, .02, 0, .5, c[0], c[1], c[2], 70, 0, 0); }
    }
    if (this.air < 0) {
      this.air = .09; const near = (m, r = 11) => Math.abs(m.x - x) < r && Math.abs(m.y - z) < r;
      if (o.wild) o.wild.fx(this);
      for (const m of o.markers) {
        if (!near(m)) continue; const mx = m.x + .5, mz = m.y + .85, my = this.y(mx, mz);
        if (m.kind === 'bridge') { const k = R(); this.one(P.STAR, mx + 1 + k * m.run, my + .25, mz + sp(.25), 0, .2, 0, 1, 1.1, .7, 2.2, 90, 0, 0); if (R() < .3) this.one(P.GLOW, mx + 1 + R() * m.run, my + .1, mz, 0, .15, 0, 1.4, .9, .5, 1.9, 120, 0, 0); }
        if (m.kind === 'cache' && !m.used) { const a = this.hd.time * 1.6 + R() * .3; for (let i = 0; i < 3; i++) this.one(P.STAR, mx + Math.cos(a + i * 2.09) * .75, my + .7, mz + Math.sin(a + i * 2.09) * .4, 0, .12, 0, .7, 1.2, .7, 2.3, 120, 0, 0); }
        if (m.kind === 'shrine') this.one(P.GLOW, mx + sp(.35), my + .3 + R() * .8, mz + sp(.1), sp(.05), .35 + R() * .3, 0, 2, .35, 1.0, 1.9, 60 + R() * 50, -.05, .2);
        else if (m.kind === 'exit') this.one(P.GLOW, mx + sp(.5), my, mz - R(), 0, .7 + R() * .6, 0, 1.9, 1.9, 1.2, .4, 55 + R() * 40, -.1, .1);
        else if (m.kind === 'chest' && !m.opened && R() < .06) this.one(P.STAR, mx + sp(.35), my + .35 + R() * .5, mz + .2, 0, .05, 0, .7, 2.4, 2.0, 1.1, 130, 0, 0);
        else if (m.kind === 'boss' && R() < .5) this.one(P.SMOKE, mx + sp(1.6), my + .1, mz + sp(.5), sp(.15), .35, 0, 2.4, .20, .12, .22, 800, -.1, .4);
        else if (m.kind === 'elite' && R() < .3) this.one(P.SPARK, mx + sp(.5), my + .1, mz, sp(.2), .9, 0, 1.2, 2.0, .5, .9, 26, -.2, .3);
      }
      if (h.world) for (const l of h.world.lights) if (!l.exit && R() < .10 && Math.abs(l.x - x) < 10 && Math.abs(l.z - z) < 9 && l.c[0] > l.c[2]) this.one(P.SPARK, l.x + sp(.1), l.y + .1, l.z, sp(.15), .8 + R() * .5, 0, 1.3, 2.4, 1.0, .25, 20, -.25, .3);
      if (mood.wet < .1 && !mood.base.indoor && R() < .5 + h.wind * .2) this.one(P.LEAF, x + 9 + R() * 3, y + 1 + R() * 3.2, z + sp(5), -1.5 - R() * 1.2, .1, sp(.2), 6, .42 + R() * .3, .36, .10, 58, .32, .12, y);
    }
    // A storm lights the whole field, and the thunder of it shakes the camera.
    if (/storm|thunder|lightning/.test(String(o.sky && o.sky.condition))) { this.bolt -= dt; if (this.bolt < 0) { this.bolt = 5 + R() * 11; const bx = x + sp(8), bz = z - 3 - R() * 5; this.one(P.BOLT, bx, this.y(bx, bz) + 3.4, bz, 0, 0, 0, .28, 2.4, 2.8, 4, 6800); this.light(bx, 3, bz, 16, [4, 5, 7], .5); h.flash = Math.max(h.flash, .22); h.shakeV = Math.max(h.shakeV, .05); } }
    this.lights = this.lights.filter(l => t - l.t < l.dur); h.extra = this.lights.map(l => { const k = 1 - (t - l.t) / l.dur; return { x: l.x, y: l.y, z: l.z, r: l.r, v: l.c.map(v => v * k * k) }; });
  }
}
