/* The smith and the blade.
 *
 * Cut out of main.js, which still owns the state and the flow. The two import
 * each other: nothing in here runs until main.js has finished loading. */
import { api } from './api.js';
import { audio } from './audio.js';
import {
  $, G, closeModal, el, ensureForgeStyle, itemIcon, loadRegion, modal, panel,
  refresh, returnToWorld, sealedTitle, showSmith, toast,
} from './main.js';

/* One metal in the bag, as a chip. What a rung WANTS is the cost list's job;
 * this is only ever "what am I carrying", which is the question a player asks
 * halfway across the map. */
export function metalChip(row) {
  return `<span class="metal-chip" title="${row.name} — rung ${row.rung || '?'}">
    <i style="background:${row.colour}"></i>${row.name}
    <b>${row.held}</b></span>`;
}

export function metalBag(bag, { empty = 'Nothing in the bag yet.' } = {}) {
  const rows = (bag || []).filter(r => r.held > 0);
  if (!rows.length) return `<p class="small muted">${empty}</p>`;
  return `<div class="metal-bag">${rows.map(r => metalChip(r)).join('')}</div>`;
}

/* The blade, drawn from its own pipeline. lootart.drawItem routes a forged item
 * to the forge table on its own, so this is itemIcon with the caption a rung
 * wants: the line, the rung, and the one sentence that says what changed. */
export function bladeCard(item, { size = 88, note = '' } = {}) {
  // Always a node. Every caller appends the result, and a function that
  // sometimes hands back a string is a function that throws on the one path
  // nobody tested.
  if (!item) return el('div', 'small muted', 'Nothing on the bench.');
  const card = el('div', 'blade-card');
  const art = el('span', 'blade-art');
  art.appendChild(itemIcon(item, size));
  card.appendChild(art);
  card.appendChild(el('div', 'grow',
    `<div class="in" style="color:${item.rarity_colour}">${item.name}
       <span class="muted">· ${item.rarity}</span></div>
     ${item.technique ? `<div class="forge-tech">${item.technique.rank}</div>
       <div class="small" style="color:var(--green)">${item.technique.text}</div>` : ''}
     <div class="ie">${(item.effect_text || []).join(' · ')}</div>
     <div class="if">${item.look || item.flavour || ''}</div>
     ${note ? `<div class="small muted">${note}</div>` : ''}`));
  return card;
}

/* The at-a-glance panel. Lives on the GEAR screen next to the slots, because
 * that is where a player goes to ask what they are wearing, and the answer to
 * "what am I working toward" belongs in the same breath. */
export function forgePanel(host) {
  ensureForgeStyle();
  const f = (G.state && G.state.forge) || {};
  const frame = el('div', 'frame forge-panel');
  frame.style.padding = '14px';
  frame.appendChild(el('div', 'section-title', 'THE BLADE'));

  if (!f.blade) {
    frame.appendChild(el('p', 'small muted',
      'No line has been issued to you yet. Choose a discipline and your order '
      + 'will hand you something with your name on it — rung one of nine.'));
    host.appendChild(frame);
    return;
  }
  if (!f.tier) {
    frame.appendChild(el('p', 'small muted', 'Your line is waiting on the bench.'));
    host.appendChild(frame);
    return;
  }

  frame.appendChild(bladeCard(f.item,
    { note: f.equipped ? '' : 'Not in your hand right now.' }));

  const here = (G.state.player || {}).region;
  const atBench = !!(f.smith && here === f.smith.region);
  const q = f.quote || {};
  if (q.at_top) {
    frame.appendChild(el('p', 'small',
      `<span class="tag gold">RUNG ${f.tier} OF 9</span> ${q.text || ''}`));
  } else if (q.next) {
    const rows = (q.cost || []).map(row => `
      <div class="cost-row${row.met ? ' met' : ''}">
        <i style="background:${row.colour}"></i>
        <span class="cn">${row.name}</span>
        <span class="cv">${row.have}<span class="muted">/${row.need}</span></span>
        <span class="cw">${row.met ? '✔' : row.regions.join(' · ')}</span>
      </div>`).join('');
    frame.appendChild(el('div', '',
      `<div class="section-title">NEXT — RUNG ${q.next_tier}: ${q.next.name}</div>
       <div class="cost-list">${rows}</div>
       <div class="cost-row${q.gold_short ? '' : ' met'}">
         <i style="background:var(--gold)"></i><span class="cn">Gold</span>
         <span class="cv">${G.state.player.gold}<span class="muted">/${q.gold}</span></span>
         <span class="cw">${q.gold_short ? `${q.gold_short} short` : '✔'}</span></div>
       <div class="forge-tech" style="margin-top:8px">${
         (q.changes && q.changes.technique) ? q.changes.technique.rank[1] : ''}</div>
       <p class="small muted">${q.next.look || ''}</p>
       <p class="small ${q.ready ? '' : 'muted'}" style="${
         q.ready ? 'color:var(--green)' : ''}">${q.ready
           ? (atBench
              ? 'That is the full weight. Vess will take it.'
              : `That is the full weight. Carry it back to ${
                  (f.smith && f.smith.region === 'python_village')
                    ? 'Python Village' : 'the village'}.`)
           : 'Fight where the metal is. Vess will tell you where that is.'}</p>`));
  }

  frame.appendChild(el('div', 'section-title', 'THE BAG'));
  frame.appendChild(el('div', '', metalBag(f.bag,
    { empty: 'No metal yet. Every region but the village gives up one kind, '
             + 'and only one kind.' })));

  const go = el('button', atBench ? 'btn good' : 'btn',
                atBench ? 'TAKE IT TO THE SMITH' : 'READ THE BENCH FROM HERE');
  go.onclick = () => showSmith();
  frame.appendChild(go);
  host.appendChild(frame);
}

/* Where a shortfall drops, how hard it hits there, and roughly how many fights
 * a bar is. This is the half of the screen that stops a player deciding a rung
 * is a wall rather than a walk. */
export function counselRows(counsel) {
  if (!counsel || !counsel.length) return '';
  return `<div class="section-title">WHERE THAT COMES FROM</div>`
    + counsel.map(c => `<div class="list-item">
        <span class="t" style="color:${c.colour}">${c.name.toUpperCase()}</span>
        <span class="d">${c.line}<br>
          <span class="muted">${c.tell}</span></span></div>`).join('');
}

export function techniqueLadder(tech) {
  if (!tech || !tech.ranks) return '';
  return `<div class="section-title">${tech.name} — RANK ${tech.at} OF 9</div>
    <p class="small muted">${tech.blurb || ''}</p>
    ${tech.ranks.map(r => `<div class="rank-row ${r.reached ? 'got' : ''}">
      <span class="rn">${r.rank}</span>
      <span class="rd">${r.reached ? r.text
        : `<span class="muted">${r.cost_text.join(' · ')}</span>`}</span>
    </div>`).join('')}`;
}

export function swapPanel(swap) {
  if (!swap || !swap.mine) return '';
  return `<div class="section-title">OR CARRY SOMETHING YOU FOUND</div>
    <p class="small muted">${swap.trade}</p>
    <div class="list-item"><span class="t" style="color:var(--gold-hi)">
      ${swap.mine.name} — ${swap.mine.technique}</span>
      <span class="d">${swap.mine.effect_text.join(' · ')}<br>
        <span class="muted">raw rate ${Math.round(swap.mine.rate_total * 100)}
        · ${swap.mine.capabilities} capability(ies)${
          swap.mine.upgrades ? ' · grows' : ''}</span></span></div>
    ${swap.rivals.slice(0, 3).map(r => `<div class="list-item">
      <span class="t">${r.name}</span>
      <span class="d">${r.effect_text.join(' · ')}<br>
        <span class="muted">raw rate ${Math.round(r.rate_total * 100)}
        · ${r.capabilities} capability(ies) · finished</span></span></div>`).join('')}
    <p class="small">${swap.verdict}</p>`;
}

export function routePanel(route) {
  if (!route || !route.length) return '';
  return `<div class="section-title">THE WHOLE ROAD</div>
    <p class="small muted">Every rung left, what it costs and where that metal
    lives. A player who can see the whole road can decide whether to walk it.</p>
    ${route.map(r => `<div class="list-item">
      <span class="t">RUNG ${r.tier} — ${r.name}
        <span class="muted">· ${r.rarity} · ${r.gold} gold · ~${r.encounters} fights</span></span>
      <span class="d">${r.technique_rank}<br>${r.cost.map(c =>
        `<span class="${c.have >= c.units ? 'forge-met' : ''}">${c.units} ${c.name}
          <span class="muted">(${c.have} held · ${c.where.join(', ')})</span></span>`
        ).join(' · ')}</span></div>`).join('')}`;
}

export function drawSmith(view) {
  ensureForgeStyle();
  if (!view || view.error === 'sealed') {
    const m = modal(`<h2>THE BENCH IS SHUT</h2>
      <p>${(view && view.message) || 'Not during a measured run.'}</p>
      <div class="actions"><button class="btn" id="m-close">BACK</button></div>`);
    m.querySelector('#m-close').onclick = closeModal;
    return;
  }
  const smith = view.smith || {};
  const q = view.quote || {};
  const ready = !!q.ready;
  const shortMetal = Object.keys(q.still_short || {}).length
    ? q.still_short : (q.short || {});
  const blocked = [];
  if (Object.keys(shortMetal).length) {
    blocked.push(Object.entries(shortMetal)
      .map(([id, n]) => `${n} more ${(view.bag.find(b => b.metal === id) || {}).name || id}`)
      .join(', '));
  }
  if (q.gold_short) blocked.push(`${q.gold_short} more gold`);

  const m = modal(`
    <h2 style="color:var(--gold)">${smith.name || 'VESS'} — ${smith.role || 'the smith'}</h2>
    <p class="small muted">${smith.greeting || ''}</p>
    <div class="grid2">
      <div class="frame" style="padding:14px">
        <div class="section-title">ON THE BENCH</div>
        <div id="smith-blade"></div>
        ${q.at_top
          ? `<p class="small"><span class="tag gold">RUNG ${view.tier} OF 9</span>
             ${q.text || ''}</p>`
          : q.next ? `
        <div class="section-title">RUNG ${q.next_tier} — ${q.next.name}</div>
        <div id="smith-next"></div>
        <div class="cost-list">${(q.cost || []).map(row => `
          <div class="cost-row${row.met ? ' met' : ''}">
            <i style="background:${row.colour}"></i>
            <span class="cn">${row.name}</span>
            <span class="cv">${row.have}<span class="muted">/${row.need}</span></span>
            <span class="cw">${row.met ? '✔ enough'
              : `${row.short} short · ${row.regions.join(' · ')}`}</span>
          </div>`).join('')}
          <div class="cost-row${q.gold_short ? '' : ' met'}">
            <i style="background:var(--gold)"></i>
            <span class="cn">Her labour</span>
            <span class="cv">${view.gold}<span class="muted">/${q.gold}</span></span>
            <span class="cw">${q.gold_short ? `${q.gold_short} short` : '✔ paid'}</span>
          </div>
        </div>
        ${Object.keys(q.substitution || {}).length ? `
          <p class="small" style="color:var(--orange)">She can beat
          ${Object.entries(q.substitution).map(([id, n]) =>
            `${n} ${(view.bag.find(b => b.metal === id) || {}).name || id}`).join(', ')}
          down into what is missing. You lose some of it in the beating.
          That is the trade, and it is always a bad one.</p>` : ''}
        <div class="actions">
          <button class="btn ${ready && view.at_the_bench ? 'primary' : ''}"
            id="smith-forge" ${ready && view.at_the_bench ? '' : 'disabled'}>
            ${!view.at_the_bench
              ? `SHE IS IN ${String(view.bench_region_name || 'THE VILLAGE').toUpperCase()}`
              : ready ? 'FORGE IT' : `STILL SHORT — ${blocked.join(' and ')}`}</button>
        </div>
        ${view.at_the_bench ? '' : `<p class="small muted">You can read the bench
          from anywhere — that is how you know what you are short of. The metal
          is worked in ${view.bench_region_name || 'the village'}, and nowhere
          else.</p>`}` : ''}
        <div class="section-title">THE BAG</div>
        <div id="smith-bag"></div>
      </div>
      <div class="frame" style="padding:14px">
        <div class="section-title">SHE SAYS</div>
        ${(view.lines || []).map(l => `<p class="small">${l}</p>`).join('')}
        ${counselRows(view.counsel)}
      </div>
    </div>
    <div class="frame" style="padding:14px;margin-top:12px">
      ${techniqueLadder(view.technique)}
    </div>
    <div class="grid2" style="margin-top:12px">
      <div class="frame" style="padding:14px">${routePanel(view.route)}</div>
      <div class="frame" style="padding:14px">${swapPanel(view.swap)}</div>
    </div>
    <div class="actions">
      ${view.item ? (view.equipped
        ? '<button class="btn" id="smith-rack">HANG IT ON THE WALL</button>'
        : '<button class="btn good" id="smith-unrack">TAKE IT BACK</button>') : ''}
      <button class="btn" id="smith-ore">WHERE EVERY METAL DROPS</button>
      <button class="btn" id="m-close">LEAVE THE BENCH</button>
    </div>`, { wide: true });

  const blade = m.querySelector('#smith-blade');
  if (blade && view.item) blade.appendChild(bladeCard(view.item));
  const next = m.querySelector('#smith-next');
  if (next && view.next_item) {
    next.appendChild(bladeCard(view.next_item,
      { size: 72, note: 'What it becomes. Nothing is lost — the metal goes in.' }));
  }
  const bag = m.querySelector('#smith-bag');
  if (bag) bag.innerHTML = metalBag(view.bag);

  m.querySelector('#m-close').onclick = closeModal;
  m.querySelector('#smith-ore').onclick = () => showOreMap(view);
  const forgeBtn = m.querySelector('#smith-forge');
  if (forgeBtn && ready && view.at_the_bench) {
    forgeBtn.onclick = () => doForge(view.blade, forgeBtn);
  }
  const rack = m.querySelector('#smith-rack');
  if (rack) {
    rack.onclick = async () => {
      const r = await api.forgeRack(view.blade);
      if (r.error) { toast('SHE DECLINES', r.message || r.error, 'red'); return; }
      audio.sfx('select');
      await refresh();
      drawSmith(r.smith);
    };
  }
  const unrack = m.querySelector('#smith-unrack');
  if (unrack) {
    unrack.onclick = async () => {
      const r = await api.forgeUnrack();
      if (r.error) { toast('SHE DECLINES', r.message || r.error, 'red'); return; }
      audio.sfx('unlock');
      await refresh();
      drawSmith(r.smith);
    };
  }
}

/* Every metal, where it drops, how hard that region hits and roughly how many
 * fights a bar is. Eleven metals over sixteen regions, so a player who has
 * never been to the Graph Wastes can still find out that Wastes-iron is the
 * thing standing between them and rung seven — which is the difference between
 * a long walk and a wall. */
export async function showOreMap(back) {
  let r;
  try {
    r = await api.forgeMetals();
  } catch (e) { toast('CANNOT READ THE LEDGER', e.message, 'red'); return; }
  const held = Object.create(null);
  for (const row of r.bag || []) held[row.metal] = row.held;
  const m = modal(`<h2>THE ELEVEN METALS</h2>
    <p class="small muted">Every region but the village gives up exactly one
    kind, and it gives up no other. That is the whole reason the map is an
    economy: you go where the metal is, and you carry it back here.</p>
    ${(r.metals || []).map(metal => `<div class="list-item">
      <span class="t" style="color:${metal.colour}">
        ${metal.name.toUpperCase()} <span class="muted">· rung ${metal.rung}
        · ${held[metal.metal] || 0} held</span></span>
      <span class="d">${metal.line}<br>
        <span class="muted">${metal.blurb}</span><br>
        <span class="muted">${metal.tell}</span></span></div>`).join('')}
    <div class="actions">
      <button class="btn primary" id="ore-back">BACK TO THE BENCH</button>
      <button class="btn" id="m-close">OUT</button>
    </div>`, { wide: true });
  m.querySelector('#m-close').onclick = closeModal;
  m.querySelector('#ore-back').onclick = () => drawSmith(back);
}

/* The upgrade. forge.upgrade() checks the quote before it touches the bag, so a
 * refusal cannot have spent anything — and the screen is redrawn from the same
 * state either way, so the player can see that for themselves rather than being
 * told it. */
export async function doForge(bladeId, btn) {
  btn.disabled = true;
  btn.textContent = 'SHE IS WORKING…';
  let r;
  try {
    r = await api.forgeUpgrade(bladeId);
  } catch (e) {
    btn.disabled = false;
    toast('THE BENCH IS SHUT', e.message, 'red');
    return;
  }
  if (r.error) {
    toast('SHE DECLINES', r.message
      || (r.error === 'gold' ? `${r.gold_short} gold short.`
          : r.error === 'metal' ? 'Not enough metal.'
          : r.error === 'at_top' ? 'There is no rung ten.'
          : String(r.error)), 'red');
    drawSmith(r.smith || r);
    return;
  }
  audio.sfx('levelup');
  await refresh();
  showForged(r);
}

/* What a rung landing looks like. Three things changed at once and Vess names
 * all three, because the player is about to look at the sprite. */
export function showForged(r) {
  const m = modal(`
    <h2 style="color:var(--gold-hi)">${r.rung.name.toUpperCase()} — RUNG ${r.tier}</h2>
    <div class="grid2">
      <div class="frame" style="padding:14px">
        <div class="forge-anvil" id="forged-art"></div>
      </div>
      <div class="frame" style="padding:14px">
        ${(r.lines || []).map(l => `<p class="small">${l}</p>`).join('')}
        <div class="section-title">WHAT IT DOES NOW</div>
        ${(r.changes.power.new || []).map(t =>
          `<p class="small" style="color:var(--green)">+ ${t}</p>`).join('')}
        ${(r.changes.power.grown || []).map(t =>
          `<p class="small" style="color:var(--blue)">↑ ${t}</p>`).join('')}
        <div class="section-title">${r.changes.technique.name} ·
          ${r.changes.technique.rank[1]}</div>
        <p class="small">${r.changes.technique.text}</p>
        <p class="small muted">Paid: ${Object.entries(r.spent).map(([id, n]) =>
          `${n} ${id.replace(/_/g, ' ')}`).join(', ')} · ${r.gold_spent} gold.
          ${r.gold} gold left.</p>
      </div>
    </div>
    <div class="actions">
      <button class="btn primary" id="f-back">BACK TO THE BENCH</button>
      <button class="btn" id="m-close">OUT INTO THE WORLD</button>
    </div>`, { wide: true });
  const art = m.querySelector('#forged-art');
  if (art && r.item) art.appendChild(itemIcon(r.item, 192));
  m.querySelector('#m-close').onclick = closeModal;
  m.querySelector('#f-back').onclick = () => showSmith();
  toast('FORGED', `${r.rung.name} — rung ${r.tier}.`, 'gold');
}

export function slotWhen(seconds) {
  if (!seconds) return '';
  const d = new Date(seconds * 1000);
  return d.toLocaleString(undefined,
    { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function slotBytes(n) {
  if (!n) return '';
  return n > 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`;
}

/* A slot the client must not offer to load. `ok:false` is the server's verdict
 * when it has one; an empty slot has nothing to load and a corrupt one has
 * something that will not decode. Both are shown, both say why. */
export function slotBroken(row) {
  if (row.ok === false && !row.empty) return true;
  return !!row.status && !['ok', 'empty', 'unchecked'].includes(row.status);
}

export async function paintSaves() {
  panel('SAVES', `
    <p class="small">Sixteen slots: manual, automatic and one undo. Autosaves are
    written for you after a region, a boss and a turned-in quest. Nothing here
    overwrites anything without asking first.</p>
    <div id="saves-head" class="row" style="flex-wrap:wrap;margin-bottom:10px"></div>
    <div id="saves-body"><p class="small muted">Reading the slots…</p></div>`);

  let payload;
  try {
    payload = await api.saves();
  } catch (e) {
    // The player may have walked to another screen while this was in flight.
    // Writing into a node that is no longer in the document throws; say nothing.
    if ($('#saves-body')) {
      $('#saves-body').innerHTML = `<p class="small" style="color:var(--red)">
        The slots could not be read — ${e.message}</p>`;
    }
    return;
  }
  if (!$('#saves-body')) return;
  if (payload.error) {
    $('#saves-body').innerHTML = `<p class="small" style="color:var(--red)">
      ${payload.message || payload.error}</p>`;
    return;
  }

  const head = $('#saves-head');
  head.innerHTML = '';
  const undo = el('button', 'btn small', 'UNDO THE LAST LOAD');
  undo.disabled = !payload.undo_available;
  undo.title = payload.undo_available
    ? 'Puts back the game that was running before the last load.'
    : 'Nothing has been loaded over, so there is nothing to put back.';
  undo.onclick = () => confirmThen('UNDO THE LAST LOAD',
    'This puts back the game that was running immediately before the last load. '
    + 'The game you are in now is the one that goes away.', 'PUT IT BACK',
    async () => {
      let r;
      try {
        r = await api.undoLoad();
      } catch (e) { toast('NOT UNDONE', e.message, 'red'); return; }
      if (r.error) { toast('NOT UNDONE', r.message || r.error, 'red'); return; }
      audio.sfx('unlock');
      await refresh();
      toast('PUT BACK', 'The previous game is running again.', 'green');
      loadRegion(G.state.player.region);
      returnToWorld();
    });
  const imp = el('button', 'btn small', 'IMPORT A FILE INTO A SLOT');
  imp.onclick = () => importIntoSlot();
  head.append(undo, imp);

  const body = $('#saves-body');
  body.innerHTML = '';
  const kinds = [['manual', 'YOUR SLOTS'], ['auto', 'AUTOSAVES'], ['undo', 'UNDO']];
  for (const [kind, label] of kinds) {
    const rows = (payload.slots || []).filter(r => r.kind === kind);
    if (!rows.length) continue;
    const frame = el('div', 'frame');
    frame.style.cssText = 'padding:14px;margin-bottom:12px';
    frame.appendChild(el('div', 'section-title', label));
    if (kind === 'auto') {
      frame.appendChild(el('div', 'muted small',
        'Written by the game, oldest overwritten first. You can load one; you '
        + 'cannot save into one.'));
    }
    for (const row of rows) frame.appendChild(slotRow(row));
    body.appendChild(frame);
  }
}

export function slotRow(row) {
  const broken = slotBroken(row);
  const sum = row.summary || {};
  // .locked is for content the player cannot act on. An empty slot is the one
  // they can act on most — it is where a save goes — so only a broken one dims.
  const node = el('div', `list-item ${broken ? 'broken' : ''} ${
    row.empty ? 'slot-empty' : ''}`);
  node.style.cursor = 'default';
  // The server writes `message` for exactly this: a slot that cannot be loaded
  // says so on hover rather than being quietly removed from the list.
  if (row.message) node.title = row.message;
  node.innerHTML = `
    <span class="t">${row.name || row.slot_id}
      ${row.empty ? '<span class="tag">EMPTY</span>' : ''}
      ${broken ? `<span class="tag red">${(row.status || 'unreadable').toUpperCase()}</span>` : ''}
      ${row.reason_label ? `<span class="tag violet">${row.reason_label}</span>` : ''}</span>
    <span class="d">${row.empty
      ? 'Nothing saved here.'
      : `LV ${sum.level} ${sum.title || ''} · ${sum.chapter_title || ''}<br>
         <span class="muted small">${sum.region || ''} · ${sum.playtime || ''} played ·
         ${sum.solved || 0} cleared · ${sum.bosses_cleared || 0} boss(es) ·
         readiness ${sum.readiness || 0}%<br>
         ${slotWhen(row.created_at)}${row.bytes ? ' · ' + slotBytes(row.bytes) : ''}
         ${sum.in_encounter ? ' · saved mid-encounter' : ''}</span>`}
      ${broken && row.message ? `<br><span class="tag red">WILL NOT LOAD</span>
        <span class="muted small">${row.message}</span>` : ''}
    </span>`;

  const actions = el('div', 'row');
  actions.style.cssText = 'margin-top:8px;flex-wrap:wrap';

  if (!row.empty && !broken) {
    const load = el('button', 'btn small primary', 'LOAD');
    load.onclick = () => confirmThen(`LOAD ${(row.name || row.slot_id).toUpperCase()}`,
      'The game you are playing right now is replaced by this one. It is kept '
      + 'in the undo slot, so this is reversible exactly once.', 'LOAD IT',
      async () => {
        let r;
        try {
          r = await api.loadSlot(row.slot_id);
        } catch (e) { toast('NOT LOADED', e.message, 'red'); return; }
        if (r.error === 'sealed') { toast(sealedTitle(r), r.message, 'red'); return; }
        if (r.error) { toast('NOT LOADED', r.message || r.error, 'red'); return; }
        audio.sfx('unlock');
        await refresh();
        toast('LOADED', `${row.name} is running. UNDO is available.`, 'green');
        // A load can happen with an encounter still open behind the panel.
        // returnToWorld tears that down; show('world') would only hide it.
        loadRegion(G.state.player.region);
        returnToWorld();
      });
    actions.appendChild(load);
  }

  if (row.kind === 'manual') {
    const save = el('button', 'btn small good', row.empty ? 'SAVE HERE' : 'OVERWRITE');
    save.onclick = () => {
      const write = async (name) => {
        let r;
        try {
          r = await api.saveSlot(row.ordinal, name, '');
        } catch (e) { toast('NOT SAVED', e.message, 'red'); return; }
        if (r.error) { toast('NOT SAVED', r.message || r.error, 'red'); return; }
        audio.sfx('select');
        toast('SAVED', `${name || row.name} written.`, 'green');
        paintSaves();
      };
      if (row.empty) { askName('SAVE HERE', row.name, write); return; }
      confirmThen(`OVERWRITE ${(row.name || row.slot_id).toUpperCase()}`,
        'What is in this slot goes away and cannot be recovered. The undo slot '
        + 'only ever holds the game you loaded over, never a save you replaced.',
        'OVERWRITE IT', () => askName('NAME THIS SAVE', row.name, write));
    };
    actions.appendChild(save);
  }

  if (!row.empty) {
    const rename = el('button', 'btn small', 'RENAME');
    rename.onclick = () => askName('RENAME', row.name, async (name) => {
      if (!name) return;
      let r;
      try {
        r = await api.renameSlot(row.slot_id, name);
      } catch (e) { toast('NOT RENAMED', e.message, 'red'); return; }
      if (r.error) { toast('NOT RENAMED', r.message || r.error, 'red'); return; }
      paintSaves();
    });
    const exp = el('button', 'btn small', 'EXPORT');
    exp.onclick = async () => {
      let r;
      try {
        r = await api.exportSlot(row.slot_id);
      } catch (e) { toast('NOT EXPORTED', e.message, 'red'); return; }
      if (r.error) { toast('NOT EXPORTED', r.message || r.error, 'red'); return; }
      const blob = new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `gauntlet-${row.slot_id.replace(':', '-')}.json`;
      a.click();
      // The object URL holds the whole envelope in memory until it is revoked.
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('EXPORTED', `${a.download} written to your Downloads.`, 'green');
    };
    const del = el('button', 'btn small danger', 'DELETE');
    del.onclick = () => confirmThen(`DELETE ${(row.name || row.slot_id).toUpperCase()}`,
      'This save is gone for good. There is no undo for a delete — undo only '
      + 'ever holds the game you loaded over.', 'DELETE IT', async () => {
        let r;
        try {
          r = await api.deleteSlot(row.slot_id);
        } catch (e) { toast('NOT DELETED', e.message, 'red'); return; }
        if (r.error) { toast('NOT DELETED', r.message || r.error, 'red'); return; }
        audio.sfx('fail');
        paintSaves();
      });
    actions.append(rename, exp, del);
  }

  if (actions.children.length) node.appendChild(actions);
  return node;
}

/* One shape for every destructive press: what it does, what it costs, and a
 * way out that is the default. */
export function confirmThen(title, body, verb, fn) {
  const m = modal(`<h2>${title}</h2><p>${body}</p>
    <div class="actions">
      <button class="btn danger" id="cf-yes">${verb}</button>
      <button class="btn primary" id="cf-no">NEVER MIND</button>
    </div>`);
  m.querySelector('#cf-no').onclick = closeModal;
  m.querySelector('#cf-yes').onclick = () => { closeModal(); fn(); };
}

export function askName(title, value, fn) {
  const m = modal(`<h2>${title}</h2>
    <input id="nm-in" class="explain" style="min-height:auto;height:44px"
      value="${(value || '').replace(/"/g, '&quot;')}" maxlength="60">
    <div class="actions">
      <button class="btn primary" id="nm-ok">CONFIRM</button>
      <button class="btn" id="nm-no">CANCEL</button>
    </div>`);
  const input = m.querySelector('#nm-in');
  input.focus();
  input.select();
  const go = () => { const v = input.value.trim(); closeModal(); fn(v); };
  m.querySelector('#nm-ok').onclick = go;
  m.querySelector('#nm-no').onclick = closeModal;
  input.onkeydown = (e) => { if (e.key === 'Enter') go(); };
}

export function importIntoSlot() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json';
  input.onchange = async () => {
    let payload;
    try {
      payload = JSON.parse(await input.files[0].text());
    } catch (e) {
      toast('NOT A SAVE FILE', 'That file is not readable JSON.', 'red');
      return;
    }
    askName('IMPORT INTO WHICH SLOT? (1-8)', '1', async (ordinal) => {
      const n = Number(ordinal);
      if (!Number.isInteger(n) || n < 1) {
        toast('NOT IMPORTED', 'That is not a slot number.', 'red');
        return;
      }
      let r;
      try {
        r = await api.importSlot(payload, n, '');
      } catch (e) { toast('IMPORT REFUSED', e.message, 'red'); return; }
      if (r.error) { toast('IMPORT REFUSED', r.message || r.error, 'red'); return; }
      toast('IMPORTED', `Written into slot ${n}. Load it when you want it.`, 'green');
      paintSaves();
    });
  };
  input.click();
}
