/* What a finished fight tells you.
 *
 * Cut out of main.js, which still owns the state and the flow. The two import
 * each other: nothing in here runs until main.js has finished loading. */
import * as huntui from './huntui.js';
import * as adventureui from './adventureui.js';
import * as stage from './storystage.js';
import * as partyui from './partyui.js';
import * as journey from './journey.js';
import * as sprites from './sprites.js';
import * as lootart from './lootart.js';
import { Transformation } from './transform.js';
import { graphics } from './hd2d/prefs.js';
import { actorsReady, heroPose, actor, drawActor } from './hd2d/actors.js';
import { trialsFromFeedback } from './fx.js';
import { audio } from './audio.js';
import { paintCombatHud } from './main-combat.js';
import { worthHtml } from './skirmishui.js';
import { api } from './api.js';
import { resolveBoss } from './bosses.js';
import { showInterviewReportModal } from './main-exam.js';
import { itemArt } from './hd2d/wardrobe.js';
import {
  $, ADV, CLUTCH_DIFFICULTY, G, closeModal, currentRegion, el, embody, endDuel,
  enterBattle, fmtTime, itemIcon, leaveFight, loadRegion, markdownish, matchupKind,
  modal, noteAlarm, paintMcq, paintTrials, playDeath, playEndingCutscene,
  playStoryQueue, refresh, returnToWorld, say, setTab, startNext, startProblem,
  startTimer, story, toast, warCry, wheelStatus,
} from './main.js';

export function wheelMatchup(kind) {
  const w = G.wheel || {};
  return ((w.matchups || {})[kind]) || null;
}

export function isClutchClear(result) {
  if (!result || !result.solved) return false;
  const p = (G.state && G.state.player) || {};
  const max = Math.max(1, Number(p.stamina_max) || 1);
  const ratio = (Number(result.stamina) || 0) / max;
  // A boss taken down in the red, at any difficulty: the fight is the evidence.
  if ((result.boss || {}).defeated && ratio <= 0.35) return true;

  // Otherwise it has to be a hard problem the player actually wrote, cleanly.
  const prob = G.problem || {};
  if (!CLUTCH_DIFFICULTY.has(String(prob.difficulty || '').toUpperCase())) return false;
  // Picking the right button is not writing code, however clean the pick.
  if ((prob.entry || {}).kind === 'mcq') return false;
  const probes = Number((result.combat || {}).probes_used) || 0;
  const hints = Number((result.combat || {}).hints_used || result.hints_used) || 0;
  // Nor is typing out a line that was on the screen to be copied.
  const sk = result.skirmish;
  if (sk && !sk.raw && !(sk.rows || []).some(r => r.name === 'WITHOUT LOOKING' && r.bonus >= 0.15)) return false;
  return result.rank === 'S' && probes === 0 && hints === 0;
}

export function playTransformation(title) {
  const reduced = !!(G.state && G.state.settings && G.state.settings.reduced_motion);
  // A player who turned movement off is not shown a four-second strobe. They
  // are told instead — the same information, without the thing the setting
  // exists to remove.
  if (reduced) {
    toast('BY THE SOURCE', `${(title || 'ARCHITECT').toUpperCase()} — I NAME IT.`, 'gold');
    return Promise.resolve();
  }
  const host = el('div', '');
  host.id = 'transform-screen';
  host.style.cssText = 'position:fixed;inset:0;z-index:8800;background:#000';
  const cv = document.createElement('canvas');
  cv.style.cssText = 'width:100%;height:100%;display:block';
  host.appendChild(cv);
  document.body.appendChild(host);
  const ctx = cv.getContext('2d');
  const fit = () => {
    cv.width = Math.max(1, host.clientWidth);
    cv.height = Math.max(1, host.clientHeight);
  };
  fit();
  window.addEventListener('resize', fit);

  const seq = new Transformation();
  const looks = G.state && G.state.hero, poseKey = (p) => (graphics.hd && actorsReady() ? heroPose(looks || {}, p) : '');
  seq.figure = (c, x, ground, h, o) => {
    const key = poseKey(o.up ? 'victory' : 'ready'), a = key && actor(key); if (!a) return false;
    c.save();
    if (o.glow) { c.globalCompositeOperation = 'lighter'; const g = c.createRadialGradient(x, ground - h * .5, 0, x, ground - h * .5, h * .9); g.addColorStop(0, `rgba(190,150,255,${.55 * o.glow})`); g.addColorStop(1, 'rgba(120,80,255,0)'); c.fillStyle = g; c.fillRect(x - h, ground - h * 1.5, h * 2, h * 2); c.globalCompositeOperation = 'source-over'; }
    if (o.dark) c.filter = 'brightness(.09) drop-shadow(-2px 0 0 #b9a6ff)'; else c.filter = `drop-shadow(0 0 ${Math.round(6 + 16 * o.glow)}px #a88aff)`;
    drawActor(c, key, x, ground + h * .02, h * (a.rel || 1), { time: o.t, life: .5, flash: o.glow > .9 ? .6 : 0 }); c.restore(); return true;
  };
  return new Promise((resolve) => {
    let last = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener('resize', fit);
      window.removeEventListener('keydown', onKey);
      if (host.isConnected) host.remove();
      resolve();
    };
    const onKey = () => seq.cancel();
    window.addEventListener('keydown', onKey);
    seq.begin(title, finish);
    const step = (ms) => {
      if (done) return;
      if (!last) last = ms;
      const dt = Math.min(0.1, (ms - last) / 1000);
      last = ms;
      ctx.clearRect(0, 0, cv.width, cv.height);
      seq.update(dt);
      seq.draw(ctx, cv.width, cv.height);
      if (seq.active) requestAnimationFrame(step);
      else finish();
    };
    requestAnimationFrame(step);
  });
}

/* The result of a graded submission, as the HUD reads it. The difference from
 * the payload is the narration: `enemy_turn` and `turn_open` say what the other
 * side did and what the player's new turn opened with, and both go in `said`. */
export function hudFromResult(result) {
  const elt = result.element || {};
  const et = result.enemy_turn || null;
  const open = result.turn_open || null;
  const said = [];
  if (et) {
    if (et.special) {
      said.push(`<b>${et.special.name.toUpperCase()}</b> — ${
        et.special.line.replace('{who}', (result.enemy || {}).name || 'It')}
        <span class="muted">(${et.special.cost} focus)</span>`);
    }
    if (et.cured) {
      said.push(`<b>IT DRANK</b> — ${et.cured.line} <span class="muted">${
        et.cured.aside || ''}</span>`);
    }
    // Everything the turn said EXCEPT the blow's own line, which is
    // elements._damage_line and opens with the bare number — printed as-is it
    // reads as a stray "2." above a sentence that says two again.
    const hitLine = (et.hit || {}).line || '';
    for (const line of et.lines || []) {
      if (line !== hitLine) said.push(line);
    }
    if (et.damage) {
      // The number, then whatever the wheel and the armour had to say about it:
      // "4 off your health — a counter, 2 stopped by plate, burning."
      const extra = hitLine.replace(/^\d+,?\s*/, '').replace(/\.$/, '').trim();
      said.push(`<b>${et.damage}</b> off your health${extra ? ` — ${extra}` : ''}.`);
    }
  }
  if (open) {
    for (const line of open.lines || []) said.push(line);
    if (open.regen_blocked) {
      said.push('<b>No focus returned</b> — something is holding it shut.');
    } else if (open.focus_regained) {
      said.push(`+${open.focus_regained} focus as your turn opened.`);
    }
  }
  return {
    turn: result.turn || 0,
    statuses: result.statuses || [],
    enemy_statuses: result.enemy_statuses || [],
    enemy_vitals: result.enemy_vitals || {},
    enemy_name: (embody(result.enemy) || {}).name || (G.hud || {}).enemy_name || '',
    element: {
      player: elt.player || '',
      enemy: elt.enemy || '',
      region: elt.region || '',
      // The engine names the matchup itself on the way out. Preferred over the
      // client's own walk of the table, because on a sealed run it is the one
      // that knows what was withheld.
      matchup: elt.matchup || matchupKind(elt.player, elt.enemy),
    },
    sealed_element: !!(G.hud || {}).sealed_element,
    hazard: (G.hud || {}).hazard || null,
    pouch: result.pouch || (G.hud || {}).pouch || {},
    said,
    theirs: false,
  };
}

/* The exchange, on the stage. Everything below is playback: the numbers were
 * decided by elements.resolve_damage before this function was called, and a
 * cast that landed nothing plays as nothing landing. */
export async function playElementalExchange(result, fb) {
  if (!G.fx) return;
  // The beats between the fx module's own awaits. Short, and shorter still when
  // the player has asked for less movement — a pause is movement's pacing, and
  // holding one for somebody who turned the movement off is just a delay.
  const reduced = !!(G.state && G.state.settings.reduced_motion);
  const beat = (ms) => new Promise(r => setTimeout(r, reduced ? 0 : ms));
  const elt = result.element || {};
  const kind = elt.matchup || matchupKind(elt.player, elt.enemy);
  const m = wheelMatchup(kind);

  // The player's blow, with the element on it. No damage number — the trials
  // have already counted the hits and a second total would be two truths about
  // one exchange. What this adds is the READING: what the element did, in the
  // element's own motion, scaled by the multiplier the server applied.
  if (fb.passed > 0 && elt.player && elt.enemy) {
    await G.fx.elemental({
      element: elt.player,
      multiplier: m ? m.multiplier : 1,
      kind, damage: 0, side: 'enemy',
      label: m ? m.label : '',
    });
  }

  // Its turn. `hit` is elements.DamageResult.to_dict() straight off the wire,
  // which is every number this needs and none it has to work out.
  const et = result.enemy_turn;
  if (et && et.acted) {
    /* IT SPEAKS WHEN IT SWINGS. The cry opens its turn, ahead of the special
     * and well ahead of the blow, because a creature that cried after hitting
     * you would be reacting rather than attacking. Louder when it spent focus
     * on something: `power` is the one dial warCry takes that does not change
     * which creature it is. */
    warCry((result.enemy || G.encounter && G.encounter.enemy) || {}, {
      family: (result.element || {}).enemy
        || ((result.enemy_vitals || {}).element || ''),
      power: et.special ? 1.2 : 0.9,
    });
    await beat(150);
    if (et.special) {
      G.fx.statusTick({ status: et.special.name, element: et.special.element,
                        damage: 0, side: 'enemy', label: et.special.name });
      await beat(220);
    }
    const hit = et.hit || {};
    if (et.damage || hit.damage) {
      await G.fx.elemental({
        element: hit.attacker_element || (result.enemy_vitals || {}).element || '',
        multiplier: hit.multiplier !== undefined ? hit.multiplier : 1,
        kind: hit.kind || 'NEUTRAL',
        damage: et.damage || hit.damage || 0,
        label: hit.label || '',
        side: 'hero',
        absorbed: hit.armour_absorbed || 0,
        resisted: hit.resisted || 0,
      });
    }
    if (et.inflicted) {
      const spec = wheelStatus(et.inflicted) || {};
      G.fx.statusTick({ status: et.inflicted, element: spec.element,
                        damage: 0, side: 'hero', label: spec.name || et.inflicted });
    }
  }

  // The tick that opens the player's next turn. Poison has to be VISIBLE on the
  // victim or the bar appears to drop on its own, and a bar that drops on its
  // own is a game that appears to cheat.
  const open = result.turn_open;
  if (open && open.damage) {
    const carried = (result.statuses || [])[0] || {};
    const spec = wheelStatus(carried.id) || {};
    G.fx.statusTick({ status: carried.id || 'POISONED',
                      element: spec.element || 'POISON',
                      damage: open.damage, side: 'hero',
                      label: spec.name || '' });
    await beat(260);
  }
}

export async function showResult(result) {
  const choiceEncounter = !!G.mcq;
  const puzzleEncounter = !!G.puzzle;
  G.lastResult = result;
  G.fightOver = !!(result.solved || result.death); endDuel();
  G.declared = null;
  clearInterval(G.timer);
  await refresh();

  const fb = result.feedback;
  const pct = (fb.passed / Math.max(1, fb.total)) * 100;
  $('#enemy-hp').querySelector('i').style.width = `${100 - pct}%`;
  $('#enemy-hp-label').textContent = `${fb.total - fb.passed} / ${fb.total}`;
  setTab('trials');
  paintTrials($('#battle-side-body'), fb);

  // Play the exchange on the stage before the report appears: each passing
  // trial is a hit, each exposed weakness a critical, each perf failure a
  // resist. The modal then explains what the player just watched.
  if (G.fx) {
    try {
      G.fx.setCombo(G.state.player.combo,
                    result.combo_multiplier || 1);
      // The technique opens the exchange, because the technique IS the cast.
      // What it BUYS — another probe, a longer clock, a ward — was resolved
      // server-side through the same effect path items and class nodes already
      // use, and none of that is rendered here. What is rendered is the swing,
      // and the swing is scaled entirely by the rung: a tier-eight blade is
      // bigger, brighter, shakes harder and holds the impact frame four times
      // as long as a tier-one one.
      const blade = (G.state && G.state.forge) || {};
      if (blade.tier && blade.item && G.encounter.mode !== 'interview') {
        await G.fx.technique({
          tier: blade.tier,
          // The name only slams up when the blow actually landed on something.
          // A technique announcing itself over a cast that passed no trial at
          // all is the game congratulating you for nothing.
          name: fb.passed > 0 ? ((blade.technique || {}).name || '') : '',
          rank: (blade.technique || {}).rank || '',
          colour: (blade.item.forge || {}).accent || blade.item.rarity_colour,
          accent: blade.item.rarity_colour,
          crit: !!(result.combat && result.combat.crits.length),
        });
      }
      // A fight already fought blow by blow does not fight itself again: the
      // finished spell goes off once, and that is the kill.
      if (!(G.skirmish && result.solved)) await G.fx.resolveTrials(trialsFromFeedback(fb, result.combat), {});
      G.fx.setEnemyHp(Math.max(0, fb.total - fb.passed), fb.total);
      // The wheel's half of the exchange, after the trials and before the
      // close: what the element did to the blow, what the enemy spent its focus
      // on, and the tick that opened the next turn. Playback only — every one
      // of those numbers was decided server-side before this ran.
      await playElementalExchange(result, fb);
      /* THE PHASE TURN, BEFORE THE VICTORY FANFARE AND INSTEAD OF IT.
       *
       * A phase falling is not a win — the thing is still standing and about
       * to be harder — so playing `victory()` here would be the game
       * congratulating the player for a third of a fight. The beat plays in
       * its place: freeze, flash, the silhouette changes under the white, the
       * boss speaks, and then one sentence saying what just got worse. */
      if ((result.boss || {}).advanced) await playPhaseTurn(result);
      else if (result.solved) {
        /* THE KILL, AND THEN THE WIN. Two events, and they were one sound.
         * `victory` is the RUN's fanfare — the rank, the XP, the loot. This is
         * the creature stopping, on the frame it stops, ahead of any of that.
         * A phase turn never reaches here: the thing is still standing.
         *
         * MEASURED, and this is why the pause exists: `defeat` runs 828ms and
         * fx.victory() opens with its own `victory`/`crit` on its first frame,
         * so without a beat between them the two land 3ms apart and the fall is
         * buried under the fanfare. A third of a second puts the fanfare on the
         * TAIL of the fall, which is where a fanfare goes. Reduced motion does
         * not get the pause: it is pacing, and that setting already means
         * "stop making me wait for the animation". */
        audio.sfx('defeat');
        if (!(G.state && G.state.settings.reduced_motion)) {
          await new Promise(r => setTimeout(r, G.encounter.enemy?.boss ? 360 : 120));
        }
        await G.fx.victory({ rank: result.rank, xp: result.xp,
                             loot: result.loot, quick: !G.encounter.enemy?.boss });
      } else await G.fx.defeat({ cause: (result.analysis || {}).root_cause });
    } catch (err) { /* the report must appear even if the animation cannot */ }
  }
  await playAftermath(result);
  // Outside the try: the numbers must land on the strip whether or not the
  // stage managed to animate them. This is the screen a player reads to find
  // out why they are losing, and an exception in a particle effect is not a
  // reason to withhold it.
  if (G.encounter) paintCombatHud(hudFromResult(result));

  // -- upkeep, the hunt, and the six systems that pay out on a clear --------
  //
  // Every one of these arrived on the result payload the engine already built.
  // None of them is a second request and none of them is a second opinion: the
  // alarm is upkeep's, the hunt row is the chase's own next state, and the
  // rest are discoveries the engine made while resolving this encounter.
  noteAlarm(result.alarm);
  // DEATH SHORT-CIRCUITS THE REST OF THE RESULT. Everything below this line
  // reports on a game that death.py has already rewound — spoils from a fight
  // that no longer happened, a hunt row for a chase that was rolled back. The
  // engine hands `death` back only when it actually killed somebody.
  if (result.death) { await playDeath(result.death); return; }
  huntui.noteResult(result, G.huntRegion,
    (G.encounter || {}).mode === 'interview');
  noteWorldSpoils(result);

  if (result.solved) {
    audio.sfx(result.rank === 'S' ? 'victory' : 'crit');
    // After the spoils have been counted, so the rank it names is the one the
    // player just earned rather than the one they walked in with.
    if (isClutchClear(result)) {
      await playTransformation((G.state.player || {}).title);
    }
    if (G.overworld && G.pendingNode) {
      G.overworld.solvedNodes.add(G.pendingNode.id);
      localStorage.setItem('gauntlet-nodes-' + currentRegion().id,
        JSON.stringify([...G.overworld.solvedNodes]));
    }
  } else {
    audio.sfx('fail');
  }

  const rankColour = { S: 'var(--gold-hi)', A: 'var(--green)', B: 'var(--blue)',
    C: 'var(--orange)', LEARNING_CLEAR: 'var(--violet)' }[result.rank] || 'var(--red)';

  let html = `<h2 style="color:${rankColour}">
      ${result.solved ? (result.rank === 'LEARNING_CLEAR' ? 'LEARNING CLEAR'
        : 'VICTORY — RANK ' + result.rank) : 'THE SPELL BROKE'}</h2>
    <div class="row" style="flex-wrap:wrap;gap:6px;margin-bottom:12px">
      <span class="tag gold">+${result.xp} XP</span>
      <span class="tag blue">${fmtTime(result.seconds)} / target ${fmtTime(result.target_seconds)}</span>
      ${result.combo > 1 ? `<span class="tag green">COMBO ×${result.combo_multiplier.toFixed(2)}</span>` : ''}
      ${result.skill ? `<span class="tag violet">${result.skill.replace(/_/g, ' ')}
        · familiarity ${result.skill_state ? Math.round(result.skill_state.mastery) : '—'}
        ${choiceEncounter ? '· code reading' : puzzleEncounter ? '· guided reasoning' : ''}</span>` : ''}
      ${result.next_retest_days ? `<span class="tag">retest in ${result.next_retest_days}d</span>` : ''}
    </div>`;

  html += worthHtml(result.skirmish && result.skirmish.rows ? result.skirmish : null) + adventureui.worldHtml((result.skirmish || {}).world);
  if ((result.skirmish || {}).world) adventureui.feats(ADV, result.skirmish.world.feats, result.skirmish.world.bounties);
  if (result.analysis && result.analysis.narrative) {
    html += `<h3>WHAT HAPPENED</h3>
      <p>${markdownish(result.analysis.narrative)}</p>`;
    if (result.analysis.root_cause) {
      html += `<p class="small"><span class="tag red">ROOT CAUSE ·
        ${result.analysis.root_cause.replace(/_/g, ' ')}</span></p>`;
    }
  }

  if (result.coach && result.coach.available) {
    if (result.coach.questions.length) {
      html += `<h3>THE COACH ASKS</h3><ul style="line-height:1.9;color:var(--ink-dim)">`
        + result.coach.questions.map(q => `<li>${q}</li>`).join('') + '</ul>';
    }
    if (choiceEncounter) html += `<p>${result.solved ? 'You read the program correctly.' : 'Compare your answer with what the program evaluates.'}
      This encounter practices code reading. Writing a solution independently is measured in later coding encounters.</p>`;
    else if (result.coach.analysis) html += `<p>${markdownish(result.coach.analysis)}</p>`;
    if (result.coach.next_steps.length) {
      html += '<h3>WHAT TO TRAIN NEXT</h3><ul style="line-height:1.9;color:var(--ink-dim)">'
        + result.coach.next_steps.map(s => `<li>${s}</li>`).join('') + '</ul>';
    }
  } else if (result.coach && !result.coach.available) {
    html += `<p class="small muted">${result.coach.analysis}</p>`;
  }

  if (result.training_camp) {
    html += `<h3>TRAINING CAMP — ${result.training_camp.name.toUpperCase()}</h3>
      <p>${result.training_camp.why}</p>`;
  }
  if (result.remediation) {
    const r = result.remediation;
    html += '<h3>YOUR REMEDIATION</h3>';
    for (const [key, label] of [['immediate', 'NOW'], ['next', 'NEXT'], ['delayed', 'IN 3 DAYS']]) {
      if (!r[key]) continue;
      html += `<div class="list-item" data-problem="${r[key].id}">
        <span class="t">${label} · ${r[key].title}</span>
        <span class="d">${r[key].why}</span></div>`;
    }
  }
  if (result.combat) {
    const c = result.combat;
    if (c.crits.length) {
      html += '<h3>CRITICAL STRIKES</h3>';
      for (const crit of c.crits) {
        html += `<div class="crit-line">✦ ${crit.name.toUpperCase()} — the trial
          "${crit.trial}" landed for triple damage</div>`;
      }
      html += `<p class="small muted">You probed those boundaries before you cast.
        That is what the ×${c.xp_multiplier} XP multiplier is for.</p>`;
    } else if (c.probes_used === 0 && result.solved && !choiceEncounter && !puzzleEncounter) {
      html += `<p class="small muted">No probes spent. Exposing a weakness before you
        cast turns its hidden trial into a critical — and criticals multiply both XP
        and loot quality.</p>`;
    }
    for (const r of c.resisted) {
      html += `<p class="small" style="color:var(--red)">⛊ ${r.message}</p>`;
    }
  }
  // The companion walking with you says one thing about how that went. The
  // server writes it; saying nothing when it sent one is how a party member
  // becomes a stat.
  if (result.companion_line) {
    html += `<p class="small" style="color:var(--violet)">${result.companion_line}</p>`;
  }
  if (result.combo_saved) {
    html += `<p class="small"><span class="tag violet">COMBO HELD</span>
      Your gear absorbed the break. The streak survives.</p>`;
  }
  html += lootHtml(result.set_piece, result.set_piece && `${result.set_piece.set} · ${result.set_piece.have} of ${result.set_piece.of}`) + lootHtml(result.loot);
  html += metalHtml(result.metal);
  if (result.secrets && result.secrets.length) {
    for (const sec of result.secrets) {
      html += `<h3 style="color:var(--red)">★ SECRET — ${sec.name.toUpperCase()}</h3>
        <p>${sec.condition}</p>
        ${sec.item_detail ? `<div class="item-card rarity-${
          String(sec.item_detail.rarity || 'mythic').toLowerCase()}"
          style="border-color:${sec.item_detail.rarity_colour}">
          <div class="grow"><div class="in" style="color:${sec.item_detail.rarity_colour}">
            ${sec.item_detail.name} <span class="muted">· ${sec.item_detail.rarity}</span></div>
          <div class="ie">${sec.item_detail.effect_text.join(' · ')}</div>
          <div class="if">${sec.item_detail.flavour}</div></div></div>` : ''}`;
    }
  }
  if (result.armor_event) {
    const a = result.armor_event;
    html += `<p class="small">${a.repaired
      ? `<span class="tag green">ARMOUR REPAIRED</span> ${a.piece.toUpperCase()} ${a.before} → ${a.after}`
      : `<span class="tag red">ARMOUR CRACKED</span> ${a.piece.toUpperCase()} ${a.before} → ${a.after} — the Armorer has work for you.`}</p>`;
  }
  if (result.weapon_event) {
    html += `<p class="small"><span class="tag gold">WEAPON EVOLVED</span>
      ${result.weapon_event.name} → tier ${result.weapon_event.tier}
      <span class="muted">(${result.weapon_event.criterion})</span></p>`;
  }
  if (result.companion_event) {
    html += `<p class="small"><span class="tag violet">COMPANION JOINS</span>
      ${result.companion_event.name} — "${result.companion_event.line}"</p>`;
  }
  if (result.achievements && result.achievements.length) {
    html += result.achievements.map(a =>
      `<p class="small"><span class="tag gold">ACHIEVEMENT</span> ${a.name} — ${a.desc}</p>`).join('');
  }
  if (result.boss) {
    html += bossReport(result.boss);
  }
  if (result.canonical_solution) {
    html += `<h3>${choiceEncounter ? 'THE ANSWER' : 'THE WORKED SOLUTION'}</h3>
      <pre class="spell-body">${result.canonical_solution
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>
      <p class="small muted">${choiceEncounter
        ? 'Explain the result in your own words, then predict what would change if one input changed.'
        : puzzleEncounter ? 'Explain why the structure works, then try the next variation without this example.'
        : 'Close this and rebuild the solution from memory. A later variation will test whether the idea transfers.'}</p>`;
  }
  if (result.explanation) html += `<h3>WHY</h3><p>${markdownish(result.explanation)}</p>`;
  if (result.explanation_score) {
    html += `<p class="small"><span class="tag blue">EXPLANATION ${result.explanation_score.score}</span>
      ${result.explanation_score.verdict}</p>`;
  }

  html += `<div class="actions">
      ${result.interview_next && !result.interview_next.finished
        ? '<button class="btn primary" id="r-next-iv">NEXT TIMED PRACTICAL PROBLEM</button>' : ''}
      ${result.interview_next && result.interview_next.finished
        ? '<button class="btn primary" id="r-iv-report">SEE YOUR REPORT</button>' : ''}
      ${!result.interview_next && result.solved
        ? '<button class="btn primary" id="r-next">NEXT ENCOUNTER</button>' : ''}
      ${!result.interview_next && !result.solved
        ? '<button class="btn primary" id="r-retry">TRY AGAIN</button>' : ''}
      ${result.training_camp && !result.solved
        ? '<button class="btn good" id="r-camp">GO TO TRAINING CAMP</button>' : ''}
      <button class="btn" id="r-world">${result.solved || result.interview_next ? 'RETURN TO THE WORLD' : 'RETREAT'}</button>
    </div>`;

  const m = modal(html, { wide: true });
  m.querySelectorAll('[data-problem]').forEach(n => {
    n.onclick = () => { closeModal(); startProblem(n.dataset.problem); };
  });
  /* Something decided to stay. partyui draws the meeting properly — sprite,
   * first words, how it was found — but it wants the one #modal node the
   * report is currently sitting in, so each meeting waits for the report to be
   * dismissed and then for the meeting before it. */
  const meetings = (result.found_pets || []).slice();
  /* The barrow goes FIRST, before any meeting. It is the only thing this game
   * takes away, it happens inside the fight the report is describing, and it
   * has to be the next thing on screen rather than something the player finds
   * out about later on the companion page. If it is missed anyway — a refresh
   * between the fight and the modal — the server hands it back on every
   * catalogue read until partyui acknowledges it, so it cannot be lost. */
  let fall = result.companion_fell || null;
  const afterReport = (then) => {
    if (fall) {
      const scene = fall; fall = null;
      story(stage.fallScene(scene, currentRegion().id)).then(() =>
        partyui.showTheFall(scene, { onClose: () => afterReport(then) }));
      return;
    }
    const row = meetings.shift();
    if (!row) { then(); return; }
    audio.sfx('unlock');
    story(stage.petScene(row, currentRegion().id)).then(() =>
      partyui.showPetFound(row, { onClose: () => afterReport(then) }));
  };
  const bind = (id, fn) => { const b = m.querySelector('#' + id); if (b) b.onclick = fn; };
  bind('r-next', () => {
    closeModal();
    afterReport(() => {
      if (playStoryQueue()) { G.afterStory = () => startNext(); return; }
      startNext();
    });
  });
  // The server keeps enc.started_at from first entry and grades SPEED on it, so
  // restarting the visible clock would only lie to the player about their rank.
  bind('r-retry', () => {
    closeModal(); startTimer();
    if (G.mcq) { paintMcq($('#mcq-choices')); $('#mcq-choices button')?.focus(); }
    else if (G.puzzle) $('#puzzle-host button, #puzzle-host input')?.focus();
    else G.editor.focus();
  });
  bind('r-world', () => {
    // Losing a round is not a way out of the fight.
    if (!result.solved && !result.death && G.encounter && G.encounter.mode !== 'interview') { closeModal(); void leaveFight(); return; }
    closeModal();
    afterReport(() => { returnToWorld(); playStoryQueue(); });
  });
  bind('r-camp', () => {
    closeModal();
    api.retreat({ camp: true }).catch(() => {});
    const camp = result.training_camp;
    loadRegion(camp.region);
    // Every other travel path moves the server too; without this the camp visit
    // is undone by the next refresh.
    api.move(camp.region, 4, 15).catch(() => {});
    returnToWorld();
    const mentor = G.world.mentors[camp.mentor] || G.world.mentors.byte;
    say(mentor.name, [camp.why, 'We fix the foundation first. Then we go back.'],
        mentor.sprite);
  });
  if (result.boss && !result.boss.defeated && !result.boss.advanced) {
    paintBossTeaching(m, result.boss);
  }
  // The one button that did not exist before there were phases: the way back
  // into a fight that is only partly won.
  const next = m.querySelector('[data-boss-next]');
  if (next) next.onclick = () => faceNextPhase(next.dataset.bossNext);
  // Over the kill and over the key, after the report is on screen rather than
  // instead of it.
  if (result.boss) heWatches(result.boss.watching);
  bind('r-next-iv', async () => {
    closeModal();
    try {
      enterBattle(await api.interviewCurrent());
    } catch (e) { toast('CANNOT CONTINUE', e.message, 'red'); }
  });
  bind('r-iv-report', () => { closeModal(); showInterviewReport(result.interview_next); });

  if (result.set_piece) { audio.sfx('loot'); toast(result.set_piece.set.toUpperCase(), `${result.set_piece.name}. ${result.set_piece.have} of ${result.set_piece.of}.`, 'gold', 5000); }
  if (result.loot) {
    showLootDrop(result.loot);
    audio.sfx('loot');
    toast('LOOT', result.loot.name, result.loot.kind === 'consumable' ? '' : 'gold');
  }
  if (result.metal) {
    // Picked up, not unlocked. `loot` above is the fanfare a drop earns; this
    // is the smaller, brighter "you took it" that everything else earns.
    audio.sfx('pickup');
    toast('METAL', `${result.metal.units} ${result.metal.name} — ${
      result.metal.held} in the bag.`, 'gold');
  }
  if (result.secrets && result.secrets.length) {
    audio.sfx('levelup');
    for (const sec of result.secrets) {
      toast('★ SECRET FOUND', sec.name, 'red');
    }
  }
  if (result.story && result.story.length) {
    // Beats queue behind the report so a milestone never talks over the result
    G.storyQueue = (G.storyQueue || []).concat(result.story);
  }
  if (result.levels_gained) {
    const levels = result.levels_gained;
    const points = result.unspent_points;
    setTimeout(() => {
      if (!$('#modal-bg').classList.contains('show')) showLevelUp(levels, points);
      else {
        /* THE SILENT LEVEL. A level gained on a fight that ends in a report —
         * which is most of them — took the toast branch, and the toast branch
         * had no sound at all: showLevelUp() owned the fanfare and showLevelUp()
         * was the branch that did not run. Observed in a real clear: rank S,
         * one level, and nothing between `loot` and the next click. */
        audio.sfx('levelup');
        setTimeout(() => audio.sfx('firework'), 260);
        toast('LEVEL UP', `Level ${G.state.player.level} — ${points} point(s) `
          + 'waiting in GEAR.', 'gold');
      }
    }, 400);
  }
}

/* What this encounter paid into the world that nothing was drawing. All six
 * arrive on the result the engine already built; none of them costs a request,
 * and none of them is worth a modal — a modal here is a pause between the
 * player and the next problem, and the next problem is the game. */
export function noteWorldSpoils(result) {
  const trial = result.trial;
  if (trial && trial.counted) {
    toast('ORIN TALLOW WEIGHS IT',
      `${trial.done || 0} of ${trial.need || 0} on the contract.${
        trial.failed ? ' That one went against you.' : ''}`,
      trial.failed ? 'red' : 'gold');
  }
  for (const row of (result.found_regalia || [])) {
    audio.sfx('unlock');
    toast('★ REGALIA', `${row.name || row.regalia} — it buys how soon and how `
      + 'often, never how deep.', 'violet');
  }
  for (const row of (result.found_sages || [])) {
    audio.sfx('levelup');
    toast('SOMEBODY WAS WATCHING',
      `${row.name || row.sage} will see you now. Their trial is a ladder of `
      + 'real problems and the art is behind the last rung.', 'violet');
  }
  // The overworld sanctuary tell: two regions have no dungeon to hide a healer
  // in, so out there a hurt traveller simply finds the tent. `tell` is the only
  // field that means anything — the blank row comes back everywhere else.
  const tent = result.sanctuary;
  if (tent && tent.tell) {
    toast('SOMETHING IN THE TREE LINE', tent.tell, 'green');
    G.sanctuaryTell = tent;
  }
}

/* THE THREE THINGS A BOSS RESULT CAN BE, and until this pass there were two.
 *
 * A region boss used to die to ONE solved problem. It is four to six graded
 * solves now — bestiary.open_fight gives every boss its own phase ladder — so
 * a submission against one lands in one of three places:
 *
 *   ADVANCED   a phase fell and the thing behind it did not. The player gets
 *              the beat (see playPhaseTurn) and a way back in. This is the
 *              case that did not exist before.
 *   DEFEATED   the last phase fell. The key drops, and the key is named with
 *              the road it opens, because a key whose lock is a mystery is a
 *              trophy rather than a reason to have fought.
 *   STEPS BACK it is still standing. The ladder of simpler same-family
 *              problems arrives WITH the refusal, exactly as before — and the
 *              health bar now shows what the near miss took off it, which is
 *              the difference between "you failed" and "you were close and it
 *              felt that".
 */
export function bossReport(boss) {
  if (boss.advanced) {
    const beat = boss.beat || {};
    return `<h3 style="color:var(--orange)">${boss.name} CHANGES</h3>
      <p class="small"><span class="tag red">PHASE ${(boss.phase | 0) + 1}
        / ${boss.phases}</span>
        ${beat.label ? `<span class="tag violet">${beat.label}</span>` : ''}</p>
      ${beat.herald ? `<p><i>“${beat.herald}”</i></p>` : ''}
      ${beat.tell ? `<p><b>${beat.tell}</b></p>` : ''}
      <p>${boss.message}</p>
      ${boss.next_rung ? `<p class="small muted">Your artifact reads one phase
        ahead: <b>${boss.next_rung.label}</b> — ${boss.next_rung.tell}</p>` : ''}
      ${boss.key ? `<p class="small muted">${boss.key.name} is still on it.
        It opens ${boss.key.opens_name}.</p>` : ''}
      <button class="btn" data-boss-next="${boss.id}">FACE THE NEXT PHASE ✦</button>`;
  }
  if (boss.defeated) {
    const key = boss.key;
    return `<h3>${boss.name} FALLS</h3>
      <p>Rank ${boss.rank} in ${fmtTime(boss.seconds)}. Rematch tier
      ${boss.rematch_tier} unlocked — the same boss, a different surface form.</p>
      ${key ? `<h3 style="color:${key.colour}">${key.name.toUpperCase()}</h3>
        <p><i>${key.line}</i></p>
        <p class="small"><span class="tag gold">OPENS</span> ${key.opens_name}</p>
        ${boss.opens ? `<p class="small muted">${boss.opens.name} is
          ${boss.opens.state === 'open' ? 'open' : boss.opens.requirement}.</p>` : ''}
        ${key.portal ? `<p class="small muted">THE STANDING PORTAL ·
          ${key.portal.held} of ${key.portal.required} wards lit.
          ${key.portal.held >= key.portal.required
            ? 'It is open.'
            : 'The practical does not need any of them — it is on the menu now.'}
          </p>` : ''}` : ''}`;
  }
  return `<h3>${boss.name} STEPS BACK</h3><p>${boss.message}</p>
    ${boss.chip ? `<p class="small"><span class="tag orange">−${boss.chip}</span>
      It felt that. The phase is at
      ${(boss.fight || {}).hp} / ${(boss.fight || {}).hp_max}, and only a
      solved problem can take the last point.</p>` : ''}
    ${boss.mentor ? `<div class="list-item">
      <span data-portrait="${boss.mentor.sprite}"></span>
      <span class="t">${boss.mentor.name}</span>
      <span class="d">${boss.mentor.greeting}</span></div>` : ''}
    <div id="boss-ladder"><p class="small muted">Reading the ladder…</p></div>`;
}

/* THE NULL KING, READING ONE LINE OUT OF YOUR FILE.
 *
 * gauntlet/antagonist.py was written and then imported by nothing — an orphan
 * in a codebase that claims none. He is wired now, to the occasions this pass
 * created: a boss down, its key taken, the fourteenth ward lit, and a region
 * stood in for the first time.
 *
 * HE IS WEATHER. `blocking` is False in every payload that module can produce
 * and its own audit proves it, so this never queues behind a modal, never asks
 * to be dismissed and never delays a transition. If he has nothing to say — a
 * measured run, where he is sealed like everything else — there is nothing
 * here to draw and nothing to skip.
 */
export function heWatches(watching) {
  const rows = Array.isArray(watching) ? watching : (watching ? [watching] : []);
  const said = rows.filter(r => r && (r.lines || []).length);
  if (!said.length) return;
  // One of them. Two villains talking over each other is a cutscene, and
  // dropping the second costs nothing: nothing downstream reads what he said.
  const row = said[0];
  const who = (row.speaker || {}).name || 'THE NULL KING';
  say(String(who).toUpperCase(), row.lines, (row.speaker || {}).sprite
      || 'interviewer');
}

/* The beat, played on the stage. Everything about the timing comes from
 * gauntlet/bestiary.phase_beat() — the freeze, the flash, when the art turns,
 * when the boss speaks, when the reason lands — because the server owns the
 * fight and a client that invented its own 1900ms would drift from the combat
 * log the moment either was tuned. fx.bossPhaseTurn holds the whole sequence;
 * this only decides whether there is one to play. */
export async function playPhaseTurn(result) {
  const boss = result && result.boss;
  if (!boss || !boss.advanced || !G.fx) return;
  audio.sfx('boss');
  try {
    await G.fx.bossPhaseTurn(boss.beat || {});
  } catch (err) { /* the report must appear even if the stage cannot animate */ }
}

/* What a won fight leaves behind it: the cages open, and sometimes, on the same
 * evening, the person who had been walking with you is taken. */
export async function playAftermath(result) {
  const boss = result?.boss || {};
  if (boss.rescue) { audio.sfx('unlock'); await story(stage.rescueScene(boss.rescue)); }
  for (const row of boss.escort_scenes || []) {
    const taker = (G.world?.bosses || []).find(b => b.id === row.boss);
    await story(stage.takenScene(row, currentRegion().id, taker ? `boss/${resolveBoss(taker.sprite)}` : ''));
    journey.carryOff({ ...row, name: row.name || String(row.escort || '').split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' ') });
  }
}

/* Walking back in. `start_boss` serves whatever phase the fight is on, so this
 * is the same call that opened it — the fight is where it was left, including
 * across a reload. */
export async function faceNextPhase(bossId) {
  try {
    const payload = await api.startBoss(bossId);
    if (payload.error) return toast('THE FIGHT IS CLOSED', payload.error, 'red');
    closeModal();
    enterBattle(payload);
  } catch (e) { toast('THE FIGHT IS CLOSED', e.message, 'red'); }
}

/* The teaching phase, rendered rather than promised: the mentor who arrives,
 * and the ladder of same-family problems that climbs back to the boss. */
export async function paintBossTeaching(m, boss) {
  const art = m.querySelector('[data-portrait]');
  if (art) {
    const img = sprites.portrait(art.dataset.portrait || 'scholar');
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    canvas.style.cssText = 'width:56px;height:56px;image-rendering:pixelated';
    canvas.getContext('2d').drawImage(img, 0, 0);
    art.appendChild(canvas);
  }
  const host = m.querySelector('#boss-ladder');
  if (!host) return;
  try {
    const r = await api.bossLadder(boss.id);
    if (r.error) { host.innerHTML = ''; return; }
    host.innerHTML = `<h3>THE LADDER BACK UP</h3>
      <p class="small">${r.message}</p>`
      + r.ladder.map(rung => `<div class="list-item" data-problem="${rung.id}">
          <span class="t">${rung.title}</span>
          <span class="d">${rung.difficulty} · the same algorithm, one rung simpler</span>
          </div>`).join('');
    host.querySelectorAll('[data-problem]').forEach(n => {
      n.onclick = () => { closeModal(); startProblem(n.dataset.problem); };
    });
  } catch (e) {
    host.innerHTML = `<p class="small muted">The ladder could not be read — ${e.message}</p>`;
  }
}

/* THE ENDING, AND THE REPORT BEHIND IT.
 *
 * `report.ending` comes back on EVERY timed practical run — it is the one place in
 * the codebase where the two exams are told apart, and for every ordinary run
 * it says `triggered: false` and this function does exactly what it always
 * did. It says `triggered: true` only for a practical that was started from
 * the last room, which is the only route that stages one.
 *
 * When it does trigger, the scene plays FIRST and the debrief waits behind it:
 * PASS is the freeze frame and the title card, FAIL is the way back down. Both
 * are scripts off the wire and both are skippable. */
export function showInterviewReport(report) {
  const end = report.ending || {};
  if (end.triggered && end.cutscene) {
    /* The run is over and the seal is off, so the battle chrome comes down
     * before the scene rather than behind it. */
    document.body.classList.remove('interview-mode');
    closeModal();
    playEndingCutscene(end, () => showInterviewReportModal(report));
    return;
  }
  showInterviewReportModal(report);
}

/* The forge's own classes, injected once rather than added to game.css, for the
 * same reason BattleFX._ensureStyle() does it: this is one screen's furniture
 * and it should arrive with the screen. Everything else on the counter is the
 * existing vocabulary — .frame, .list-item, .item-card, .tag, .section-title —
 * so a theme change reaches it without being told. */
export function ensureForgeStyle() {
  if (document.getElementById('forge-style')) return;
  const node = document.createElement('style');
  node.id = 'forge-style';
  node.textContent = `
.metal-bag { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 10px; }
.metal-chip {
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px;
  border: 2px solid var(--line); background: var(--panel-2);
  font-size: calc(11px * var(--scale)); color: var(--ink-dim);
}
.metal-chip i { width: 10px; height: 10px; display: inline-block; }
.metal-chip b { color: var(--gold-hi); font-size: calc(11px * var(--scale)); }
.blade-card {
  display: flex; gap: 12px; align-items: flex-start; padding: 10px;
  border: 2px solid var(--line); background: var(--panel-2); margin-bottom: 10px;
}
.blade-card .blade-art { flex: 0 0 auto; line-height: 0; }
.blade-card .blade-art canvas { image-rendering: pixelated; }
.blade-card .in { font-family: 'Press Start 2P', monospace;
  font-size: calc(9px * var(--scale)); line-height: 1.6; }
.blade-card .ie { font-size: calc(11px * var(--scale)); color: var(--green);
  line-height: 1.6; margin-top: 5px; }
.blade-card .if { font-size: calc(11px * var(--scale)); color: var(--ink-faint);
  font-style: italic; margin-top: 5px; line-height: 1.6; }
.forge-tech { font-family: 'Press Start 2P', monospace; font-size: calc(8px * var(--scale));
  color: var(--gold-hi); margin-top: 6px; }
.cost-list { margin: 6px 0 10px; }
.cost-row {
  display: flex; align-items: center; gap: 8px; padding: 5px 8px;
  border-left: 3px solid var(--red); background: var(--panel-2);
  margin-bottom: 4px; font-size: calc(11px * var(--scale));
}
.cost-row.met { border-left-color: var(--green); }
.cost-row i { width: 10px; height: 10px; flex: 0 0 10px; }
.cost-row .cn { flex: 1 1 auto; color: var(--ink-dim); }
.cost-row .cv { flex: 0 0 70px; text-align: right; color: var(--gold-hi); }
.cost-row .cw { flex: 0 0 45%; color: var(--ink-faint); text-align: right; }
.rank-row { display: flex; gap: 10px; padding: 5px 0;
  border-bottom: 1px solid var(--line); }
.rank-row .rn { flex: 0 0 40%; font-family: 'Press Start 2P', monospace;
  font-size: calc(8px * var(--scale)); color: var(--ink-faint); line-height: 1.7; }
.rank-row .rd { flex: 1 1 auto; font-size: calc(11px * var(--scale));
  color: var(--ink-faint); line-height: 1.6; }
.rank-row.got .rn { color: var(--gold-hi); }
.rank-row.got .rd { color: var(--ink-dim); }
.forge-anvil { display: flex; align-items: center; justify-content: center;
  min-height: 200px; }
.forge-anvil canvas { image-rendering: pixelated; }
.forge-panel .metal-bag { margin-bottom: 10px; }
.cost-row .forge-met, .list-item .forge-met { color: var(--green); }
`;
  document.head.appendChild(node);
}

export function showLevelUp(levels, points) {
  audio.sfx('levelup');
  /* A level is the one moment in this game that is unambiguously GOOD, and it
   * had a single rising arpeggio and nothing else. The firework goes over the
   * top of it — one report, over the fanfare rather than instead of it — and a
   * level gained at the end of a long fight is worth a bang. */
  setTimeout(() => audio.sfx('firework'), 260);
  if (levels > 1) setTimeout(() => audio.sfx('firework'), 620);
  const lo = G.state.loadout;
  const attrs = Object.entries(lo.attribute_info).map(([key, info]) =>
    `<button class="btn" data-lvl-attr="${key}" style="text-align:left;
      border-color:${info.colour}">
      <span style="color:${info.colour}">${info.label.toUpperCase()}
        (${lo.attributes[key] || 0})</span><br>
      <span class="small muted" style="text-transform:none">${info.blurb}</span>
    </button>`).join('');
  const m = modal(`<h2 style="color:var(--gold-hi)">LEVEL ${G.state.player.level}</h2>
    <p class="pixel" style="color:var(--violet);font-size:11px">
      ${G.state.player.title.toUpperCase()}</p>
    <p>${levels > 1 ? levels + ' levels' : 'A level'} gained.
      <b style="color:var(--gold-hi)">${points} attribute point(s)</b> to spend.</p>
    <div class="stack" style="margin-top:12px">${attrs}</div>
    <div class="actions">
      <button class="btn" id="lvl-later">SPEND THEM LATER</button>
    </div>`);
  m.querySelectorAll('[data-lvl-attr]').forEach(b => {
    b.onclick = async () => {
      let r;
      try {
        r = await api.allocate(b.dataset.lvlAttr, 1);
      } catch (e) { closeModal(); toast('CANNOT ALLOCATE', e.message, 'red'); return; }
      if (r.error) { closeModal(); return; }
      audio.sfx('unlock');
      await refresh();
      if (G.state.loadout.unspent_points > 0) {
        showLevelUp(0, G.state.loadout.unspent_points);
      } else {
        closeModal();
        toast('POINTS SPENT', 'Your build has changed shape.', 'green');
      }
    };
  });
  m.querySelector('#lvl-later').onclick = closeModal;
}

/* The reward moment: a rarity burst, a beam, and the item rising into a bob.
 * A drop the player did not see is a drop that did not happen. */
export function showLootDrop(drop) {
  if (!drop || drop.kind === 'consumable') return;
  const host = document.createElement('div');
  host.className = 'loot-drop-stage';
  if (graphics.hd && itemArt(drop)) {
    host.className += ' hd'; host.style.setProperty('--c', drop.rarity_colour || '#e8c88c'); host.appendChild(itemIcon(drop, 132));
    const at = $('#modal') && $('#modal').querySelector('.loot-anchor'); if (at) at.appendChild(host); return;
  }
  const canvas = document.createElement('canvas');
  /* NOT the battle stage, and deliberately not moved with it. This is a modal
   * of its own — lootart.drawLootDrop composes into 192x128 with the item at
   * 96,104 — and it has never shared a pixel with fx.js's raster. Growing it to
   * 256x224 would only put more empty room around a 16x16 icon. */
  canvas.width = 192; canvas.height = 128;
  canvas.style.cssText = 'width:288px;height:192px;image-rendering:pixelated';
  host.appendChild(canvas);
  const target = $('#modal');
  const anchor = target && target.querySelector('.loot-anchor');
  (anchor || document.body).appendChild(host);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const reduced = !!(G.state && G.state.settings.reduced_motion);
  const started = performance.now();
  const DURATION = 1400;
  const step = () => {
    // closeModal only hides #modal-bg; the canvas stays in the document until the
    // next modal overwrites it. Without this check the bob loop keeps running
    // against a screen nobody is looking at.
    if (!canvas.isConnected || !$('#modal-bg').classList.contains('show')) return;
    const now = performance.now();
    const t = Math.min(1, (now - started) / DURATION);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    lootart.drawLootDrop(ctx, drop, 96, 104,
      { t: reduced ? 1 : t, time: now, scale: 2, reducedMotion: reduced });
    if (t < 1 || !reduced) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* What fell out of the monster that is not loot. A metal drops only in the
 * regions it belongs to, which is the whole reason the map is an economy rather
 * than a menu — so the line says what it is for as well as what it is. */
export function metalHtml(metal) {
  if (!metal) return '';
  ensureForgeStyle();
  const f = (G.state && G.state.forge) || {};
  const q = f.quote || {};
  const wanted = (q.cost || []).find(row => row.metal === metal.metal);
  return `<h3>METAL</h3>
    <div class="item-card" style="border-color:${metal.colour};cursor:default">
      <div class="grow">
        <div class="in" style="color:${metal.colour}">
          ${metal.units} × ${metal.name}
          <span class="muted">· ${metal.held} in the bag</span></div>
        <div class="ie">${wanted
          ? (wanted.met
             ? `Enough for rung ${q.next_tier}. Vess is waiting.`
             : `Rung ${q.next_tier} wants ${wanted.need} — ${wanted.short} short.`)
          : 'Not what the next rung asks for. It keeps; nothing in the bag spoils.'}</div>
        <div class="if">${metal.tell || metal.blurb || ''}</div>
      </div></div>`;
}

export function lootHtml(drop, title = 'LOOT') {
  if (!drop) return '';
  if (drop.kind === 'consumable') {
    return `<h3>LOOT</h3><p><span class="tag green">${drop.name}</span>
      ${drop.blurb}</p>`;
  }
  return `<h3>${title}</h3>
    ${title === 'LOOT' ? '<div class="loot-anchor center"></div>' : ''}
    <div class="item-card rarity-${String(drop.rarity || 'common').toLowerCase()}"
         style="border-color:${drop.rarity_colour}">
      <div class="grow">
        <div class="in" style="color:${drop.rarity_colour}">${drop.name}
          <span class="muted">· ${drop.rarity} · ${drop.slot}</span>
          ${drop.auto_equipped ? '<span style="color:var(--green)"> ✔ EQUIPPED</span>' : ''}</div>
        <div class="ie">${drop.effect_text.join(' · ')}</div>
        <div class="if">${drop.flavour}</div>
      </div>${drop.auto_equipped || !drop.id ? '' : `<button class="btn primary" data-wear="${drop.id}">WEAR IT</button>`}</div>`;
}
