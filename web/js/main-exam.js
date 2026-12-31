/* The measured runs: the diagnostic, the interview, the last room.
 *
 * Cut out of main.js, which still owns the state and the flow. The two import
 * each other: nothing in here runs until main.js has finished loading. */
import * as tutor from './tutor.js';
import * as uikit from './uikit.js';
import * as finaleui from './finaleui.js';
import * as stage from './storystage.js';
import { api } from './api.js';
import { audio } from './audio.js';
import { Editor } from './editor.js';
import {
  $, G, chooseBuild, closeModal, confirmThen, enterBattle, fmtTime, go, loadRegion,
  modal, paintWorldSide, panel, playEndingCutscene, refresh, returnToWorld,
  showInterviewReport, story, toast,
} from './main.js';

export async function startMeasured(action) {
  tutor.sync({ run_open: true });
  try { return await action(); } finally { await refresh(); }
}

export function paintInterview() {
  const s = G.state;
  // A run that is already going is the only thing on this screen that matters.
  // Without this the only door back into a measured run is starting a second
  // one, which is the same as being told the first one is gone.
  const run = s.interview;
  const live = run ? `
    <div class="frame" style="padding:14px;margin-bottom:12px;border-color:var(--red)">
      <div class="section-title">A RUN IS OPEN</div>
      <p class="small">${run.format === 'LIVE_SCREEN' ? 'TIMED SESSION' : run.format.replace(/_/g, ' ')} · question ${
        (run.index || 0) + 1} of ${run.total || 0} ·
        ${run.minutes} minutes on the clock, and it has not stopped.</p>
      <div class="row">
        <button class="btn primary" id="iv-resume">BACK TO THE QUESTION</button>
        <button class="btn danger" id="iv-abandon">END IT AND SEE THE REPORT</button>
      </div>
    </div>` : '';
  panel('TIMED PRACTICAL MODE', `
    ${live}
    <div class="frame" style="padding:16px">
      <p style="line-height:1.8">Timed Practical Mode measures independent work. Spells, the mentor, pattern
      names, the Grimoire and the coach are all withheld — enforced by the server,
      not merely hidden in this page. Everything is recorded: time to first code,
      runs, failed trials, syntax errors, final correctness and completion time.</p>
      <p class="small muted">The coach opens the moment the attempt is scored, and not
      one second earlier.</p>
      <div class="section-title">PROFILE</div>
      <div class="row" style="flex-wrap:wrap">
        ${['PRACTICAL', 'GENERAL_SWE', 'SECURITY_ENGINEERING', 'CUSTOM'].map(p =>
          `<button class="btn small ${s.player.profile === p ? 'primary' : ''}"
            data-profile="${p}">${p === 'GENERAL_SWE' ? 'GENERAL PYTHON' : p.replace(/_/g, ' ')}</button>`).join('')}
      </div>
      <p class="small muted" style="margin-top:8px">The PRACTICAL profile weights arrays,
      strings, hash maps, sets, sorting, sliding window, two pointers, matrices, trees,
      recursion, BFS/DFS, design, debugging, Big-O and testing. Choose a profile
      to focus your practical on the skills you want to assess.</p>
      <div class="section-title">FORMAT</div>
      <div class="row">
        <button class="btn primary" data-format="LIVE_SCREEN">TIMED SESSION · 50 min · 2 problems</button>
        <button class="btn primary" data-format="GAUNTLET">THE GAUNTLET · 65 min · 4 problems</button>
      </div>
    </div>
    <div class="frame" style="padding:14px;margin-top:12px;
         border-left:4px solid var(--green)">
      <div class="section-title" style="margin-top:0">NOTHING UNLOCKS THIS</div>
      <p class="small">${(s.practical || {}).line || `A measured run is a
        measurement, not a reward. It is reachable from this menu at any time,
        at level one, holding nothing.`}</p>
      <p class="small muted">You are holding ${s.keys_held | 0} of
        ${s.keys_required | 0} boss keys. Those open the Standing Portal and the
        story's last room. They have never had anything to do with this screen,
        and gating the one honest number in the game behind fourteen boss kills
        would make it something you have to earn twice.</p>
    </div>
    <div class="frame" style="padding:14px;margin-top:12px">
      <div class="section-title">READINESS ${s.readiness.overall}% ·
        GATES ${s.readiness.gates_passed}/${s.readiness.gates_total}</div>
      <p class="small" style="color:var(--violet)">${s.readiness.verdict}</p>
    </div>`);
  if (run) {
    $('#iv-resume').onclick = async () => {
      try {
        enterBattle(await api.interviewCurrent());
      } catch (e) { toast('CANNOT RESUME', e.message, 'red'); }
    };
    $('#iv-abandon').onclick = () => confirmThen('END THE RUN',
      'The questions you have not answered are scored as unanswered. The report '
      + 'opens either way.', 'END IT', async () => {
        let report;
        try {
          report = await api.finishInterview();
        } catch (e) { toast('NOT ENDED', e.message, 'red'); return; }
        await refresh();
        showInterviewReport(report);
      });
  }
  document.querySelectorAll('[data-profile]').forEach(b => {
    b.onclick = async () => {
      try {
        await api.profile(b.dataset.profile);
      } catch (e) { toast('PROFILE UNCHANGED', e.message, 'red'); return; }
      await refresh();
      paintInterview();
    };
  });
  document.querySelectorAll('[data-format]').forEach(b => {
    b.onclick = () => {
      const format = b.dataset.format;
      const m = modal(`<h2>START ${uikit.esc(b.textContent)}</h2>
        <p>Spells, patterns, the Grimoire and coaching are withheld during this measured run.
        Unanswered questions are recorded as unanswered when you finish.</p>
        <p>The clock and exposure record begin when you press BEGIN below.</p>
        <div class="actions">
          <button class="btn danger" id="iv-go">BEGIN</button>
          <button class="btn" id="iv-cancel">NOT YET</button></div>`);
      m.querySelector('#iv-go').onclick = async () => {
        const begin = m.querySelector('#iv-go'); begin.disabled = true;
        let started;
        try { started = await startMeasured(() => api.startInterview(format, G.state.player.profile)); }
        catch (e) { begin.disabled = false; toast('CANNOT START', e.message, 'red'); return; }
        if (started.error) { begin.disabled = false; toast('CANNOT START', started.error, 'red'); return; }
        closeModal();
        // Open the question immediately: no cinematic consumes measured time.
        try { enterBattle(await api.interviewCurrent()); }
        catch (e) { toast('RUN STARTED', 'Use TIMED PRACTICAL to resume. ' + e.message, 'red'); }
      };
      m.querySelector('#iv-cancel').onclick = closeModal;
    };
  });
}

export function showInterviewReportModal(report) {
  document.body.classList.remove('interview-mode');
  const fired = !!((report.ending || {}).triggered && (report.ending || {}).cutscene);
  /* The ending owns the room's sound — the coda ends on a held note or on
   * nothing at all, and a victory sting over the top of it would be this
   * screen talking across the scene it just played. */
  if (!fired) audio.play('victory');
  const rows = report.results.map((r, i) =>
    `<div class="test-line ${r.solved ? 'pass' : 'fail'}">
      <span class="icon">${r.solved ? '✔' : '✖'}</span>
      <div class="body"><div class="name">Q${i + 1} — ${r.problem_id}</div>
      <div class="msg">${fmtTime(r.seconds)}${r.rank ? ' · rank ' + r.rank : ''}
      ${r.root_cause ? ' · ' + r.root_cause.replace(/_/g, ' ') : ''}</div></div></div>`).join('');
  modal(`<h2>TIMED PRACTICAL REPORT — ${report.score}%</h2>
    <p>${report.solved} of ${report.total} solved in ${fmtTime(report.seconds)}
      ${report.within_time ? '(within time)' : '(over time)'}.</p>
    ${rows}
    <h3>WHERE THE FAILURES CAME FROM</h3>
    <p class="small">
      Knowledge failures: ${report.breakdown.knowledge_failures} ·
      Implementation failures: ${report.breakdown.implementation_failures} ·
      Time failures: ${report.breakdown.time_failures}</p>
    <p style="color:var(--violet)">${report.verdict}</p>
    ${examDebriefHtml(report.debrief)}
    ${endingBannerHtml(report.ending)}
    <p class="small muted">The coach is available again now.</p>
    <div class="actions">
      <button class="btn primary" id="iv-done">RETURN</button>
      ${fired ? '<button class="btn" id="iv-replay">WATCH IT AGAIN</button>' : ''}
      ${fired && (report.ending || {}).outcome === 'FAIL'
        ? '<button class="btn danger" id="iv-again">SIT IT AGAIN. NOW.</button>' : ''}
      ${!fired && report.debrief && !report.debrief.unavailable
        ? '<button class="btn" id="iv-finale">THE LAST SCENE</button>' : ''}
    </div>`,
    { wide: true });
  $('#iv-done').onclick = () => {
    closeModal();
    returnToWorld();
    refresh().then(paintWorldSide).catch(() => { /* refresh already said so */ });
  };
  /* The scene that just played, played again, off the script that is still in
   * this report. NOT `api.finale()` — that composes the standalone version from
   * the roll call alone, and the ending's own scene is the one that has the
   * people nobody came for standing on the stair. */
  const replay = $('#iv-replay');
  if (replay) {
    replay.onclick = () => {
      closeModal();
      playEndingCutscene(report.ending, () => showInterviewReportModal(report));
    };
  }
  /* A FAILED climax is A WAY BACK AND NEVER A GAME OVER. Nothing was spent,
   * nothing was locked, the portal is still open and the exam recomposes — so
   * the button is here, in the report, and it goes straight back down the
   * stair as the STAGED sitting it was. */
  const again = $('#iv-again');
  if (again) {
    again.onclick = async () => {
      closeModal();
      let r;
      try {
        r = await startMeasured(() => api.startFinalTrial(G.state.player.profile));
      } catch (e) { toast('CANNOT START', e.message, 'red'); return; }
      if (r.error) { toast('CANNOT START', r.message || r.error, 'red'); return; }
      try {
        enterBattle(await api.interviewCurrent());
      } catch (e) { toast('CANNOT START', e.message, 'red'); }
    };
  }
  /* STAGED AFTER THE PRACTICAL IS SCORED AND NEVER BEFORE, and offered rather
   * than forced: the practical gates the finale and the finale does not gate
   * the practical. A player who freed nobody gets the same scene with an empty
   * gallery behind them, which is the honest version of it. The report that was
   * just handed over is passed straight through — finale.py reads it, this file
   * does not. */
  const fin = $('#iv-finale');
  if (fin) fin.onclick = () => { closeModal(); finaleui.play(report, { look: G.state.hero || {}, gear: G.state.hero?._gear, reducedMotion: !!G.state.settings.reduced_motion }); };
}

/* What just happened to the world, in the report, under the debrief. Every
 * number here was counted by captives.py; this file adds none of its own. */
export function endingBannerHtml(end) {
  if (!end || !end.triggered) return '';
  const pass = end.outcome === 'PASS';
  const counts = end.counts || {};
  const freedNow = Number(end.captives_freed_now) || 0;
  return `<div class="frame" style="padding:14px;margin:12px 0;
      border-left:4px solid ${pass ? 'var(--gold-hi)' : 'var(--orange)'}">
    <div class="section-title" style="margin-top:0">${pass
      ? 'THE INDEX STOPPED ANSWERING' : 'THE SHELVES ARE STILL FULL'}</div>
    <p class="small">${uikit.esc(end.why || '')}</p>
    ${pass ? `<p class="small"><span class="tag gold">${freedNow} RELEASED</span>
      <span class="tag green">${Number(counts.carried) || 0} CARRIED OUT</span>
      <span class="tag">${Number(counts.total) || 0} IN ALL</span></p>` : ''}
    ${!pass ? `<p class="small muted">${uikit.esc(
      (end.rematch || {}).note || '')}</p>` : ''}
  </div>`;
}

/* The Practical Test's own debrief: segment by segment against its clock, what
 * the failures had in common, and what to drill. Absent for every other format,
 * and absent too when the exam was composed in a process that has since exited —
 * which the server says in `note` rather than guessing a score. */
export function examDebriefHtml(debrief) {
  if (!debrief) return '';
  if (debrief.unavailable) {
    return `<h3>THE PRACTICAL TEST</h3><p class="small muted">${debrief.note}</p>`;
  }
  const segments = (debrief.segments || []).map(seg =>
    `<div class="skill-row">
      <span class="sn">${seg.label}</span>
      <span class="bar"><i style="width:${Math.min(100,
        (seg.spent_seconds / Math.max(1, seg.budget_seconds)) * 100)}%;
        background:${seg.over_budget ? 'var(--red)' : 'var(--green)'}"></i></span>
      <span class="sv">${seg.solved}/${seg.total}</span>
      <span class="stage">${seg.spent_clock} / ${seg.budget_clock}</span>
    </div>`).join('');
  const questions = (debrief.questions || []).map(q =>
    `<div class="test-line ${q.solved ? 'pass' : 'fail'}">
      <span class="icon">${q.solved ? '✔' : '✖'}</span>
      <div class="body"><div class="name">${q.label} — ${q.title}
        <span class="muted small">${q.difficulty} · ${q.role} · ${q.pattern
          ? q.pattern.replace(/_/g, ' ') : ''}</span></div>
        <div class="msg">${q.clock} against a ${q.target_clock} target${
          q.over_target ? ' — over' : ''}${q.root_cause
            ? ' · ' + q.root_cause.replace(/_/g, ' ') : ''}</div>
        ${q.assessment ? `<div class="msg">${q.assessment}</div>` : ''}
      </div></div>`).join('');
  return `<h3>${debrief.format_label || 'THE PRACTICAL TEST'} —
      ${debrief.solved}/${debrief.total} in ${debrief.clock}</h3>
    <p>${debrief.verdict}</p>
    ${segments}
    ${questions}
    ${debrief.signal_note ? `<p class="small"><span class="tag red">${
      (debrief.dominant_signal || '').replace(/_/g, ' ')}</span>
      ${debrief.signal_note}</p>` : ''}
    ${(debrief.drills || []).length ? `<h3>WHAT TO DRILL</h3>
      <ul style="line-height:1.9;color:var(--ink-dim)">${
        (debrief.drills || []).map(d => (typeof d === 'string' ? `<li>${d}</li>`
          : `<li><b style="color:var(--gold)">${(d.skill || '').replace(/_/g, ' ')}</b>
             — ${d.why || ''} <span class="muted small">${d.occurrences || 1}×</span></li>`
        )).join('')}</ul>` : ''}
    ${debrief.what_it_says ? `<p class="small muted">${debrief.what_it_says}</p>` : ''}`;
}

/* Fourteen bosses, each taking exactly one thing and never giving it back. This
 * is the spine of the whole game, so it is drawn as a ladder rather than
 * described in a paragraph: what is gone by each rung, and what is still yours. */
export async function paintExam() {
  panel('THE PRACTICAL TEST', `
    <div id="exam-body"><p class="small muted">Reading the ladder…</p></div>`);
  let payload;
  try {
    payload = await api.examLadder();
  } catch (e) {
    if ($('#exam-body')) {
      $('#exam-body').innerHTML = `<p class="small" style="color:var(--red)">
        The ladder could not be read — ${e.message}</p>`;
    }
    return;
  }
  if (!$('#exam-body')) return;   // the screen changed while this was in flight
  if (payload.error) {
    $('#exam-body').innerHTML = `<p class="small" style="color:var(--red)">
      ${payload.message || payload.error}</p>`;
    return;
  }
  const ladder = payload.ladder || [];
  const fmt = payload.format || {};
  const cleared = new Set(G.state.cleared_bosses || []);

  // Crutch ids arrive bare in `sealed` and `remaining`; only `takes` carries the
  // readable name. Build the dictionary out of the ladder's own rungs so the
  // names stay the server's and never drift.
  const NAMES = {};
  for (const rung of ladder) {
    for (const t of rung.takes || []) NAMES[t.id] = t.name;
  }
  const nameOf = (id) => NAMES[id] || id.replace(/_/g, ' ').toLowerCase();

  const rungs = ladder.map((r) => {
    const done = cleared.has(r.boss_id);
    const takes = r.takes || [];
    return `<div class="frame" style="padding:12px;margin-bottom:8px;
        border-color:${done ? 'var(--green)' : r.final ? 'var(--red)' : 'var(--line)'}">
      <div class="row" style="align-items:baseline">
        <span class="pixel" style="flex:0 0 40px;font-size:11px;color:${
          done ? 'var(--green)' : 'var(--gold)'}">${done ? '✔' : r.rung}</span>
        <span class="grow">
          <b style="color:${r.final ? 'var(--red)' : 'var(--gold-hi)'}">${r.boss}</b>
          <span class="muted small"> · ${r.region.replace(/_/g, ' ')}</span>
          ${r.timed ? '<span class="tag orange">ON THE CLOCK</span>' : ''}
          ${r.final ? '<span class="tag red">THE LAST DOOR</span>' : ''}
        </span>
        <span class="small" style="color:var(--violet)">${
          (r.remaining || []).length} left</span>
      </div>
      ${takes.length
        ? takes.map(t => `<div class="small" style="margin-top:6px">
            <span class="tag red">TAKES</span>
            <b style="color:var(--red)">${t.name}</b>
            ${t.herald ? `<br><span class="muted small">“${t.herald}”</span>` : ''}
          </div>`).join('')
        : `<div class="small muted" style="margin-top:6px">Takes nothing. The first
           two exist so you know what a full kit feels like before it starts going.</div>`}
      <div class="small" style="margin-top:6px;color:var(--ink-faint)">
        STILL YOURS AFTERWARDS — ${(r.remaining || []).map(nameOf).join(' · ') || 'nothing'}
      </div>
    </div>`;
  }).join('');

  const run = G.state.interview;
  const inExam = !!(run && run.format === 'FINAL_EXAM');

  $('#exam-body').innerHTML = `
    <div class="frame" style="padding:14px;margin-bottom:12px">
      <div class="section-title">${fmt.label || 'THE PRACTICAL TEST'} —
        ${fmt.count || 0} PROBLEMS · ${fmt.minutes || 0} MINUTES</div>
      <ul style="line-height:1.9;color:var(--ink-dim)">
        ${(fmt.rules || []).map(x => `<li>${x}</li>`).join('')}</ul>
      <p class="small muted">The ladder below is not a warning about the exam.
      It is the exam, delivered one boss at a time over the whole game, so that
      by the time the rules go quiet for good you have already played under
      every one of them.</p>
      <div class="actions">
        ${inExam
          ? '<button class="btn danger" id="ex-finish">END THE RUN AND BE SCORED</button>'
          : '<button class="btn danger" id="ex-start">SIT THE PRACTICAL TEST</button>'}
        <button class="btn" id="ex-interview">PRACTISE IN TIMED PRACTICAL MODE</button>
      </div>
      ${inExam ? `<p class="small" style="color:var(--orange)">A run is open —
        question ${(run.index || 0) + 1} of ${run.total || 0}.</p>` : ''}
    </div>
    ${rungs}`;

  const start = $('#ex-start');
  if (start) {
    start.onclick = () => confirmThen('SIT THE PRACTICAL TEST',
      `${fmt.count || 6} problems, ${fmt.minutes || 115} minutes, one clock per
      segment. Nothing is withheld that you have not already fought without.
      It is scored the moment it ends.`, 'BEGIN. THE CLOCK STARTS NOW.',
      async () => {
        let r;
        try {
          r = await startMeasured(() => api.startExam(G.state.player.profile));
        } catch (e) { toast('CANNOT START', e.message, 'red'); return; }
        if (r.error) { toast('CANNOT START', r.message || r.error, 'red'); return; }
        try {
          enterBattle(await api.interviewCurrent());
        } catch (e) { toast('CANNOT START', e.message, 'red'); }
      });
  }
  const finish = $('#ex-finish');
  if (finish) {
    finish.onclick = () => confirmThen('END THE RUN',
      'Everything you have answered so far is scored as it stands. Everything '
      + 'you have not answered is scored as unanswered.', 'END IT AND SCORE ME',
      async () => {
        let r;
        try {
          r = await api.finishExam({});
        } catch (e) { toast('NOT ENDED', e.message, 'red'); return; }
        if (r.error) { toast('NOT ENDED', r.message || r.error, 'red'); return; }
        await refresh();
        showInterviewReport(r);
      });
  }
  $('#ex-interview').onclick = () => go('interview');
}

/* THE LAST ROOM, once the door is open — and the one place in this client that
 * starts the staged practical.
 *
 * `api.startFinalTrial()` composes the SAME exam `api.startExam()` composes:
 * same six questions' worth of composer, same seal, same clock, same rules.
 * The only difference is that the server binds the composed exam's id to the
 * story, so that when the debrief comes back `ending.resolve()` recognises it.
 * That is the entire mechanism, and it is why this call may not be made from
 * the exam screen or the timed practical menu: a staged sitting reachable from the
 * menu is the ending firing for practice, which is the bug this whole feature
 * exists to fix.
 *
 * And the other direction, which matters more: this room is NOT the way to the
 * practical. `SIT IT NOW` on the keyring screen is, it is three lines above
 * this one, and it needs none of the fourteen keys. */
export function openLastRoom(room) {
  const trial = room.trial || {};
  const two = room.two_exams || {};
  const climax = two.climax || {};
  const examiner = room.examiner || {};
  const m = modal(`<h2>${uikit.esc(trial.name || 'THE LAST ROOM')}</h2>
    <p class="small muted">${uikit.esc(trial.where || '')}</p>
    <p>${uikit.esc(room.message || '')}</p>
    ${examiner.name ? `<p class="small"><span class="tag gold">${
      uikit.esc(examiner.name)}</span> ${uikit.esc(examiner.epithet || '')}</p>` : ''}
    <div class="frame" style="padding:14px;margin:12px 0;
         border-left:4px solid var(--gold-hi)">
      <div class="section-title" style="margin-top:0">${
        uikit.esc(climax.name || 'THE FINAL PRACTICAL')}</div>
      <p class="small">${uikit.esc(climax.what || '')}</p>
      <p class="small muted">${uikit.esc(climax.note || '')}</p>
    </div>
    <div class="actions">
      <button class="btn danger" id="lr-sit">BEGIN. THE CLOCK STARTS NOW.</button>
      <button class="btn" id="lr-wait">NOT YET</button>
    </div>`, { wide: true });
  m.querySelector('#lr-wait').onclick = closeModal;
  m.querySelector('#lr-sit').onclick = async () => {
    closeModal();
    // Its arrival, in full, BEFORE the clock exists. Then the clock.
    await story(stage.arrivalScene(examiner, trial.region));
    G.lastRoom = { who: examiner, colour: trial.colour, said: -1 };
    let r;
    try {
      r = await startMeasured(() => api.startFinalTrial(G.state.player.profile));
    } catch (e) { toast('CANNOT START', e.message, 'red'); return; }
    if (r.error) { toast('CANNOT START', r.message || r.error, 'red'); return; }
    /* `staging.staged === false` here would mean the wards went dark between
     * the door and the desk. It is NOT an error and it does not stop anything:
     * the exam has started and it is sat as a measurement. Said once, quietly. */
    if (r.staging && r.staging.staged === false) {
      toast('SAT AS A MEASUREMENT', r.staging.why || '', '');
    }
    try {
      enterBattle(await api.interviewCurrent());
    } catch (e) { toast('CANNOT START', e.message, 'red'); }
  };
}

/* The Trial of the Architect: five short encounters that decide where on the
 * ladder to start. It can place you forward as well as back, and skipping is
 * always safe because a skip starts you at the beginning. */
export async function runDiagnostic() {
  let spec;
  try {
    spec = await api.diagnostic();
  } catch (e) {
    toast('THE TRIAL WILL NOT OPEN', e.message, 'red');
    return;
  }
  const answers = {};
  let index = 0;
  // A backdrop click at trial 3 used to discard the whole run with a half-filled
  // answer sheet and no way back in. The chain owns the modal until it finishes.
  G.modalLocked = true;

  const intro = modal(`<h2>THE TRIAL OF THE ARCHITECT</h2>
    <p>Five short questions. They are not a test you can fail — they decide where
    you start, and they can just as easily start you further in.</p>
    <p class="small muted">About four minutes. Skipping is safe: it starts you at
    the beginning, which is never the wrong answer.</p>
    <div class="actions">
      <button class="btn primary" id="dg-go">BEGIN</button>
      <button class="btn" id="dg-skip">SKIP — START AT THE BEGINNING</button>
    </div>`);
  intro.querySelector('#dg-go').onclick = () => step();
  intro.querySelector('#dg-skip').onclick = () => abandon();

  /* The exit. Skipping is a real placement, not a cancel, so leaving mid-trial
   * still ends with the player somewhere rather than nowhere. */
  async function abandon() {
    audio.sfx('select');
    // An unanswered trial evaluates as not-yet-demonstrated, which can only
    // place you earlier — so stopping half way is safe, and an empty answer
    // sheet is a plain skip rather than a placement of zero.
    const answered = Object.keys(answers).length > 0;
    try {
      finish(await api.diagnosticFinish(answers, !answered));
    } catch (e) {
      G.modalLocked = false;
      closeModal();
      toast('THE TRIAL BREAKS OFF', e.message, 'red');
    }
  }

  function step() {
    if (index >= spec.trials.length) {
      api.diagnosticFinish(answers, false).then(finish).catch((e) => {
        G.modalLocked = false;
        closeModal();
        toast('THE TRIAL BREAKS OFF', e.message, 'red');
      });
      return;
    }
    const trial = spec.trials[index];
    const body = trial.kind === 'mcq'
      ? `${trial.code ? `<pre class="spell-body">${trial.code
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>` : ''}
         <div id="dg-choices">${trial.choices.map((c, i) =>
           `<div class="list-item" data-choice="${i}"><span class="d">${c}</span></div>`
         ).join('')}</div>`
      : `<div id="dg-editor" style="height:240px;border:2px solid var(--line)"></div>
         <div class="actions"><button class="btn primary" id="dg-run">SUBMIT</button></div>`;

    const m2 = modal(`<h2>TRIAL ${index + 1} OF ${spec.trials.length}</h2>
      ${trial.narration ? `<p class="small muted">${trial.narration}</p>` : ''}
      <p style="font-size:15px;color:var(--ink)">${trial.prompt}</p>
      ${body}
      <div class="actions">
        <button class="btn" id="dg-quit">STOP HERE — PLACE ME FROM WHAT I ANSWERED</button>
      </div>`);
    m2.querySelector('#dg-quit').onclick = () => abandon();

    if (trial.kind === 'mcq') {
      m2.querySelectorAll('[data-choice]').forEach(node => {
        node.onclick = async () => {
          if (node.classList.contains('chosen')) return;  // no double commits
          node.classList.add('chosen');
          try {
            const r = await api.diagnosticCheck(trial.id, Number(node.dataset.choice));
            answers[trial.id] = { correct: r.correct };
            audio.sfx(r.correct ? 'select' : 'fail');
          } catch (e) {
            node.classList.remove('chosen');
            toast('THAT DID NOT REGISTER', e.message, 'red');
            return;
          }
          index++;
          step();
        };
      });
    } else {
      const ed = new Editor(m2.querySelector('#dg-editor'), { assist: false });
      ed.reset(trial.starter || '');
      m2.querySelector('#dg-run').onclick = async () => {
        try {
          const r = await api.diagnosticCheck(trial.id, ed.value);
          answers[trial.id] = { correct: r.correct };
          audio.sfx(r.correct ? 'crit' : 'fail');
        } catch (e) { toast('THAT DID NOT REGISTER', e.message, 'red'); return; }
        index++;
        step();
      };
    }
  }

  function finish(placement) {
    audio.sfx('levelup');
    const detail = (placement.detail || []).map(d =>
      `<div class="gate ${d.correct ? 'pass' : 'fail'}">
        <span class="mark">${d.correct ? '✔' : '·'}</span>
        <span>${d.probes} <span class="muted small">— ${d.note}</span></span></div>`).join('');
    const chapter = placement.chapter || {};
    const m3 = modal(`<h2>YOUR PLACEMENT</h2>
      ${detail}
      <h3>${chapter.title || placement.chapter_title}</h3>
      <p>${placement.verdict}</p>
      <p class="small muted">${chapter.goal || ''}</p>
      <div class="actions">
        <button class="btn primary" id="dg-done">ENTER PYTHON VILLAGE</button>
      </div>`, { wide: true });
    m3.querySelector('#dg-done').onclick = async () => {
      G.modalLocked = false;
      closeModal();
      await refresh();
      if (!G.state.build) { chooseBuild(); return; }
      loadRegion(G.state.player.region);
    };
  }
}
