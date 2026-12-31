/* The settings screen.
 *
 * Cut out of main.js, which still owns the state and the flow. The two import
 * each other: nothing in here runs until main.js has finished loading. */
import * as tutor from './tutor.js';
import * as uikit from './uikit.js';
import * as learningui from './learningui.js';
import { graphics, worldTime } from './hd2d/prefs.js';
import { audio } from './audio.js';
import { api } from './api.js';
import {
  $, G, closeModal, fmtTime, modal, offerLessons, panel, refresh, runDiagnostic,
  toast,
} from './main.js';

export function paintSettings() {
  const s = G.state.settings;
  panel('SETTINGS', `
    <div class="grid2">
      <div class="frame" style="padding:14px">
        <div class="section-title">ACCESSIBILITY</div>
        ${[['music', 'Audio on'], ['crt', 'CRT scanlines'],
           ['reduced_motion', 'Reduced motion'], ['high_contrast', 'High contrast'],
           ['spell_timer', 'Clock on enemy spells'],
           ['cues', 'Optional control hints']]
          .map(([k, label]) => `<label class="row" style="margin:8px 0;cursor:pointer">
            <input type="checkbox" data-setting="${k}" ${(k === 'spell_timer' ? s[k] !== false : s[k]) ? 'checked' : ''}>
            <span>${label}</span></label>`).join('')}
        <div class="section-title">MIXER</div>
        ${[['vol_master', 'Master', s.vol_master],
           ['vol_music', 'Music', s.vol_music],
           ['vol_sfx', 'Sound effects', s.vol_sfx]]
          .map(([k, label, value]) => `
            <label class="row" style="margin:9px 0">
              <span style="flex:0 0 120px">${label}</span>
              <input type="range" min="0" max="1" step="0.02"
                     value="${value === undefined ? 0.7 : value}"
                     data-setting="${k}" style="flex:1">
              <span class="small muted" data-readout="${k}"
                    style="flex:0 0 42px;text-align:right">${
                      Math.round((value === undefined ? 0.7 : value) * 100)}%</span>
            </label>`).join('')}
        <div class="section-title">THE PICTURE</div>
        ${[['s-graphics', 'Graphics (F1)', graphics.mode, [['auto', 'Automatic'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low'], ['classic', 'Classic pixels']]],
           ['s-hour', 'Time of day', worldTime.mode, [['clock', 'Follows your clock'], ['cycle', 'Moves as you play'], ['noon', 'Always day'], ['dusk', 'Always dusk'], ['night', 'Always night']]]]
          .map(([id, label, now, rows]) => `<label class="row" style="margin:9px 0"><span style="flex:0 0 120px">${label}</span>
            <select id="${id}" style="flex:1">${rows.map(([v, l]) => `<option value="${v}" ${v === now ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`).join('')}
        <div class="actions">
          <button class="btn small" id="s-test">TEST THE RIG</button>
        </div>
        <label class="row" style="margin:8px 0">
          <span class="grow">Text scale</span>
          <input type="range" min="0.85" max="1.5" step="0.05" value="${s.text_scale || 1}"
            data-setting="text_scale">
        </label>
        <p class="small muted">Adventure Mode timers are advisory only. Timed Practical Mode
        uses standardised constraints so the measurement stays comparable.</p>
      </div>
      <div class="frame" style="padding:14px">
        <div class="section-title">SAVE</div>
        <p class="small muted">Progress saves automatically after every action, locally.
        Nothing leaves this machine.</p>
        <div class="actions">
          <button class="btn" id="s-export">EXPORT SAVE</button>
          <button class="btn" id="s-import">IMPORT SAVE</button>
        </div>
        <div class="section-title">FIELD GUIDE</div>
        <p class="small muted">Read the interface lessons again without changing your learning progress.</p>
        <button class="btn small" id="s-lessons">RESTART FIELD GUIDE</button>
        <div class="section-title">PLACEMENT</div>
        <p class="small muted">The Trial of the Architect decides where on the ladder
        you start. ${G.state.diagnostic_done ? 'You have taken it.' : 'You have not taken it.'}</p>
        <div class="actions">
          <button class="btn" id="s-diagnostic">${G.state.diagnostic_done
            ? 'RETAKE THE TRIAL' : 'TAKE THE TRIAL'}</button>
        </div>
        <div class="section-title">SANDBOX</div>
        <div id="sandbox-status" class="small muted">checking…</div>
      </div>
    </div>
    <div class="frame" style="padding:14px;margin-top:12px">
      <div class="section-title">PERFORMANCE HISTORY</div>
      <div id="history-body" class="small muted">loading…</div>
    </div>`);

  $('#s-graphics').onchange = (e) => graphics.set(e.target.value);
  $('#s-hour').onchange = (e) => worldTime.set(e.target.value);
  document.querySelectorAll('[data-setting]').forEach(input => {
    const apply = (value) => {
      // The mixer must move the moment the fader does. Waiting on a round trip
      // to the server makes a volume slider feel broken.
      if (input.dataset.setting === 'vol_master') audio.setMaster(value);
      if (input.dataset.setting === 'vol_music') audio.setMusic(value);
      if (input.dataset.setting === 'vol_sfx') audio.setSfx(value);
      const readout = document.querySelector(
        `[data-readout="${input.dataset.setting}"]`);
      if (readout) readout.textContent = Math.round(value * 100) + '%';
    };
    input.oninput = () => {
      if (input.type === 'range') apply(parseFloat(input.value));
    };
    input.onchange = async () => {
      const value = input.type === 'checkbox' ? input.checked : parseFloat(input.value);
      if (input.type === 'range') apply(value);
      try {
        await api.setting(input.dataset.setting, value);
      } catch (e) { toast('SETTING NOT SAVED', e.message, 'red'); return; }
      await refresh();
    };
  });
  const test = $('#s-test');
  if (test) {
    test.onclick = () => {
      audio.resume();
      audio.play('battle');
      audio.sfx('crit');
      toast('THE RIG', 'Thrash track and a pinch harmonic. Adjust the faders while '
        + 'it plays.', 'gold');
    };
  }
  $('#s-lessons').onclick = async () => {
    await tutor.forget();
    await refresh();
    offerLessons('the_square');
  };
  $('#s-export').onclick = async () => {
    let data;
    try {
      data = await api.exportSave();
    } catch (e) { toast('EXPORT FAILED', e.message, 'red'); return; }
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'gauntlet-save.json';
    a.click();
    toast('EXPORTED', 'gauntlet-save.json written to your Downloads.', 'green');
  };
  $('#s-import').onclick = () => {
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
      let res;
      try {
        res = await api.importSave(payload);
      } catch (e) { toast('IMPORT REFUSED', e.message, 'red'); return; }
      if (res && res.ok === false) {
        toast('IMPORT REFUSED', res.error || 'That save could not be read.', 'red');
        return;
      }
      // Region node and chest caches are local to this browser and would
      // otherwise describe the previous save's world on top of the imported one.
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('gauntlet-nodes-') || key.startsWith('gauntlet-chest-')) {
          localStorage.removeItem(key);
        }
      }
      await refresh();
      toast('IMPORTED', 'Save restored.', 'green');
    };
    input.click();
  };

  $('#s-diagnostic').onclick = () => {
    const taken = G.state.diagnostic_done;
    const m = modal(`<h2>THE TRIAL OF THE ARCHITECT</h2>
      <p>Five short questions that decide where on the ladder you start.</p>
      ${taken ? `<p class="small" style="color:var(--orange)">You have already been
        placed. Taking it again re-seeds the placement mastery and lowers confidence
        on those skills — it re-reads the evidence rather than adding to it. Nothing
        you have solved is erased.</p>` : ''}
      <div class="actions">
        <button class="btn primary" id="dg-again">${taken ? 'TAKE IT AGAIN' : 'BEGIN'}</button>
        <button class="btn" id="dg-never">NOT NOW</button>
      </div>`);
    m.querySelector('#dg-again').onclick = () => { closeModal(); runDiagnostic(); };
    m.querySelector('#dg-never').onclick = closeModal;
  };

  api.sandboxCheck().then(c => {
    $('#sandbox-status').innerHTML = `
      Seatbelt: ${c.hardened ? '<span style="color:var(--green)">active</span>'
        : '<span style="color:var(--orange)">unavailable — resource limits only</span>'}<br>
      Network from your code: ${c.network_blocked
        ? '<span style="color:var(--green)">blocked</span>'
        : '<span style="color:var(--red)">NOT blocked</span>'}<br>
      Infinite loops: ${c.timeout_enforced
        ? '<span style="color:var(--green)">stopped</span>'
        : '<span style="color:var(--red)">not stopped</span>'}<br>
      Interpreter: ${c.interpreter}`;
  }).catch((e) => {
    $('#sandbox-status').textContent = `Could not verify the sandbox — ${e.message}`;
  });

  api.history().then(h => {
    const rows = h.recent.slice(0, 18).map(a =>
      `<div class="test-line ${a.solved ? 'pass' : 'fail'}">
        <span class="icon">${a.solved ? '✔' : '✖'}</span>
        <div class="body"><div class="name">${a.problem_id}
          <span class="muted">${a.difficulty} · ${a.mode === 'interview' ? 'Timed practical' : a.mode}</span></div>
        <div class="msg">${fmtTime(a.seconds)}${a.rank ? ' · rank ' + a.rank : ''}
         · ${uikit.esc(learningui.evidenceLabel(a.evidence_kind))}${a.hints_used ? ' · ' + a.hints_used + ' spell(s)' : ''}
        ${a.root_cause ? ' · ' + a.root_cause.replace(/_/g, ' ') : ''}</div></div></div>`).join('');
    $('#history-body').innerHTML = `
      <p>${h.stats.solved}/${h.stats.total} cleared · ${h.stats.unaided} without hints ·
      ${h.stats.first_try} on the first submission ·
      average ${fmtTime(h.stats.avg_seconds || 0)}</p>${h.seal_note ? `<p>${uikit.esc(h.seal_note)}</p>` : rows || 'No attempts yet.'}`;
  }).catch((e) => {
    $('#history-body').textContent = `Could not read your history — ${e.message}`;
  });
}
