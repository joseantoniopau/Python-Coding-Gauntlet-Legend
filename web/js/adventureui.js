/* The book, the board and the rest of what the world keeps for you.
 * Rules and numbers are gauntlet/adventure.py's; this only draws them. */
import { api } from './api.js';
import { el, esc } from './uikit.js';
import { actor, actorsReady, drawActor } from './hd2d/actors.js';
import { graphics } from './hd2d/prefs.js';
import * as monsterart from './monsterart.js';
import { paint } from './skirmishui.js';

const COL = { FIRE: '#ff9a5c', COLD: '#8fd4ff', POISON: '#9be07f', LIGHTNING: '#ffe27a', VOID: '#c79bff', BRUTE: '#d9b48c', NEUTRAL: '#cfc8b8' };
const TEMPER = { hunt: 'Hunts anyone weaker than it', bold: 'Attacks if you come too close', calm: 'Stands its ground', shy: 'Runs from you' };
const STYLE = { fill: 'Its spells have a piece missing', read: 'Asks what its spell makes', fix: 'Its spells have a wrong piece in them' };

/** A living picture of a creature, or its shadow if you have not met it. */
export function beast(key, size = 96, dark = false) {
  const c = el('canvas'), k = 'mob/' + key, a = graphics.hd && actorsReady() && actor(k); c.width = c.height = size * 2; c.style.cssText = `width:${size}px;height:${size}px`; const x = c.getContext('2d');
  if (!a) { const im = monsterart.monsterFrame(monsterart.KIN[key] || key, 0, { pose: 'idle' }); if (im) { x.imageSmoothingEnabled = false; if (dark) x.filter = 'brightness(0) opacity(.5)'; const s = size * 1.7 / Math.max(im.width, im.height); x.drawImage(im, size - im.width * s / 2, size * 1.9 - im.height * s, im.width * s, im.height * s); } return c; }
  const h = Math.min(size * 1.75, size * 1.8 * a.h / a.w), t0 = performance.now(), still = document.body.classList.contains('reduced-motion');
  const go = () => { x.clearRect(0, 0, c.width, c.height); if (dark) x.filter = 'brightness(0) opacity(.5)'; drawActor(x, k, size, size * 1.92, h, { time: (performance.now() - t0) / 1000 + size, still: still || dark }); x.filter = 'none'; if (c.isConnected && !still && !dark) requestAnimationFrame(go); };
  requestAnimationFrame(go); return c;
}

export async function paintCodex(ctx) {
  ctx.panel('THE CODEX', '<p class="muted">Turning the pages…</p>'); const d = await api.adventure('codex'); if (d.error) return;
  const body = document.querySelector('#panel-body'); style();
  body.innerHTML = `<h2 class="pixel" style="color:var(--gold)">THE CODEX</h2><p>${d.found} of ${d.of} creatures met, ${d.mastered} mastered. Beat a kind of creature again and again and you learn it: your lines land harder on it, for good.</p><div class="cx-grid"></div>`;
  const grid = body.querySelector('.cx-grid');
  for (const r of [...d.rows].sort((a, b) => (b.met > 0) - (a.met > 0) || b.rank - a.rank)) {
    const n = el('article', `cx ${r.met ? '' : 'dark'} r${r.rank}`); n.style.setProperty('--c', COL[r.element] || '#8a86a0');
    n.appendChild(beast(r.key, 112, !r.met)); const t = el('div', 'cx-t'); n.appendChild(t);
    t.innerHTML = `<h3>${r.met ? esc(r.name || monsterart.creatureName(r.key)) : 'Not met yet'}</h3><p class="cx-k">${r.met ? `${esc(r.known)}${r.element ? ` · <span style="color:var(--c)">${r.element.toLowerCase()}</span>` : ''}` : ''}</p>${r.met ? `<div class="cx-bar"><i style="width:${r.next ? Math.min(100, r.won / r.next * 100) : 100}%"></i></div><p class="cx-n">${r.next ? `${r.won} of ${r.next} wins to learn more` : `${r.won} wins`}${r.bonus ? ` · <b>+${r.bonus}% damage</b>` : ''}</p>${r.temper ? `<p>${TEMPER[r.temper]}. ${STYLE[r.style]}.</p>` : '<p class="muted">Win more to learn how it behaves.</p>'}` : ''}`;
    grid.appendChild(n);
  }
}

export async function paintBoard(ctx) {
  style(); const s = ctx.state(), a = s.adventure || {}, rows = (a.board && a.board.rows) || [], nem = a.nemesis, where = (id) => (s.regions.find(r => r.id === id) || {}).name || id;
  ctx.panel('THE NOTICE BOARD', `<p>Three jobs a day. New ones go up at midnight.</p>
    <div class="bd">${rows.map(r => `<article class="job ${r.claimed ? 'paid' : r.done ? 'done' : ''}"><h3>${esc(r.text)}</h3><div class="cx-bar"><i style="width:${r.have / r.need * 100}%"></i></div><p>${r.have} of ${r.need}</p><p class="pay">${r.gold} gold, ${r.xp} XP</p>${r.claimed ? '<p class="muted">Collected</p>' : `<button class="btn ${r.done ? 'primary' : ''}" data-claim="${esc(r.id)}" ${r.done ? '' : 'disabled'}>COLLECT</button>`}</article>`).join('')}</div>
    <h3 class="section-title">TODAY'S FIRST WINS</h3><p>${a.rested ? `Your next <b>${a.rested}</b> ${a.rested === 1 ? 'win pays' : 'wins pay'} half as much XP again.` : 'Used up. They come back tomorrow.'}</p>
    ${nem ? `<h3 class="section-title">NEMESIS</h3><article class="nem"><span class="pic"></span><div><h3>${esc(nem.name)}</h3><p>Level ${nem.level}. It beat you ${nem.wins === 1 ? 'once' : `${nem.wins} times`} and is waiting in <b>${esc(where(nem.region))}</b>, marked in red on the map there. Beating it always drops something rare.</p></div></article>` : ''}
    <h3 class="section-title">KESTREL</h3><article class="nem"><span class="kes"></span><div><h3>A duel, whenever you like</h3><p>A race on something you already half know. She writes a line every time you do, and a mistake costs you two. Losing costs nothing.${(a.duels || {}).won ? ` You have won <b>${a.duels.won}</b> and lost <b>${a.duels.lost}</b>.` : ''}${(a.duels || {}).won >= 3 ? ' She has started turning up in your boss fights.' : ' Win three and she will have your back when it matters.'}</p><button class="btn primary" id="rival-go">CHALLENGE HER</button></div></article>`);
  const pic = document.querySelector('.nem .pic'); if (pic && nem) pic.appendChild(beast(nem.key, 110)); const kes = document.querySelector('.nem .kes'), face = ctx.face('folk/kestrel', 96); if (kes && face) kes.appendChild(face);
  document.querySelectorAll('[data-claim]').forEach(b => { b.onclick = async () => { b.disabled = true; const r = await api.adventure('claim', { id: b.dataset.claim }); if (r.error) { ctx.toast('NOT YET', r.message || r.error, 'red'); return; } ctx.sfx('unlock'); ctx.toast('PAID', `${r.gold} gold and ${r.xp} XP.`, 'gold'); feats(ctx, r.feats); await ctx.refresh(); paintBoard(ctx); }; });
  const go = document.querySelector('#rival-go'); if (go) go.onclick = () => ctx.rival();
}

export async function paintFeats(ctx) {
  style(); ctx.panel('FEATS & TITLES', '<p class="muted">Counting…</p>'); const d = await api.adventure('feats'); if (d.error) return; const done = d.rows.filter(r => r.done).length;
  document.querySelector('#panel-body').innerHTML = `<h2 class="pixel" style="color:var(--gold)">FEATS & TITLES</h2><p>${done} of ${d.rows.length} done.${d.title ? ` You are wearing <b>${esc(d.title)}</b>.` : ' Some of them come with a title you can wear.'}</p><div class="ft-grid">${d.rows.map(r => `<article class="ft ${r.done ? 'done' : ''}"><h3>${esc(r.name)}</h3><p>${esc(r.text)}</p><div class="cx-bar"><i style="width:${r.have / r.need * 100}%"></i></div><p class="cx-n">${r.have} of ${r.need}${r.title ? ` · title: <b>${esc(r.title)}</b>` : ''}${r.gift ? ` · gives: <b>${esc(r.gift)}</b>` : ''}</p>${r.done && r.title ? `<button class="btn small" data-title="${r.id}">${d.title === r.title ? 'TAKE IT OFF' : 'WEAR IT'}</button>` : ''}</article>`).join('')}</div>`;
  document.querySelectorAll('[data-title]').forEach(b => { b.onclick = async () => { await api.adventure('title', { id: b.textContent === 'WEAR IT' ? b.dataset.title : '' }); await ctx.refresh(); paintFeats(ctx); }; });
}

/** Every word of the story, kept, for whoever wants more than the stage gave them. */
export async function paintSaga(ctx) {
  style(); ctx.panel('THE STORY SO FAR', '<p class="muted">Finding the page…</p>'); const d = await api.adventure('journal'); if (d.error) return; const rows = d.entries || [];
  const line = (r) => `<article class="sg"><h3>${esc(r.title)}</h3><p class="muted">${esc([r.speaker_name, r.region && ctx.place ? ctx.place(r.region) : '', r.chain_title].filter(Boolean).join(' · '))}</p>${r.lines.map(l => `<p>${esc(l)}</p>`).join('')}${r.kind === 'main' ? `<button class="btn small" data-again="${esc(r.id)}">WATCH IT AGAIN</button>` : ''}</article>`;
  document.querySelector('#panel-body').innerHTML = `<h2 class="pixel" style="color:var(--gold)">THE STORY SO FAR</h2>${rows.length ? rows.slice().reverse().map(line).join('') : '<p>Nobody has told you anything yet. Win a fight or two and somebody will.</p>'}`;
  document.querySelectorAll('[data-again]').forEach(b => { b.onclick = () => ctx.replay(rows.find(r => r.id === b.dataset.again)); });
}

/** Feats and bounties, announced. */
export function feats(ctx, rows, jobs) { for (const f of rows || []) ctx.toast(`FEAT · ${f.name.toUpperCase()}`, `${f.text}${f.title ? ` You may call yourself ${f.title}.` : ''}${f.gift ? ` ${f.gift} is in your bag.` : ''}`, 'gold'); for (const b of jobs || []) ctx.toast('JOB DONE', `${b.text} Collect it from the notice board.`, 'gold'); }

/** What the world made of a win, for the report. */
export function worldHtml(w) {
  if (!w || !w.foe) return ''; style(); const c = w.codex, f = w.foe;
  return `<div class="wd"><h3>${esc(f.name || 'THE ENEMY')} · LEVEL ${f.level}${f.rank !== 'common' ? ` · ${f.rank.toUpperCase()}` : ''}</h3>${(w.notes || []).map(n => `<p>${esc(n)}</p>`).join('')}${c ? `<div class="cx-bar"><i style="width:${c.next ? c.won / c.next * 100 : 100}%"></i></div><p class="small">${c.up ? `<b>You know this creature better now: ${esc(c.known)}.</b> ` : ''}${c.next ? `${c.won} of ${c.next} to the next page in the Codex.` : 'Its page in the Codex is complete.'}</p>` : ''}</div>`;
}

/** A cache whose lock is a line of Python. */
export async function openCache(ctx, marker) {
  style(); const region = ctx.region(), what = marker.kind === 'bridge' ? 'bridge' : '', r = await api.adventure('cache', { region, step: 'look', what }); if (r.error) { ctx.toast(what ? 'STANDING' : 'EMPTY', r.message || r.error); marker.used = true; return; }
  const draw = (q, why = '') => {
    const m = ctx.modal(`<h2>${what ? { trees: 'THE HIDDEN PATH', rock: 'THE SEALED WAY' }[marker.way] || 'THE BRIDGE IS OUT' : 'RUNE CACHE'}</h2><p>${what ? { trees: 'There was a path through these trees. One line of it is missing, so the trees do not know to stand aside. Put it back and the way stays open.', rock: 'Somebody closed this with a line of code and took a piece of it with them. Put it back and the rock opens for good.' }[marker.way] || 'It is held up by one line, and part of the line has gone in the water. Put it back and the bridge stands for good.' : 'The lid is held shut by one line. Give it the missing piece.'}</p><pre class="cache">${paint(q.code)}</pre><p>It should make <code>out = ${esc(q.makes)}</code></p>${why ? `<p style="color:var(--orange)">${esc(why)}</p>` : ''}<div class="opts">${q.options.map((o, i) => `<button class="btn" data-o="${i}">${esc(o)}</button>`).join('')}</div><form><input type="text" autocomplete="off" spellcheck="false" aria-label="Type the piece" placeholder="or type it, for more gold"><button class="btn primary">OPEN</button></form><div class="actions"><button class="btn" id="cache-no">LEAVE IT</button></div>`);
    const go = async (value, how) => { if (!value.trim()) return; const a = await api.adventure('cache', { region, step: 'try', value, how, what }); if (a.error) { ctx.closeModal(); ctx.toast('EMPTY', a.message || a.error); return; } if (!a.ok) { ctx.sfx('miss'); draw(a.lock, a.why); return; } marker.used = true; ctx.closeModal(); if (what && ctx.mend) ctx.mend(marker); ctx.react('cache', marker); ctx.sfx('unlock'); ctx.toast('THE LID COMES UP', `${a.gold} gold, ${a.xp} XP${a.drop ? `, and ${a.drop.name}` : ''}. ${a.why}`, 'gold'); feats(ctx, a.feats, a.bounties); await ctx.refresh(); };
    m.querySelectorAll('[data-o]').forEach(b => { b.onclick = () => go(q.options[+b.dataset.o], 'click'); }); const inp = m.querySelector('input'); m.querySelector('form').onsubmit = (e) => { e.preventDefault(); go(inp.value, 'type'); }; m.querySelector('#cache-no').onclick = ctx.closeModal; inp.focus();
  };
  draw(r.lock);
}

function style() {
  if (document.getElementById('adv-style')) return; const n = document.createElement('style'); n.id = 'adv-style'; n.textContent = `
.cx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:12px}.cx{display:flex;gap:14px;padding:12px;background:rgba(14,17,36,.84);border:1px solid color-mix(in srgb,var(--c) 45%,#2a3050);border-radius:6px;font:15px/1.45 Georgia,serif}.cx canvas{flex:none}.cx.dark{opacity:.62}.cx.r4{border-color:#ffd98f;box-shadow:0 0 18px rgba(255,217,143,.18)}.cx h3,.job h3,.ft h3,.nem h3{margin:0 0 3px;font:600 17px Georgia,serif;color:#fff4dc}.cx-t{flex:1;min-width:0}.cx p,.job p,.ft p,.nem p{margin:3px 0;font:15px/1.45 Georgia,serif}.cx-k{color:#ffd98f}.cx-n{color:#b8b2cc}
.cx-bar{height:7px;background:#0a0c18;border-radius:4px;overflow:hidden;margin:6px 0}.cx-bar i{display:block;height:100%;background:linear-gradient(90deg,#c98a3a,#ffe0a0);transition:width .5s}.bd{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;margin:12px 0 22px}.job{padding:16px;background:linear-gradient(#efe2c4,#d9c79e);color:#2a2116;border-radius:3px;box-shadow:0 6px 16px #0008;position:relative}.job::before{content:'';position:absolute;top:-6px;left:50%;width:12px;height:12px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ff9a8a,#8a1c1c)}.job h3{color:#2a1c0c}.job .cx-bar{background:#b8a67e}.job .pay{font-weight:600}.job.done{outline:3px solid #ffd96a}.job.paid{opacity:.55}.job:nth-child(2){transform:rotate(.7deg)}.job:nth-child(1){transform:rotate(-.6deg)}
.nem{display:flex;gap:18px;align-items:center;padding:12px;margin-bottom:16px;background:rgba(14,17,36,.84);border:1px solid #5a3040;border-radius:6px}.nem span{flex:none}.ft-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}.ft{padding:12px 14px;background:rgba(14,17,36,.84);border:1px solid #2a3050;border-radius:5px}.ft.done{border-color:#ffd98f}.ft:not(.done) h3{color:#b8b2cc}
.wd{padding:10px 14px;margin:10px 0;border-left:3px solid #9fd8ff;background:rgba(120,180,255,.07)}.wd h3{margin:0 0 6px}.wd p{margin:3px 0!important}pre.cache{font:20px/1.5 ui-monospace,monospace!important;padding:12px 16px;background:#05060d;border-radius:4px}#modal .opts{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}#modal .opts .btn{font:16px ui-monospace,monospace;text-transform:none}#modal form{display:flex;gap:8px}#modal form input{flex:1;padding:9px 12px;background:#070912;border:1px solid #6a5f46;border-radius:4px;color:#fff;font:16px ui-monospace,monospace}
.wt{position:absolute;left:0;top:0;pointer-events:none;text-align:center;font:600 13px Georgia,serif;color:#fff;text-shadow:0 1px 3px #000,0 0 6px #000;white-space:nowrap;will-change:transform}.wt .lv{padding:1px 7px;border-radius:9px;background:rgba(10,12,26,.72)}.wt .above{background:rgba(120,34,30,.85)}.wt .dread{background:#7a0f1c;color:#ffd0c8}.wt .below{opacity:.7}.wt i{display:block;font-style:normal}.wt .mk{display:block;font:900 30px Georgia,serif;color:#ffe14a;animation:mk .3s ease-out}@keyframes mk{from{transform:translateY(14px) scale(.3)}}
#minimap{position:absolute;right:12px;top:12px;width:192px;height:136px;border:2px solid #6a5f46;border-radius:4px;background:#0a0d16;opacity:.93;image-rendering:pixelated;box-shadow:0 4px 14px #0009}#wild-tags{position:absolute;inset:0;overflow:hidden;pointer-events:none}`; document.head.appendChild(n);
}
export { style as adventureStyle };
