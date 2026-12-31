/* GEAR: the character, what he has on, and what is in the bag, on one screen.
 *
 * It used to be a column four screens long with the bag at the bottom of it.
 * Here the bag is beside the figure, every piece is a picture, and wearing one
 * is a click and a button, or a double click. The server decides what may be
 * worn; this only asks. */
import { esc } from './uikit.js';
import { heroPose, actor, drawActor, actorsReady } from './hd2d/actors.js';
import { dress } from './hd2d/wardrobe.js';
import { graphics } from './hd2d/prefs.js';

const LEFT = ['head', 'chest', 'cloak', 'hands', 'feet'], RIGHT = ['weapon', 'offhand', 'ring1', 'ring2', 'trinket'];
const NAME = { weapon: 'Weapon', offhand: 'Off hand', head: 'Head', chest: 'Chest', cloak: 'Cloak', hands: 'Hands', feet: 'Feet', ring1: 'Ring', ring2: 'Ring', trinket: 'Trinket' };
const FILTERS = [['all', 'All'], ['weapon', 'Weapons'], ['armour', 'Armour'], ['ring', 'Rings'], ['trinket', 'Trinkets'], ['use', 'Potions & scrolls']];
const family = (s) => (s === 'weapon' ? 'weapon' : /^ring/.test(s) ? 'ring' : s === 'trinket' ? 'trinket' : 'armour');
const POSES = ['ready', 'strike', 'cast', 'guard', 'victory'];
const RANK = { MYTHIC: 6, ARTIFACT: 6, LEGENDARY: 5, EPIC: 4, RARE: 3, UNCOMMON: 2, COMMON: 1 };
const view = { tab: 'bag', filter: 'all', pick: '', pose: 0 };

const read = () => { try { return new Set(JSON.parse(localStorage.getItem('gauntlet-seen-items') || '[]')); } catch (e) { return new Set(); } };
const write = (s) => { try { localStorage.setItem('gauntlet-seen-items', JSON.stringify([...s])); } catch (e) { /* told again */ } };
/** How many things in the bag have never been looked at. */
export function unseen(state) { const s = read(); return (state?.loadout?.inventory || []).filter(i => !i.equipped && !s.has(i.id)).length; }

/** ctx: state(), equip(id), unequip(slot), use(id), allocate(key, n), respec(), icon(item, px), forge(host), colours(host), sfx(name), toast(...) */
export function paintGear(host, ctx) {
  style(); const S = ctx.state(), lo = S.loadout, p = S.player, worn = lo.equipped, spare = lo.unspent_points || 0, seen = read();
  dress(S.hero || {});
  const slot = (s) => { const it = worn[s]; return `<button type="button" class="gs ${it ? 'on' : ''}" data-slot="${s}" style="--r:${it ? it.rarity_colour : '#4a5070'}" title="${it ? esc(it.name) : `${NAME[s]}: nothing worn`}"><span class="pic" data-pic="${it ? it.id : ''}"></span><span class="nm"><i>${NAME[s]}</i>${it ? esc(it.name) : 'Empty'}</span></button>`; };
  const fresh = unseen(S), tabs = [['bag', `Bag${fresh ? ` <b>${fresh} new</b>` : ''}`], ['stats', `Stats${spare ? ` <b>${spare} to spend</b>` : ''}`], ['blade', 'The blade'], ['sets', 'Sets & secrets']];
  host.innerHTML = `<div class="gear">
    <section class="gd" aria-label="What you are wearing">
      <div class="gc">${LEFT.map(slot).join('')}</div>
      <div class="gm"><canvas width="820" height="720" id="gear-hero" tabindex="0" role="button" aria-label="Your character in current equipment. Press to change pose."></canvas>
        <div class="gn"><b>${esc(p.name || 'You')}</b><span>Level ${p.level} ${esc(p.title || '')}</span></div></div>
      <div class="gc">${RIGHT.map(slot).join('')}</div>
      <dl class="gt"><div><dt>Stamina</dt><dd>${p.stamina} / ${p.stamina_max}</dd></div><div><dt>Focus</dt><dd>${p.mana} / ${p.mana_max}</dd></div><div><dt>Strikes with</dt><dd>${esc(title(lo.strike_element || 'neutral'))}</dd></div><div><dt>Gold</dt><dd>${p.gold}</dd></div></dl>
    </section>
    <section class="gb"><div class="tabs" role="tablist">${tabs.map(([id, l]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${view.tab === id}">${l}</button>`).join('')}</div><div class="body" id="gear-body"></div></section></div>`;
  const body = host.querySelector('#gear-body'), all = new Map(lo.inventory.map(i => [i.id, i])); for (const s in worn) if (worn[s] && !all.has(worn[s].id)) all.set(worn[s].id, { ...worn[s], equipped: true });
  const pics = (root) => root.querySelectorAll('[data-pic]').forEach(n => { const it = all.get(n.dataset.pic); if (it && !n.firstChild) n.appendChild(ctx.icon(it, Number(n.dataset.px) || 44)); });
  pics(host); hero(host.querySelector('#gear-hero'), ctx);
  const again = () => paintGear(host, ctx);
  host.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { view.tab = b.dataset.tab; ctx.sfx('select'); again(); }; });
  host.querySelectorAll('[data-slot]').forEach(b => { b.onclick = () => { const s = b.dataset.slot, it = worn[s]; view.tab = 'bag'; view.filter = family(s); view.pick = it ? it.id : ''; ctx.sfx('select'); again(); }; });
  if (view.tab === 'stats') stats(); else if (view.tab === 'blade') ctx.forge(body); else if (view.tab === 'sets') sets(); else bag();

  function bag() {
    const list = [...all.values()].filter(i => view.filter === 'all' || family(i.slot) === view.filter).sort((a, b) => (b.equipped ? 1 : 0) - (a.equipped ? 1 : 0) || (seen.has(a.id) ? 1 : 0) - (seen.has(b.id) ? 1 : 0) || (RANK[b.rarity] || 0) - (RANK[a.rarity] || 0) || a.name.localeCompare(b.name));
    const use = ['all', 'use'].includes(view.filter) ? lo.consumables || [] : [];
    if (view.filter === 'use') list.length = 0;
    if (!list.some(i => i.id === view.pick) && !use.some(c => 'use:' + c.id === view.pick)) view.pick = list[0]?.id || (use[0] ? 'use:' + use[0].id : '');
    body.innerHTML = `<div class="filters">${FILTERS.map(([id, l]) => { const n = id === 'all' ? all.size + (lo.consumables || []).length : id === 'use' ? (lo.consumables || []).length : [...all.values()].filter(i => family(i.slot) === id).length; return `<button type="button" data-filter="${id}" aria-pressed="${view.filter === id}">${l} <i>${n}</i></button>`; }).join('')}</div>
      <div class="split"><div class="grid" role="listbox" aria-label="Your bag">${list.map(i => `<button type="button" role="option" class="it ${i.equipped ? 'worn' : ''} ${seen.has(i.id) || i.equipped ? '' : 'new'}" data-it="${i.id}" aria-selected="${i.id === view.pick}" style="--r:${i.rarity_colour}" title="${esc(i.name)}"><span class="pic" data-pic="${i.id}" data-px="60"></span></button>`).join('')}${use.map(c => `<button type="button" role="option" class="it" data-it="use:${c.id}" aria-selected="${'use:' + c.id === view.pick}" style="--r:#7fb6e8" title="${esc(c.name)}"><span class="pic" data-use="${c.id}"></span><em>${c.count}</em></button>`).join('')}${list.length + use.length ? '' : '<p class="none">Nothing of this kind yet. Every win can drop something, and a boss always does.</p>'}</div><aside class="card" id="gear-card"></aside></div>`;
    pics(body); body.querySelectorAll('[data-use]').forEach(n => n.appendChild(ctx.icon({ id: n.dataset.use, slot: 'use', icon: n.dataset.use, rarity: 'COMMON' }, 60)));
    body.querySelectorAll('[data-filter]').forEach(b => { b.onclick = () => { view.filter = b.dataset.filter; view.pick = ''; ctx.sfx('select'); bag(); }; });
    const tiles = [...body.querySelectorAll('[data-it]')];
    tiles.forEach((b, n) => {
      b.onclick = () => pick(b.dataset.it); b.ondblclick = () => act(b.dataset.it);
      b.onkeydown = (e) => { const cols = Math.max(1, Math.round(b.parentElement.clientWidth / (b.offsetWidth + 8))), to = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key]; if (to) { e.preventDefault(); const t = tiles[n + to]; if (t) { t.focus(); pick(t.dataset.it); } } else if (e.key === 'Enter' && view.pick === b.dataset.it) { e.preventDefault(); act(b.dataset.it); } };
    });
    card();
  }
  function pick(id) {
    view.pick = id; if (!seen.has(id)) { seen.add(id); write(seen); }
    body.querySelectorAll('[data-it]').forEach(b => { const on = b.dataset.it === id; b.setAttribute('aria-selected', on); if (on) b.classList.remove('new'); }); card();
  }
  function card() {
    const c = body.querySelector('#gear-card'); if (!c) return;
    if (view.pick.startsWith('use:')) {
      const q = (lo.consumables || []).find(x => 'use:' + x.id === view.pick); if (!q) { c.innerHTML = ''; return; }
      c.innerHTML = `<div class="top" style="--r:#7fb6e8"><span class="pic big"></span><div><h3>${esc(q.name)}</h3><p>You have ${q.count}</p></div></div><p>${esc(q.blurb || '')}</p><button type="button" class="btn primary" id="gear-act">USE ONE</button>`;
      c.querySelector('.pic').appendChild(ctx.icon({ id: q.id, slot: 'use', icon: q.id, rarity: 'COMMON' }, 84));
    } else {
      const i = all.get(view.pick); if (!i) { c.innerHTML = '<p class="none">Pick something from the bag to see what it does.</p>'; return; }
      const at = Object.keys(worn).find(s => worn[s] && worn[s].id === i.id), against = at ? null : /^ring/.test(i.slot) ? (worn.ring1 && worn.ring2 ? worn.ring1 : null) : worn[i.slot];
      c.innerHTML = `<div class="top" style="--r:${i.rarity_colour}"><span class="pic big"></span><div><h3>${esc(i.name)}</h3><p>${esc(title(i.rarity))} ${NAME[i.slot].toLowerCase()}${i.element ? `, ${esc(title(i.element))}` : ''}</p></div></div>
        <ul>${(i.effect_text || []).map(t => `<li>${esc(t)}</li>`).join('') || '<li class="dim">No special effect</li>'}</ul>
        <button type="button" class="btn ${at ? '' : 'primary'}" id="gear-act">${at ? 'TAKE IT OFF' : 'WEAR IT'}</button>
        ${against ? `<div class="vs"><b>You would take off</b><span style="color:${against.rarity_colour}">${esc(against.name)}</span><span>${(against.effect_text || []).map(esc).join(', ') || 'no special effect'}</span></div>` : at ? '' : `<div class="vs"><b>${NAME[i.slot]} slot</b><span>Empty now, so nothing is lost.</span></div>`}
        ${i.flavour ? `<p class="fl">${esc(i.flavour)}</p>` : ''}${i.upgrade_requirement && i.upgrade_requirement.text ? `<p class="up"><b>It can grow.</b> ${esc(i.upgrade_requirement.text)}</p>` : ''}`;
      c.querySelector('.pic').appendChild(ctx.icon(i, 84)); if (!seen.has(i.id)) { seen.add(i.id); write(seen); }
    }
    c.querySelector('#gear-act').onclick = () => act(view.pick);
  }
  async function act(id) {
    const at = Object.keys(worn).find(s => worn[s] && worn[s].id === id), was = document.activeElement?.dataset?.it;
    const ok = id.startsWith('use:') ? await ctx.use(id.slice(4)) : at ? await ctx.unequip(at) : await ctx.equip(id);
    if (!ok || !host.isConnected) return; view.pose = id.startsWith('use:') ? view.pose : family((all.get(id) || {}).slot || '') === 'weapon' && !at ? 1 : 0; again();
    if (was) host.querySelector(`[data-it="${was}"]`)?.focus({ preventScroll: true });
  }
  function stats() {
    body.innerHTML = `<p class="lead">${spare ? `You have <b>${spare}</b> point${spare === 1 ? '' : 's'} to spend. They stay spent unless you pay the Armorer to undo them.` : 'You earn a point each level, and for lines you type by hand.'}</p>
      <div class="attrs">${Object.entries(lo.attribute_info).map(([k, a]) => `<div style="--r:${a.colour}"><b>${esc(a.label)}</b><strong>${lo.attributes[k] || 0}</strong><p>${esc(a.blurb)}</p><span>${spare ? `<button type="button" class="btn small" data-attr="${k}" data-n="1">+1</button>${spare > 1 ? `<button type="button" class="btn small" data-attr="${k}" data-n="${spare}">+${spare}</button>` : ''}` : ''}</span></div>`).join('')}</div>
      <h4>Everything your gear does</h4><ul class="does">${(lo.effect_text || []).map(t => `<li>${esc(t)}</li>`).join('') || '<li class="dim">Nothing yet. Wear something.</li>'}</ul>
      <p class="dim">None of it writes Python for you, and none of it counts in a timed practical.</p>
      <button type="button" class="btn small" id="gear-respec">UNDO MY POINTS FOR GOLD</button><h4>Colours</h4><div id="gear-colours"></div>`;
    body.querySelectorAll('[data-attr]').forEach(b => { b.onclick = async () => { if (await ctx.allocate(b.dataset.attr, Number(b.dataset.n))) again(); }; });
    body.querySelector('#gear-respec').onclick = async () => { if (await ctx.respec()) again(); }; ctx.colours(body.querySelector('#gear-colours'));
  }
  function sets() {
    const on = (id) => ((lo.active_sets || []).find(a => a.id === id) || {}).pieces || 0;
    body.innerHTML = `<h4>Sets</h4><div class="rows">${Object.entries(lo.sets).map(([id, s]) => `<div class="${on(id) ? 'lit' : ''}"><b>${esc(s.name)}</b><i>${on(id)} worn</i><p>${esc(s.blurb)}</p><p>${Object.entries(s.bonuses).map(([n, e]) => `<span class="${on(id) >= n ? 'yes' : 'dim'}">${n} pieces: ${Object.keys(e).map(k => k.replace(/_/g, ' ')).join(', ')}</span>`).join('<br>')}</p></div>`).join('')}</div>
      <h4>Secrets <i>${lo.secrets.filter(s => s.found).length} of ${lo.secrets.length}</i></h4><div class="rows">${lo.secrets.map(s => `<div class="${s.found ? 'lit' : ''}"><b>${s.found ? esc(s.name) : 'Not found yet'}</b><p>${esc(s.found ? s.condition : s.hint)}</p></div>`).join('')}</div>`;
  }
}
const title = (s) => String(s || '').toLowerCase().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

/* The figure itself, alive, on a lit floor. A click turns to the next pose. */
function hero(cv, ctx) {
  const x = cv.getContext('2d'), t0 = performance.now(), still = !!ctx.state().settings?.reduced_motion;
  const turn = () => { view.pose = (view.pose + 1) % POSES.length; ctx.sfx('select'); if (still) draw(t0); }; cv.onclick = turn; cv.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); turn(); } };
  const draw = (now) => {
    if (!cv.isConnected) return; const t = (now - t0) / 1000, W = cv.width, H = cv.height, floor = H * .86; x.clearRect(0, 0, W, H);
    let g = x.createRadialGradient(W / 2, H * .46, 10, W / 2, H * .46, W * .62); g.addColorStop(0, 'rgba(255,205,130,.30)'); g.addColorStop(1, 'rgba(255,190,110,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.save(); x.translate(W / 2, floor); x.scale(1, .24); g = x.createRadialGradient(0, 0, 10, 0, 0, W * .40); g.addColorStop(0, 'rgba(255,214,150,.42)'); g.addColorStop(.8, 'rgba(120,90,60,.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, W * .42, 0, 7); x.fill(); x.fillStyle = 'rgba(0,0,0,.42)'; x.beginPath(); x.arc(0, 0, W * .2, 0, 7); x.fill(); x.restore();
    const look = ctx.state().hero || {}, key = graphics.hd && actorsReady() ? heroPose(look, POSES[view.pose]) : '', a = key && actor(key);
    if (a) { const h = Math.min(H * .62, W * .72 / (a.w / a.h) / (a.rel || 1)); drawActor(x, key, W / 2, floor, h * (a.rel || 1), { time: t, still, life: view.pose ? .4 : 1 }); }
    else if (ctx.classic) { const f = ctx.classic(); if (f) { x.imageSmoothingEnabled = false; const k = Math.floor(Math.min(W / f.width, H * .8 / f.height)); x.drawImage(f, (W - f.width * k) / 2, floor - f.height * k, f.width * k, f.height * k); } }
    if (!still || !a) requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}

function style() {
  if (document.getElementById('gear-style')) return; const n = document.createElement('style'); n.id = 'gear-style';
  n.textContent = `
.gear{display:grid;grid-template-columns:minmax(430px,1fr) minmax(460px,1.35fr);gap:18px;height:100%;min-height:0;font:15px/1.5 Georgia,'Times New Roman',serif;color:#efe8da}
.gear section{min-width:0;min-height:0}.gear button{font-family:inherit}.gear .dim,.gear .none{color:#a7a2bb}.gear h4{margin:20px 0 8px;font:600 17px Georgia,serif;color:#ffd98f}.gear h4 i{font-style:normal;color:#a7a2bb;font-weight:400}
.gd{display:grid;grid-template-columns:118px minmax(0,1fr) 118px;grid-template-rows:minmax(0,1fr) auto;gap:10px;background:radial-gradient(circle at 50% 42%,rgba(60,48,70,.55),rgba(12,13,26,.72) 70%);border:1px solid rgba(232,200,140,.28);border-radius:6px;padding:12px}
.gc{position:relative;z-index:1;display:flex;flex-direction:column;justify-content:space-evenly;gap:6px}.gm{position:relative;min-height:0}.gm canvas{position:absolute;top:0;left:-128px;width:calc(100% + 256px);height:100%;object-fit:contain;cursor:pointer;outline-offset:-3px}.gn{position:absolute;left:0;right:0;bottom:0;text-align:center}.gn b{display:block;font-size:18px;color:#fff4dc}.gn span{color:#c3bdd2;font-size:14px}
.gs{display:flex;flex-direction:column;align-items:center;gap:3px;padding:7px 4px;background:rgba(14,16,32,.82);border:1px solid var(--r);border-radius:5px;color:#e8e2d2;cursor:pointer}.gs .pic{width:46px;height:46px;display:grid;place-items:center}.gs:not(.on) .pic{border:1px dashed #4a5070;border-radius:4px}.gs .nm{font-size:12.5px;line-height:1.25;max-width:100%;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}.gs .nm i{display:block;font-style:normal;color:#a7a2bb}.gs:hover,.gs:focus-visible{background:#262d50;outline:2px solid #ffd98f}
.gt{grid-column:1/-1;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:0}.gt div{background:rgba(10,11,24,.7);border-radius:4px;padding:6px 8px;text-align:center}.gt dt{font-size:13px;color:#a7a2bb}.gt dd{margin:0;font-size:16px;color:#fff}
.gb{display:flex;flex-direction:column}.gear .tabs{display:flex;gap:4px;border-bottom:1px solid rgba(232,200,140,.35)}.gear .tabs button{padding:9px 16px;background:none;border:0;border-bottom:3px solid transparent;color:#c3bdd2;font-size:16px;cursor:pointer}.gear .tabs button[aria-selected=true]{color:#fff4dc;border-color:#ffd98f}.gear .tabs b{font-weight:400;font-size:13px;color:#1b1408;background:#ffd98f;border-radius:9px;padding:0 7px;margin-left:4px}.gear .tabs button:hover{color:#fff}
.gb .body{flex:1;min-height:0;overflow:auto;padding:12px 2px 6px}.filters{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.filters button{padding:5px 12px;border-radius:14px;border:1px solid #434b70;background:#141a30;color:#d9d3e4;cursor:pointer;font-size:14px}.filters button[aria-pressed=true]{background:#ffd98f;color:#1b1408;border-color:#ffd98f}.filters i{font-style:normal;opacity:.65}
.split{display:grid;grid-template-columns:minmax(0,1fr) 270px;gap:16px;align-items:start}.gear .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:8px}.it{position:relative;aspect-ratio:1;display:grid;place-items:center;padding:0;border:2px solid var(--r);border-radius:6px;background:radial-gradient(circle at 50% 40%,color-mix(in srgb,var(--r) 26%,#141829),#0c0e1c);cursor:pointer}.it:hover{filter:brightness(1.25)}.it[aria-selected=true]{outline:3px solid #ffd98f;outline-offset:2px}.it.worn::after{content:'worn';position:absolute;left:0;right:0;bottom:0;font:12px Georgia,serif;color:#0e1a0c;background:#8fd97c}.it.new::before{content:'';position:absolute;top:-4px;right:-4px;width:12px;height:12px;border-radius:50%;background:#ff6f5a;box-shadow:0 0 8px #ff6f5a}.it em{position:absolute;right:4px;bottom:2px;font:600 14px Georgia,serif;color:#fff;text-shadow:0 1px 3px #000}.gear .none{grid-column:1/-1;margin:20px 0}
.card{position:sticky;top:0;background:rgba(18,21,40,.92);border:1px solid rgba(232,200,140,.28);border-radius:6px;padding:14px}.card .top{display:flex;gap:12px;align-items:center;border-bottom:2px solid var(--r);padding-bottom:12px}.card h3{margin:0;font:600 18px/1.25 Georgia,serif;color:var(--r)}.card .top p{margin:2px 0 0;color:#c3bdd2;font-size:14px}.card ul,.does{margin:12px 0;padding-left:18px}.card li,.does li{color:#b9ec9c;margin-bottom:3px}.card .btn{width:100%;padding:11px;font-size:12px}.card .vs{margin-top:12px;font-size:14px;color:#c3bdd2}.card .vs b,.card .vs span{display:block}.card .fl{font-style:italic;color:#a7a2bb;font-size:14px}.card .up{font-size:14px;color:#ffd98f}
.gear .lead b{color:#ffd98f}.attrs>div{display:grid;grid-template-columns:90px 42px minmax(0,1fr) auto;gap:12px;align-items:center;padding:9px 12px;margin-bottom:6px;background:rgba(18,21,40,.86);border-left:4px solid var(--r);border-radius:4px}.attrs b{color:var(--r)}.attrs strong{font-size:22px;color:#fff;text-align:right}.attrs p{margin:0;color:#c3bdd2;font-size:14px}.attrs span{display:flex;gap:5px}
.gear .rows{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}.gear .rows>div{background:rgba(18,21,40,.86);border:1px solid #363d5e;border-radius:5px;padding:10px 12px;font-size:14px;color:#c3bdd2}.gear .rows .lit{border-color:#ffd98f}.gear .rows b{color:#fff4dc;font-size:15px}.gear .rows i{float:right;font-style:normal}.gear .rows p{margin:4px 0 0}.gear .yes{color:#b9ec9c}
@media(max-width:1180px){.gear{grid-template-columns:1fr;height:auto}.gd{height:560px}.gb .body{overflow:visible}}@media(max-width:700px){.gd{grid-template-columns:84px minmax(0,1fr) 84px;height:520px;padding:8px}.split{grid-template-columns:1fr}.card{position:static}.gt{grid-template-columns:1fr 1fr}}`;
  document.head.appendChild(n);
}
