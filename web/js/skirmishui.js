/* The skirmish panel: one line of Python, one turn.
 *
 * gauntlet/skirmish.py owns the fight. This draws what it sends back, asks for
 * one thing at a time, and hands each event to the stage in order so the blow
 * is seen before the bar moves. It never knows the answer, because the server
 * never sends it: a line appears in the code only after it has landed. */
import { api } from './api.js';
import { el, esc } from './uikit.js';
import { audio } from './audio.js';

const EL = {
  FIRE: ['Fire', '#ff8a50'], COLD: ['Cold', '#8ad4ff'], POISON: ['Poison', '#9be07f'], BRUTE: ['Brute', '#d9a860'],
  LIGHTNING: ['Lightning', '#ffe56e'], VOID: ['Void', '#b48cf0'], NEUTRAL: ['Neutral', '#b9b4d0'],
};
/* Drawn, not typed: a glyph font would be a dependency and an emoji would be a
 * different picture on every machine. */
const ICON = {
  FIRE: 'M8 1c1 3 4 4 4 8a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 2 1 2C8 5 7 3 8 1z', COLD: 'M8 1v14M2 4.5l12 7M14 4.5l-12 7M8 4l2-1.5M8 4L6 2.5M8 12l2 1.5M8 12l-2 1.5',
  POISON: 'M8 1.5C10 5 12.5 7 12.5 10a4.5 4.5 0 0 1-9 0C3.5 7 6 5 8 1.5z', BRUTE: 'M3 6h10v4H9v5H7v-5H3z', LIGHTNING: 'M9.5 1L3.5 9H7.5L6 15l6.5-8.5H8.5z',
  VOID: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm0 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z', NEUTRAL: 'M8 3v10M3 8h10', WARD: 'M8 1.5l5.5 2v4.5c0 3.5-2.5 5.5-5.5 6.5-3-1-5.5-3-5.5-6.5V3.5z',
  HEAL: 'M6.5 2h3v4.5H14v3H9.5V14h-3V9.5H2v-3h4.5z',
};
const icon = (k) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${ICON[k] || ICON.NEUTRAL}"/></svg>`;
const look = (e) => EL[e] || EL.NEUTRAL;
const prose = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>');
const wait = (ms) => new Promise(r => setTimeout(r, ms));

/* The smallest highlighter that is still worth having: keywords, strings,
 * numbers and comments, on text that has already been escaped. */
const WORDS = /^(def|return|for|in|if|elif|else|while|not|and|or|is|None|True|False|break|continue|pass|import|from|class|lambda|try|except|finally|raise|with|as|yield|global|nonlocal|assert|del)$/;
export function paint(code) {
  return String(code).replace(/(#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b\d+(?:\.\d+)?\b)|(___)|([A-Za-z_]\w*)|([^A-Za-z0-9_"'#]+)/gm, (m, c, s, n, h, w) =>
    (c ? `<i class="c">${esc(m)}</i>` : s ? `<i class="s">${esc(m)}</i>` : n ? `<i class="n">${m}</i>` : h ? '<b class="hole">&nbsp;?&nbsp;</b>' : w && WORDS.test(w) ? `<i class="k">${w}</i>` : esc(m)));
}

/* It teaches itself, in place, each thing on the turn it first matters and
 * twice at most. Storage that throws just means being told again. */
const TIPS = [
  ['clock', v => v.turn > 0 && v.intent && v.intent.in > 1, v => `The dots beside <b>${esc(v.intent.name)}</b> are its clock. When one is left its spell opens, and you can break it.`],
  ['answers', v => v.spells.some(s => s.ready && s.answers && s.id !== 'breakpoint'), v => `<b>${esc(v.spells.find(s => s.ready && s.answers && s.id !== 'breakpoint').name)}</b> is lit because it answers what is coming.`],
  ['shield', v => v.shield_max && v.shield < v.shield_max && !v.broken, v => `Its shield is cracking. Written lines, <b>${esc(v.weak || 'the right idea')}</b> and its weakness each take one off. At zero it <b>breaks</b>.`],
  ['broken', v => v.broken, () => '<b>It is broken.</b> Two turns where it cannot act and everything hits harder. Spend it all now.'],
  ['limit', v => v.limit >= 100, () => 'Your <b>limit</b> is full. It is worth most while the enemy is broken: your companion joins in.'],
  ['pet', v => v.companion && v.companion.ready, v => `<b>${esc(v.companion.name)}</b> is ready. It costs you nothing and takes no turn.`],
  ['wheel', v => v.best.length && v.weapon.multiplier <= 1, v => `This one is weak to <b>${v.best.map(b => look(b)[0].toLowerCase()).join(' and ')}</b>. A spell or a weapon made of it bites harder.`],
];
function tip(v) {
  let seen = {}; try { seen = JSON.parse(localStorage.getItem('gauntlet-skirmish-tips') || '{}'); } catch (e) { /* told again */ }
  const t = TIPS.find(([id, when]) => (seen[id] || 0) < 2 && when(v)); if (!t) return '';
  seen[t[0]] = (seen[t[0]] || 0) + 1; try { localStorage.setItem('gauntlet-skirmish-tips', JSON.stringify(seen)); } catch (e) { /* fine */ }
  return t[2](v);
}

export class SkirmishUI {
  /** hooks: stage() → fx or null, finish(code), raw(), vitals(you), reducedMotion */
  constructor(host, view, hooks) {
    this.host = host; this.v = view; this.hooks = hooks; this.busy = false; this.gone = false; this.said = view.turn ? '' : 'Every line you land is a strike. Click one, or type it yourself and hit twice as hard.'; this.tone = '';
    style(); this.root = el('div', 'sk'); host.replaceChildren(this.root); this.draw(); if (view.rift) this.rift();
  }
  ask(...a) { return api.skirmish(...a); }
  destroy() { this.gone = true; clearInterval(this.clock); this.root.remove(); }
  get foe() { return this.hooks.stage && this.hooks.stage(); }

  draw() {
    const v = this.v, it = v.intent, old = this.root.querySelector('.sk-play .sk-type input'), draft = old?.value || '', caret = old ? [old.selectionStart, old.selectionEnd] : [0, 0]; if (v.you && this.hooks.vitals) this.hooks.vitals(v.you);
    const pips = (n, of, c) => Array.from({ length: of }, (_, i) => `<b class="${i < n ? 'on' : ''}" style="--c:${c}"></b>`).join('');
    const status = (rows) => (rows || []).map(s => `<span class="sk-st" data-s="${esc(s.id)}">${esc(s.id.toLowerCase())}${s.turns ? ` ${s.turns}` : ''}</span>`).join('');
    const code = v.rows.map((r, i) => `<div class="ln ${r.now ? 'now' : ''} ${r.by ? 'by-' + r.by : ''} ${r.ahead ? 'ahead' : ''}"><span class="no">${i + 1}</span><code>${r.now ? `${'&nbsp;'.repeat(r.indent)}<span class="sk-slot"></span>` : '&nbsp;'.repeat(r.indent) + paint(r.text).replace(/\n/g, '<br>') || (r.ahead ? '&nbsp;'.repeat(r.indent) + '<span class="dim">…</span>' : '')}</code></div>`).join('');
    const [en, ec] = look(it && it.element), wp = look(v.weapon.element);
    this.root.innerHTML = `
      <section class="sk-code" aria-label="The code so far"><div class="sk-h"><span>YOUR SPELL</span><span class="sk-turn">LINE ${Math.min(v.turn + 1, v.turns)} OF ${v.turns}</span></div><div class="sk-rows">${code}</div></section>
      <section class="sk-play">
        <div class="sk-intent ${it && it.in <= 1 ? 'soon' : ''}" style="--c:${ec}">${it ? `
          <span class="ico">${icon(it.element || (it.kind === 'shell' ? 'WARD' : it.kind === 'mend' ? 'HEAL' : 'BRUTE'))}</span>
          <span class="grow"><b>${esc(it.name)}</b>${it.element ? ` <em>${en}</em>` : ''} <span class="tell">It ${esc(it.tell)}</span></span>
          <span class="beats" aria-label="${it.in} turns away">${pips(it.in, Math.max(3, it.in), ec)}</span>` : `<span class="ico">${icon('NEUTRAL')}</span><span class="grow"><b>It has nothing left.</b> <span class="tell">Finish the code and it is over.</span></span>`}
        </div>
        <div class="sk-who"><span class="lv ${v.level > v.me ? 'above' : ''}">Lv ${v.level}</span>${v.rank === 'elite' ? '<span class="sk-st" data-s="RAGE">elite</span>' : v.rank === 'nemesis' ? '<span class="sk-st" data-s="RAGE">nemesis</span>' : ''}${v.race !== undefined && v.rank === 'rival' ? `<span class="race">She finishes in <b>${v.race}</b></span>` : ''}<span class="shield ${v.broken ? 'gone' : ''}" title="Break this">${v.broken ? 'BROKEN' : Array.from({ length: v.shield_max || 0 }, (_, i) => `<i class="${i < v.shield ? 'on' : ''}"></i>`).join('')}</span>${v.weak ? `<span class="weak">Hates <b>${esc(v.weak)}</b></span>` : ''}${(v.pack || []).some(m => m.hp > 0) ? `<span class="weak">+${v.pack.filter(m => m.hp > 0).length} in the way</span>` : ''}</div>
        <div class="sk-foe"><span class="skb"><i style="width:${v.hp / v.hp_max * 100}%"></i><u>${v.hp} / ${v.hp_max}</u></span>
          ${v.elements.map(e => `<span class="sk-el" style="--c:${look(e)[1]}">${icon(e)}${look(e)[0]}</span>`).join('')}${v.shell ? `<span class="sk-st" data-s="GUARD">guard ${v.shell}</span>` : ''}${v.rage ? '<span class="sk-st" data-s="RAGE">enraged</span>' : ''}${status(v.foe)}</div>
        ${v.done ? `<div class="sk-done"><p>Every line is in place. Cast it.</p><button class="btn primary" data-do="cast-all">CAST THE WHOLE SPELL ✦</button></div>` : `
        <p class="sk-gloss">${prose(v.gloss)}</p>
        <form class="sk-type"><input spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Type this line of Python" placeholder="type the line yourself for a critical hit"><button class="btn primary" type="submit">STRIKE <b>×${v.open ? 2 : 3}</b></button></form>
        ${v.open ? `<div class="sk-opts">${v.options.map((o, i) => `<button type="button" data-pick="${i}"><kbd>${i + 1}</kbd><code>${paint(o)}</code></button>`).join('')}</div>` : `<button type="button" class="btn small sk-reveal" data-do="reveal">SHOW ME THE CHOICES</button>`}`}
        <p class="sk-said ${this.tone}" role="status">${this.said}</p>
      </section>
      <section class="sk-kit" aria-label="Your kit">
        <div class="sk-you"><span title="Stamina">${icon('HEAL')}<span class="skb hp"><i style="width:${v.you.stamina / v.you.stamina_max * 100}%"></i><u>${v.you.stamina} / ${v.you.stamina_max}</u></span></span><span title="Focus">${icon('VOID')}<span class="skb mp"><i style="width:${v.you.focus / v.you.focus_max * 100}%"></i><u>${v.you.focus} / ${v.you.focus_max}</u></span></span></div>
        <div class="sk-row">${v.ward ? `<span class="sk-st" data-s="WARD">ward ${v.ward}</span>` : ''}${v.craft ? `<span class="sk-craft" title="${esc(v.craft.text)}">${esc(v.craft.name)}${v.craft.momentum ? ` <b>+${v.craft.momentum * 10}%</b>` : ''}</span>` : ''}${v.streak > 1 ? `<span class="sk-st" data-s="STREAK">streak ${v.streak}</span>` : ''}${v.opening ? '<span class="sk-st" data-s="OPEN">opening ×1.5</span>' : ''}${v.brand.length ? `<span class="sk-st" data-s="BURNING">fire ×${v.brand.length}</span>` : ''}${status(v.you.statuses)}
          <span class="sk-el" style="--c:${wp[1]}" title="Your weapon">${icon(v.weapon.element)}${wp[0]} ${v.weapon.multiplier === 1 ? '' : `×${v.weapon.multiplier} `}${v.weapon.resonance > 1 ? `· ${v.weapon.resonance} matched` : ''}</span></div>
        <div class="sk-spells">${v.spells.map(s => `<button type="button" data-spell="${s.id}" ${s.ready ? '' : 'aria-disabled="true"'} class="${s.answers && s.known ? 'answers' : ''} ${s.known ? '' : 'locked'}" style="--c:${look(s.element)[1]}" title="${esc(s.text)}">${icon(s.element || (s.id === 'restore' ? 'HEAL' : 'WARD'))}<span>${esc(s.name)}</span><small>${s.known ? s.cost : `LV ${s.level}`}</small></button>`).join('')}</div>
        ${v.companion ? `<button type="button" class="sk-pet ${v.companion.ready ? 'ready' : ''}" data-do="pet" style="--c:${look(v.companion.element)[1]}" title="${esc(v.companion.text)}"><span class="ring" style="--p:${v.companion.charge / v.companion.full}"></span><span class="grow"><b>${esc(v.companion.name)}</b> ${esc(v.companion.skill)}</span><small>${v.companion.ready ? 'READY' : `${v.companion.charge}/${v.companion.full}`}</small></button>` : ''}
        <button type="button" class="sk-limit ${v.limit >= 100 ? 'full' : ''}" data-do="limit" ${v.limit >= 100 && !v.done ? '' : 'aria-disabled="true"'}><i style="width:${v.limit || 0}%"></i><span>${v.craft && v.limit >= 100 ? esc(v.craft.limit) : 'LIMIT'}</span><small>${v.limit >= 100 ? (v.broken ? 'EVERYONE, NOW' : 'READY') : `${v.limit || 0}%`}</small></button>
        <button type="button" class="sk-raw" data-do="raw">WRITE THE WHOLE THING RAW <b>+${Math.round(v.rates.raw * 100)}% XP</b></button>
      </section>`;
    const now = this.root.querySelector('.ln.now'); if (now) { const box = now.parentElement; box.scrollTop = now.offsetTop - box.clientHeight / 2; }
    const form = this.root.querySelector('.sk-type'), input = form && form.querySelector('input');
    if (form) { if (draft) { input.value = draft; try { input.setSelectionRange(...caret); } catch (e) { /* no caret */ } } form.onsubmit = (e) => { e.preventDefault(); this.strike(input.value, 'type'); }; input.onkeydown = (e) => { if (!input.value && /^[1-4]$/.test(e.key) && v.open && v.options[e.key - 1] !== undefined) { e.preventDefault(); this.strike(String(e.key - 1), 'click'); } }; this.focus(); }
    this.root.querySelectorAll('[data-pick]').forEach(b => { b.onclick = () => this.strike(b.dataset.pick, 'click'); });
    const say = (sel, s) => { const n = this.root.querySelector(sel); if (n && v.craft) n.onmouseenter = n.onfocus = () => this.hint(s); }; say('.sk-craft', v.craft); if (v.craft) say('.sk-limit', { name: v.craft.limit, text: v.craft.limit_text });
    this.root.querySelectorAll('[data-spell]').forEach(b => { b.onclick = () => this.cast(b.dataset.spell); b.onmouseenter = b.onfocus = () => this.hint(v.spells.find(s => s.id === b.dataset.spell)); });
    this.root.querySelectorAll('[data-do]').forEach(b => { b.onclick = () => ({ reveal: () => this.act('reveal'), raw: () => this.hooks.raw(), pet: () => this.act('pet'), limit: () => this.act('limit'), 'cast-all': () => { b.disabled = true; Promise.resolve(this.hooks.finish(this.v.code)).finally(() => { b.disabled = false; }); } })[b.dataset.do](); });
  }
  /** The caret goes to whichever box is asking, unless somebody is talking. */
  focus() {
    if (this.gone || document.querySelector('#dialogue.show,#modal-bg.show,.story-layer')) return;
    const n = this.root.querySelector('.sk-rift .sk-type input,.sk-rift .btn.primary') || this.root.querySelector('.sk-play .sk-type input,[data-do="cast-all"]'); if (n && n.focus) n.focus({ preventScroll: true });
  }
  hint(s) { const n = this.root.querySelector('.sk-said'); if (n && s) { n.className = 'sk-said'; n.innerHTML = `<b>${esc(s.name)}</b> ${esc(s.text)}${s.answers && this.v.intent ? ` <b>Answers ${esc(this.v.intent.name)}.</b>` : ''}`; } }

  async strike(value, how) {
    if (!String(value).trim()) { this.said = 'Type the line, or click one of the choices.'; this.tone = 'bad'; this.draw(); return; }
    if (this.busy) return; const typed = how === 'type' ? value : '', box = this.root.querySelector('.sk-play .sk-type input'); if (box) box.value = ''; await this.act('strike', value, how, (r) => {
      if (r.ok) { this.said = ''; this.tone = ''; }
      else { this.said = prose(r.why); this.tone = 'bad'; if (typed) this.redo = typed; audio.sfx('miss'); }
    });
    if (this.redo) { const i = this.root.querySelector('.sk-play .sk-type input'); if (i && !i.value) { i.value = this.redo; i.select(); } this.redo = ''; }
  }
  async cast(id) {
    const s = this.v.spells.find(q => q.id === id); if (!s.known) { this.said = `<b>${esc(s.name)}</b> comes at level ${s.level}.`; this.tone = ''; this.draw(); return; }
    await this.act('cast', id);
  }

  async act(action, value, how, then) {
    if (this.busy || this.gone) return; this.busy = true; this.root.classList.add('busy');
    try {
      const r = await this.ask(action, value, how); if (this.gone) return;
      if (r.error && !r.skirmish) { this.said = esc(r.message || r.error); this.tone = 'bad'; this.busy = false; this.draw(); return; }
      if (then) then(r);
      await this.play(r.events || []); if (this.gone) return;
      this.v = r.skirmish || this.v; this.busy = false; this.root.classList.remove('busy'); if (!this.said && !this.v.done && !this.v.rift) { this.said = tip(this.v); this.tone = ''; } this.draw();
      if (r.lost) { this.hooks.lost && this.hooks.lost(r.message); return; }
      if (this.v.rift) await this.rift(); else if (this.v.done && action === 'strike' && r.ok) this.root.querySelector('[data-do="cast-all"]')?.focus();
    } catch (e) { this.busy = false; this.root.classList.remove('busy'); this.said = esc(e.message || 'That did not go through.'); this.tone = 'bad'; if (!this.gone) this.draw(); }
  }

  /* Each event in turn: the stage first, then the words. */
  async play(events) {
    const fx = this.foe, say = [], quick = this.hooks.reducedMotion;
    for (const e of events) {
      if (this.gone) return; if (e.t === 'chip' || e.t === 'shatter') { const s = this.root.querySelector('.shield'); if (s) { if (e.t === 'shatter') { s.className = 'shield gone'; s.textContent = 'BROKEN'; } else s.querySelectorAll('i').forEach((n, i) => n.classList.toggle('on', i < e.left)); } }
      if (e.text && !['hit', 'heal', 'hurt'].includes(e.t)) say.push(e.text);
      if (fx) { try { await fx.skirmish(e); } catch (err) { /* a turn never waits on a picture */ } } else if (!quick) await wait(60);
      const bar = this.root.querySelector('.sk-foe .skb i'); if (bar && ['hit', 'reaction', 'foe_dot'].includes(e.t)) { this.v.hp = Math.max(0, this.v.hp - (e.damage || 0)); bar.style.width = `${this.v.hp / this.v.hp_max * 100}%`; }
      if (e.t === 'hit' && e.apt && e.how !== 'pet') say.push('That is exactly what it cannot stand.');
      if (e.t === 'hit' && ['OPPOSED', 'SECONDARY', 'SAME', 'WEAK_INTO'].includes(e.kind) && e.how !== 'spell') say.push(e.kind === 'SAME' ? 'It is made of the same thing, and shrugs.' : e.kind === 'WEAK_INTO' ? 'Blunted by what it is made of.' : `${look(e.element)[0]} is ${e.label} here.`);
    }
    if (say.length) this.said = [this.said, ...say.map(prose)].filter(Boolean).join(' '); if (!this.tone && say.length) this.tone = 'note';
  }

  free() { this.open = false; this.busy = false; this.root.classList.remove('busy'); }

  /* THE COUNTERSPELL. Its magic is Python with a piece missing. */
  async rift() {
    if (this.gone || this.open) return; this.open = true; this.busy = true; this.root.classList.add('busy'); const r = await this.ask('rift').catch(() => null); if (!r || !r.rift || this.gone) { this.free(); return; }
    const f = r.rift, it = this.v.intent || {}, [, c] = look(it.element), timed = this.v.timed !== false, box = el('div', 'sk-rift'); box.style.setProperty('--c', c); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Interrupt the enemy spell');
    const digits = f.options.some(o => /^\s*\d/.test(o)); // a piece that IS a number has to be typeable
    box.innerHTML = `<div class="sk-h"><span>${icon(it.element)} INTERRUPT ${esc(it.name || 'THE SPELL')}</span><span>${timed ? `<b class="left">${f.left}</b>s` : 'NO CLOCK'}</span></div><div class="time"><i></i></div>
      <div class="body"><pre><code>${f.style === 'fix' ? paint(f.code).replace(/<b class="hole">.*?<\/b>/, `<b class="hole wrong">${esc(f.bad)}</b>`) : paint(f.code)}</code></pre><p>${f.style === 'read' ? 'This spell is whole. <b>What does it make?</b> Say it first and it has no power over you.' : f.style === 'fix' ? `One piece of this spell is <b>wrong</b>. It should make <code>out = ${esc(f.makes)}</code>. Put the right piece in.` : `Its spell is missing a piece. It should make <code>out = ${esc(f.makes)}</code>`}</p></div>
      <div class="sk-opts">${f.options.map((o, i) => `<button type="button" data-o="${i}">${digits ? '' : `<kbd>${i + 1}</kbd>`}<code>${paint(o)}</code></button>`).join('')}</div>
      <form class="sk-type"><input spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Type the missing piece" placeholder="${f.style === 'read' ? 'type the value of out to send it back' : 'type the piece to send it back'}"><button class="btn primary" type="submit">REFLECT</button><button class="btn small" type="button" data-let>LET IT COME</button></form>`;
    this.root.appendChild(box); audio.sfx('alarm' in audio ? 'boss' : 'spell'); if (this.foe) this.foe.skirmish({ t: 'rift', element: it.element }).catch(() => {});
    const input = box.querySelector('input'), end = Date.now() + f.left * 1000; input.focus({ preventScroll: true }); const bar = box.querySelector('.time i'), left = box.querySelector('.left'); let over = false;
    const close = async (value, how) => {
      if (over) return; over = true; clearInterval(this.clock); let s; try { s = await this.ask('seal', value, how); } catch (e) { s = null; } if (this.gone) return; const q = s && s.sealed; if (!q) { this.free(); box.remove(); return; }
      box.classList.add(q.ok ? 'won' : 'lost'); box.querySelector('.sk-type').remove(); box.querySelector('.sk-opts').remove(); box.querySelector('.time').remove();
      box.querySelector('.sk-h').innerHTML = `<span>${q.ok ? (how === 'type' ? 'REFLECTED' : 'INTERRUPTED') : q.late ? 'TOO SLOW' : 'NOT THAT PIECE'}</span>`; box.querySelector('.body').innerHTML = `<pre><code>${paint(q.code || '')}</code></pre><p>${prose(q.why || '')}</p><button class="btn primary" type="button">GO ON</button>`;
      const on = box.querySelector('button'), pressed = new Promise(res => { on.onclick = res; }); on.focus(); await Promise.all([Promise.race([this.play(s.events || []), pressed]), pressed]); this.said = ''; this.tone = ''; if (this.gone) return; box.remove(); this.free(); this.v = s.skirmish || this.v; this.draw();
    };
    box.querySelectorAll('[data-o]').forEach(b => { b.onclick = () => close(f.options[+b.dataset.o], 'click'); }); box.querySelector('[data-let]').onclick = () => close('', 'click');
    box.querySelector('form').onsubmit = (e) => { e.preventDefault(); if (input.value.trim()) close(input.value, 'type'); }; input.onkeydown = (e) => { if (!digits && !input.value && /^[1-4]$/.test(e.key) && f.options[e.key - 1] !== undefined) { e.preventDefault(); close(f.options[e.key - 1], 'click'); } };
    if (timed) { clearInterval(this.clock); const tick = () => { const s = Math.max(0, (end - Date.now()) / 1000); bar.style.width = `${s / f.seconds * 100}%`; left.textContent = Math.ceil(s); box.classList.toggle('hot', s < 6); if (s <= 0) close(input.value, input.value.trim() ? 'type' : 'click'); }; tick(); this.clock = setInterval(tick, 200); }
  }
}

/* A question answered all at once still has somebody standing behind it. They
 * cast first; every spell broken takes a piece off them before you answer. */
export class DuelUI extends SkirmishUI {
  constructor(host, duel, hooks) {
    const v = { rows: [], turn: 1, rift: { waiting: true }, intent: { element: '', name: 'the spell' }, timed: hooks.timed !== false, elements: [], spells: [], best: [], weapon: { multiplier: 1 }, done: true, hp: 30, hp_max: 30 };
    super(host, v, hooks); this.duel = duel;
  }
  draw() { this.root.classList.add('duel'); if (this.v.you && this.hooks.vitals) this.hooks.vitals(this.v.you); if (this.duel && !this.root.querySelector('.sk-rift')) this.next(); }
  async ask(action, value, how) {
    let r = null; try { r = await api.duel(action, value, how); } catch (e) { r = null; } if (!r || r.error) { this.duel = { ...this.duel, done: this.duel.rounds }; return null; }
    if (r && r.duel) this.duel = r.duel; if (r && r.you) this.v.you = r.you;
    if (r && r.intent) this.v.intent = r.intent; if (r && r.sealed) this.hooks.round && this.hooks.round(r.sealed.ok); return r && r.done ? null : r;
  }
  next() { if (this.gone || this.asking) return; if (this.duel.done >= this.duel.rounds) { this.hooks.over(this.duel); return; } this.asking = true; this.rift().finally(() => { this.asking = false; if (!this.gone && this.duel.done >= this.duel.rounds) this.hooks.over(this.duel); }); }
  focus() { const n = this.root.querySelector('.sk-type input,.btn.primary'); if (n) n.focus({ preventScroll: true }); }
}

/** What the way you fought was worth, for the report. */
export function worthHtml(w) {
  if (!w) return ''; const b = w.book || {};
  return `<div class="sk-worth"><h3>${w.raw ? 'WRITTEN RAW' : w.typed ? 'BY YOUR OWN HAND' : 'HOW YOU FOUGHT'}</h3>
    ${(w.rows || []).map(r => `<span class="tag gold">${esc(r.name)} +${Math.round(r.bonus * 100)}%</span>`).join(' ') || '<span class="tag">CLICKED</span>'}
    <p class="small">${w.ink ? `${w.ink} line${w.ink === 1 ? '' : 's'} written by hand. ` : w.raw ? '' : 'Type a line next time and it hits twice as hard. '}${b.next ? `You have written ${b.lines || 0} so far, and a stat point waits at ${b.next}.` : `You have written ${b.lines || 0} so far.`}</p>
    ${w.points ? `<p style="color:var(--gold-hi)"><b>+${w.points} STAT POINT${w.points === 1 ? '' : 'S'}</b> for what you have written.</p>` : ''}</div>`;
}

function style() {
  if (document.getElementById('skirmish-style')) return; const n = document.createElement('style'); n.id = 'skirmish-style';
  n.textContent = `
#screen-battle[data-encounter-layout="skirmish"] #battle-side,#screen-battle[data-encounter-layout="skirmish"] #combat-hud,#screen-battle[data-encounter-layout="skirmish"] #draft-status{display:none!important}
#screen-battle[data-encounter-layout="skirmish"] #battle-main{grid-template-columns:1fr!important}#screen-battle[data-encounter-layout="skirmish"] #editor-pane{width:100%;flex:1}
#screen-battle[data-encounter-layout="skirmish"] #puzzle-host{padding:0!important;overflow:hidden!important;position:relative;min-height:0}
.sk{--ink:#efe8da;--line:rgba(232,200,140,.28);position:relative;height:100%;display:grid;grid-template-columns:minmax(230px,.95fr) minmax(330px,1.45fr) minmax(250px,.9fr);color:var(--ink);background:linear-gradient(180deg,#12182b,#0a0d19);font:14px/1.45 Georgia,'Times New Roman',serif}
.sk section{min-width:0;min-height:0;padding:9px 13px;display:flex;flex-direction:column;gap:7px;overflow:auto}.sk-code{border-right:1px solid var(--line)}.sk-kit{border-left:1px solid var(--line)}
.sk code,.sk input,.sk pre{font:13.5px/1.5 ui-monospace,'SF Mono',Menlo,Consolas,monospace}.sk svg{width:15px;height:15px;flex:none;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linejoin:round;stroke-linecap:round;vertical-align:-2px}.sk .grow{flex:1;min-width:0}
.sk-h{display:flex;justify-content:space-between;gap:10px;font-size:11px;letter-spacing:.14em;color:#e8c88c}.sk-turn{color:#a9a2c0}
.sk-rows{flex:1;overflow:auto;position:relative}.ln{display:flex;gap:9px;padding:1px 5px;border-radius:3px;white-space:pre}.ln .no{width:16px;text-align:right;color:#5a5f7c;font:11px/1.9 ui-monospace,monospace;flex:none}.ln.ahead{opacity:.42}.ln.by-click{background:rgba(120,170,255,.10)}.ln.by-type,.ln.by-blind{background:rgba(255,200,110,.13);box-shadow:inset 2px 0 #ffc86a}
.ln.now{background:rgba(255,220,150,.10)}.ln .sk-slot{display:inline-block;width:min(150px,60%);height:1.15em;border:1px dashed #ffd98f;border-radius:3px;vertical-align:-3px;animation:skSlot 1.4s ease-in-out infinite}@keyframes skSlot{50%{background:rgba(255,217,143,.18)}}.dim{color:#565b76}
.sk i.k{color:#c9a0ff;font-style:normal}.sk i.s{color:#a5dc8c;font-style:normal}.sk i.n{color:#ffb57a;font-style:normal}.sk i.c{color:#7a80a0}.sk .hole{background:#ffd98f;color:#1a1408;border-radius:3px;padding:0 3px;animation:skSlot 1s infinite}
.sk-intent{display:flex;align-items:center;gap:10px;padding:6px 10px;border-radius:4px;background:color-mix(in srgb,var(--c) 13%,transparent);border:1px solid color-mix(in srgb,var(--c) 42%,transparent)}.sk-intent .ico{color:var(--c)}.sk-intent .ico svg{width:20px;height:20px}.sk-intent em{font-style:normal;color:var(--c)}.sk-intent .tell{color:#c2bbd2;font-size:13px}.sk-intent.soon{animation:skSoon .9s ease-in-out infinite}@keyframes skSoon{50%{box-shadow:0 0 16px color-mix(in srgb,var(--c) 60%,transparent)}}
.beats{display:flex;gap:4px}.beats b{width:9px;height:9px;border-radius:50%;border:1px solid var(--c);opacity:.4}.beats b.on{background:var(--c);opacity:1}
.sk .skb{position:relative;display:block;flex:1;height:15px;background:#05060c;border:1px solid #39405c;border-radius:3px;overflow:hidden}.sk .skb i{display:block;height:100%;background:linear-gradient(#f0766a,#a92f3a);transition:width .35s}.sk .skb.hp i{background:linear-gradient(#8fd97c,#3f8f45)}.sk .skb.mp i{background:linear-gradient(#7fc2ff,#3565b8)}.sk .skb u{position:absolute;inset:0;text-align:center;text-decoration:none;font:11px/14px ui-monospace,monospace;color:#fff;text-shadow:0 1px 2px #000}
.sk-foe,.sk-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.sk-el{display:inline-flex;align-items:center;gap:4px;color:var(--c);font-size:12px}.sk-st{font-size:11px;padding:1px 7px;border-radius:9px;border:1px solid currentColor;color:#c9c3dc}.sk-st[data-s=BURNING],.sk-st[data-s=RAGE]{color:#ff9a62}.sk-st[data-s=CHILLED]{color:#8ad4ff}.sk-st[data-s=POISONED]{color:#9be07f}.sk-st[data-s=SHOCKED],.sk-st[data-s=STREAK],.sk-st[data-s=OPEN]{color:#ffe56e}.sk-st[data-s=STAGGERED],.sk-st[data-s=GUARD]{color:#e0b070}.sk-st[data-s=VOIDED]{color:#b48cf0}.sk-st[data-s=WARD]{color:#9fd8ff}
.sk-who{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:14px}.sk-who .lv{padding:1px 8px;border-radius:3px;background:#24305a;color:#dfe8ff}.sk-who .lv.above{background:#5a2430;color:#ffc9c0}.shield{display:inline-flex;gap:3px;align-items:center}.shield i{width:13px;height:15px;clip-path:polygon(0 0,100% 0,100% 62%,50% 100%,0 62%);background:#2b3350;transition:background .2s,transform .2s}.shield i.on{background:linear-gradient(#dff2ff,#6fa8dc)}.shield.gone{color:#fff;background:linear-gradient(90deg,#c2503a,#e0a040);padding:1px 10px;border-radius:3px;letter-spacing:.12em;animation:skSoon .7s infinite;--c:#ffb45c}.sk-who .weak{color:#b8b2cc}.sk-who .weak b{color:#ffe0a8;font-weight:400}.race{color:#9be07f}.race b{font-size:18px}
.sk-limit{position:relative;display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border:1px solid #5a4a2c;border-radius:4px;background:#14110c;color:#d8c49a;font:600 13px Georgia,serif;letter-spacing:.12em;cursor:pointer;overflow:hidden}.sk-limit i{position:absolute;inset:0 auto 0 0;background:linear-gradient(90deg,#7a3a14,#e09a3a);opacity:.55;transition:width .4s}.sk-limit span,.sk-limit small{position:relative;z-index:1}.sk-limit.full{color:#fff;border-color:#ffd98f;animation:skLimit 1s infinite;--c:#ffb45c}.sk-limit.full i{background:linear-gradient(90deg,#ff7a3c,#ffd96a,#ff7a3c);background-size:200% 100%;opacity:.95;animation:skFlow 1.2s linear infinite}@keyframes skLimit{50%{box-shadow:0 0 22px #ffb45c}}@keyframes skFlow{to{background-position:200% 0}}
.sk .hole.wrong{background:#ff8f7a;text-decoration:line-through}.sk.duel{position:absolute;inset:0;z-index:6;display:block;background:rgba(8,9,20,.8)}#editor-pane{position:relative}
.sk-gloss{margin:2px 0 0;font-size:16.5px;color:#fff4dc}.sk p code{padding:0 4px;background:#05060d;border-radius:3px;color:#ffe0a8}.sk-type{display:flex;gap:7px}.sk-type input{flex:1;min-width:0;padding:8px 11px;background:#070912;border:1px solid #6a5f46;border-radius:4px;color:#fff}.sk-type input:focus{outline:none;border-color:#ffd98f;box-shadow:0 0 0 3px rgba(255,217,143,.18)}.sk-type input::placeholder{color:#7d7a92;font-family:Georgia,serif}
.sk-opts{display:grid;grid-template-columns:1fr 1fr;gap:6px}.sk-opts button{display:flex;align-items:center;gap:9px;text-align:left;padding:8px 10px;background:#1a2240;border:1px solid #39456e;border-radius:4px;color:var(--ink);cursor:pointer;min-width:0;transition:transform .08s,border-color .12s,background .12s}.sk-opts button:hover,.sk-opts button:focus-visible{border-color:#9fc0ff;background:#24305a;outline:none}.sk-opts button:active{transform:translateY(1px)}.sk-opts code{overflow-wrap:anywhere;white-space:pre-wrap}.sk kbd{font:11px ui-monospace,monospace;color:#8f9ac8;border:1px solid #47527e;border-radius:3px;padding:1px 5px}
.sk-said{margin:0;min-height:1.45em;color:#c2bbd2}.sk-said.bad{color:#ffb0a0}.sk-said.note{color:#ffe0a8}.sk-done{padding:14px 0;text-align:center}.sk-done p{font-size:18px;margin:0 0 10px}.sk-reveal{align-self:flex-start}
.sk-you{display:flex;gap:10px}.sk-you>span{flex:1;display:flex;gap:6px;align-items:center}.sk-you>span:first-child{color:#8fd97c}.sk-you>span:last-child{color:#7fc2ff}
.sk-spells{display:grid;grid-template-columns:1fr 1fr;gap:5px}.sk-spells button,.sk-pet,.sk-raw{display:flex;align-items:center;gap:7px;padding:6px 8px;background:#161c33;border:1px solid #343d60;border-radius:4px;color:var(--ink);cursor:pointer;font:13px Georgia,serif;text-align:left}.sk-spells button svg{color:var(--c)}.sk-spells span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sk-spells small{color:#8ec4ff}.sk-spells button[aria-disabled]{opacity:.5}.sk-spells button.locked{opacity:.3}.sk-spells button.answers:not([aria-disabled]){border-color:var(--c);box-shadow:0 0 10px color-mix(in srgb,var(--c) 45%,transparent)}.sk-spells button:hover:not([aria-disabled]),.sk-pet.ready:hover,.sk-raw:hover{background:#222b4e}.sk button:focus-visible{outline:2px solid #ffd98f;outline-offset:1px}
.sk-pet{opacity:.7}.sk-pet.ready{opacity:1;border-color:var(--c);animation:skSoon 1.2s infinite}.sk-pet .ring{width:20px;height:20px;border-radius:50%;background:conic-gradient(var(--c) calc(var(--p)*360deg),#2a3050 0)}.sk-raw{justify-content:space-between;color:#d8cfb8}.sk-raw b{color:#ffd98f;font-weight:400}
.sk.busy>section .sk-opts,.sk.busy>section .sk-type,.sk.busy>section .sk-spells{pointer-events:none;opacity:.6}
.sk-rift{position:absolute;inset:6px 6px 6px 6px;z-index:3;display:flex;flex-direction:column;gap:9px;padding:12px 18px;background:linear-gradient(180deg,rgba(14,14,34,.985),rgba(8,8,20,.985));border:2px solid var(--c);border-radius:6px;box-shadow:0 0 34px color-mix(in srgb,var(--c) 45%,transparent);overflow:auto}.sk-rift .sk-h{font-size:14px;color:var(--c)}.sk-rift .time{height:6px;background:#1c2036;border-radius:3px;overflow:hidden;flex:none}.sk-rift .time i{display:block;height:100%;background:var(--c);transition:width .2s linear}.sk-rift.hot .time i,.sk-rift.hot .left{background:#ff6a5a;color:#ff8a7a}.sk-rift.hot .left{background:none}
.sk-rift .body{display:flex;gap:24px;align-items:center;flex-wrap:wrap;flex:1}.sk-rift pre{margin:0;padding:9px 14px;background:#05060d;border-radius:4px}.sk-rift pre code{font-size:19px}.sk-rift .sk-opts code{font-size:16px}.sk-rift p{margin:0;font-size:17px;flex:1;min-width:210px}.sk-rift.won{border-color:#9be07f}.sk-rift.lost{border-color:#a07a7a}.sk-rift .sk-opts{grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}
.sk-worth{padding:10px 14px;margin:10px 0;border-left:3px solid var(--gold-hi,#ffd98f);background:rgba(255,217,143,.06)}.sk-worth h3{margin:0 0 6px}
@media (max-width:900px){#screen-battle[data-encounter-layout="skirmish"] #puzzle-host{overflow:auto!important}.sk{grid-template-columns:1fr;height:auto}.sk section{overflow:visible}.sk-play{order:-1}.sk-code{border:0;border-top:1px solid var(--line)}.sk-kit{border:0;border-top:1px solid var(--line)}.sk-opts{grid-template-columns:1fr}.sk-rift{position:fixed;inset:auto 8px 8px 8px;max-height:92vh}}
body.reduced-motion .sk *{animation:none!important;transition:none!important}`;
  document.head.appendChild(n);
}
