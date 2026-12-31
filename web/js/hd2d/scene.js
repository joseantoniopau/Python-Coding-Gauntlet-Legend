/* The story, staged.
 *
 * finale.py, ending.py and captives.py send scripts: who is on stage, where the
 * camera goes, what the light does, when. cinema.js samples that script and this
 * file paints the sample with the HD cast in the HD places, at 1280 x 720, with
 * light, haze, reflections and bloom. It decides nothing. Every word, beat and
 * duration is the script's, and with the art missing `sceneReady()` is false
 * and cinema.js paints its original plates. */
import { loadActors, actorsReady, actor, actorSheet, drawActor, heroPose, planOf } from './actors.js';
import { loadGear, dress, thing, gearSheet } from './wardrobe.js';

export const SW = 1280, SH = 720, FLOOR = 640, TILE = 126;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); }, frac = (v) => v - Math.floor(v);
const rnd = (i, s = 0) => frac(Math.sin(i * 127.1 + s * 311.7) * 43758.5453);
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/* Where a place has no panorama of its own it borrows the nearest one's bones
 * and changes the light. */
const STAND_IN = { stack_queue_mines: ['array_caverns', '#ff7a30', .20], debugging_dungeon: ['array_caverns', '#b03a4a', .24], null_kings_castle: ['standing_index', '#6a78b8', .16], dp_ruins: ['hashmap_highlands', '#d8b070', .22],
  twin_pointer_pass: ['hashmap_highlands', '#a8d0ff', .26], matrix_citadel: ['hashmap_highlands', '#8a98c0', .22], complexity_tower: ['hashmap_highlands', '#7a6ad0', .26], graph_wastes: ['hashmap_highlands', '#d08a50', .3], coding_coliseum: ['hashmap_highlands', '#f0c070', .25],
  recursive_forest: ['stringwood_labyrinth', '#3a7a6a', .24], binary_tree_canopy: ['stringwood_labyrinth', '#a0d060', .16] };
const plates = new Map(), pend = new Map();
export function loadPlate(id) {
  if (plates.has(id)) return Promise.resolve(plates.get(id));
  if (pend.has(id)) return pend.get(id);
  const get = (name) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = `/art/hd/${name}.webp`; });
  const job = (async () => {
    let img = await get(id), tint = null;
    if (!img && STAND_IN[id]) { img = await get(STAND_IN[id][0]); tint = STAND_IN[id]; }
    if (!img) img = await get('python_village');
    const p = img && { img, tint }; plates.set(id, p); return p;
  })();
  pend.set(id, job); return job;
}
export function loadStage() { if (typeof Image === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(false); return Promise.all([loadActors(), loadGear(), loadPlate('standing_index')]).then(() => sceneReady()); }
export const sceneReady = () => actorsReady() && !!gearSheet() && !!plates.get('standing_index');

/* The index with its lights out, made once from the painted one. */
let darkIndex = null, greenIndex = null;
function indexPlates() {
  if (darkIndex) return; const src = plates.get('standing_index').img, w = 1024, h = Math.round(w * src.height / src.width);
  darkIndex = cv(w, h); greenIndex = cv(w, h); const a = darkIndex.getContext('2d'), b = greenIndex.getContext('2d'); a.drawImage(src, 0, 0, w, h);
  const d = a.getImageData(0, 0, w, h), g = b.createImageData(w, h);
  for (let i = 0; i < d.data.length; i += 4) {
    const R = d.data[i], G = d.data[i + 1], B = d.data[i + 2], k = clamp((G - Math.max(R, B) * 1.04 - 6) / 40);
    if (k > 0) { g.data[i] = R; g.data[i + 1] = G; g.data[i + 2] = B; g.data[i + 3] = k * 255; const l = Math.min(R, B) * .75; d.data[i] = mix(R, l * .8, k); d.data[i + 1] = mix(G, l * .85, k); d.data[i + 2] = mix(B, l, k); }
  }
  a.putImageData(d, 0, 0); b.putImageData(g, 0, 0);
}

const FOLK = { smith: 'hedda_ferrin', villager: 'ibb_tallow', surveyor: 'nessa_vey', runner: 'josa_fell', forager: 'perrin_oake', keeper: 'ysold_quen', climber: 'torv_bael', scribe: 'wilmot_tace', soldier: 'wenna_ives', clerk: 'calla_prowd',
  forester: 'corr_vane', messenger: 'jessamy_roke', warden: 'abel_sarrow', engineer: 'greave', scholar: 'thessaly_brun', apprentice: 'ivo_brannt', child: 'child', ranger: 'ranger', mage: 'window_mage', druid: 'druid', cartographer: 'cartographer',
  armorer: 'armorer', oracle: 'oracle', chronomancer: 'chronomancer', automaton_small: 'byte', captain: 'varna_strand', quartermaster: 'corin_ashe', ferrier: 'alek_rill', miner: 'greave', cook: 'hedda_ferrin', lamplighter: 'josa_fell', porter: 'merchant', raker: 'perrin_oake', steward: 'steward' };
/** The HD figure for a person: their own if they have one, else their trade's. */
export function folkKey(id, sprite, name) {
  const n = String(name || '').toLowerCase().replace(/^the /, '').replace(/ /g, '_');
  for (const k of [id, n, FOLK[sprite], sprite]) if (k && actor('folk/' + k)) return 'folk/' + k;
  if (/null_king|king/.test(String(id) + n)) return 'king/still';
  if (/interviewer|examiner/.test(String(id) + sprite + n)) return 'boss/interviewer';
  return actor('folk/ibb_tallow') ? 'folk/ibb_tallow' : '';
}
/** A head-and-shoulders crop, for dialogue boxes. */
const faces = new Map();
export function portraitHD(key, size = 128) {
  const id = key + size; if (faces.has(id)) return faces.get(id); const a = actor(key); if (!a) return null;
  const c = cv(size, size), x = c.getContext('2d'), person = /^(folk|hero|king|npc)/.test(key), s = person ? Math.min(a.w, a.h * .46) : Math.max(a.w, a.h);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; const k = size / s * (person ? 1 : .94);
  if (person) x.drawImage(actorSheet(), a.x, a.y, a.w, Math.min(a.h, s * 1.02), size / 2 - a.w * k / 2, size * .03, a.w * k, Math.min(a.h, s * 1.02) * k);
  else x.drawImage(actorSheet(), a.x, a.y, a.w, a.h, (size - a.w * k) / 2, size - a.h * k, a.w * k, a.h * k);
  faces.set(id, c); return c;
}

function glow(x, px, py, r, color, a) {
  if (a <= 0 || r <= 0) return; const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha *= a; x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); x.restore();
}
function tintFour(src, out) {
  const w = 640, h = 360; out.width = w; out.height = h; const x = out.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h); const d = x.getImageData(0, 0, w, h), q = d.data, ramp = [[10, 10, 12], [74, 82, 96], [255, 138, 43], [242, 234, 216]];
  for (let i = 0; i < q.length; i += 4) { const l = (q[i] * .25 + q[i + 1] * .6 + q[i + 2] * .15) / 255, p = ramp[l < .13 ? 0 : l < .3 ? 1 : l < .55 ? 2 : 3]; q[i] = p[0]; q[i + 1] = p[1]; q[i + 2] = p[2]; }
  x.putImageData(d, 0, 0);
}

export function createSceneHD(scene = {}, opts = {}, sample) {
  const stage = cv(SW, SH), x = stage.getContext('2d'), small = cv(320, 180), sx = small.getContext('2d'), held = cv(640, 360), blur = cv(80, 45), bx = blur.getContext('2d'); let heldAt = -1, disposed = false;
  const born = new Map(), still = !!opts.reducedMotion; if (opts.look) dress(opts.look); indexPlates();
  for (const b of scene.beats || []) if (b.plate) loadPlate(b.plate); for (const p of ['python_village', 'fields_of_syntax', 'hashmap_highlands']) loadPlate(p);
  const key = (r) => folkKey(r.id, r.sprite, r.name);
  let cam = { x: SW / 2, y: SH / 2, z: 1 }, T = 0, mood = 'vault';
  const sxy = (wx, wy) => [SW / 2 + (wx - cam.x) * cam.z, SH / 2 + (wy - cam.y) * cam.z];

  function plate(img, par, alpha = 1) {                       // cover, with a little room to travel
    const k = Math.max(SW / img.width, SH / img.height) * 1.06, w = img.width * k, h = img.height * k, z = 1 + (cam.z - 1) * par;
    x.globalAlpha = alpha; x.drawImage(img, SW / 2 - w / 2 * z - (cam.x - SW / 2) * z * par, SH / 2 - h / 2 * z - (cam.y - SH / 2) * z * par, w * z, h * z); x.globalAlpha = 1;
  }
  function person(k, wx, wy, o = {}) {
    const a = actor(k); if (!a) return null; const [px, py] = sxy(wx, wy), s = (o.s || 1) * cam.z, h = TILE * (a.tall || 1.7) * (a.rel || 1) * s, alpha = o.a === undefined ? 1 : o.a; if (alpha <= .01) return null;
    if (o.shadow !== false) { x.save(); x.globalAlpha = .42 * alpha; x.fillStyle = '#05060c'; x.beginPath(); x.ellipse(px + 10 * s, py + 1, Math.min(h * a.w / a.h * .42, h * .5), h * .045, 0, 0, 7); x.fill(); x.restore(); }
    const d = { time: still ? 0 : T, still: still || o.still, alpha, flip: o.flip, seed: o.seed || 0, life: o.life ?? .9, lean: o.lean || 0 };
    if (mood !== 'day' && o.mirror !== false && py < SH - 4) {      // a polished floor gives back the first metre
      x.save(); x.beginPath(); x.rect(0, py, SW, h * .4); x.clip(); x.translate(0, py * 2); x.scale(1, -1); drawActor(x, k, px, py, h, { ...d, alpha: alpha * .13 }); x.restore();
    }
    x.save(); const r = drawActor(x, k, px, py, h, d); x.restore(); return r;
  }
  function prop(name, wx, wy, hTiles, o = {}) {
    const t = thing(name); if (!t) return; const [px, py] = sxy(wx, wy), h = TILE * hTiles * cam.z, w = h * t.r[2] / t.r[3]; x.save(); x.globalAlpha = o.a ?? 1; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    if (o.shadow !== false) { x.save(); x.globalAlpha *= .4; x.fillStyle = '#05060c'; x.beginPath(); x.ellipse(px, py, w * .46, h * .05, 0, 0, 7); x.fill(); x.restore(); }
    x.drawImage(gearSheet(), t.r[0], t.r[1], t.r[2], t.r[3], px - w / 2, py - h + (o.sink || 0), w, h); x.restore();
  }
  function sliced(k, wx, wy, gone, s = 1) {                 // a value that stops being printed
    const a = actor(k); if (!a) return; const [px, py] = sxy(wx, wy), h = TILE * a.tall * s * cam.z, w = h * a.w / a.h, n = 60;
    for (let i = 0; i < n; i++) { const r = rnd(i, 3); if (r < gone * 1.08) continue; const off = r < gone * 1.08 + .25 ? (rnd(i, Math.floor(T * 9)) - .5) * 60 * gone * cam.z : 0;
      x.globalAlpha = clamp((r - gone) * 6); x.drawImage(actorSheet(), a.x, a.y + a.h * i / n, a.w, a.h / n + .5, px - w / 2 + off, py - h + h * i / n, w, h / n + .6); }
    x.globalAlpha = 1;
  }
  function motes(n, col, rise, size = 2, seed = 0, area = [0, 0, SW, SH], a = .6) {
    x.save(); x.globalCompositeOperation = 'lighter'; x.fillStyle = col; const t = still ? 0 : T;
    for (let i = 0; i < n; i++) { const p = frac(rnd(i, seed) - t * rise * (.5 + rnd(i, seed + 1)) / 10), qx = area[0] + frac(rnd(i, seed + 2) + Math.sin(t * .4 + i) * .012) * area[2], qy = area[1] + p * area[3], s = size * (.5 + rnd(i, seed + 4)); x.globalAlpha = a * Math.sin(p * Math.PI) * (.5 + .5 * Math.sin(t * 2 + i * 1.7)); x.fillRect(qx - s / 2, qy - s / 2, s, s); }
    x.restore();
  }
  function shaft(px, w1, w2, col, a) { const g = x.createLinearGradient(0, 0, 0, SH * .92); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = a; x.fillStyle = g; x.beginPath(); x.moveTo(px - w1, 0); x.lineTo(px + w1, 0); x.lineTo(px + w2, SH * .92); x.lineTo(px - w2, SH * .92); x.fill(); x.restore(); }
  const seen = (id, ms) => { if (!born.has(id) || born.get(id) > ms) born.set(id, ms); return (ms - born.get(id)) / 1000; };

  function shades(k, wx, wy, dy, s, drop) { const [px, py] = sxy(wx, wy - dy); const w = 40 * s * cam.z, h = 12 * s * cam.z; x.save(); x.translate(px, py - drop * 170 * cam.z); x.fillStyle = '#08080c'; x.fillRect(-w / 2, -h / 2, w * .44, h); x.fillRect(w * .06, -h / 2, w * .44, h); x.fillRect(-w / 2, -h / 2, w, h * .3); x.fillStyle = '#fff'; x.globalAlpha = .75; x.fillRect(-w * .4, -h * .28, w * .12, h * .22); x.fillRect(w * .16, -h * .28, w * .12, h * .22); x.restore(); void k; }

  function finale(f, ms) {
    const id = f.beat.id, st = f.staged, vault = f.mode === 'vault', heroX = f.mode === 'town' ? 560 : 470;
    if (vault) {
      const lit = f.indexLight, src = plates.get('standing_index').img; plate(lit >= 1 ? src : darkIndex, .82);
      if (lit > 0) {                                           // the pointing: a slow wave runs along the shelves
        if (lit < 1) { x.save(); x.beginPath(); for (let i = 0; i < 40; i++) for (let j = 0; j < 14; j++) if (rnd(i * 17 + j, 7) < lit) x.rect(i * SW / 40, j * SH / 14, SW / 40 + 1, SH / 14 + 1); x.clip(); plate(src, .82); x.restore(); }
        x.globalCompositeOperation = 'lighter'; plate(greenIndex, .82, (.35 + .25 * Math.sin(T * 1.3)) * lit); const wv = frac(T * .09) * 1.5 - .25; x.save(); x.beginPath(); x.rect((wv - .09) * SW, 0, .18 * SW, SH); x.clip(); plate(greenIndex, .82, .9 * lit); x.restore(); x.globalCompositeOperation = 'source-over';
      }
      const sl = f.fx.includes('stair_light') ? 1 : .35; glow(x, ...sxy(1090, 250), 420 * cam.z, 'rgba(255,196,110,.55)', sl * (.9 + .1 * Math.sin(T * 1.7)));
    } else if (f.mode !== 'black') { const p = plates.get(f.mode === 'town' ? 'python_village' : f.dawn ? 'fields_of_syntax' : 'hashmap_highlands'); if (p) plate(p.img, .7); if (!f.dawn) { x.fillStyle = 'rgba(14,16,48,.5)'; x.fillRect(0, 0, SW, SH); } }

    if (st.includes('interpreter')) {                         // the floor resolves into the animal
      const up = id === 'nothing_answered' ? ease(f.progress * 1.4) : 1; glow(x, ...sxy(850, 380), 460 * cam.z, 'rgba(70,190,120,.4)', .5 * up); person('boss/interpreter', 850, 680 + (1 - up) * 90, { s: .98, a: up, life: 1.3, still: f.frozen });
    }
    const ranks = Math.max(1, Number(scene.roll_call && scene.roll_call.ranks) || 1), per = Math.ceil(f.freed.length / ranks), frame = !['roll_call', 'the_speakers'].includes(id);
    for (let i = f.freed.length - 1; i >= 0; i--) {
      const r = f.freed[i], rank = Math.floor(i / per), n = Math.min(per, f.freed.length - rank * per), wx = frame ? 640 + ((i % per) - (n - 1) / 2) * Math.min(112, 940 / per) + (rank % 2) * 40 : 470 + ((i % per) - (n - 1) / 2) * Math.min(92, 760 / per), wy = FLOOR - 34 - rank * 34;
      let k = 1; if (id === 'roll_call') { if (i > f.castIndex) continue; k = ease(seen('r' + r.id, ms) / .9); }
      const nx = 130 + rnd(i, 9) * 900; person(key(r), mix(nx, wx, k), mix(430, wy, k), { s: mix(.42, .94 - rank * .08, k), a: Math.min(1, k * 3), dim: .1 + rank * .1, seed: i, still: f.frozen });
    }
    if (f.freed.length && frame && st.includes('architect')) { x.fillStyle = 'rgba(7,10,22,.2)'; x.fillRect(0, 0, SW, SH); }      // the crowd stands back from the light
    f.released.forEach((r, i) => { const row = Math.floor(i / 6); if (id === 'the_ones_nobody_came_for' && i > f.castIndex) return; const k = id === 'the_ones_nobody_came_for' ? ease(seen('s' + r.id, ms) / 1.2) : 1; person(key(r), 905 + (i % 6) * 58 - row * 14 + (1 - k) * 90, 560 - row * 38 - (1 - k) * 70, { s: .66 - row * .05, a: k, dim: .12, seed: i, flip: false, mirror: false, still: f.frozen }); });

    if (st.includes('architect')) {
      const face = ['forming_up', 'the_sunglasses', 'the_readiness_line', 'the_route'].includes(id), turn = id === 'the_turn', pose = ['index_floor', 'the_shelves_hold', 'nothing_answered', 'the_index_fails'].includes(id) ? 'up/1' : f.frozen || (turn && f.progress > .62) ? 'victory' : face || turn ? 'down/1' : f.mode === 'town' ? 'down/1' : id === 'what_he_cannot_see' ? 'guard' : 'ready';
      const mid = f.frozen || face || turn || ['unfreeze'].includes(id), wx = mid ? 640 : heroX, a = actor('hero/you/victory');
      if (pose === 'victory') glow(x, ...sxy(wx + 70, FLOOR - 210), 230 * cam.z, 'rgba(255,200,120,.8)', .7);
      person(actor(`hero/you/${pose}`) ? `hero/you/${pose}` : heroPose(opts.look, 'ready'), wx, FLOOR + (mid ? 26 : 8), { s: mid ? 1.16 : 1.05, life: .7, still: f.frozen }); void a;
    }
    if (f.kingOpacity > 0) {
      const kx = 860, breaking = f.fx.includes('king_unresolves'), p = f.progress, pose = breaking ? 'open' : ({ the_offer_again: 'offer', he_has_the_record: 'read', the_unbearable_part: 'take' })[id] || 'still';
      glow(x, ...sxy(kx, 420), 300 * cam.z, 'rgba(90,220,140,.35)', .5 * (1 - (breaking ? p : 0)));
      if (!breaking) person('king/' + pose, kx, FLOOR + 6, { s: 1.12, shadow: false, still: true });      // no shadow, no breath: he is not there
      else { sliced('king/open', kx, FLOOR + 6, ease((p - .12) / .75), 1.12); if (p > .45) { x.save(); x.globalAlpha = Math.sin(clamp((p - .45) / .55) * Math.PI) * .7; sliced('king/gone', kx, FLOOR + 6, ease((p - .6) / .4), 1.12); x.restore(); } motes(70, '#7df0a4', 2.2 + p * 5, 4, 5, [kx - 190, 180, 380, 460], p * .9); }
    } else if (id === 'what_he_could_not_do') motes(26, '#7df0a4', 1.4, 3, 5, [700, 200, 330, 420], .6 * (1 - f.progress));
    if (st.includes('pel')) { person('folk/pel', 740, FLOOR + 6, { seed: 3 }); glow(x, ...sxy(740, 560), 90 * cam.z, 'rgba(255,210,140,.5)', .5); }
    if (st.includes('llama')) person('pet/llama', f.mode === 'town' ? 900 : f.staged.includes('architect') ? 850 : 760, FLOOR + 10, { s: 1.12, flip: false, seed: 5, still: f.frozen });

    if (f.castRow && ['roll_call', 'the_speakers', 'the_ones_nobody_came_for'].includes(id)) {
      const k = key(f.castRow), a = ease(seen('p' + id + f.castIndex, ms) / .3), h = 400; shaft(1080, 40, 190, 'rgba(255,224,170,.55)', .55 * a); const A = actor(k);
      if (A) { x.save(); x.globalAlpha = .5 * a; x.fillStyle = '#04050a'; x.beginPath(); x.ellipse(1080, 664, 120, 18, 0, 0, 7); x.fill(); x.restore(); drawActor(x, k, 1080 + (1 - a) * 30, 664, h * (A.tall || 1.75) / 1.75, { time: T, alpha: a, still, seed: f.castIndex }); }
      const n = String(f.castRow.name || ''), t = String(f.castRow.trade || ''); x.save(); x.globalAlpha = a; x.textAlign = 'right'; x.shadowColor = '#000'; x.shadowBlur = 10; x.fillStyle = '#ffe9c4'; x.font = '600 40px Georgia, serif'; x.fillText(n, 940, 150); x.fillStyle = '#c9b48f'; x.font = 'italic 22px Georgia, serif'; x.fillText(t, 940, 182); x.restore();
    }
    if (f.fx.includes('name_rail')) { x.save(); x.textAlign = 'left'; const rail = scene.name_rail || []; for (let i = 0; i < Math.max(rail.length, Math.min(24, rail.length * 3)); i++) { const n = rail[i % rail.length], lane = i % 7, sp = 60 + lane * 26; x.globalAlpha = .35 + lane * .09; x.fillStyle = i % 3 ? '#ffd9a0' : '#bfe8ff'; x.font = `${18 + lane * 5}px ui-monospace, Menlo, monospace`; x.shadowColor = '#ffb050'; x.shadowBlur = 14; x.fillText(n, (rnd(i, 2) * 1900 - (still ? 0 : T * sp)) % 1900 + (rnd(i, 2) * 1900 - T * sp < 0 ? 1600 : -200), 110 + lane * 72); } x.restore(); }
    if (f.sunglasses && f.frozen) { const d = still ? 0 : 1 - f.sunglasses; shades('h', 641, FLOOR + 26, 190, 1.2, d); if (st.includes('llama')) shades('l', 806, FLOOR + 10, 128, .8, d); }
    if (f.fx.includes('wind_from_below')) motes(90, '#ffcf8a', 7, 3, 21, [0, 80, SW, SH], .55);
    if (f.fx.includes('dust')) motes(60, '#d8b48a', .7, 2.4, 11);
  }

  /* A scene of our own staging: who, where, behind what. The words arrive from
   * the same authors as everything else. */
  function told(f, ms) {
    const b = f.beat, p = plates.get(b.plate || scene.plate) || plates.get('python_village'), t = f.local / 1000, k = (o, d = .7) => ease((t - (o.at || 0)) / d);
    if (p) { plate(p.img, .75); if (p.tint) { x.save(); x.globalCompositeOperation = 'soft-light'; x.globalAlpha = Math.min(1, p.tint[2] * 2.4); x.fillStyle = p.tint[1]; x.fillRect(0, 0, SW, SH); x.restore(); } }
    const D = b.dark ?? scene.dark ?? 0; if (D) { x.fillStyle = `rgba(6,8,22,${D})`; x.fillRect(0, 0, SW, SH); }
    for (const s of b.shafts || []) shaft(s.x, 50, 190, s.col || 'rgba(255,220,160,.5)', s.a ?? .5);
    const items = [...(b.props || []).map(o => ({ ...o, prop: 1 })), ...(b.cast || [])].sort((m, n) => (m.y || FLOOR) - (n.y || FLOOR) || (n.prop || 0) - (m.prop || 0));
    for (const o of items) {
      const e = k(o), fx0 = o.from ? mix(o.from.x ?? o.x, o.x, e) : o.x, y = (o.y || FLOOR) + (o.from ? (1 - e) * (o.from.y || 0) : 0), a = (o.fadeIn ? e : 1) * (o.leave ? 1 - ease((t - o.leave) / 1.1) : 1) * (o.a ?? 1);
      if (o.prop) { prop(o.key, fx0, y, o.h || 1, { a, shadow: o.shadow }); if (o.glow) glow(x, ...sxy(fx0, y - TILE * (o.h || 1) * .5), (o.r || 150) * cam.z, o.glow, a * (.7 + .3 * Math.sin(T * 2.2 + fx0))); continue; }
      if (o.gone) { sliced(o.key, fx0, y, ease((t - o.gone) / 1.6), o.s || 1); if (t > o.gone) motes(60, '#7df0a4', 6, 4, 5, [fx0 - 100, y - 330, 200, 320], Math.sin(clamp((t - o.gone) / 2) * Math.PI)); continue; }
      if (o.glow) glow(x, ...sxy(fx0, y - 110), 210 * cam.z, o.glow, .6 * a);
      const hop = o.hop && !still ? Math.abs(Math.sin(t * 5)) * 16 * Math.max(0, 1 - t / 2.4) : 0;
      person(o.key, fx0, y - hop, { s: o.s || 1, a, flip: o.flip, dim: o.dim, seed: o.seed || fx0, still: o.still, shadow: o.shadow, lean: o.from && e < 1 ? .05 * Math.sin(t * 12) : 0 });
      if (o.pointer) { const u = ease((t - o.pointer) / 1.1), [qx, qy] = sxy(fx0, y - 120); glow(x, qx, qy - 150 + u * 150, 90, 'rgba(110,240,150,.9)', .9); if (u > .6) { x.save(); x.strokeStyle = '#7df0a4'; x.globalAlpha = (u - .6) * 2.2; x.lineWidth = 2; const r = 100 + (1 - u) * 90; for (const [c, d] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { x.beginPath(); x.moveTo(qx + c * r, qy + d * r * 1.15 - d * 26); x.lineTo(qx + c * r, qy + d * r * 1.15); x.lineTo(qx + c * r - c * 26, qy + d * r * 1.15); x.stroke(); } x.restore(); } }
    }
    for (const g of b.glows || []) glow(x, ...sxy(g.x, g.y), g.r * cam.z, g.col, (g.a ?? .7) * (.85 + .15 * Math.sin(T * 3)));
    const fx = b.fx || []; if (fx.includes('index')) motes(40, '#7df0a4', 1.2, 3, 31, [0, 60, SW, SH - 100], .55); if (fx.includes('embers')) motes(60, '#ffab5e', 4, 3, 41, [0, 80, SW, SH], .6); if (fx.includes('dust')) motes(50, '#dcc09a', .8, 2.4, 11); if (fx.includes('free')) { const u = clamp(1 - t / 1.4); glow(x, SW / 2, FLOOR - 140, 900 * (1.2 - u), 'rgba(255,226,160,.95)', u); motes(120, '#ffe2a0', 9, 4, 51, [120, 60, SW - 240, SH], Math.max(.25, u)); } if (fx.includes('snow')) motes(110, '#e8f2ff', -3, 3, 61, [0, 0, SW, SH], .7); if (fx.includes('hearts')) motes(36, '#ffb8d0', 3, 5, 71, [440, 260, 420, 380], .7);
    if (fx.includes('wash')) { x.fillStyle = `rgba(20,70,42,${.35 * Math.sin(clamp(t / 2.4) * Math.PI)})`; x.fillRect(0, 0, SW, SH); }
  }

  function draw(out, W, H, elapsed = 0) {
    if (disposed) return null; const f = sample(scene, elapsed, opts); T = still ? 0 : f.artMs / 1000; if (!f.frozen && !still) T = elapsed / 1000;
    const own = !!f.beat.cast || !!f.beat.props || !!scene.plate, c = f.camera, r = f.beat.id || ''; mood = own ? (scene.polished ? 'vault' : 'day') : f.mode === 'vault' ? 'vault' : 'day';
    const push = own ? (f.beat.zoom || [1, 1.05]) : null, e = ease(f.progress); cam = own ? { x: f.beat.focus ?? SW / 2, y: SH / 2 + (f.beat.lift || 0), z: mix(push[0], push[1], still ? 1 : e) } : { x: c.x * SW / 480, y: c.y * SH / 270, z: Math.min(2.6, c.zoom) };
    if (!still && !f.frozen) { cam.x += Math.sin(T * .33) * 5; cam.y += Math.sin(T * .47) * 3; }
    cam.x = clamp(cam.x, SW / 2 / cam.z, SW - SW / 2 / cam.z); cam.y = clamp(cam.y, SH / 2 / cam.z, SH - SH / 2 / cam.z);
    const hit = f.frozen && r === 'freeze' && !still ? 1 - f.progress : 0;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = '#05070d'; x.fillRect(0, 0, SW, SH);
    if (f.mode !== 'black' || own) { own ? told(f, elapsed) : finale(f, elapsed);
      // light: a low warm key, cool air behind it, then bloom from what is bright
      const g = x.createLinearGradient(0, 0, SW, SH); g.addColorStop(0, 'rgba(255,176,96,.16)'); g.addColorStop(.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(40,60,130,.22)'); x.globalCompositeOperation = 'soft-light'; x.fillStyle = g; x.fillRect(0, 0, SW, SH);
      sx.globalCompositeOperation = 'source-over'; sx.drawImage(stage, 0, 0, 320, 180); sx.globalCompositeOperation = 'multiply'; sx.drawImage(small, 0, 0); sx.drawImage(small, 0, 0); bx.drawImage(small, 0, 0, 80, 45); x.globalCompositeOperation = 'lighter'; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.globalAlpha = .3; x.drawImage(blur, 0, 0, SW, SH); x.globalAlpha = .16; x.drawImage(small, 0, 0, SW, SH); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
      const v = x.createRadialGradient(SW / 2, SH * .55, SH * .45, SW / 2, SH * .55, SH * 1.05); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(3,4,12,.62)'); x.fillStyle = v; x.fillRect(0, 0, SW, SH);
    }
    if (f.frozen && f.paletteMix) { const idx = Math.floor(f.artMs); if (heldAt !== idx + (f.sunglasses ? .5 : 0) || f.sunglasses < 1) { tintFour(stage, held); heldAt = idx + (f.sunglasses ? .5 : 0); } x.imageSmoothingEnabled = false; x.drawImage(held, 0, 0, SW, SH); x.imageSmoothingEnabled = true; }
    else if (f.paletteMix && heldAt >= 0) { x.globalAlpha = f.paletteMix; x.drawImage(held, 0, 0, SW, SH); x.globalAlpha = 1; }
    if (hit) { x.fillStyle = `rgba(255,255,255,${hit})`; x.fillRect(0, 0, SW, SH); }
    // Fade between beats that change place, so a cut never jars.
    const edge = own ? Math.min(1, f.local / 420) : 1; if (edge < 1 && (f.index === 0 || f.beat.cut)) { x.fillStyle = `rgba(4,5,10,${1 - edge})`; x.fillRect(0, 0, SW, SH); }
    const fit = (opts.cover ? Math.max : Math.min)(W / SW, H / SH), dw = SW * fit, dh = SH * fit; out.setTransform(1, 0, 0, 1, 0, 0); out.fillStyle = '#05070d'; out.fillRect(0, 0, W, H); out.imageSmoothingEnabled = true; out.imageSmoothingQuality = 'high'; out.drawImage(stage, (W - dw) / 2, (H - dh) / 2, dw, dh); return f;
  }
  void planOf; return { draw, dispose() { disposed = true; born.clear(); }, size: { width: SW, height: SH }, hd: true };
}
