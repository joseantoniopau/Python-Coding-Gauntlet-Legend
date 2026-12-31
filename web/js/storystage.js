/* The story, watched rather than read about.
 *
 * The server has always written these scenes: the cages before a boss
 * (captives.chamber), the rescue after it (captives.free), the evening somebody
 * who was walking with you is taken (zonecompanions.scene), a companion that
 * decides to stay, the one that does not get up, and the twenty-one beats of
 * the main story. This file casts them on the HD stage and turns the pages.
 *
 * It writes no story. Every spoken line below arrives in the payload; the only
 * words added here are the names of the buttons. It is never blocking for long:
 * SPACE turns the page, ESC leaves, and with the HD art missing, classic
 * graphics on, or a measured run open, `playStory` resolves at once and the
 * caller carries on exactly as it did before. */
import { audio } from './audio.js';
import { cinematicFrame } from './cinema.js';
import { createSceneHD, sceneReady, loadStage, loadPlate, folkKey, portraitHD } from './hd2d/scene.js';
import { graphics } from './hd2d/prefs.js';
import { BEATS } from './storybeats.js';

const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean);
const HERO = 'hero/you/ready', HERO_FACE = 'hero/you/down/1', HERO_BACK = 'hero/you/up/1';
const GREEN = 'rgba(100,230,145,.8)', WARM = 'rgba(255,190,110,.38)';
const NOW = { layer: null };

function make(title, plate, beats, extra = {}) {
  let at = 0; const out = beats.filter(b => b && b.lines && b.lines.length).map((b, i) => { const row = { id: `s${i}`, duration_ms: Math.max(5200, b.lines.length * 5200), camera: {}, stage: [], cast: [], ...b, at_ms: at }; at += row.duration_ms; return row; });
  return { title, plate, beats: out, duration_ms: at, ...extra };
}
const say = (text, name = '', face = '') => ({ text: String(text), name, face });

// A cage is drawn twice: once behind the person in it, once as bars across them.
const bars = (x) => [{ key: 'cage', x, y: 597, h: 2.3 }, { key: 'cage', x, y: 606, h: 2.3, a: .5, shadow: false }];

/* THE CAGES, BEFORE THE FIGHT. */
export function cageScene(room, bossSprite, colour) {
  const people = list(room && room.captives); if (!room || room.freed || !people.length) return null;
  const step = 270, x0 = 640 - (people.length - 1) * step / 2, green = [];
  const cast = people.map((p, i) => ({ key: folkKey(p.id, p.sprite, p.name), x: x0 + i * step, y: 600, s: .86, seed: i * 3 })), props = people.flatMap((p, i) => { green.push({ x: x0 + i * step, y: 540, r: 170, col: GREEN, a: .22 }); return bars(x0 + i * step); });
  const beats = [{ act: room.boss_name, dark: .5, cast, props, glows: green, fx: ['index', 'dust'], zoom: [1.02, 1.1], lines: [say(room.text)] }];
  people.forEach((p, i) => beats.push({ act: room.boss_name, dark: .58, cast, props, glows: [green[i]], focus: x0 + i * step, lift: 60, zoom: [1.5, 1.62], fx: ['index'], lines: [say(p.bearing, `${p.name}, ${p.trade}`, cast[i].key)] }));
  if (bossSprite) beats[0].cast = [{ key: `boss/${bossSprite}`, x: 640, y: 560, s: 1.02, dim: .5, a: .55, glow: colour || 'rgba(150,60,80,.5)' }, ...cast];
  return make(room.boss_name, room.region, beats);
}

/* THE RESCUE. The cages open on the first line and nobody is hurried. */
export function rescueScene(r) {
  const people = list(r && r.captives); if (!people.length) return null;
  const spoken = new Set(people.flatMap(p => list(p.lines))), room = list(r.lines).filter(l => !spoken.has(l)), step = 260, x0 = 700 - (people.length - 1) * step / 2;
  const key = (p) => folkKey(p.id, p.sprite, p.name), at = (i) => x0 + i * step;
  const open = people.map((p, i) => ({ key: 'cageo', x: at(i) + 30, y: 596, h: 2.25 })), hero = { key: HERO, x: 250, y: 646 };
  const beats = [{ act: 'THE CAGES OPEN', dark: .34, props: people.flatMap((p, i) => bars(at(i))), cast: [{ ...hero, from: { x: -80 } }, ...people.map((p, i) => ({ key: key(p), x: at(i), y: 600, s: .86, seed: i }))], glows: people.map((p, i) => ({ x: at(i), y: 500, r: 180, col: GREEN, a: .35 })), zoom: [1.04, 1.1], fx: ['dust'], lines: room.slice(0, 2).map(l => say(l)) }];
  people.forEach((p, i) => beats.push({ act: `${p.name.toUpperCase()} · ${String(p.trade).toUpperCase()}`, dark: .18, props: open, cast: [hero, ...people.map((q, j) => ({ key: key(q), x: at(j) + (j === i ? -50 : 0), y: j === i ? 646 : 606, s: j === i ? 1.12 : .95, seed: j, from: j === i ? { x: at(j), y: -40 } : null, glow: j === i ? WARM : null, hop: i === j && i === 0 }))], fx: i ? ['dust'] : ['free'], focus: at(i) - 60, lift: 20, zoom: [1.14, 1.26], lines: list(p.lines).map(l => say(l, p.name, key(p))) }));
  beats.push({ act: r.boss_name, dark: .04, plate: r.home || r.region, cut: true, cast: [{ key: HERO_FACE, x: 420, y: 650, s: 1.05 }, ...people.map((p, i) => ({ key: key(p), x: 640 + i * 190, y: 648, seed: i, from: { x: 1400 + i * 120 }, at: i * .25 }))], fx: ['dust', 'hearts'], zoom: [1, 1.08], glows: [{ x: 640, y: 200, r: 520, col: 'rgba(255,220,150,.45)' }], lines: [...room.slice(2).map(l => say(l)), say(r.handover), ...people.map(p => say(p.change))].filter(l => l.text && l.text !== 'undefined') });
  return make('THE CAGES OPEN', r.region, beats);
}

/* TAKEN. The green sphere finds somebody who was walking with you. */
export function takenScene(s, region, bossKey) {
  if (!s || !list(s.lines).length) return null; const who = s.name || String(s.escort || '').split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' '), k = folkKey(s.escort, '', who), lines = list(s.lines);
  const pair = (o) => [{ key: HERO, x: 380, y: 646, flip: false }, { key: k, x: 820, y: 646, seed: 4, ...o }];
  // The thing that owns the zone takes them: that boss, and nobody else.
  const thief = bossKey && { key: bossKey, x: 1080, y: 590, s: .72, a: .92, fadeIn: true, from: { x: 1180 }, glow: s.colour ? `${s.colour}66` : null }, with_ = (o) => (thief ? [{ ...thief, ...o }] : []);
  return make('TAKEN', region, [
    { act: who.toUpperCase(), dark: .3, cast: pair({ glow: WARM }), fx: ['dust'], zoom: [1.05, 1.12], lines: [say(lines[0], who, k)] },
    { act: who.toUpperCase(), dark: .46, cast: [...with_({}), ...pair({ pointer: .3 })], fx: ['index'], zoom: [1.12, 1.2], focus: 760, lines: lines.slice(1).map(l => say(l, who, k)) },
    { act: s.boss_name || 'TAKEN', dark: .58, cast: [{ key: HERO, x: 380, y: 646 }, { key: k, x: 820, y: 646, gone: .5 }, ...with_({ fadeIn: false, from: null, leave: 2.4 })], fx: ['wash', 'index'], zoom: [1.12, 1.02], focus: 700, lines: [say(s.narrator)] },
    { act: 'WHAT IS LEFT', dark: .5, cast: [{ key: HERO_BACK, x: 640, y: 650, s: 1.05 }], fx: ['dust'], zoom: [1.1, 1.24], lines: [say(s.loss_line), s.drop && s.drop.name ? say(s.drop.flavour, s.drop.name) : null].filter(l => l && l.text && l.text !== 'undefined') },
  ]);
}

/* A COMPANION GROWS UP. */
export function growScene(pet, region) {
  const k = PET[pet.id] || pet.animal || pet.id, small = 'pet/' + k, big = 'evo/' + k, name = pet.name || 'It';
  const said = [].concat(pet.said || pet.line || []).filter(Boolean);
  return make('GROWN', region, [
    { act: name.toUpperCase(), dark: .3, cast: [{ key: HERO, x: 420, y: 560 }, { key: small, x: 820, y: 566, s: 1.4, glow: WARM }], fx: ['dust'], zoom: [1, 1.06], focus: 740, lines: [say(`${name} stops walking. It has been carrying something for a while now, and it is done carrying it.`)] },
    { act: 'GROWN', dark: .55, cast: [{ key: HERO, x: 380, y: 560 }, { key: big, alt: small, x: 820, y: 566, s: 1.35, glow: WARM, fadeIn: true, hop: true }], fx: ['free', 'hearts'], zoom: [1.06, 1.14], focus: 800, glows: [{ x: 820, y: 460, r: 420, col: 'rgba(255,215,130,.8)' }], lines: said.length ? said.map(l => say(l, name)) : [say(`${name} is what it was always going to be.`)] },
  ]);
}

export const PET = { python: 'snake', velociraptor: 'raptor', stub: 'boar', barrow: 'beast', mimic: 'octopus' };
/* A COMPANION DECIDES TO STAY. */
export function petScene(row, region) {
  if (!row || !row.first_words) return null; const k = 'pet/' + (PET[row.pet] || row.pet);
  return make('SOMETHING DECIDED TO STAY', region, [
    { act: String(row.where || '').toUpperCase(), dark: .16, cast: [{ key: HERO, x: 420, y: 646 }, { key: k, x: 860, y: 648, s: 1.35, flip: false, from: { x: 1420 }, hop: true }], fx: ['dust'], zoom: [1, 1.1], lines: [say(row.how)] },
    { act: String(row.name).toUpperCase(), dark: .1, cast: [{ key: HERO_FACE, x: 540, y: 648 }, { key: k, x: 760, y: 650, s: 1.45, from: { x: 860 }, glow: WARM, hop: true }], fx: ['hearts', 'dust'], zoom: [1.16, 1.34], focus: 680, lift: 40, lines: [say(row.first_words, row.name, k)] },
  ]);
}
/* AND ONE DOES NOT GET UP. */
export function fallScene(s, region) {
  const lines = list(s && s.lines); if (!lines.length) return null; const half = Math.max(1, Math.ceil(lines.length / 2)), a = lines.slice(0, half), b = lines.slice(half);
  return make('THE UNCLOSED BRACKET', region || 'array_caverns', [
    { act: '', dark: .46, cast: [{ key: HERO, x: 400, y: 646 }, { key: 'pet/boar', x: 780, y: 648, s: 1.4, glow: WARM }], fx: ['dust'], zoom: [1.06, 1.16], lines: a.map(l => say(l)) },
    { act: '', dark: .66, cast: [{ key: HERO_BACK, x: 640, y: 650, s: 1.05 }], fx: ['dust'], shafts: [{ x: 640, a: .32 }], zoom: [1.12, 1.3], lift: 30, lines: [...b.map(l => say(l)), say(s.keepsake ? `You are carrying ${s.keepsake}.` : '')].filter(l => l.text) },
  ]);
}

/* THE STANDING PORTAL, and what is waiting under it. The people you carried
 * home come to the square to see you off; if there are none, there are none. */
export function portalScene(room, roll) {
  const t = (room && room.trial) || {}, ex = (room && room.examiner) || {}, freed = list(roll && roll.freed).slice(0, 10);
  const crowd = freed.map((p, i) => ({ key: folkKey(p.id, p.sprite, p.name), x: (i % 2 ? 700 + ((i >> 1) + 1) * 105 : 580 - ((i >> 1) + 1) * 105), y: 628 - (i % 4 > 1 ? 26 : 0), s: .92, seed: i })), gate = [{ key: 'portalo', x: 640, y: 560, h: 3.1, glow: 'rgba(110,240,150,.75)', r: 260 }];
  const arrival = list(ex.arrival), snake = { key: 'boss/interpreter', x: 830, y: 680, s: .98, fadeIn: true, from: { x: 830, y: 120 } };
  return make(t.name || 'THE STANDING PORTAL', 'python_village', [
    { act: 'THE STANDING PORTAL', dark: .3, props: gate, cast: [...crowd, { key: HERO_BACK, x: 640, y: 662, s: 1.08 }], fx: ['index', 'embers'], zoom: [1, 1.12], lines: [say(room.message)] },
    { act: 'THE STANDING PORTAL', dark: .36, props: gate, cast: [...crowd, { key: HERO_BACK, x: 640, y: 590, s: .8, from: { x: 640, y: 72 }, leave: 1.6 }], fx: ['index', 'wash'], zoom: [1.12, 1.5], lift: 60, lines: [say(t.where)] },
    { act: t.name, plate: 'standing_index', cut: true, dark: .2, cast: [{ key: HERO_BACK, x: 420, y: 660, s: 1.05, from: { x: 300 } }], fx: ['dust', 'index'], zoom: [1.16, 1.04], lines: arrival.slice(0, 1).map(l => say(l)) },
    { act: `${t.name || ''} ${t.epithet || ''}`, plate: 'standing_index', dark: .12, cast: [snake, { key: HERO, x: 380, y: 660, s: 1.02 }], glows: [{ x: 830, y: 360, r: 420, col: 'rgba(80,200,130,.5)' }], fx: ['dust', 'index'], zoom: [1, 1.08], lines: arrival.slice(1).map(l => say(l, /^>>>/.test(l) ? t.name : '', /^>>>/.test(l) ? 'boss/interpreter' : '')) },
  ]);
}

/* THE MAIN STORY, the rival, and the mentors' milestones. */
const COLD = /snow|ice|frost/i;
/* THE LAST ROOM. finalexam.py wrote its arrival and nothing had ever shown it.
 * Played before the clock is started, and it says nothing about a question. */
export function arrivalScene(who, region) {
  const lines = list(who && who.arrival); if (!lines.length) return null; const big = (o) => ({ key: 'boss/interpreter', x: 860, y: 640, s: .98, glow: 'rgba(95,200,140,.5)', seed: 2, ...o }), code = (l) => /^>>>/.test(l);
  return make(who.name, region || who.region, lines.filter(l => l.trim() !== '>>>').map((l, i, all) => ({ act: who.name, dark: i ? .5 : .74, fx: ['dust', code(l) && 'index'].filter(Boolean), focus: i === all.length - 1 ? 820 : 660, lift: i === all.length - 1 ? 60 : 0, zoom: i === all.length - 1 ? [1.16, 1.34] : [1 + i * .02, 1.06 + i * .02],
    cast: [i ? big() : big({ fadeIn: true, dim: .55, from: { x: 1180 } }), { key: HERO, x: 300, y: 648, ...(i ? {} : { from: { x: 60 } }) }], glows: [{ x: 820, y: 420, r: 380, col: GREEN, a: code(l) ? .34 : .16 }], lines: [say(l, code(l) ? who.name : '', code(l) ? 'boss/interpreter' : '')] })));
}

export function beatScene(e, world) {
  const lines = list(e && (e.brief || e.lines)); if (!lines.length) return null; const nar = !e.speaker || e.speaker === 'narrator', m = (world && world.mentors && world.mentors[e.speaker]) || {}, name = nar ? '' : e.speaker_name || m.name || e.speaker, k = nar ? '' : folkKey(e.speaker, e.portrait || m.sprite, name), big = /^boss\//.test(k);
  const king = nar && /null king/i.test(lines.join(' ')), region = e.region || (world && world.here) || 'python_village', fx = [COLD.test(region) ? 'snow' : 'dust', e.kind === 'main' && 'embers'].filter(Boolean);
  const other = k ? { key: k, x: big ? 900 : 830, y: 646, s: big ? .8 : 1.04, seed: 7, glow: WARM } : null, first = { key: HERO, x: 420, y: 646, from: { x: 120 } };
  const beats = lines.map((l, i) => ({ act: (e.title || '').toUpperCase(), dark: nar ? .34 : .16, fx, zoom: i % 2 ? [1.2, 1.12] : [1.02, 1.12], focus: other && i % 2 ? 760 : 640,
    cast: nar ? (king && /null king/i.test(l) ? [{ key: HERO_BACK, x: 420, y: 650 }, { key: 'king/still', x: 860, y: 620, s: 1, a: .8, shadow: false, still: true, fadeIn: true, glow: GREEN }] : [{ key: HERO_BACK, x: 640, y: 650, s: 1.02 }]) : [i ? { ...first, from: null } : first, i ? other : { ...other, from: { x: 1080 }, fadeIn: true }], lines: [say(l, name, k)] }));
  // The main beats have their own pictures. A row adds to the plain one.
  (BEATS[e.id] || []).forEach((r, i) => {
    const b = beats[i]; if (!b) return; const { me, them, cast = [], ...rest } = r, base = b.cast, on = [];
    const plain = { key: nar ? HERO_BACK : HERO, x: 420, y: 646 }; if (me !== null) on.push({ ...plain, ...(i || me?.from ? {} : { from: { x: 120 } }), ...me });
    if (other && them !== null) on.push({ ...other, ...(i ? {} : { from: { x: 1080 }, fadeIn: true }), ...them });
    void base; Object.assign(b, rest, { cast: [...cast, ...on] });
  });
  if (e.objective) beats[beats.length - 1].lines.push(say(e.objective, 'OBJECTIVE'));
  for (const r of e.reward_summary || []) beats[beats.length - 1].lines.push(say(r, 'REWARD'));
  return make(e.title || '', region, beats);
}

/* ------------------------------------------------------------- the player */
function style() {
  if (document.getElementById('story-style')) return; const n = document.createElement('style'); n.id = 'story-style';
  n.textContent = `
.story-layer{position:fixed;inset:0;z-index:8800;background:#05070d;opacity:0;transition:opacity .35s}.story-layer.on{opacity:1}
.story-layer canvas.story-art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.story-layer::before,.story-layer::after{content:'';position:absolute;left:0;right:0;height:5vh;background:#000;z-index:1}.story-layer::before{top:0}.story-layer::after{bottom:0}
.story-act{position:absolute;top:calc(5vh + 18px);left:4vw;z-index:2;font:600 13px/1.2 Georgia,serif;letter-spacing:.24em;color:#f0d9ae;text-shadow:0 2px 10px #000;max-width:60vw}
.story-skip{position:absolute;top:calc(5vh + 10px);right:4vw;z-index:3;background:rgba(10,12,22,.55);border:1px solid rgba(240,217,174,.35);color:#e9dcc2;font:12px Georgia,serif;letter-spacing:.12em;padding:8px 14px;border-radius:3px;cursor:pointer}
.story-box{position:absolute;left:50%;bottom:calc(5vh + 22px);transform:translateX(-50%);width:min(980px,92vw);min-height:128px;z-index:2;display:flex;gap:20px;align-items:center;padding:20px 26px;background:linear-gradient(180deg,rgba(16,20,38,.82),rgba(8,10,20,.92));border:1px solid rgba(232,200,140,.45);box-shadow:0 10px 40px rgba(0,0,0,.6),inset 0 0 0 3px rgba(0,0,0,.35),inset 0 1px 0 4px rgba(232,200,140,.12);border-radius:6px;cursor:pointer;backdrop-filter:blur(5px)}
.story-face{flex:none;width:96px;height:96px;border:1px solid rgba(232,200,140,.5);background:radial-gradient(circle at 50% 30%,#3b4a6a,#141a2c);border-radius:4px;overflow:hidden}.story-face canvas{width:100%;height:100%;display:block}.story-face[hidden]{display:none}
.story-who{font:600 16px Georgia,serif;letter-spacing:.06em;color:#ffd98f;margin-bottom:7px}.story-who:empty{display:none}
.story-what{font:19px/1.6 Georgia,'Times New Roman',serif;color:#f4ecdc;text-shadow:0 1px 2px #000;text-wrap:pretty}
.story-next{position:absolute;right:18px;bottom:10px;color:#ffd98f;font:12px Georgia,serif;opacity:.8;animation:storyNext 1.2s ease-in-out infinite}
@keyframes storyNext{50%{transform:translateY(3px);opacity:.4}} body.reduced-motion .story-next{animation:none}
.story-box:focus-visible,.story-skip:focus-visible{outline:2px solid #ffd98f;outline-offset:3px}
@media (max-width:640px){.story-what{font-size:16px}.story-face{width:64px;height:64px}.story-box{padding:14px 16px;gap:12px}}`;
  document.head.appendChild(n);
}
export function storyReady() { return graphics.hd && sceneReady(); }
export const storyOpen = () => !!NOW.layer;
export { loadStage as warmStory };

/** Play a scene. Resolves when it is over, or at once if there is no stage. */
export async function playStory(scene, { look = {}, reducedMotion = false } = {}) {
  if (!scene || !scene.beats.length || NOW.layer || typeof document === 'undefined') return false;
  if (!graphics.hd || !(sceneReady() || await loadStage().catch(() => false))) return false;
  await Promise.all([...new Set([scene.plate, ...scene.beats.map(b => b.plate)].filter(Boolean))].map(loadPlate));
  style(); const back = document.activeElement; if (back && back.blur) back.blur();
  return new Promise((done) => {
    const L = document.createElement('div'); NOW.layer = L; L.className = 'story-layer'; L.setAttribute('role', 'dialog'); L.setAttribute('aria-modal', 'true'); L.setAttribute('aria-label', scene.title || 'Story');
    L.innerHTML = '<canvas class="story-art" aria-hidden="true"></canvas><div class="story-act"></div><button class="story-skip">SKIP</button><div class="story-box" tabindex="0" role="button" aria-label="Next line"><div class="story-face" hidden></div><div style="flex:1"><div class="story-who"></div><div class="story-what" aria-live="polite"></div></div><span class="story-next">SPACE ▾</span></div>';
    document.body.appendChild(L); const q = (s) => L.querySelector(s), art = q('.story-art'), ctx = art.getContext('2d'), box = q('.story-box'), what = q('.story-what'), face = q('.story-face');
    const film = createSceneHD(scene, { look, reducedMotion, cover: true }, cinematicFrame); let bi = 0, li = 0, shown = 0, t0 = performance.now(), raf = 0, over = false, last = 0;
    const size = () => { const k = Math.min(1.5, window.devicePixelRatio || 1); art.width = Math.min(1920, Math.round(innerWidth * k)); art.height = Math.round(art.width * innerHeight / innerWidth); }; size(); addEventListener('resize', size);
    const line = () => scene.beats[bi].lines[li];
    const show = () => { const l = line(); shown = reducedMotion ? l.text.length : 0; q('.story-act').textContent = scene.beats[bi].act || ''; q('.story-who').textContent = l.name || ''; what.textContent = l.text.slice(0, shown); box.setAttribute('aria-label', `${l.name ? l.name + ': ' : ''}${l.text}`); const p = l.face && portraitHD(l.face, 192); face.hidden = !p; face.replaceChildren(); if (p) { const c = document.createElement('canvas'); c.width = c.height = 192; c.getContext('2d').drawImage(p, 0, 0); face.appendChild(c); } };
    const end = () => { if (over) return; over = true; cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('keydown', keys, true); L.classList.remove('on'); setTimeout(() => { film.dispose(); L.remove(); NOW.layer = null; if (back && back.isConnected && back.focus) back.focus(); done(true); }, reducedMotion ? 0 : 300); };
    const next = () => { if (over) return; const l = line(); if (shown < l.text.length) { shown = l.text.length; what.textContent = l.text; return; } try { audio.sfx('tick'); } catch (e) { /* no context yet */ } if (++li >= scene.beats[bi].lines.length) { li = 0; if (++bi >= scene.beats.length) return end(); t0 = performance.now(); } show(); };
    const keys = (e) => { if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === box ? q('.story-skip') : box).focus(); } else if (e.key === 'Escape') { e.preventDefault(); end(); } else if ([' ', 'Enter', 'ArrowRight', 'e', 'E'].includes(e.key) && !e.repeat) { e.preventDefault(); if (document.activeElement === q('.story-skip') && e.key !== 'ArrowRight') end(); else next(); } else if (e.metaKey || e.ctrlKey || e.altKey) return; e.stopImmediatePropagation(); };
    const tick = (now) => { if (over) return; raf = requestAnimationFrame(tick); const l = line(), dt = Math.min(60, now - (last || now)); last = now; if (shown < l.text.length) { shown = Math.min(l.text.length, shown + dt * .062); what.textContent = l.text.slice(0, Math.floor(shown)); } const b = scene.beats[bi]; try { film.draw(ctx, art.width, art.height, b.at_ms + Math.min(b.duration_ms - 1, now - t0)); } catch (e) { console.warn('story stage:', e); end(); } };
    addEventListener('keydown', keys, true); box.onclick = next; q('.story-skip').onclick = (e) => { e.stopPropagation(); end(); };
    show(); requestAnimationFrame(() => { L.classList.add('on'); box.focus({ preventScroll: true }); }); raf = requestAnimationFrame(tick);
  });
}
