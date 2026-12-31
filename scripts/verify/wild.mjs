/* The wild keeps its promises: nothing outruns a walk, nothing starts on a
 * player who is spent, everything gives up, and equals are left alone. */
import './stub.mjs';
const { Wild } = await import('../../web/js/wild.js'); const M = await import('../../web/js/monsterart.js');
const T = 16, fail = []; const ok = (c, m) => { if (!c) fail.push(m); };
function setup(temper, lv, me, at = 4, stamina = 20) {
  const o = { region: { id: 'fields_of_syntax' }, markers: [{ id: 'm', kind: 'encounter', x: 20, y: 15 }], solvedNodes: new Set(), player: { x: 20 - at, y: 15, px: (20 - at) * T, py: 15 * T }, solid: () => false, reducedMotion: false, time: 0 };
  const w = new Wild(o); const key = M.markerCreature('fields_of_syntax', o.markers[0]); w.sync({ creatures: { [key]: ['X', 'NEUTRAL', temper, 'fill'] }, here: { m: lv } }, { level: me, stamina, stamina_max: 20 }); w.grace = 0; let met = 0; w.onMeet = () => { met++; }; return { o, w, met: () => met, s: () => w.mobs.get('m') };
}
const run = (q, secs, move) => { let far = 0, last = null; for (let t = 0; t < secs; t += 1 / 60) { if (move) move(q.o.player, 1 / 60); q.w.update(1 / 60); const s = q.s(); if (s) { if (last && s.mode === 'chase') far = Math.max(far, Math.hypot(s.px - last[0], s.py - last[1]) * 60); last = [s.px, s.py]; } } return far; };
let q = setup('hunt', 9, 3); let v = run(q, 6); ok(q.met() === 1, `a hunter above you reaches you standing still (met ${q.met()})`); ok(v < 112, `nothing is faster than a walk (${v.toFixed(0)})`);
q = setup('hunt', 9, 3); run(q, 12, (p, dt) => { p.px -= 112 * dt; }); ok(q.met() === 0, 'walking away works'); ok(q.s() === undefined || q.s().mode !== 'chase', 'it gives up');
for (const me of [9, 12]) { q = setup('hunt', 9, me, 3); run(q, 8); ok(q.met() === 0, `level ${me} against 9 is left alone`); }
q = setup('hunt', 9, 3, 4, 3); run(q, 8); ok(q.met() === 0, 'nobody hunts somebody who is nearly down');
q = setup('calm', 9, 3, 3); run(q, 8); ok(q.met() === 0 && Math.hypot(q.s().px - 320, q.s().py - 240) < 1, 'calm stands its ground');
q = setup('shy', 2, 6, 2.5); const d0 = 2.5 * T; run(q, 1.5); ok(Math.hypot(q.s().px - q.o.player.px, q.s().py - q.o.player.py) > d0 + 8, 'shy runs');
q = setup('hunt', 5, 9, 2); let hop = 0; for (let i = 0; i < 120; i++) { q.w.update(1 / 60); hop = Math.max(hop, q.s().hop); } ok(hop > .1, 'it lets you know it has seen you');
{ const r = setup('calm', 9, 3, 9); r.w.book.levels = { fields_of_syntax: 5 }; r.w.allowed = () => true; r.o.markers.length = 1; r.w.update(1 / 60); ok(r.w.vents.length > 2, 'a dangerous region has dangerous ground'); const v0 = r.w.vents[0]; r.o.player.px = v0.x * T; r.o.player.py = v0.y * T; let warned = 0, hit = 0; r.w.onVent = () => { hit++; }; for (let i = 0; i < 60 * 6; i++) { r.w.update(1 / 60); if (!hit && v0.warn) warned += 1 / 60; } ok(hit === 1 && warned > .8, `it warns before it goes (${warned.toFixed(1)}s, ${hit})`); }
if (fail.length) { console.error('FAIL\n ' + fail.join('\n ')); process.exit(1); } console.log('wild: 13 promises kept');
