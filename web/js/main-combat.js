/* The panels round an old-style fight: the bars, the tactics, the approach, the vision.
 *
 * Cut out of main.js, which still owns the state and the flow. The two import
 * each other: nothing in here runs until main.js has finished loading. */
import * as uikit from './uikit.js';
import * as traceui from './traceui.js';
import { api } from './api.js';
import { audio } from './audio.js';
import { hasViz, Visualiser } from './viz.js';
import {
  $, G, capSealed, drafts, el, ensureAlarm, ensureForgeStyle, hideCombatHud,
  markdownish, paintBelt, refresh, setTab, toast, wheelElement, wheelMatchup,
  wheelStatus,
} from './main.js';

/* Everything below builds title= attributes out of prose that comes from
 * elements.py, potions.py and bestiary.py. None of it is player input, but a
 * module author writing an apostrophe or a quote in a blurb should not be able
 * to break a tooltip, so it goes through here rather than being trusted. */
export function attr(text) {
  return String(text === undefined || text === null ? '' : text)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function wheelSpecial(id) {
  const w = G.wheel || {};
  return (w.specials || []).find(sp => sp.id === id) || null;
}

export function ensureCombatStyle() {
  if (document.getElementById('combat-style')) return;
  const node = document.createElement('style');
  node.id = 'combat-style';
  node.textContent = `
/* max-height, because this strip's height is otherwise UNBOUNDED: it grows with
   the enemy's statuses, the belt and the turn rule, and every pixel of it comes
   straight off the editor below. Measured at 1024x640 it ran 153px at text
   scale 1 and 210px at 1.5, on a fight with nothing much in it. 22vh is a fifth
   of the screen and the rest scrolls inside itself. */
#combat-hud {
  flex: 0 0 auto; display: none; gap: 8px;
  padding: 6px 14px; background: var(--panel-2);
  border-bottom: 3px solid var(--line); flex-direction: column;
  max-height: 22vh; overflow-y: auto;
}
#combat-hud.on { display: flex; }
.chud-top { display: flex; gap: 12px; align-items: stretch; }
.chud-side { flex: 1 1 0; min-width: 0; }
.chud-side.them { text-align: right; }
.chud-name {
  font-family: 'Press Start 2P', monospace; font-size: calc(13px * var(--scale));
  color: var(--ink-dim); margin-bottom: 5px; letter-spacing: 1px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.chud-el {
  display: inline-block; padding: 1px 5px; margin-left: 6px;
  border: 1px solid currentColor; font-size: calc(13px * var(--scale));
}
.chud-bar { display: flex; align-items: center; gap: 6px; margin-bottom: 3px; }
.chud-side.them .chud-bar { flex-direction: row-reverse; }
.chud-bar .lb {
  flex: 0 0 30px; font-family: 'Press Start 2P', monospace;
  font-size: calc(13px * var(--scale)); color: var(--ink-faint);
}
.chud-bar .bar { flex: 1 1 auto; height: 10px; }
.chud-bar .vv {
  flex: 0 0 62px; font-size: calc(13px * var(--scale)); color: var(--ink-dim);
  text-align: right; font-variant-numeric: tabular-nums;
}
.chud-side.them .chud-bar .vv { text-align: left; }
.bar.focus > i { background: linear-gradient(90deg,#5a4f95,#a89aff); }
/* The mark on the enemy's focus bar is where its cheapest special becomes
   affordable. A gauge filling toward nothing in particular teaches nothing;
   a gauge filling toward a line teaches the player to watch it. */
.chud-bar .bar .mk {
  position: absolute; top: -2px; bottom: -2px; width: 2px;
  background: var(--gold-hi); opacity: .85;
}
.chud-stats { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.chud-side.them .chud-stats { justify-content: flex-end; }
.chud-stat {
  display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px;
  border: 1px solid currentColor; font-size: calc(13px * var(--scale));
  cursor: help;
}
.chud-stat b { font-variant-numeric: tabular-nums; }
.chud-turn {
  flex: 0 0 148px; text-align: center; border-left: 2px solid var(--line);
  border-right: 2px solid var(--line); padding: 0 10px;
}
.chud-turn .tn {
  font-family: 'Press Start 2P', monospace; font-size: calc(15px * var(--scale));
  color: var(--gold-hi);
}
.chud-turn .tw {
  font-family: 'Press Start 2P', monospace; font-size: calc(13px * var(--scale));
  color: var(--green); margin-top: 5px; letter-spacing: 1px;
}
.chud-turn .tm {
  font-size: calc(13px * var(--scale)); margin-top: 5px; line-height: 1.5;
}
.chud-said {
  border-left: 3px solid var(--orange); background: var(--panel);
  padding: 5px 9px; font-size: calc(14px * var(--scale));
  color: var(--ink-dim); line-height: 1.6;
}
.chud-said b { color: var(--orange); }
.chud-belt { display: flex; gap: 6px; align-items: stretch; flex-wrap: wrap; }
.potion {
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  min-width: 74px; padding: 5px 7px; background: var(--panel);
  border: 2px solid var(--line); cursor: pointer; color: var(--ink-dim);
  font-size: calc(13px * var(--scale)); line-height: 1.4; text-align: center;
}
.potion:hover:not(.off) { border-color: var(--line-hi); background: var(--panel-3); }
.potion .pn {
  font-family: 'Press Start 2P', monospace; font-size: calc(13px * var(--scale));
  letter-spacing: .5px;
}
.potion .pv { font-size: calc(13px * var(--scale)); }
.potion .ph { color: var(--gold-hi); font-variant-numeric: tabular-nums; }
.potion.off { opacity: .42; cursor: not-allowed; }
/* The belt and the turn rule used to be two stacked rows in a strip that was
 * already taking two hundred pixels off the top of the editor. They are short
 * and the screen is wide: one row, potions left, rule right. */
.chud-foot { display: flex; gap: 16px; align-items: flex-start; }
.chud-foot .chud-belt { flex: 0 1 auto; }
.chud-foot .chud-rule { flex: 1 1 0; min-width: 0; align-self: center; }
.chud-rule {
  font-size: calc(13px * var(--scale)); color: var(--ink-faint);
  font-style: italic; line-height: 1.6;
}
.chud-rule b { color: var(--green); font-style: normal; }
.chud-empty { font-size: calc(13px * var(--scale)); color: var(--ink-faint); }
`;
  document.head.appendChild(node);
}

/* Built here rather than in index.html because it belongs to the fight and not
 * to the page: every screen that is not a battle hides it, and a node that only
 * one screen uses is a node that screen should own. */
export function ensureCombatHud() {
  ensureCombatStyle();
  let node = $('#combat-hud');
  if (node) return node;
  node = el('div', '');
  node.id = 'combat-hud';
  node.innerHTML = `
    <div class="chud-top">
      <div class="chud-side you">
        <div class="chud-name" id="chud-you-name">YOU</div>
        <div class="chud-bar"><span class="lb">HP</span>
          <div class="bar hp"><i id="chud-you-hp" style="width:100%"></i></div>
          <span class="vv" id="chud-you-hp-v">—</span></div>
        <div class="chud-bar"><span class="lb">FOCUS</span>
          <div class="bar focus"><i id="chud-you-fp" style="width:100%"></i></div>
          <span class="vv" id="chud-you-fp-v">—</span></div>
        <div class="chud-stats" id="chud-you-stats"></div>
      </div>
      <div class="chud-turn">
        <div class="tn" id="chud-turn-n">TURN 1</div>
        <div class="tw" id="chud-turn-w">YOURS</div>
        <div class="tm" id="chud-match"></div>
      </div>
      <div class="chud-side them">
        <div class="chud-name" id="chud-them-name">—</div>
        <div class="chud-bar"><span class="lb">HP</span>
          <div class="bar hp"><i id="chud-them-hp" style="width:100%"></i></div>
          <span class="vv" id="chud-them-hp-v">—</span></div>
        <div class="chud-bar"><span class="lb">FOCUS</span>
          <div class="bar focus"><i id="chud-them-fp" style="width:0%"></i></div>
          <span class="vv" id="chud-them-fp-v">—</span></div>
        <div class="chud-stats" id="chud-them-stats"></div>
      </div>
    </div>
    <div class="chud-said" id="chud-said" style="display:none"></div>
    <div class="chud-foot">
      <div class="chud-belt" id="chud-belt"></div>
      <div class="chud-rule" id="chud-rule"></div>
    </div>`;
  const main = $('#battle-main');
  main.parentNode.insertBefore(node, main);
  return node;
}

/* One status, with the turns it has left. The name, the duration and the
 * sentence under it are elements.py's; this adds nothing to them. */
export function statusChip(row) {
  const spec = wheelStatus(row.id) || {};
  const art = wheelElement(spec.element) || {};
  const colour = art.colour || 'var(--ink-dim)';
  const stacks = (row.stacks || 1) > 1 ? ` ×${row.stacks}` : '';
  const title = spec.blurb
    ? `${spec.name} — ${spec.blurb} ${row.turns} turn(s) left.`
    : `${row.id} · ${row.turns} turn(s) left`;
  return `<span class="chud-stat" style="color:${colour}" title="${attr(title)}">
    ${(spec.name || row.id).toUpperCase()}${stacks} <b>${row.turns}</b></span>`;
}

/* The single fact the player has to be able to read off this strip: how much of
 * the fight is their element's doing. The label is the server's word for the
 * matchup — elements.MATCHUP_LABEL — and the multiplier is its own number. */
export function matchupHtml(elt, sealed) {
  if (!elt) return '';
  const mine = wheelElement(elt.player);
  const theirs = elt.enemy ? wheelElement(elt.enemy) : null;
  const kind = elt.matchup || '';
  const m = wheelMatchup(kind);
  if (!theirs || !theirs.id) {
    // Two different silences again. Under the seal the element is still there
    // and still multiplying — the reading is what was taken, not the mechanic —
    // and saying "nothing here to read" instead would be the interface telling
    // the player the fight got simpler when it did not.
    if (sealed) {
      return '<span class="muted">It is made of something. You are not being '
        + 'told what, and it still counts.</span>';
    }
    return `<span class="muted">${mine && mine.id
      ? `${mine.name} · nothing here to read` : 'no element'}</span>`;
  }
  const colour = m && (kind === 'OPPOSED' ? 'var(--green)'
    : kind === 'SAME' ? 'var(--red)'
    : kind === 'SECONDARY' ? 'var(--blue)'
    : kind === 'WEAK_INTO' ? 'var(--orange)' : 'var(--ink-dim)');
  return `<span style="color:${mine.colour}">${mine.rune || ''} ${mine.name}</span>
    <span class="muted"> into </span>
    <span style="color:${theirs.colour}">${theirs.rune || ''} ${theirs.name}</span>
    <br><span style="color:${colour}">${m ? m.label.toUpperCase() : kind}
    ${m ? `×${m.multiplier.toFixed(2)}` : ''}</span>`;
}

/* Normalise the two payload shapes into one. An encounter payload and the
 * result of a graded submission carry the same keys for all of this — the
 * engine ships `turn`, `statuses`, `enemy_statuses`, `enemy_vitals`, `element`
 * and `pouch` on both — which is what lets one painter serve the whole fight. */
export function paintCombatHud(view) {
  if (!view) { hideCombatHud(); return; }
  const node = ensureCombatHud();
  node.classList.add('on');
  G.hud = view;

  const p = (G.state && G.state.player) || {};
  const hp = Math.max(0, p.stamina || 0), hpMax = Math.max(1, p.stamina_max || 1);
  const fp = Math.max(0, p.mana || 0), fpMax = Math.max(1, p.mana_max || 1);
  const elt = view.element || {};
  const mine = wheelElement(elt.player);

  $('#chud-you-name').innerHTML = `YOU${mine && mine.id
    ? `<span class="chud-el" style="color:${mine.colour}">${mine.rune || ''} ${
        mine.name.toUpperCase()}</span>` : ''}`;
  $('#chud-you-hp').style.width = `${(hp / hpMax) * 100}%`;
  $('#chud-you-hp-v').textContent = `${hp} / ${hpMax}`;
  $('#chud-you-fp').style.width = `${(fp / fpMax) * 100}%`;
  $('#chud-you-fp-v').textContent = `${fp} / ${fpMax}`;
  $('#chud-you-stats').innerHTML = (view.statuses || []).map(statusChip).join('')
    || '<span class="chud-empty">nothing on you</span>';

  // THEM. `enemy_vitals` is bestiary.vitals(): a real health pool and a real
  // focus pool, which are what the fight looks like — neither is sealed, because
  // neither is a reading of the answer. The element beside the name IS sealed,
  // and the engine has already emptied it when it is.
  const v = view.enemy_vitals || {};
  // An empty element means one of two different things and they must not read
  // alike: either this creature is not made of anything — five of the seventeen
  // regions are neutral on purpose — or the run is measured and the reading has
  // been taken away. The engine empties the field in both cases; the seal is
  // what tells them apart.
  const theirs = elt.enemy ? wheelElement(elt.enemy)
    : (view.sealed_element ? null : ((G.wheel || {}).neutral || null));
  const ehp = Math.max(0, v.hp || 0), ehpMax = Math.max(1, v.hp_max || 1);
  const efp = Math.max(0, v.focus || 0), efpMax = Math.max(1, v.focus_max || 1);
  const name = (view.enemy_name || 'IT').toUpperCase();
  $('#chud-them-name').innerHTML = `${name}${theirs
    ? `<span class="chud-el" style="color:${theirs.colour}">${theirs.rune || ''} ${
        theirs.name.toUpperCase()}</span>`
    : '<span class="chud-el" style="color:var(--ink-faint)" title="A measured '
      + 'run is not given readings. It still has an element and it still '
      + 'multiplies; you are simply not told which.">? UNREADABLE</span>'}`;
  $('#chud-them-hp').style.width = `${(ehp / ehpMax) * 100}%`;
  $('#chud-them-hp-v').textContent = `${ehp} / ${ehpMax}`;
  // A fight whose other side has no focus pool — an incantation field is names
  // rather than a creature — says so rather than drawing an empty gauge and
  // letting the player wonder what is meant to fill it.
  const hasFocus = !!v.focus_max;
  $('#chud-them-fp').style.width = hasFocus ? `${(efp / efpMax) * 100}%` : '0%';
  $('#chud-them-fp-v').textContent = hasFocus ? `${efp} / ${efpMax}` : '—';
  // What it is saving up for, and the line on the gauge where it can afford it.
  // bestiary.take_turn will not always fire once it can — an enemy that always
  // spent would be a metronome, and a metronome is something the player stops
  // reading — so this is a warning rather than a countdown, which is the
  // honest way to draw it.
  const specials = (v.specials || []).map(wheelSpecial).filter(Boolean)
    .sort((a, b) => a.cost - b.cost);
  const saving = specials.find(sp => sp.cost > efp) || specials[0] || null;
  const mark = $('#chud-them-fp').parentNode;
  const oldMark = mark.querySelector('.mk');
  if (oldMark) oldMark.remove();
  if (saving && hasFocus && saving.cost <= efpMax) {
    const pin = el('span', 'mk');
    pin.style.left = `${(saving.cost / efpMax) * 100}%`;
    pin.title = `${saving.name} costs ${saving.cost} focus.`;
    mark.appendChild(pin);
  }
  $('#chud-them-stats').innerHTML =
    ((view.enemy_statuses || []).map(statusChip).join('')
      || '<span class="chud-empty">nothing on it</span>')
    + (saving ? `<span class="chud-stat" style="color:${
        (wheelElement(saving.element) || {}).colour || 'var(--gold-hi)'}"
        title="${attr(saving.line.replace('{who}', name) + ' ' + saving.why)}">${
        efp >= saving.cost ? 'CAN AFFORD' : 'SAVING FOR'} ${
        saving.name.toUpperCase()} <b>${saving.cost}</b></span>` : '');

  // `turn` is already the CURRENT turn on both payloads — Encounter.turn starts
  // at one and potions.cast_resolved is the only thing that moves it. The
  // pouch's own copy is preferred because it is the counter the belt's one-per-
  // turn rule is measured against, and those two must never disagree on screen.
  $('#chud-turn-n').textContent =
    `TURN ${(view.pouch || {}).turn || view.turn || 1}`;
  // Whose turn it is, and it is almost always the player's: the enemy acts once,
  // in response to a missed cast, and then the turn comes straight back. Saying
  // so is how a player learns that the fight waits for them and the clock does
  // not — which is the difference between pressure and panic.
  const drunk = (view.pouch || {}).may_drink === false;
  $('#chud-turn-w').textContent = view.theirs ? 'THEIRS' : 'YOURS — CAST';
  $('#chud-turn-w').style.color = view.theirs ? 'var(--orange)' : 'var(--green)';
  $('#chud-match').innerHTML = matchupHtml(elt, view.sealed_element);

  // What the enemy just did. Without this a player watching their own bar drop
  // has no way to tell a special from a status from an ordinary swing, and
  // "it just kills me sometimes" is the review that follows.
  const said = $('#chud-said');
  const lines = view.said || [];
  if (lines.length) {
    said.style.display = '';
    said.innerHTML = lines.map(l => `<div>${l}</div>`).join('');
  } else {
    said.style.display = 'none';
    said.innerHTML = '';
  }

  // The alarm rides on the same repaint as the bars, because it is a reading of
  // the same number. `ensureAlarm` only reaches for the wire when the health it
  // was last told about is not the health on screen.
  ensureAlarm();

  paintBelt($('#chud-belt'), view.pouch);
  const pouch = view.pouch || {};
  $('#chud-rule').innerHTML = pouch.sealed
    ? 'The belt is sealed for this run. What you can survive is what you '
      + 'brought in your head.'
    : `<b>${pouch.rule || 'A draught is free. A second draught costs a cast.'}</b>
       ${drunk ? ' You have drunk this turn — the cast is still yours.'
               : ' Drinking does not spend your turn; only a graded cast does.'}
       ${(view.hazard && view.hazard.name)
         ? `<br>${view.hazard.name}: ${view.hazard.blurb}` : ''}`;
}

/* Who took it, in one line, for a panel that is still open but thinner. */
export function sealNote() {
  const label = (G.seal && G.seal.label) || '';
  return label ? `Sealed by ${label.toUpperCase()}.`
               : 'Sealed for this encounter.';
}

/* The TACTICS panel. This is where the game stops being a quiz: you read the
 * enemy, decide which boundary it is hiding, and spend a probe to find out
 * whether your model of the spec is actually right. */
export function paintTactics(body) {
  if (G.encounter.mode === 'interview') {
    body.appendChild(el('div', 'frame', `<div style="padding:14px;line-height:1.7">
      <b style="color:var(--red)">SEALED.</b><br><br>
      Probes, items and gear effects are all withheld in Timed Practical Mode — the
      forged blade among them, technique and all. The practical measures what you can
      do without assistance.</div>`));
    return;
  }

  const t = G.encounter.tactics || {};
  const charges = G.probeCharges !== undefined
    ? G.probeCharges : (G.encounter.probe_charges || 0);

  body.appendChild(el('div', 'muted small', t.advice || ''));

  // The blade in your hand, and what its technique is buying you in THIS fight.
  // It is stated here rather than only on the gear screen because this is the
  // panel a player reads while deciding how to open, and a technique that
  // changes how you engage is no use if you find out about it afterwards.
  const blade = (G.state && G.state.forge) || {};
  if (blade.tier && blade.technique) {
    ensureForgeStyle();
    body.appendChild(el('div', 'section-title', 'YOUR BLADE'));
    body.appendChild(el('div', 'frame', `<div style="padding:10px">
      <div class="forge-tech">${blade.technique.rank}</div>
      <div class="small" style="color:var(--green);line-height:1.6">
        ${blade.technique.text}</div>
      <div class="small muted" style="margin-top:6px">${
        (blade.item && blade.item.name) || ''} · rung ${blade.tier} of 9.
        It changes what you can ask and how long you have. It does not know the
        answer and never will.</div></div>`));
  }

  body.appendChild(el('div', 'section-title', 'WHAT IT GUARDS'));
  if (!(t.weaknesses || []).length) {
    body.appendChild(el('div', 'muted small',
      'No hidden boundaries here. Clean fluency wins this one.'));
  }
  for (const w of t.weaknesses || []) {
    body.appendChild(el('div', `weakness ${w.exposed ? 'exposed' : ''}`,
      `<span class="wi" style="color:${w.colour}">${w.icon}</span>
       <div class="grow">
         <div class="wn" style="color:${w.colour}">${w.name.toUpperCase()}
           ${w.exposed ? '<span style="color:var(--gold-hi)"> — EXPOSED</span>' : ''}</div>
         <div class="wt">${w.exposed ? w.teach : w.tell}</div>
       </div>`));
  }

  if ((t.resistances || []).length) {
    body.appendChild(el('div', 'section-title', 'WHAT IT RESISTS'));
    for (const r of t.resistances) {
      body.appendChild(el('div', 'weakness',
        `<span class="wi" style="color:${r.colour}">${r.icon}</span>
         <div class="grow"><div class="wn" style="color:${r.colour}">${r.name.toUpperCase()}</div>
         <div class="wt">${r.teach}</div></div>`));
    }
  }

  body.appendChild(el('div', 'section-title', 'PROBE'));
  const charge = el('div', 'probe-charges', `◈ ${charges} charge(s)`);
  body.appendChild(charge);
  body.appendChild(el('div', 'muted small',
    'Assert what the CORRECT answer is on an input you choose. Right, and you expose '
    + 'the weakness — passing its hidden trial then strikes critically for bonus XP '
    + 'and better loot. Wrong, and you have caught a flawed mental model before '
    + 'spending twenty minutes on it.'));

  const box = el('div', 'probe-box');
  const sig = (G.problem.entry && G.problem.entry.signature) || '';
  const argsInput = el('input');
  argsInput.placeholder = `arguments as JSON array — e.g. [[3, 3], 6]`;
  const expInput = el('input');
  expInput.placeholder = 'the answer YOU claim is correct — e.g. [0, 1]';
  box.appendChild(el('div', 'small muted', `signature: <code>${sig}</code>`));
  box.append(argsInput, expInput);

  const quick = el('div', 'row');
  quick.style.flexWrap = 'wrap';
  quick.style.marginBottom = '6px';
  for (const [label, argsHint] of [['empty', '[[], 0]'], ['single', '[[1], 1]'],
    ['duplicates', '[[3, 3], 6]'], ['negatives', '[[-1, -2], -3]'],
    ['all same', '[[2, 2, 2], 4]']]) {
    const b = el('button', 'btn small', label);
    b.onclick = () => { argsInput.value = argsHint; argsInput.focus(); };
    quick.appendChild(b);
  }
  box.appendChild(quick);

  const go = el('button', 'btn primary', 'PROBE ◈');
  go.onclick = async () => {
    let args, expected;
    try {
      args = JSON.parse(argsInput.value);
      expected = JSON.parse(expInput.value);
    } catch (err) {
      toast('MALFORMED PROBE', 'Both fields must be valid JSON.', 'red');
      return;
    }
    go.disabled = true;
    let r;
    try {
      r = await api.probe(args, expected);
    } catch (err) {
      go.disabled = false;   // never leave the player holding a dead button
      toast('PROBE FAILED', err.message, 'red');
      return;
    }
    go.disabled = false;
    if (r.error) {
      toast('PROBE FAILED', r.message || r.error, 'red');
      return;
    }
    G.probeCharges = r.charges_left;
    if (r.correct) {
      audio.sfx(r.weakness_hit ? 'crit' : 'select');
      if (r.weakness_hit) {
        G.encounter.tactics = r.brief;
        G.encounter.enemy = r.enemy;
        toast('WEAKNESS EXPOSED', r.message, 'green');
        setTab('tactics');
        return;
      }
    } else {
      audio.sfx('fail');
    }
    const out = el('div', 'spell-body',
      markdownish(r.message) + (r.true_value
        ? `<pre>the true answer was: ${r.true_value}</pre>` : ''));
    box.appendChild(out);
    charge.textContent = `◈ ${r.charges_left} charge(s)`;
  };
  box.appendChild(go);
  body.appendChild(box);

  // consumables
  const loadout = G.encounter.loadout || {};
  if ((loadout.consumables || []).length) {
    body.appendChild(el('div', 'section-title', 'PACK'));
    for (const c of loadout.consumables) {
      const item = el('div', 'item-card',
        `<div class="grow"><div class="in" style="color:${
          (G.state.loadout.rarities[c.rarity] || {}).colour || '#e8c37d'}">
          ${c.name} ×${c.count}</div>
          <div class="ie">${c.blurb}</div></div>`);
      item.onclick = async () => {
        let r;
        try {
          r = await api.consumable(c.id);
        } catch (e) { toast('CANNOT USE', e.message, 'red'); return; }
        if (r.error) { toast('CANNOT USE', r.message || r.error, 'red'); return; }
        audio.sfx('spell');
        toast(r.name.toUpperCase(), r.applied.join(' · '), 'green');
        G.probeCharges = r.probe_charges;
        await refresh();
        G.encounter.loadout = G.state.loadout;
        setTab('tactics');
      };
      body.appendChild(item);
    }
  }
}

export function paintApproach(body) {
  body.appendChild(el('div', 'muted small',
    'Before you write: explain your approach, the structure you need, and its cost. '
    + 'Use the feedback as a communication self-check.'));
  const ta = el('textarea', 'explain');
  ta.placeholder = 'Explain your representation, the fact that stays true as the algorithm runs, an edge case, and time/space cost in terms of the input.';
  ta.maxLength = 4000;
  ta.setAttribute('aria-label', 'My approach and reasoning');
  ta.value = G.encounter.encounter.explanation || '';
  body.appendChild(ta);
  G.explainBox = ta;
  ta.oninput=()=>{G.encounter.encounter.explanation=ta.value;drafts.changed();};

  // The coach is a crutch with a rung on the ladder. Once a boss has taken it,
  // the button is gone in Adventure Mode too — the server refuses it either way.
  if (!capSealed('COACH')) {
    const btn = el('button', 'btn small', 'CHECK MY COMMUNICATION');
    btn.onclick = async () => {
      let r;
      try {
        r = await api.explain(ta.value);
      } catch (e) { toast('NOT SCORED', e.message, 'red'); return; }
      if (r.error) { toast('NOT SCORED', r.error, 'red'); return; }
      const out = el('div', 'frame', `<div style="padding:12px">
        <div class="pixel" style="color:var(--gold);font-size:11px">TOPIC COVERAGE ${r.score}%</div>
        <div style="margin:8px 0">${r.checks.map(c =>
          `<div class="gate ${c.passed ? 'pass' : 'fail'}">
             <span class="mark">${c.passed ? '✔' : '·'}</span>
             <span>${uikit.esc(c.label)} <span class="muted small">— ${uikit.esc(c.why)}</span>${c.evidence?`<blockquote>${uikit.esc(c.evidence)}</blockquote>`:""}<span class="muted small">${uikit.esc(c.status || "unverified").replaceAll("_", " ")}</span></span></div>`).join('')}</div>
        <div class="small" style="color:var(--violet)">${uikit.esc(r.verdict)}</div>
        <div class="small muted" style="margin-top:8px">${uikit.esc(r.model_answer)}</div>
      </div>`);
      body.appendChild(out);
      audio.sfx('select');
    };
    body.appendChild(btn);
  }

  if (capSealed('PATTERN')) {
    body.appendChild(el('div', 'muted small', sealNote()
      + ' Nothing here is labelled, so there is no family to call.'));
  } else {
    body.appendChild(el('div', 'section-title', 'PATTERN CALL'));
    body.appendChild(el('div', 'muted small',
      'Name the family before you implement. Recognition is scored separately.'));
    const families = ['HASH_MAP', 'SET', 'SLIDING_WINDOW', 'TWO_POINTER', 'STACK',
      'QUEUE', 'BFS', 'DFS', 'TREE', 'RECURSION', 'BINARY_SEARCH', 'MATRIX',
      'HEAP', 'PREFIX_SUM', 'SORTING', 'SIMULATION', 'DP', 'DESIGN', 'INTERVALS'];
    const wrap = el('div', 'row');
    wrap.style.flexWrap = 'wrap';
    for (const f of families) {
      const b = el('button', 'btn small', f.replace(/_/g, ' '));
      b.onclick = () => {
        G.declared = f;
        for (const x of wrap.children) x.classList.remove('primary');
        b.classList.add('primary');
        audio.sfx('select');
      };
      wrap.appendChild(b);
    }
    body.appendChild(wrap);
  }
}

export function paintVision(body) {
  if (G.encounter.mode === 'interview') {
    body.appendChild(el('div', 'muted', 'Sealed during Timed Practical Mode.'));
    return;
  }
  const visible=(G.problem.visible_tests || []).filter(row=>!row.hidden);
  if(['function','class_ops'].includes(G.problem.entry?.kind) && visible.length && !capSealed('COACH')){
    const section=el('section','trace-request');
    section.appendChild(el('h3','','TRACE MY PYTHON'));
    section.appendChild(el('p','muted','Run your current code on one public test. Step through real Python line events, local values and output. This is a coaching tool; it does not submit or grade a solution.'));
    const label=el('label','','Public test '),select=el('select');
    visible.forEach((row,index)=>{const option=el('option');option.value=index;option.textContent=row.name || `Public test ${index+1}`;select.appendChild(option);});
    label.appendChild(select);section.appendChild(label);
    const button=el('button','btn small','TRACE CURRENT CODE'),out=el('div');
    section.append(button,out);body.appendChild(section);
    button.onclick=async()=>{
      button.disabled=true;out.textContent='Running the selected public test…';
      if(G.trace){G.trace.destroy();G.trace=null;}
      const encounter=G.encounter;
      try{
        const result=await api.trace(G.editor.value,Number(select.value));
        if(!out.isConnected||G.encounter!==encounter)return;
        if(result.error)throw new Error(result.message||result.error);
        out.replaceChildren();
        G.trace=traceui.mount(out,result);
      }catch(error){if(out.isConnected)out.textContent=error.message;}
      finally{if(button.isConnected)button.disabled=false;}
    };
  }
  body.appendChild(el('h3','','CONCEPT DEMONSTRATION'));
  body.appendChild(el('p','muted','The animation below uses an authored example to explain the pattern. It is separate from your program trace above.'));
  const kind = (G.problem.visualization && G.problem.visualization.type)
    || G.problem.pattern.toLowerCase();
  if (!hasViz(kind)) {
    body.appendChild(el('div', 'muted small',
      'No animation for this family yet — the Grimoire entry still applies.'));
    return;
  }
  const canvas = el('canvas');
  canvas.id = 'viz-canvas';
  const caption = el('div');
  caption.id = 'viz-caption';
  const controls = el('div');
  controls.id = 'viz-controls';
  body.append(canvas, caption, controls);
  const v = new Visualiser(canvas, caption);
  G.viz = v;
  G.vizCanvas = canvas;
  v.load(kind);
  const mk = (label, fn) => { const b = el('button', 'btn small', label); b.onclick = fn; return b; };
  controls.append(
    mk('◀', () => v.step(-1)),
    mk('PLAY', () => v.play()),
    mk('STOP', () => v.stop()),
    mk('▶', () => v.step(1)));
  if (G.problem.visualization && G.problem.visualization.caption) {
    body.appendChild(el('div', 'muted small',
      G.problem.visualization.caption));
  }
  // The canvas may already have been discarded by a tab switch in those 50ms.
  setTimeout(() => { if (G.viz === v) v.render(); }, 50);
}
