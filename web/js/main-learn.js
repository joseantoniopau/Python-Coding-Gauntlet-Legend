/* Everything you read rather than fight: cards, repos, quests, what you have proved.
 *
 * Cut out of main.js, which still owns the state and the flow. The two import
 * each other: nothing in here runs until main.js has finished loading. */
import * as stage from './storystage.js';
import { audio } from './audio.js';
import { api } from './api.js';
import { openLastRoom } from './main-exam.js';
import {
  $, G, REPO_HEADLINE, closeModal, confirmThen, destroyRepo, el, enterRepo,
  fmtTime, go, loadRegion, lootHtml, markdownish, metalHtml, modal, panel,
  playStoryQueue, refresh, returnToWorld, say, sealedTitle, showLootDrop,
  startNext, startRepo, story, toast,
} from './main.js';

/* The board. Sixteen repositories, what each one costs in minutes, and which
 * ones have already been handed back green. */
export async function paintRepos() {
  const board = (G.state.mini_repos || { repos: [] });
  const openId = G.state.active_encounter && G.state.active_encounter.repo_id;
  const open = openId
    && ((board.repos || []).find(r => r.id === openId) || { title: openId }).title;
  panel('MINI-REPO BATTLES', `
    <p class="small muted">${board.blurb || ''}</p>
    ${open ? `<div class="frame" style="padding:12px;margin-bottom:12px">
      <div class="section-title">A REPOSITORY IS OPEN</div>
      <p class="small">You are part-way through <b>${open}</b>. The clock has not
      stopped and your edits are where you left them.</p>
      <button class="btn primary" id="repo-resume">GO BACK TO IT</button>
      <button class="btn" id="repo-abandon">PUT IT DOWN</button>
    </div>` : ''}
    <div class="list-item" id="repo-measured" style="margin-bottom:10px">
      <span class="t">MEASURED: <b id="repo-measured-state">OFF</b></span>
      <span class="d">Turn this on and the next repository you open is a
        practical rather than a lesson: no pointer at the file to start in, no
        task shapes, no list of which tests are the targets, no companion, and
        a clock that is running whether or not you are typing. Nothing is
        taught while it is on — which is what makes the result mean something.
      </span>
    </div>
    <div class="grid2" id="repo-list"></div>
    <p class="small muted" style="margin-top:12px">A Mini-Repo has no spells, no
    probes and no worked solution while it is running. It does not need them:
    nothing is hidden from you, the suite can be run as often as you like, and
    the debrief afterwards always names the lesson and the file it lived in —
    including when the attempt fails.</p>`);
  const host = $('#repo-list');
  for (const card of board.repos || []) {
    const row = el('div', 'list-item',
      `<span class="t">${card.cleared ? '✔ ' : ''}${card.title}</span>
       <span class="d">${(card.shapes || []).join(' · ').replace(/_/g, ' ').toLowerCase()}
         <br><span class="muted small">${card.difficulty} · ${card.files} files ·
         ${Math.round(card.target_seconds / 60)} min · ${(card.tags || []).join(', ')}</span>
       </span>`);
    row.onclick = () => startRepo(card.id, G.repoMeasured ? 'interview' : 'adventure');
    host.appendChild(row);
  }
  const measured = $('#repo-measured');
  const state = $('#repo-measured-state');
  state.textContent = G.repoMeasured ? 'ON' : 'OFF';
  state.style.color = G.repoMeasured ? 'var(--red)' : '';
  measured.onclick = () => {
    G.repoMeasured = !G.repoMeasured;
    state.textContent = G.repoMeasured ? 'ON' : 'OFF';
    state.style.color = G.repoMeasured ? 'var(--red)' : '';
    audio.sfx('select');
  };
  const resume = $('#repo-resume');
  if (resume) resume.onclick = () => openRepo();
  const abandon = $('#repo-abandon');
  if (abandon) {
    abandon.onclick = async () => {
      const r = await api.leaveRepo();
      toast('PUT DOWN', r.message || 'Nothing was graded.', '');
      await refresh();
      paintRepos();
    };
  }
}

/* Resume the repository already open on the server, with the edits it kept. */
export async function openRepo() {
  const payload = await api.repo();
  if (payload.error) {
    toast('NOTHING OPEN', payload.message || payload.error, 'red');
    return;
  }
  enterRepo(payload);
}

export async function showRepoResult(result) {
  G.lastResult = result;
  await refresh();
  const mr = result.mini_repo || {};
  const verdict = mr.verdict || {};
  const debrief = mr.debrief || {};
  const rankColour = { S: 'var(--gold-hi)', A: 'var(--green)', B: 'var(--blue)',
    C: 'var(--orange)', LEARNING_CLEAR: 'var(--violet)' }[result.rank] || 'var(--red)';
  audio.sfx(result.solved ? (result.rank === 'S' ? 'victory' : 'crit') : 'fail');

  let html = `<h2 style="color:${result.solved ? rankColour : 'var(--red)'}">
      ${REPO_HEADLINE[verdict.outcome] || 'HANDED BACK'}${
        result.solved ? ` — RANK ${result.rank}` : ''}</h2>
    <div class="row" style="flex-wrap:wrap;gap:6px;margin-bottom:12px">
      <span class="tag gold">+${result.xp} XP</span>
      <span class="tag blue">${fmtTime(result.seconds)} / target
        ${fmtTime(result.target_seconds)}</span>
      <span class="tag ${verdict.passed === verdict.total && verdict.total
        ? 'green' : 'red'}">${verdict.passed || 0} / ${verdict.total || 0} TESTS</span>
      ${result.skill ? `<span class="tag violet">${result.skill.replace(/_/g, ' ')}
        → ${result.skill_state ? Math.round(result.skill_state.mastery) : '—'}</span>` : ''}
      ${verdict.in_time === false ? '<span class="tag red">OVER THE CLOCK</span>' : ''}
    </div>
    <p>${markdownish(verdict.message || '')}</p>`;

  if ((verdict.tests || []).length) {
    html += '<h3>THE SUITE</h3>';
    for (const row of verdict.tests) {
      const icon = row.status === 'pass' ? '✔' : row.status === 'timeout' ? '⧗'
        : row.status === 'missing' ? '∅' : '✖';
      const colour = row.status === 'pass' ? 'var(--green)' : 'var(--red)';
      html += `<div class="small" style="line-height:1.7">
        <span style="color:${colour}">${icon}</span>
        <span class="muted">${row.id.split('::')[0]} ::</span>
        ${row.id.split('::')[1] || ''}
        ${row.target ? '<span class="tag gold">TARGET</span>' : ''}
        ${row.message ? `<br><span class="muted" style="margin-left:18px">${
          markdownish(row.message)}</span>` : ''}</div>`;
    }
  }
  if ((verdict.regressions || []).length) {
    html += `<p class="small" style="color:var(--red)">⛊ ${verdict.regressions.length}
      test(s) that were green when you arrived are not green now. That is the
      whole of what PRESERVE CONTRACT means.</p>`;
  }

  /* Learning never dead-ends, including here. The lesson and the file the cause
   * lived in arrive even after a tampered attempt; the reference patch is the
   * worked solution and follows the same rule worked solutions always do. */
  if (debrief.lesson) {
    html += `<h3>WHAT THIS WAS ABOUT</h3><p>${markdownish(debrief.lesson)}</p>`;
  }
  if (debrief.where) {
    html += `<p class="small muted">The cause lived in
      <code>${debrief.where}</code>.</p>`;
  }
  if ((debrief.solution || []).length) {
    html += '<h3>THE REFERENCE PATCH</h3>';
    for (const fix of debrief.solution) {
      html += `<p class="small"><b>${fix.path}</b></p>
        <pre class="spell-body" style="color:var(--red)">${
          (fix.old || '(new file)').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>
        <pre class="spell-body" style="color:var(--green)">${
          (fix.new || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>
        ${fix.why ? `<p class="small muted">${markdownish(fix.why)}</p>` : ''}`;
    }
    html += `<p class="small muted">That is one way, not the only one. A suite
      that goes green on your version is your version passing, not this one.</p>`;
  }

  if (result.coach && result.coach.available) {
    if (result.coach.questions.length) {
      html += '<h3>THE COACH ASKS</h3><ul style="line-height:1.9;color:var(--ink-dim)">'
        + result.coach.questions.map(q => `<li>${q}</li>`).join('') + '</ul>';
    }
    if (result.coach.analysis) html += `<p>${markdownish(result.coach.analysis)}</p>`;
  }
  if (result.training_camp && !result.solved) {
    html += `<h3>TRAINING CAMP — ${result.training_camp.name.toUpperCase()}</h3>
      <p>${result.training_camp.why}</p>`;
  }
  html += lootHtml(result.loot);
  // A Mini-Repo resolves through the same outcome path, so it pays metal too.
  html += metalHtml(result.metal);
  if (result.achievements && result.achievements.length) {
    html += result.achievements.map(a =>
      `<p class="small"><span class="tag gold">ACHIEVEMENT</span> ${a.name} —
        ${a.desc}</p>`).join('');
  }
  if (result.companion_line) {
    html += `<p class="small" style="color:var(--violet)">${result.companion_line}</p>`;
  }

  // The server closes the encounter on a clear, and on any result in a
  // measured run. When it has, the working surface behind this report has
  // nothing left to run against and says so.
  const retryable = !!(G.state.active_encounter
    && G.state.active_encounter.repo_id);
  if (!retryable && G.repo) {
    G.repo.finish(result.solved ? 'HANDED BACK — GREEN' : 'HANDED BACK');
  }
  html += `<div class="actions">
      ${retryable ? '<button class="btn primary" id="rr-retry">BACK TO THE CODE</button>' : ''}
      ${retryable ? '' : '<button class="btn primary" id="rr-next">ANOTHER REPOSITORY</button>'}
      <button class="btn" id="rr-world">RETURN TO THE WORLD</button>
    </div>`;

  const m = modal(html, { wide: true });
  const bind = (id, fn) => { const b = m.querySelector('#' + id); if (b) b.onclick = fn; };
  // The clock never restarted: the server grades on enc.started_at, so closing
  // this and carrying on is exactly what it looks like.
  bind('rr-retry', () => closeModal());
  bind('rr-next', () => { closeModal(); destroyRepo(); go('repos'); });
  bind('rr-world', () => {
    closeModal();
    destroyRepo();
    returnToWorld();
    playStoryQueue();
  });

  if (result.loot) {
    showLootDrop(result.loot);
    audio.sfx('loot');
  }
  if (result.story && result.story.length) {
    G.storyQueue = (G.storyQueue || []).concat(result.story);
  }
  if (result.levels_gained) {
    toast('LEVEL UP', `Level ${G.state.player.level} — `
      + `${result.unspent_points} point(s) waiting in GEAR.`, 'gold');
  }
}

export function paintStatus() {
  const s = G.state;
  const r = s.readiness;
  const skills = s.skills.filter(k => k.attempts > 0 || k.mastery > 0);
  const rows = (skills.length ? skills : s.skills.slice(0, 12)).map(k =>
    `<div class="skill-row">
      <span class="sn">${k.name.replace(/_/g, ' ')}</span>
      <span class="bar"><i style="width:${k.mastery}%"></i></span>
      <span class="sv">${Math.round(k.mastery)}</span>
      <span class="stage">${k.stage}</span>
    </div>`).join('');

  const gates = r.gates.map(g =>
    `<div class="gate ${g.passed ? 'pass' : 'fail'}">
      <span class="mark">${g.passed ? '✔' : '·'}</span><span>${g.label}</span></div>`).join('');

  const dims = r.dimensions.map(d =>
    `<div class="skill-row"><span class="sn">${d.label}</span>
      <span class="bar"><i style="width:${d.score}%"></i></span>
      <span class="sv">${d.score}</span></div>`).join('');

  panel('STATUS', `
    <div class="grid2">
      <div class="frame" style="padding:14px">
        <div class="section-title">THE ARCHITECT</div>
        <p class="small">LV ${s.player.level} · ${s.player.title}<br>
          ${s.player.xp} XP · ${s.player.gold} gold · best combo ${s.player.best_combo}<br>
          Profile: <b style="color:var(--gold)">${s.player.profile === 'GENERAL_SWE' ? 'GENERAL PYTHON' : s.player.profile.replace(/_/g, ' ')}</b><br>
          Region: ${s.player.region.replace(/_/g, ' ')}</p>
        <div class="section-title">READINESS ${r.overall}%</div>
        ${dims}
        <p class="small" style="color:var(--violet);margin-top:10px">${r.verdict}</p>
      </div>
      <div class="frame" style="padding:14px">
        <div class="section-title">READINESS GATES ${r.gates_passed}/${r.gates_total}</div>
        ${gates}
        <p class="small muted" style="margin-top:10px">
          Beating the final castle requires every gate. An average cannot substitute
          for a gate, because each practical task needs a correct solution.</p>
      </div>
    </div>
    <div class="frame" style="padding:14px;margin-top:12px">
      <div class="section-title">SKILLS — EVIDENCE, NOT EXPOSURE</div>
      ${rows}
    </div>
    <div class="grid2" style="margin-top:12px">
      <div class="frame" style="padding:14px">
        <div class="section-title">WEAPONS</div>
        ${G.world.weapons.map(w => {
          const tier = s.weapons[w.id] || 0;
          return `<div class="skill-row"><span class="sn">${w.name}</span>
            <span class="bar"><i style="width:${tier * 25}%;background:var(--gold)"></i></span>
            <span class="sv">${tier ? 'T' + tier : '—'}</span></div>`;
        }).join('')}
      </div>
      <div class="frame" style="padding:14px">
        <div class="section-title">ACHIEVEMENTS ${s.achievements.length}/${G.world.achievements.length}</div>
        ${G.world.achievements.map(a =>
          `<div class="gate ${s.achievements.includes(a.id) ? 'pass' : 'fail'}">
            <span class="mark">${s.achievements.includes(a.id) ? '✔' : '·'}</span>
            <span>${a.name} <span class="muted small">— ${a.desc}</span></span></div>`).join('')}
      </div>
    </div>
    <div class="frame" style="padding:14px;margin-top:12px">
      <div class="section-title">COMPANIONS</div>
      ${G.world.companions.map(c => s.companions.includes(c.id)
        ? `<p class="small"><span class="tag green">${c.name}</span> "${c.line}"</p>`
        : `<p class="small muted"><span class="tag">${c.name}</span> ${c.unlock}</p>`).join('')}
    </div>`);
}

/* The board, from state.quests. The old panel rendered state.daily.quests — the
 * three-a-day chores — and called it the quest log while seventy-four authored
 * quests sat unreferenced behind it. */
export function paintQuests() {
  const s = G.state;
  const board = s.quests || { available: [], active: [], done: [], locked: [], counts: {} };
  const counts = board.counts || {};

  const ladder = (s.ladder || []).map(r => `
    <div class="rung ${r.state}">
      <span class="rn">${r.number}</span>
      <span class="grow"><b>${r.title}</b> — ${r.goal}
        ${r.state === 'current'
          ? `<br><span class="muted small">${r.progress.clears}/${r.progress.clears_target} cleared · mastery ${r.progress.mastery}/${r.progress.mastery_target}</span>`
          : r.state === 'skipped'
          ? `<br><span class="muted small">The Trial placed you past this one. It is open, not finished — everything in it is still served.</span>`
          : ''}</span>
      <span>${r.state === 'done' ? '✔'
        : r.state === 'skipped' ? 'SKIPPED'
        : r.state === 'current' ? `${r.progress.percent}%` : ''}</span>
    </div>`).join('');

  panel('QUEST LOG', `
    <div class="row" style="flex-wrap:wrap;margin-bottom:12px">
      <span class="tag gold">${counts.active || 0} RUNNING</span>
      <span class="tag green">${counts.available || 0} OFFERED</span>
      <span class="tag">${counts.done || 0} FINISHED</span>
      <span class="tag red">${(board.locked || []).length} LOCKED</span>
      <span class="tag violet">${counts.total || 0} IN THE WORLD</span>
    </div>
    <div id="q-active"></div>
    <div id="q-available"></div>
    <div id="q-locked"></div>
    <div id="q-done"></div>
    <div class="frame" style="padding:14px;margin-bottom:12px">
      <div class="section-title">WHOSE STORY THIS IS</div>
      <div id="q-chains"></div>
    </div>
    <div class="frame" style="padding:14px;margin-top:12px">
      <div class="section-title">THE CURRICULUM</div>
      ${ladder || '<p class="small muted">No ladder yet.</p>'}
    </div>
    <div class="frame" style="padding:14px;margin-top:12px">
      <div class="section-title">RETESTS DUE (${s.retests_due.length})</div>
      ${s.retests_due.length ? s.retests_due.map(r => `<div class="list-item">
        <span class="t">${r.family.replace(/_/g, ' ').toUpperCase()}</span>
        <span class="d">${r.days_overdue > 0 ? r.days_overdue + ' days overdue' : 'due now'}
          · interval stage ${r.stage}${r.lapses ? ` · ${r.lapses} lapse(s)` : ''}</span>
        </div>`).join('')
      : '<p class="small muted">Nothing due. Every pattern you have learned is currently within its interval.</p>'}
    </div>
    <div class="frame" style="padding:14px;margin-top:12px">
      <div class="section-title">WEAKEST AREAS</div>
      ${s.weakness.length
        ? s.weakness.map(w => `<span class="tag red">${w.replace(/_/g, ' ')}</span> `).join('')
        : '<p class="small muted">Not enough evidence yet — play a few encounters.</p>'}
      <p class="small muted" style="margin-top:10px">
        These are computed from real failures, hint dependence and error rate.
        Never from how long you have been playing.</p>
    </div>
    <div class="actions">
      <button class="btn primary" id="q-next">NEXT ADAPTIVE ENCOUNTER</button>
    </div>`);

  questSection($('#q-active'), 'RUNNING', board.active || [],
    'Press REPORT IN to hand one back. If it is not finished yet, the giver '
    + 'says how far along it is instead of taking it.');
  questSection($('#q-available'), 'OFFERED NOW', board.available || [],
    'Ordered by story: the next step of somebody you already know comes before '
    + "a stranger's errand.");
  questSection($('#q-locked'), 'NOT YET OFFERED', (board.locked || []).slice(0, 12),
    'Closest first. Each one names the single thing standing in the way.');
  const done = board.done || [];
  questSection($('#q-done'), 'FINISHED', done.slice(-12).reverse(),
    done.length > 12 ? `The last twelve of ${done.length}.` : '');

  $('#q-next').onclick = () => startNext();
  showChains();
}

/* One section of the board, grouped by chain. A chain is somebody's life told
 * across four quests, so the log says whose life it is rather than listing four
 * unrelated errands. */
export function questSection(host, title, entries, blurb) {
  if (!host) return;
  host.innerHTML = '';
  if (!entries.length) return;
  const frame = el('div', 'frame');
  frame.style.cssText = 'padding:14px;margin-bottom:12px';
  frame.appendChild(el('div', 'section-title', `${title} (${entries.length})`));
  if (blurb) frame.appendChild(el('div', 'muted small', blurb));

  // Insertion order is the server's order, and the server already sorted for
  // story. Grouping must not disturb it, so the first appearance of a chain
  // fixes that chain's position.
  const groups = new Map();
  for (const q of entries) {
    const key = q.chain || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(q);
  }
  for (const [chain, rows] of groups) {
    if (chain) {
      const first = rows[0];
      frame.appendChild(el('div', 'section-title',
        `${first.chain_title.toUpperCase()} — ${first.giver_name}`));
    } else if (groups.size > 1) {
      frame.appendChild(el('div', 'section-title', 'STANDING OFFERS'));
    }
    for (const q of rows) frame.appendChild(questRow(q));
  }
  host.appendChild(frame);
}

export function questRow(q) {
  const locked = q.state === 'locked';
  const row = el('div', `list-item ${locked ? 'locked' : ''}`);
  row.style.cursor = 'default';
  const target = q.objective && (q.objective.count || q.objective.depth);
  row.innerHTML = `
    <span class="t">${locked ? '⚿ ' : q.state === 'done' ? '☑ ' : ''}${q.title}
      <span class="tag">${q.kind}</span>
      <span class="tag violet">${q.tier_name}</span>
      ${q.chain ? `<span class="tag blue">step ${q.step}/${q.steps}</span>` : ''}
      ${q.final_step ? '<span class="tag gold">LAST STEP</span>' : ''}</span>
    <span class="d">${q.premise}<br>
      <b style="color:var(--gold-hi)">${q.objective_text}</b>
      ${target > 1 ? ` <span class="muted small">(${target} of them)</span>` : ''}
      <br><span class="muted small">${q.giver_name} · ${q.region_name}
      ${q.reward_lines && q.reward_lines.length
        ? ' · pays ' + q.reward_lines.join(', ') : ''}</span>
      ${locked ? `<br><span class="tag red">STILL OWED</span>
        <span class="muted small">${q.blocked_by}${q.blocked_count > 1
          ? ` — and ${q.blocked_count - 1} more` : ''}</span>` : ''}
    </span>`;

  const progress = el('div');
  const actions = el('div', 'row');
  actions.style.marginTop = '8px';
  actions.style.flexWrap = 'wrap';

  if (q.state === 'available') {
    const take = el('button', 'btn small primary', 'ACCEPT');
    take.onclick = () => acceptQuest(q, take);
    const hear = el('button', 'btn small', 'HEAR THEM OUT');
    hear.onclick = () => showOffer(q);
    actions.append(take, hear);
  } else if (q.state === 'active') {
    const turn = el('button', 'btn small good', 'REPORT IN');
    turn.onclick = () => turnInQuest(q, turn, progress);
    const drop = el('button', 'btn small', 'PUT IT DOWN');
    drop.onclick = () => abandonQuest(q);
    actions.append(turn, drop);
  } else if (locked) {
    // Every requirement, not just the first, because the first is only the
    // nearest one and the player is entitled to the whole bill.
    for (const need of q.requirements || []) {
      progress.appendChild(el('div', `gate ${need.met ? 'pass' : 'fail'}`,
        `<span class="mark">${need.met ? '✔' : '·'}</span>
         <span>${need.text}${need.required > 1
           ? ` <span class="muted small">— ${need.current}/${need.required}</span>` : ''}</span>`));
    }
  }
  if (actions.children.length) row.appendChild(actions);
  row.appendChild(progress);
  return row;
}

export async function acceptQuest(q, btn) {
  // Called from the row's own button and from the offer modal, which has none.
  const lock = (v) => { if (btn) btn.disabled = v; };
  lock(true);
  let r;
  try {
    r = await api.acceptQuest(q.id);
  } catch (e) { lock(false); toast('NOT TAKEN', e.message, 'red'); return; }
  if (r.error === 'sealed') { lock(false); toast(sealedTitle(r), r.message, 'red'); return; }
  if (r.refused) {
    lock(false);
    toast('NOT YET', r.blocked_by, 'red');
    return;
  }
  audio.sfx('unlock');
  say(q.giver_name.toUpperCase(), (r.lines || []).concat(
    r.objective ? [`OBJECTIVE — ${r.objective}`] : []), 'scholar');
  await refresh();
  paintQuests();
}

/* What the giver actually says when you walk up to them. The board row is the
 * summary; this is the scene, and it is the only place the setup lines exist. */
export async function showOffer(q) {
  let offer;
  try {
    offer = await api.quest(q.id);
  } catch (e) { toast('NOBODY ANSWERS', e.message, 'red'); return; }
  if (offer.error) { toast('NOBODY ANSWERS', offer.message || offer.error, 'red'); return; }
  const m = modal(`<h2>${offer.title}</h2>
    <p class="small muted">${offer.giver_name} · ${offer.region_name} ·
      ${offer.tier_name}${offer.chain_title ? ` · ${offer.chain_title}` : ''}</p>
    ${offer.chain_premise ? `<p class="small">${offer.chain_premise}</p>` : ''}
    ${(offer.lines || []).map(l => `<p>${l}</p>`).join('')}
    <h3>WHAT IT ASKS</h3>
    <p>${offer.objective_text}
      <br><span class="muted small">${offer.kind_blurb || ''}</span></p>
    <h3>WHAT IT PAYS</h3>
    <p class="small">${(offer.reward_lines || []).join(' · ') || 'Nothing but the ending.'}</p>
    <div class="actions">
      <button class="btn primary" id="of-take">TAKE IT</button>
      <button class="btn" id="of-no">NOT NOW</button>
    </div>`);
  m.querySelector('#of-no').onclick = closeModal;
  m.querySelector('#of-take').onclick = () => {
    closeModal();
    acceptQuest(q);
  };
}

/* One person's whole arc, offered under the board. A chain is four quests about
 * the same life, so it is worth being able to read the life rather than the
 * four rows it was cut into. */
export async function showChains() {
  const host = $('#q-chains');
  if (!host) return;
  host.innerHTML = '<p class="small muted">Reading the chains…</p>';
  let payload;
  try {
    payload = await api.chains();
  } catch (e) {
    if (host.isConnected) {
      host.innerHTML = `<p class="small muted">The chains could not be read — ${e.message}</p>`;
    }
    return;
  }
  if (!host.isConnected) return;   // the screen changed while this was in flight
  // A chain nobody has started is a list of four titles the player has no
  // context for. Show the ones that have moved, and the ones that are finished.
  const chains = (payload.chains || []).filter(c => c.done > 0
    || (c.steps || []).some(x => x.state === 'available'));
  if (!chains.length) {
    host.innerHTML = `<p class="small muted">No chain has opened yet. There are
      ${(payload.chains || []).length} of them in this world.</p>`;
    return;
  }
  const running = new Set(((G.state.quests || {}).active || []).map(x => x.id));
  host.innerHTML = chains.map(c => `
    <div class="list-item" style="cursor:default">
      <span class="t">${c.title.toUpperCase()} — ${c.giver_name}
        <span class="tag">${c.region_name}</span>
        <span class="tag ${c.complete ? 'green' : 'violet'}">${c.done}/${c.total}</span></span>
      <span class="d">${c.premise}
        ${(c.steps || []).map((step, i) => `<span class="rung ${
          step.state === 'done' ? 'done'
            : running.has(step.id) ? 'current'
            : step.state === 'locked' ? 'locked' : 'next'}">
          <span class="rn">${i + 1}</span>
          <span class="grow">${step.title}${step.state === 'locked' && step.blocked_by
            ? ` <span class="muted small">— ${step.blocked_by}</span>` : ''}</span>
          <span>${step.state === 'done' ? '✔' : running.has(step.id) ? '…' : ''}</span>
        </span>`).join('')}
        ${c.epilogue ? `<br><span class="small" style="color:var(--violet)">${
          c.epilogue}</span>` : ''}
      </span></div>`).join('');
}

export async function abandonQuest(q) {
  const m = modal(`<h2>PUT IT DOWN</h2>
    <p>${q.title} goes back on the board. Nothing is lost — progress you have
    already made is kept, and ${q.giver_name} will offer it again.</p>
    <div class="actions">
      <button class="btn danger" id="ab-yes">PUT IT DOWN</button>
      <button class="btn" id="ab-no">KEEP IT</button>
    </div>`);
  m.querySelector('#ab-no').onclick = closeModal;
  m.querySelector('#ab-yes').onclick = async () => {
    closeModal();
    let r;
    try {
      r = await api.abandonQuest(q.id);
    } catch (e) { toast('STILL YOURS', e.message, 'red'); return; }
    if (r.error === 'sealed') { toast(sealedTitle(r), r.message, 'red'); return; }
    audio.sfx('select');
    await refresh();
    paintQuests();
  };
}

/* Handing a quest back is also how the log learns how far along it is: the
 * server refuses an unfinished one with its own progress numbers attached, so
 * the bar below is the server's count and not a guess. */
export async function turnInQuest(q, btn, host) {
  btn.disabled = true;
  let r;
  try {
    r = await api.turnInQuest(q.id);
  } catch (e) { btn.disabled = false; toast('NOT ACCEPTED', e.message, 'red'); return; }
  btn.disabled = false;
  if (r.error === 'sealed') { toast(sealedTitle(r), r.message, 'red'); return; }
  if (r.error === 'not finished') {
    const p = r.progress || {};
    host.innerHTML = `
      <div class="skill-row" style="margin-top:8px">
        <span class="sn">PROGRESS</span>
        <span class="bar"><i style="width:${p.percent || 0}%"></i></span>
        <span class="sv">${p.current || 0}/${p.required || 1}</span></div>
      <div class="small muted">${p.text || q.objective_text}${
        p.failures !== undefined
          ? ` · ${p.failures}/${p.failures_allowed} allowed failures spent` : ''}</div>`;
    audio.sfx('tick');
    return;
  }
  if (r.error) { toast('NOT ACCEPTED', r.error, 'red'); return; }
  audio.sfx('levelup');
  if (r.chain_complete) {
    toast('A STORY ENDS', `${q.chain_title} is finished.`, 'violet');
  }
  const lines = (r.lines || []).concat(
    (r.consequence && r.consequence.npc_line) ? [r.consequence.npc_line] : [],
    r.reward_lines || []);
  if (lines.length) say(q.giver_name.toUpperCase(), lines, 'scholar');
  else toast('TURNED IN', `${q.title} — ${(q.reward_lines || []).join(', ')}`, 'gold');
  await refresh();
  paintQuests();
}

export function paintGrimoire() {
  // state.grimoire is one list holding two id spaces: pattern names written by
  // the engine on a clear, and story card ids written by the narrative. Only the
  // pattern names match the deck below; the story cards are resolved to their
  // content by quest_log.cards, which is where they are rendered from.
  const earned = G.state.grimoire || [];
  const cards = {
    HASH_MAP: { when: 'you need fast lookup by key, or counts',
      signals: 'seen before, count, frequency, duplicate, pair, group by',
      model: 'trade memory for lookup speed', time: 'O(n)', space: 'O(n)',
      tpl: 'seen = {}\nfor i, v in enumerate(nums):\n    if target - v in seen:\n        return [seen[target-v], i]\n    seen[v] = i',
      fail: 'recording the value before checking it, so it pairs with itself' },
    SLIDING_WINDOW: { when: 'a contiguous range under a constraint',
      signals: 'contiguous, substring, subarray, longest, shortest, at most, at least',
      model: 'expand right; while invalid, shrink left', time: 'O(n)', space: 'O(k)',
      tpl: 'left = 0\nfor right in range(len(data)):\n    add(data[right])\n    while invalid():\n        remove(data[left])\n        left += 1\n    update_best()',
      fail: 'leaving zero-count keys in the dict so len() lies' },
    TWO_POINTER: { when: 'sorted input, or a converging/chasing scan',
      signals: 'sorted, pair, palindrome, in place, O(1) space',
      model: 'move whichever pointer can improve the answer', time: 'O(n)', space: 'O(1)',
      tpl: 'lo, hi = 0, len(data) - 1\nwhile lo < hi:\n    if too_small: lo += 1\n    elif too_big: hi -= 1\n    else: return ...',
      fail: 'using <= so an element pairs with itself' },
    BFS: { when: 'the shortest path in an unweighted graph or grid',
      signals: 'shortest, fewest steps, minimum moves, level by level',
      model: 'expand in rings; first arrival is shortest', time: 'O(V+E)', space: 'O(V)',
      tpl: 'q = deque([start]); seen = {start}\nwhile q:\n    node = q.popleft()\n    for nxt in neighbours(node):\n        if nxt not in seen:\n            seen.add(nxt); q.append(nxt)',
      fail: 'marking visited on pop instead of on push' },
    DFS: { when: 'explore everything, or enumerate all paths',
      signals: 'all paths, connected component, island, can you reach',
      model: 'commit to one path, then unwind', time: 'O(V+E)', space: 'O(V)',
      tpl: 'def walk(node):\n    if node in seen: return\n    seen.add(node)\n    for nxt in neighbours(node):\n        walk(nxt)',
      fail: 'a global visited set when you needed per-path backtracking' },
    STACK: { when: 'the most recent item matters most',
      signals: 'matching, nesting, undo, next greater, valid parentheses',
      model: 'LIFO; the top is what you can act on', time: 'O(n)', space: 'O(n)',
      tpl: 'stack = []\nfor item in items:\n    while stack and resolves(stack[-1], item):\n        stack.pop()\n    stack.append(item)',
      fail: 'forgetting to check the stack is empty at the end' },
    DP: { when: 'overlapping subproblems with reusable answers',
      signals: 'count the ways, minimum cost, longest subsequence, can you make',
      model: 'solve small, store, reuse', time: 'O(n·states)', space: 'O(n)',
      tpl: 'dp = [base] * (n + 1)\nfor i in range(1, n + 1):\n    dp[i] = combine(dp[i-1], dp[i-2], ...)',
      fail: 'greedy where the optimum needed the full table' },
    TREE: { when: 'hierarchical data with two children per node',
      signals: 'root, leaf, subtree, depth, ancestor, BST',
      model: 'ask both children, combine, return upward', time: 'O(n)', space: 'O(h)',
      tpl: 'def walk(node):\n    if node is None: return base\n    return combine(walk(node.left), walk(node.right), node.val)',
      fail: 'comparing a node only to its direct children in a BST check' },
    BINARY_SEARCH: { when: 'sorted data, or a monotonic predicate over an answer',
      signals: 'sorted, find the smallest X such that, O(log n) required',
      model: 'halve the search space every comparison', time: 'O(log n)', space: 'O(1)',
      tpl: 'lo, hi = 0, n - 1\nwhile lo <= hi:\n    mid = (lo + hi) // 2\n    if hit: return mid\n    if low: lo = mid + 1\n    else: hi = mid - 1',
      fail: 'lo = mid rather than mid + 1, which never terminates' },
  };
  const known = Object.keys(cards).filter(k => earned.includes(k));
  const storyCards = ((G.state.quest_log || {}).cards) || [];
  // Patterns you have demonstrated that no deck card has been written for yet.
  // Listing them is honest; dropping them is what made the old count wrong.
  const undocumented = earned.filter(k => !cards[k] && k === k.toUpperCase());
  const html = (known.length ? known : []).map(k => {
    const c = cards[k];
    return `<div class="frame" style="padding:14px;margin-bottom:12px">
      <div class="section-title">${k.replace(/_/g, ' ')}</div>
      <p class="small"><b style="color:var(--gold)">WHEN</b> ${c.when}<br>
      <b style="color:var(--gold)">SIGNALS</b> ${c.signals}<br>
      <b style="color:var(--gold)">MENTAL MODEL</b> ${c.model}<br>
      <b style="color:var(--gold)">COST</b> ${c.time} time · ${c.space} space<br>
      <b style="color:var(--gold)">COMMON FAILURE</b> ${c.fail}</p>
      <pre class="spell-body">${c.tpl.replace(/</g, '&lt;')}</pre>
    </div>`;
  }).join('');
  const locked = Object.keys(cards).filter(k => !earned.includes(k))
    .map(k => `<span class="tag">${k.replace(/_/g, ' ')} — earn by solving</span> `).join('');

  const storyHtml = storyCards.map(c => `
    <div class="frame" style="padding:14px;margin-bottom:12px">
      <div class="section-title">${c.name.toUpperCase()}
        <span class="tag violet">${(c.pattern || '').replace(/_/g, ' ')}</span></div>
      <p class="small"><b style="color:var(--gold)">ASKED</b> ${c.front}<br>
      <b style="color:var(--gold)">ANSWERED</b> ${c.back}</p>
    </div>`).join('');

  panel('PATTERN GRIMOIRE', `
    <div class="actions"><button class="btn primary" id="grimoire-personal">MY CODE &amp; NOTES</button></div>
    <p class="small muted">Cards are earned by demonstrated use, not by walking into a
    region. ${known.length} of ${Object.keys(cards).length} pattern cards
    · ${storyCards.length} card(s) recovered from the story.</p>
    ${html || '<p class="small muted">No pattern card yet. Solve an encounter.</p>'}
    ${storyCards.length ? `<div class="section-title">RECOVERED FROM THE STORY</div>
      ${storyHtml}` : ''}
    ${undocumented.length ? `<div class="frame" style="padding:14px;margin-bottom:12px">
      <div class="section-title">PROVEN, NOT YET WRITTEN UP</div>
      <p class="small muted">You have evidence in these families. The deck has no card
      for them yet.</p>
      ${undocumented.map(k => `<span class="tag green">${k.replace(/_/g, ' ')}</span> `).join('')}
    </div>` : ''}
    <div class="frame" style="padding:14px">
      <div class="section-title">NOT YET EARNED</div>${locked || '—'}</div>`);
  $('#grimoire-personal').onclick = () => go('journal');
}

export async function paintSeed() {
  panel('THIS WORLD', `<div id="seed-body"><p class="small muted">Reading the
    card…</p></div>`);
  let card;
  try {
    card = await api.worldCard();
  } catch (e) {
    if ($('#seed-body')) {
      $('#seed-body').innerHTML = `<p class="small" style="color:var(--red)">
        The world card could not be read — ${e.message}</p>`;
    }
    return;
  }
  if (!$('#seed-body')) return;   // the screen changed while this was in flight
  if (card.error) {
    $('#seed-body').innerHTML = `<p class="small" style="color:var(--red)">
      ${card.message || card.error}</p>`;
    return;
  }
  const hour = card.first_hour || {};
  $('#seed-body').innerHTML = `
    <div class="frame" style="padding:14px;margin-bottom:12px">
      <div class="section-title">THE WORLD CODE</div>
      <div class="pixel" id="seed-code" style="font-size:20px;color:var(--gold-hi);
        letter-spacing:3px;margin:10px 0">${card.seed}</div>
      <p class="small muted">Anyone who types this code gets the same geography,
      the same dungeons and the same boss affixes. It is the whole world in eight
      characters.</p>
      <div class="actions">
        <button class="btn small" id="seed-copy">COPY THE CODE</button>
      </div>
    </div>
    <div class="frame" style="padding:14px;margin-bottom:12px">
      <div class="section-title">YOUR FIRST HOUR HERE</div>
      <p class="small">${hour.encounters || 0} encounters ·
        hardest difficulty ${hour.hardest_difficulty || '—'} ·
        ${hour.dungeons_reachable || 0} dungeon(s) in reach ·
        first boss at about ${fmtTime(hour.first_boss_seconds || 0)} of play.<br>
        <span style="color:${hour.gentle ? 'var(--green)' : 'var(--orange)'}">
        ${hour.gentle ? 'This seed opens gently.'
          : 'This seed does not open gently.'}</span></p>
    </div>
    <div class="frame" style="padding:14px;margin-bottom:12px">
      <div class="section-title">THE CARD</div>
      <pre class="spell-body" style="white-space:pre-wrap">${
        (card.card || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>
    </div>
    <div class="frame" style="padding:14px">
      <div class="section-title">ROLL A NEW WORLD</div>
      <p class="small">A new world re-draws the map, the dungeons and the boss
      affixes. Your character, your skills and everything you have proved stay
      exactly as they are — this moves the ground, not you.</p>
      <div class="row" style="flex-wrap:wrap">
        <input id="seed-in" class="explain" style="min-height:auto;height:44px;
          flex:1;min-width:200px" maxlength="40"
          placeholder="a world code, a number, or any phrase — blank for a surprise">
        <button class="btn danger" id="seed-go">ROLL IT</button>
      </div>
    </div>`;

  $('#seed-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(card.seed);
      toast('COPIED', `${card.seed} is on your clipboard.`, 'green');
    } catch (e) {
      // Clipboard access is refused in plenty of ordinary configurations.
      toast('NOT COPIED', `Read it off the screen: ${card.seed}`, 'red');
    }
  };
  $('#seed-go').onclick = () => {
    const typed = $('#seed-in').value.trim();
    confirmThen('ROLL A NEW WORLD',
      `The map, the dungeons and the boss affixes are all re-drawn${
        typed ? ` from “${typed}”` : ''}. Save first if you want this one back.`,
      'ROLL IT', async () => {
        let r;
        try {
          r = await api.newWorld(typed || 0);
        } catch (e) { toast('NOT ROLLED', e.message, 'red'); return; }
        if (r.error === 'sealed') { toast(sealedTitle(r), r.message, 'red'); return; }
        if (r.error) { toast('NOT ROLLED', r.message || r.error, 'red'); return; }
        audio.sfx('levelup');
        await refresh();
        // The canonical code is what came back, not what was typed.
        toast('A NEW WORLD', `${r.seed} — the ground has moved.`, 'gold');
        loadRegion(G.state.player.region);
        paintSeed();
      });
  };
}

/* FOURTEEN BOSSES, FOURTEEN KEYS, FOURTEEN ROADS, ONE DOOR.
 *
 * The keys are not items. There is no state["keys"] in the save and nothing
 * here can drop, sell or lose one: `world.keys_held(cleared_bosses)` derives
 * the whole ring from the kill list, so beating the boss IS the possession.
 * This screen is a reading of that, which is why it has no buttons except the
 * one that opens the door.
 *
 * THE LINE AT THE BOTTOM IS THE POINT OF THE SCREEN. A player looking at
 * "3 / 14" is one small assumption away from believing the exam is eleven boss
 * fights away. It is not, it never will be, and the sentence saying so comes
 * off the server (`finalexam.practical_gate`) rather than being retyped here,
 * so there is exactly one place it can be got wrong. */
export async function paintKeyring() {
  panel('THE KEYRING', '<p class="small muted">Counting the wards…</p>');
  let view;
  try {
    view = await api.keys();
  } catch (e) { toast('THAT PANEL WILL NOT OPEN', e.message, 'red'); return; }
  const portal = view.portal || {};
  const practical = view.practical || {};
  const held = view.held ? view.held.length : 0;
  const need = view.required | 0;

  const rows = (view.keys || []).map(k => `
    <div class="list-item ${k.held ? '' : 'locked'}"
         style="${k.held ? `border-left:3px solid ${k.colour}` : ''}">
      <span class="t" style="${k.held ? `color:${k.colour}` : ''}">
        ${k.held ? '⚿ ' : '· '}${k.name.toUpperCase()}</span>
      <span class="d">${k.held ? k.line
        : `Held by ${k.boss_name}, in ${k.region_name}.`}<br>
        <span class="muted small">opens ${k.opens_name}</span></span>
    </div>`).join('');

  panel('THE KEYRING', `
    <p class="small">Every boss in the realm is holding one. Beating it is the
    possession — there is nothing to carry, nothing to lose, and nothing to
    sell. Each key opens exactly one road, and the road is named on it.</p>

    <div class="frame" style="padding:16px;margin:12px 0;border-left:4px solid ${
      portal.open ? 'var(--gold-hi)' : 'var(--violet)'}">
      <div class="section-title" style="margin-top:0">${
        portal.name || 'THE STANDING PORTAL'}</div>
      <p class="small">${portal.where || ''}</p>
      <p class="small"><span class="tag ${portal.open ? 'gold' : ''}">${held} / ${need}
        WARDS LIT</span>${portal.open ? '<span class="tag green">OPEN</span>' : ''}</p>
      <span class="bar"><i style="width:${need ? (held / need) * 100 : 0}%;
        background:${portal.open ? 'var(--gold-hi)' : 'var(--violet)'}"></i></span>
      <p class="small muted" style="margin-top:8px">${portal.line || ''}</p>
      ${portal.open ? '<button class="btn primary" id="keys-enter">STEP THROUGH ✦</button>'
        : ''}
    </div>

    <div class="frame" style="padding:14px;margin:12px 0;
         border-left:4px solid var(--green)">
      <div class="section-title" style="margin-top:0">
        THE PRACTICAL IS NOT BEHIND THIS DOOR</div>
      <p class="small">${practical.line || ''}</p>
      <p class="small muted">${practical.where || ''}</p>
      <button class="btn" id="keys-exam">SIT IT NOW ✦</button>
    </div>

    ${rows}`);

  const enter = $('#keys-enter');
  if (enter) {
    enter.onclick = async () => {
      const res = await api.enterPortal();
      if (!res.ok) return toast('IT DOES NOT OPEN', res.message || res.error, 'red');
      audio.sfx('unlock');
      toast((res.trial || {}).name || 'THE LAST ROOM', res.message || '', 'gold');
      paintKeyring();
      // The arrival, before the desk and before any clock.
      const roll = await api.rollCall().catch(() => null);
      await story(stage.portalScene(res, roll));
      openLastRoom(res);
    };
  }

  const exam = $('#keys-exam');
  // The measurement, from the screen that counts the keys, with the keys
  // uncounted. This button is here specifically so the answer to "do I need
  // these first" is a thing the player can press rather than read.
  if (exam) exam.onclick = () => go('exam');
}
