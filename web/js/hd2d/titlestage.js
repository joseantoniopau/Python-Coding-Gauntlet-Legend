/* The title, painted, and then made to move.
 *
 * One picture (web/art/hd/title.webp) and everything on it that would be moving
 * if it were a place: the storm on the left, the beam over the castle, the sun
 * behind it, water, chimneys, mist, birds and the edge of the sword. Positions
 * are fractions of the painting, so they stay on what they belong to at any
 * window size. Never the only title: with the picture missing or classic
 * graphics on, title.js draws what it always drew. */
import { graphics } from './prefs.js';
let img = null, asked = false;
export function titleReady() {
  if (!graphics.hd || typeof Image === 'undefined') return false;
  if (!asked) { asked = true; try { const i = new Image(); i.onload = () => { img = i; }; i.src = '/art/hd/title.webp'; } catch (e) { /* the old title stands */ } }
  return !!(img && img.width);
}
const R = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const RIVER = [[.60, .615], [.64, .628], [.69, .64], [.73, .655], [.71, .69], [.665, .715], [.635, .74], [.655, .77], [.67, .80], [.62, .835], [.555, .885], [.52, .92], [.47, .96]];
const SMOKE = [[.417, .725, 1], [.489, .705, .8], [.757, .79, 1]], WINDOWS = [[.404, .822], [.438, .815], [.487, .777], [.731, .865]];

export function drawTitleStage(ctx, w, h, t, still, px = 0, py = 0) {
  const s = Math.max(w / img.width, h / img.height) * (1.05 + (still ? 0 : Math.sin(t * .06) * .02)), W = img.width * s, H = img.height * s;
  const ox = (w - W) / 2 - px * 14, oy = (h - H) * .5 - py * 8, X = (u) => ox + u * W, Y = (v) => oy + v * H, U = W / 1920;
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, ox, oy, W, H);
  const orb = (x, y, r, c, a) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); };
  ctx.globalCompositeOperation = 'lighter';
  // The sun behind the castle, and the light it throws through the gaps.
  orb(X(.84), Y(.40), 520 * U, '255,196,110', .16 + Math.sin(t * .5) * .03);
  for (let i = 0; i < 6; i++) { const a = 2.2 + i * .19 + Math.sin(t * .11 + i) * .03, l = 900 * U; ctx.save(); ctx.translate(X(.84), Y(.38)); ctx.rotate(a); const g = ctx.createLinearGradient(0, 0, l, 0); g.addColorStop(0, `rgba(255,214,150,${.07 + .04 * Math.sin(t * .4 + i * 2)})`); g.addColorStop(1, 'rgba(255,200,130,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(l, -46 * U); ctx.lineTo(l, 46 * U); ctx.fill(); ctx.restore(); }
  // The beam: what the whole game is walking towards.
  const bx = X(.6735), flick = .75 + Math.sin(t * 13) * .08 + Math.sin(t * 5.1) * .1; let g = ctx.createLinearGradient(bx - 26 * U, 0, bx + 26 * U, 0); g.addColorStop(0, 'rgba(150,90,255,0)'); g.addColorStop(.5, `rgba(196,150,255,${.36 * flick})`); g.addColorStop(1, 'rgba(150,90,255,0)'); ctx.fillStyle = g; ctx.fillRect(bx - 26 * U, Y(.0), 52 * U, Y(.243) - Y(0)); orb(bx, Y(.075), 230 * U * (1 + .05 * Math.sin(t * 2)), '150,100,255', .34 * flick); orb(bx, Y(.235), 90 * U, '200,160,255', .32 * flick);
  if (!still) for (let i = 0; i < 26; i++) { const k = (t * (.12 + R(i) * .16) + R(i + 50)) % 1, a = i * 2.4 + t * 1.1, r = (1 - k) * 30 * U + 4 * U; ctx.fillStyle = `rgba(214,184,255,${Math.sin(k * 3.14)})`; ctx.fillRect(bx + Math.cos(a) * r, Y(.24 - k * .22), 2.4 * U, 2.4 * U); }
  // Water, windows, and the sword.
  for (let i = 0; i < 64; i++) { const q = R(i) * (RIVER.length - 1), a = RIVER[q | 0], b = RIVER[Math.min(RIVER.length - 1, (q | 0) + 1)], f = q % 1, tw = Math.pow(Math.max(0, Math.sin(t * (1 + R(i + 9) * 2) + i * 3)), 6); ctx.fillStyle = `rgba(255,232,186,${tw * .9})`; ctx.fillRect(X(a[0] + (b[0] - a[0]) * f + (R(i + 3) - .5) * .03), Y(a[1] + (b[1] - a[1]) * f), (4 + 8 * R(i + 2)) * U, 1.6 * U); }
  WINDOWS.forEach(([x, y], i) => orb(X(x), Y(y), 24 * U, '255,170,70', .5 + .16 * Math.sin(t * 7 + i * 4) + .1 * Math.sin(t * 17 + i)));
  const run = (t * .28) % 1.6; orb(X(.278 + .07 * Math.min(1, run)), Y(.697 + .066 * Math.min(1, run)), 34 * U, '255,226,150', run < 1 ? .75 * Math.sin(run * 3.14) : 0);
  // The storm on the left, and now and then the inside of a cloud.
  if (!still) {
    ctx.lineWidth = 1.1 * U; ctx.strokeStyle = 'rgba(176,200,240,.34)'; ctx.beginPath();
    for (let i = 0; i < 120; i++) { const k = (t * (1.1 + R(i) * .6) + R(i + 7)) % 1, x = X(R(i + 1) * .38 - k * .05), y = Y(.24 + k * .46); ctx.moveTo(x, y); ctx.lineTo(x - 6 * U, y + 24 * U); } ctx.stroke();
    const c = t % 9.5, f = c < .5 ? Math.max(0, Math.sin(c * 6.3)) * .5 : 0; if (f) orb(X(.19 + R(Math.floor(t / 9.5)) * .1), Y(.2), 420 * U, '150,180,255', f * .7);
  }
  ctx.globalCompositeOperation = 'source-over';
  SMOKE.forEach(([x, y, k], n) => { for (let i = 0; i < 7; i++) { const a = still ? i / 7 : (t * .07 + i / 7 + n * .3) % 1, r = (7 + a * 34) * U * k; orb(X(x) + (Math.sin(a * 5 + n) * 10 + a * 42) * U, Y(y) - a * 150 * U * k, r, '214,210,216', .2 * Math.sin(a * 3.14)); } });
  for (let i = 0; i < 6; i++) { const u = ((R(i) + (still ? 0 : t * .006 * (1 + R(i + 2)))) % 1.4) - .2; ctx.save(); ctx.translate(X(u), Y(.56 + R(i + 4) * .3)); ctx.scale(3.4, 1); orb(0, 0, (90 + 70 * R(i + 8)) * U, '206,204,226', .13); ctx.restore(); }
  if (!still) { ctx.strokeStyle = 'rgba(38,30,48,.75)'; ctx.lineWidth = 1.7 * U; for (let i = 0; i < 7; i++) { const k = (t * .017 + .1) % 1.3 - .1, x = X(.45 + k * .6 + (i % 3) * .013 + (i > 3 ? .02 : 0)), y = Y(.33 - k * .08 + i * .008), f = Math.sin(t * 8 + i * 1.7) * 4 * U; ctx.beginPath(); ctx.moveTo(x - 7 * U, y - f); ctx.quadraticCurveTo(x - 3 * U, y - 2 * U, x, y); ctx.quadraticCurveTo(x + 3 * U, y - 2 * U, x + 7 * U, y - f); ctx.stroke(); } }
  // Room for the lettering, on the side the storm is on.
  ctx.save(); ctx.translate(w * .2, h * .16); ctx.scale(1.7, 1); orb(0, 0, h * .46, '8,8,24', .5); ctx.restore();
  ctx.restore();
}
