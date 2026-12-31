/* Python Coding Gauntlet Legend — client orchestration. */
import { showResult, showInterviewReport, showLootDrop, metalHtml, lootHtml, wheelMatchup, ensureForgeStyle } from './main-report.js';
import { paintCombatHud, paintTactics, paintApproach, paintVision } from './main-combat.js';
import { forgePanel, drawSmith, paintSaves, confirmThen } from './main-forge.js';
import { paintRepos, showRepoResult, paintStatus, paintQuests, paintGrimoire, paintSeed, paintKeyring } from './main-learn.js';
import { paintInterview, paintExam, runDiagnostic } from './main-exam.js';
import { paintSettings } from './main-settings.js';
import { api } from './api.js';
import { audio } from './audio.js';
import * as sprites from './sprites.js';
import * as lootart from './lootart.js';
import { combatFrame } from './battlehero.js';
import { createBattleFX, screenShake, stopScreenShake, SHAKE } from './fx.js';
import * as puzzleui from './puzzleui.js';
import { IncantationUI } from './incantui.js';
import { TitleScreen } from './title.js';
import { Editor, BLANK } from './editor.js';
import { RepoUI } from './repoui.js';
import { Overworld } from './overworld.js';
import { graphics, onPrefs } from './hd2d/prefs.js';
import { warmBackdrop } from './hd2d/battle.js';
import { resolveBoss } from './bosses.js';
import { hasViz } from './viz.js';
import { WorldUI } from './worldui.js';
import * as partyui from './partyui.js';
/* Not for drawing — fx.js does that. For asking what a creature IS: its
 * `family` (the element it is made of) and its role in MONSTER_ROLES are the
 * two fields audio.warCry() builds a voice out of, and this file is where a
 * fight has a bestiary sprite key in its hand. */
import * as monsterart from './monsterart.js';
/* The ten systems that had no door. Each one owns its own screens, its own
 * styling and its own timers, and borrows this file's chrome through uikit's
 * HOST — the same bargain partyui.js already makes. */
import * as uikit from './uikit.js';
import * as townui from './townui.js';
import * as huntui from './huntui.js';
import * as deathfx from './deathfx.js';
import { Transformation } from './transform.js';
import * as spellfx from './spellfx.js';
import * as legendui from './legendui.js';
import * as finaleui from './finaleui.js';
import * as stage from './storystage.js';
import { portraitHD, folkKey } from './hd2d/scene.js';
import * as tutor from './tutor.js';
import { formatProse, reflow } from './markup.js';
import * as learningui from './learningui.js';
import { createDraftWriter } from './drafts.js';
import { heroPose } from './hd2d/actors.js';
import * as journey from './journey.js';
import * as adventureui from './adventureui.js';
import { paintMinimap } from './wild.js';
import { paintRail, style as menuStyle } from './menuui.js';
import { paintGear, unseen } from './gearui.js';
import { loadIcons, itemArt } from './hd2d/wardrobe.js';
import { battleWipe } from './hd2d/wipe.js';
import { DuelUI, SkirmishUI, worthHtml } from './skirmishui.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html !== undefined) n.innerHTML = html;
  return n;
};

// Optional guidance occupies its own strip; it never traps focus or covers code.
const lessonQueue = [];
let lessonPending = false;
function offerLessons(...ids) {
  ids = ids.filter(id => !['the_trials', 'the_tabs'].includes(id) || G.screen === 'battle');
  for (const id of ids) if (!lessonQueue.includes(id)) lessonQueue.push(id);
  void nextLesson();
}
async function nextLesson() {
  if (lessonPending || !lessonQueue.length || !$('#lesson-guide').hidden ||
      G.state?.run_open !== false || $('#modal-bg').classList.contains('show') ||
      $('#dialogue').classList.contains('show')) return;
  lessonPending = true;
  const id = lessonQueue.shift();
  try { await tutor.beat(id, { valid: () =>
    !['the_trials', 'the_tabs'].includes(id) ||
    (G.screen === 'battle' && (id !== 'the_trials' ||
      (G.tab === 'trials' && !G.mcq && !G.incant))) });
  } finally { lessonPending = false; }
  if ($('#lesson-guide').hidden && lessonQueue.length) void nextLesson();
}
function configureTutor() {
  tutor.configure({
    state: () => ({ ...G.state, screen: G.screen,
      encounterId: G.problem?.id || '', kind: G.problem?.encounter_kind || '',
      busy: $('#modal-bg').classList.contains('show') || $('#dialogue').classList.contains('show') }),
    show: lesson => {
      const card = $('#lesson-guide');
      const heading = el('strong'); heading.textContent = lesson.who || lesson.title || 'FIELD NOTES';
      const close = el('button', 'btn small', 'GOT IT'); close.type = 'button';
      close.onclick = () => tutor.dismiss();
      const copy = el('div', 'lesson-copy');
      for (const line of lesson.lines || []) copy.appendChild(el('p', '', markdownish(line)));
      card.replaceChildren(heading, copy, close); card.hidden = false;
      fitBattleStage(); return card.getClientRects().length > 0;
    },
    hide: () => { $('#lesson-guide').hidden = true; $('#lesson-guide').replaceChildren(); fitBattleStage(); queueMicrotask(nextLesson); },
  });
}
const G = {
  state: null,
  world: null,
  encounter: null,
  problem: null,
  screen: 'world',
  overworld: null,
  editor: null,
  viz: null,
  vizCanvas: null,
  tab: 'trials',
  timer: null,
  // Any clock owned by the modal. modal() and closeModal() both clear it, so a
  // countdown can never outlive the node it was writing to.
  modalTimer: null,
  // Set while a modal chain owns the screen and a stray backdrop click must not
  // tear it down mid-way. The diagnostic is the one place this matters.
  modalLocked: false,
  startedAt: 0,
  hints: [],  // [{level, body}] — bodies are kept so a cast spell can be re-read
  pendingNode: null,
  interview: null,
  interviewTimer: null,
  dialogueQueue: [],
  lastResult: null,
  // What the current encounter has had taken off it. finalexam.Seal, as sent.
  seal: null,
  // The wheel: elements, statuses, hazards, boots, region affinities and the
  // potion catalogue, fetched once from /api/wheel. Static for the life of the
  // server, and the ONLY copy of any of it on this side — a status's duration
  // with two homes is a tooltip that eventually disagrees with the fight.
  wheel: null,
  // The last thing the combat HUD was told. Kept so drinking a potion can
  // repaint the strip without refetching an encounter.
  hud: null,
  // { region, data } — one region's affinity, hazard and what a step across it
  // costs in the boots actually on the player's feet. Cached because the
  // overworld repaints its side panel far more often than the ground changes.
  regionElement: null,
  // The live IncantationUI. It owns #puzzle-host while it exists, which is why
  // every path that wants that node destroys this first.
  incant: null,
  incantRun: null,
  incantCards: [],
  // The worldui/partyui instance currently mounted in #panel-body.
  child: null,
  // WHICH BUILDING THE PLAYER IS STANDING IN, by screen id, or null for
  // outdoors. The one record of it, so a door can never close twice or be left
  // hanging open behind somebody who took a side exit. See INTERIOR.
  interior: null,
  // The live Mini-Repo. It owns #repo-host and a clock, which is why every
  // path that leaves the fight destroys it first.
  repo: null,
  repoPayload: null,
  // Whether the NEXT repository is opened measured. Off by default: Adventure
  // Mode teaches, and this is the switch that says "not this time".
  repoMeasured: false,
  // -- the low-health alarm ------------------------------------------------
  // upkeep.alarm() as the SERVER last sent it, and nothing else. Every graded
  // submission carries one; so do heal(), rest() and the town square. This
  // client never works one out for itself — a threshold with two homes is a
  // sprite that flashes at one health and a heartbeat that starts at another.
  // The choices of an MCQ encounter, which ARE the encounter. See renderMcq.
  mcq: null,
  alarm: null,
  alarmNode: null,     // the red wash over the hero, while it is up
  alarmBeat: null,     // the heartbeat interval, at upkeep's own BPM
  alarmBand: '',       // latched: the band the player has already been TOLD
  // The region the player is standing in as far as the hunt is concerned, so a
  // fight's casts are only counted against the apex of the place they happened.
  huntRegion: '',
};

/* ---------------- chrome helpers ---------------- */

function toast(title, body, kind = '') {
  const t = el('div', `toast ${kind}`, `<span class="tt">${title}</span>${body}`);
  $('#toasts').appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .4s'; }, 4200);
  setTimeout(() => t.remove(), 4800);
}

/* A sealed refusal is HTTP 409 with {error,capability,name,message,herald}. The
 * message is the exam's own sentence and is shown verbatim; the capability goes
 * in the title, because "SEALED" alone does not tell the player WHICH door shut. */
function sealedTitle(res) {
  const cap = (res && res.capability) || '';
  return cap ? `SEALED · ${cap.replace(/_/g, ' ')}` : 'SEALED';
}

function modal(html, { wide = false } = {}) {
  // A modal owns the screen. Anything typed at it while the editor still holds
  // the caret goes into the player's code instead, unseen.
  releaseEditor();
  const m = $('#modal');
  // There is exactly one #modal node and every modal reuses it, so anything the
  // previous occupant left ticking is now writing into elements that are gone.
  clearInterval(G.modalTimer);
  G.modalTimer = null;
  m.innerHTML = html;
  m.style.width = wide ? 'min(1040px,96vw)' : 'min(900px,94vw)';
  $('#modal-bg').classList.add('show');
  tutor.sync(G.state || {});
  return m;
}

function closeModal() {
  clearInterval(G.modalTimer);
  G.modalTimer = null;
  $('#modal-bg').classList.remove('show');
  focusEditor();
  void nextLesson();
  queueMicrotask(drainEscortNotices);
}

$('#modal-bg').addEventListener('click', (e) => {
  if (e.target.id !== 'modal-bg') return;
  // A locked modal is mid-chain and owns the screen; it supplies its own exit.
  if (G.modalLocked) return;
  closeModal();
});

/* THE SPEAKER'S FACE, AND THE EMOTE AXIS IT NEVER USED.
 *
 * sprites.js carries portraitEmote / portraitFrames / portraitSet / portraitAt
 * — seven emotes, two frames each, on a 24-pixel face — and every one of them
 * had ZERO call sites. This box drew sprites.portrait(kind), a separate 12x12
 * head with no emote axis at all, so the whole portrait system was unreachable
 * from the shipped game.
 *
 * portraitAt(kind, emote, t) is the same call with two more arguments, and the
 * story entries already carry a `kind` per line. Anything that does not name an
 * emote lands on neutral, which is what the old call drew.
 *
 * The clock advances one step per LINE rather than on a timer: a portrait that
 * blinks while the player reads needs an interval, and an interval started here
 * is an interval to leak. One step per line is enough to make the second frame
 * exist. */
const PORTRAIT_STEP_MS = 900;

/* Whose face goes in the box. A boss speaking for itself is that boss; the
 * portrait kind alone cannot say so, because every taunt is sent as one kind. */
function speakerKey(kind) {
  const who = String(G.dialogueFace?.who || ''), foe = G.encounter?.enemy;
  if (/NULL KING/.test(who)) return 'king/still';
  if (foe?.boss && who === String(foe.name || '').toUpperCase() && foe.sprite) return `boss/${resolveBoss(foe.sprite)}`;
  return folkKey('', kind, who);
}

function paintPortrait(kind, emote, step) {
  const pc = $('#dialogue-portrait');
  if (!pc) return null;
  let img = stage.storyReady() ? portraitHD(speakerKey(kind), 192) : null;
  pc.classList.toggle('hd-face', !!img);
  if (!img) try { img = sprites.portraitAt(kind || 'scholar', emote || 'neutral', step * PORTRAIT_STEP_MS); }
  catch (e) { img = null; }
  // A face this box has never been able to draw is still better than no box.
  if (!img) { try { img = sprites.portrait(kind || 'scholar'); } catch (e2) { return null; } }
  pc.width = img.width; pc.height = img.height;
  pc.getContext('2d').drawImage(img, 0, 0);
  return img;
}

function say(who, lines, portraitKind, emote) {
  G.dialogueQueue = Array.isArray(lines) ? lines.slice() : [lines];
  const box = $('#dialogue');
  G.dialogueFace = { kind: portraitKind || 'scholar', emote: emote || 'neutral', step: 0, who: String(who || '') };
  paintPortrait(G.dialogueFace.kind, G.dialogueFace.emote, 0);
  $('#dialogue-who').textContent = who;
  box.classList.add('show');
  // SPACE advances the dialogue, and the global key handler stands down for a
  // focused textarea. With the caret still in the editor a boss taunt is
  // unadvanceable by keyboard and every attempt lands in the player's code.
  releaseEditor();
  advanceDialogue();
}

function advanceDialogue() {
  const next = G.dialogueQueue.shift();
  if (next !== undefined && G.dialogueFace) {
    G.dialogueFace.step++;
    paintPortrait(G.dialogueFace.kind, G.dialogueFace.emote, G.dialogueFace.step);
  }
  if (next === undefined) {
    $('#dialogue').classList.remove('show');
    void nextLesson();
    if (G.storyQueue && G.storyQueue.length) { setTimeout(playStoryQueue, 120); return; }
    if (drainEscortNotices()) return;
    // Nobody is talking any more: the caret goes back to the editor, which is
    // where the player was about to need it. focusEditor waits out the tail of
    // the player's SPACE taps before it does.
    focusEditor();
    // The queue is spent: hand control back to whoever was waiting on it.
    const after = G.afterStory;
    G.afterStory = null;
    if (after) after();
    return;
  }
  $('#dialogue-what').textContent = next;
  audio.sfx('tick');
}

$('#dialogue').addEventListener('click', advanceDialogue);

/* ======================================================================
 * WHERE TO TYPE, AND WHO HOLDS THE CARET
 * ======================================================================
 *
 * Two reports, one cause. "I can't tell where to type" is what an unlabelled
 * black rectangle in the bottom-left corner looks like, and the caret was gold
 * on gold. The caption above the editor, the ring the editor grows when it has
 * the caret and the placeholder inside an empty one are the answer, and this
 * is the switch that puts them up — and, on an encounter that has no editor,
 * takes them down and says where the answer goes instead. A "TYPE HERE"
 * pointing at nothing is worse than no label at all.
 *
 *   code    the editor, its caption and the CAST button
 *   puzzle  #puzzle-host; CAST still submits, so no caption and no pointer
 *   mcq     answer choices occupy the main work area
 *   incant  IncantationUI owns the pane and carries its own cast control
 */
function setEditorMode(mode, verb = 'CAST ✦') {
  $('#screen-battle').dataset.encounterLayout = mode;
  const caption = $('#editor-caption');
  const answer = $('#answer-here');
  /* ONE STRING, TWO PLACES. The caption used to hard-code "CAST ✦" while
   * enterBattle relabelled the primary button to "FORGE ✦" on a TEST_FORGE
   * encounter — measured live on tf-sum-list: the caption read THEN PRESS
   * CAST ✦ while the toolbar read ["RUN ▶","FORGE ✦","RESET","RETREAT"]. The
   * one sentence that tells a new player what to press named a button that was
   * not on the screen. It is driven from the same string now. */
  const castName = caption && caption.querySelector('.ec-cast b');
  if (castName) castName.textContent = verb;
  if (caption) caption.style.display = mode === 'code' ? '' : 'none';
  if (answer) answer.style.display = mode === 'mcq' ? '' : 'none';
  if (mode !== 'mcq') $('#mcq-choices').replaceChildren();
  const pane = $('#editor-pane');
  if (pane && mode !== 'code') pane.classList.remove('typing');
}

/* The caret belongs to the editor only when nothing is talking over it. A
 * modal and the dialogue box both own the screen while they are up, and the
 * global key handler stands down for a focused textarea — so a boss taunt with
 * the caret in the editor ate every SPACE the player pressed to advance it,
 * and typed spaces into their code instead. Hand the caret back when the thing
 * that took it is gone. */
function editorIsLive() {
  const host = $('#editor-host');
  return G.screen === 'battle' && !!G.editor && !!host && host.style.display !== 'none'
    && !$('#modal-bg').classList.contains('show')
    && !$('#dialogue').classList.contains('show');
}

/* Handing the caret back is DEBOUNCED against the keys the player is still
 * firing at the game chrome, and this is not fussiness. SPACE advances the
 * dialogue and people over-tap it; the taps that arrive after the last line is
 * gone would land in the editor, and because Editor.reset() leaves the
 * `__BLANK__` slot SELECTED, the first of them replaces the slot with a space.
 * So: hand it back once the player has stopped pressing, not on a fixed timer
 * that a fast hand outruns. */
const FOCUS_QUIET_MS = 280;

/* AND THE DEBOUNCE IS NOT ENOUGH ON ITS OWN, which is what measuring it showed:
 * it only protects against taps FASTER than its own window. At a normal human
 * cadence the caret is handed back BETWEEN taps and every tap after that one is
 * typed into the player's code. Measured on a boss taunt, eight SPACE presses:
 * at 55, 150 and 250 ms the buffer came out byte-identical; at 300, 400, 700
 * and 1500 ms seven stray spaces were appended, every run. On a starter with a
 * `__BLANK__` slot it was worse than untidy — the slot is SELECTED by
 * Editor.reset(), so `return prices[__BLANK__]` became `return prices[       ]`
 * and the marker was gone with no message.
 *
 * So two things that do not depend on timing at all:
 *
 *   (a) the selection is COLLAPSED on the way in, so a stray key can never
 *       delete what was selected — the destructive half, gone outright;
 *   (b) a capture-phase guard on the textarea swallows a BARE space or Enter
 *       for FOCUS_GUARD_MS, and every swallowed key pushes that window out
 *       again, because a key arriving in the window is evidence the player is
 *       still tapping at the chrome rather than typing. Anything else — a real
 *       character, a click, Ctrl+Enter — disarms it immediately, so the guard
 *       costs a deliberate typist nothing.
 *
 * The debounce stays as the first line of defence: it keeps the common case
 * from ever reaching the guard. */
/* 1200ms, and the number is measured rather than guessed. Eight SPACE presses
 * through a boss taunt, buffer diffed each time: 55, 150, 250, 300, 400 and
 * 700ms cadences all leak at 500ms and none of them leak at 1200. It is
 * refreshed by every key it swallows, because a key arriving inside the window
 * says the player is still tapping — so a burst of any length is covered, not
 * just the first two. A player who pauses longer than this and then presses
 * SPACE gets a space, and should: by then the caption is gold, the editor has
 * its ring and the caret is blinking in it. The two caps below are the other
 * side of that bargain — a guard is a thing that eats keys, so it is not
 * allowed to eat them forever if something goes wrong. */
const FOCUS_GUARD_MS = 1200;
const FOCUS_GUARD_LIFE_MS = 6000;   // never armed longer than this
const FOCUS_GUARD_MAX = 16;         // never eats more keys than this

function disarmFocusGuard() {
  if (!G.focusGuard) return;
  const { node, handler, click } = G.focusGuard;
  node.removeEventListener('keydown', handler, true);
  node.removeEventListener('mousedown', click, true);
  clearTimeout(G.focusGuardTimer);
  G.focusGuardTimer = null;
  G.focusGuard = null;
}

function armFocusGuard() {
  disarmFocusGuard();
  const node = G.editor && G.editor.input;
  if (!node) return;
  const armed = Date.now();
  let until = armed + FOCUS_GUARD_MS;
  let eaten = 0;
  const click = () => disarmFocusGuard();        // a click in the box is intent
  const handler = (e) => {
    const now = Date.now();
    if (now > until || now - armed > FOCUS_GUARD_LIFE_MS) { disarmFocusGuard(); return; }
    // Ctrl/⌘+Enter is RUN and CAST. It is not a stray tap and must get through.
    if (e.ctrlKey || e.metaKey || e.altKey) { disarmFocusGuard(); return; }
    // Anything the player actually typed is intent: stand down and let it land.
    if (e.key !== ' ' && e.key !== 'Enter') { disarmFocusGuard(); return; }
    e.preventDefault();
    e.stopPropagation();
    if (++eaten >= FOCUS_GUARD_MAX) { disarmFocusGuard(); return; }
    until = now + FOCUS_GUARD_MS;                 // still tapping: hold the door
    clearTimeout(G.focusGuardTimer);
    G.focusGuardTimer = setTimeout(disarmFocusGuard, FOCUS_GUARD_MS);
  };
  G.focusGuard = { node, handler, click };
  node.addEventListener('keydown', handler, true);
  node.addEventListener('mousedown', click, true);
  G.focusGuardTimer = setTimeout(disarmFocusGuard, FOCUS_GUARD_MS);
}

/* `keepSelection` is for the one focus that is not a hand-back: the first one
 * of a fresh encounter, where Editor.reset() has just selected the __BLANK__
 * slot on purpose so the first keystroke replaces it. Everything else — a
 * closing modal, a spent dialogue queue — is a hand-back and collapses.
 * `guard` is off for the RUN button, which hands the caret back mid-typing. */
function focusEditor({ keepSelection = false, guard = true } = {}) {
  clearTimeout(G.focusTimer);
  // A line-by-line fight has its own box, and it is owed the caret just as much.
  if (G.skirmish && G.screen === 'battle') { G.focusTimer = setTimeout(() => G.skirmish && G.skirmish.focus(), Date.now() - (G.lastChromeKey || 0) < FOCUS_QUIET_MS ? FOCUS_QUIET_MS : 0); return; }
  if (G.puzzle && G.screen === 'battle') { const quiet = Date.now() - (G.lastChromeKey || 0) < FOCUS_QUIET_MS; G.focusTimer = setTimeout(focusPuzzle, quiet ? FOCUS_QUIET_MS : 0); return; }
  if (!editorIsLive()) return;
  if (Date.now() - (G.lastChromeKey || 0) < FOCUS_QUIET_MS) {
    G.focusTimer = setTimeout(() => focusEditor({ keepSelection, guard }), FOCUS_QUIET_MS);
    return;
  }
  G.editor.focus();
  if (!keepSelection && G.editor.collapseSelection) G.editor.collapseSelection();
  if (guard) armFocusGuard(); else disarmFocusGuard();
}

/* A puzzle with a box to fill opens with the caret in it. Enter moves to the
 * next empty one, and answers when there is nothing left to fill. */
const puzzleBoxes = () => [...$('#puzzle-host').querySelectorAll('input[type=text],input:not([type]),textarea')].filter(n => n.offsetParent && !n.disabled);
function focusPuzzle() {
  if (!G.puzzle || $('#modal-bg').classList.contains('show') || $('#dialogue').classList.contains('show') || $('#puzzle-host').contains(document.activeElement)) return;
  const n = puzzleBoxes().find(b => !b.value) || puzzleBoxes()[0]; if (n) n.focus({ preventScroll: true });
}
$('#puzzle-host').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.defaultPrevented || !G.puzzle || e.target.tagName !== 'INPUT' || e.isComposing) return;
  e.preventDefault(); const next = puzzleBoxes().find(b => !b.value && b !== e.target);
  if (next) next.focus(); else if (!$('#btn-submit').disabled) $('#btn-submit').click();
});

function releaseEditor() {
  disarmFocusGuard();
  const node = document.activeElement;
  if (node && ((node.classList && node.classList.contains('editor-input')) || (node.closest && node.closest('.sk')))) node.blur();
}

function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function markdownish(text) {
  return formatProse(text);
}

function show(screen) {
  /* A LOOP OUTLIVES THE MAP OTHERWISE.
   *
   * audio.sfxLoop() is a STATE, not an event: the ice slide and the lava bed
   * run until somebody stops them, and the overworld's own loop is the only
   * thing that would — which is exactly the thing that stops running when the
   * screen changes. So the screen change stops them, here, in the one function
   * every screen change goes through. Idempotent, and free when there are none.
   * The transform goes with them: a shake frozen mid-throw by a screen change
   * leaves the world canvas permanently three pixels to the left. */
  document.body.classList.toggle('in-fight', screen === 'battle' && !!G.encounter && G.encounter.mode !== 'interview');
  if (graphics.hd) { loadIcons(); stage.warmStory().catch(() => {}); }   // cached after the first ask
  if (screen === 'battle' && G.screen === 'world' && G.overworld && !(G.state && G.state.settings.reduced_motion)) {
    const o = G.overworld; try { o.draw(); battleWipe(o.hd && o.hd.active ? o.hd.cv : o.canvas, { boss: !!(G.encounter && G.encounter.enemy && G.encounter.enemy.boss) }); } catch (e) { /* cut */ }
  }
  if (G.screen !== screen) {
    if(G.screen === 'battle')void drafts.flush();
    audio.stopLoops();
    stopScreenShake();
  }
  if (G.screen !== screen) { lessonQueue.length = 0; tutor.leaveEncounter(); }
  G.screen = screen;
  tutor.sync(G.state || {});
  // A mounted child panel keeps its own timers and listeners. Leaving the panel
  // screen without telling it is the fifth leak this file is not going to have.
  if (screen !== 'panel') destroyChild();
  for (const s of document.querySelectorAll('.screen')) s.classList.remove('active');
  if (screen === 'world') {
    $('#screen-world').classList.add('active');
    G.overworld && G.overworld.start();
    setTimeout(() => G.overworld && G.overworld.resize(), 30);
  } else if (screen === 'battle') {
    $('#screen-battle').classList.add('active');
    G.overworld && G.overworld.stop();
  } else if (screen === 'repo') {
    ensureRepoScreen().classList.add('active');
    G.overworld && G.overworld.stop();
  } else {
    $('#screen-panel').classList.add('active');
    G.overworld && G.overworld.stop();
  }
  // The alarm belongs to the battle screen and is drawn from here rather than
  // from enterBattle, because enterBattle paints the strip BEFORE it shows the
  // screen and a pulse that checks `G.screen` would have been asking the
  // question one line too early. Deferred once as well: the stage has no
  // geometry until the browser has laid the newly-shown screen out, and an
  // overlay positioned against a zero-size box is an overlay nobody sees.
  // The stage cannot be measured while the screen it lives on is display:none,
  // so the fit happens here rather than in enterBattle — and twice, because the
  // combat strip's own height is part of the budget and it has not been laid
  // out on the first pass. Before paintAlarm both times: the wash is positioned
  // in pixels against the stage, so it has to be told after the stage moves.
  if (screen === 'battle') fitBattleStage();
  paintAlarm();
  if (screen === 'battle') setTimeout(() => { fitBattleStage(); paintAlarm(); }, 60);
}

/* ======================================================================
 * HOW BIG THE FIGHT IS
 * ======================================================================
 *
 * THE CANVAS SCALES BY A WHOLE NUMBER OR NOT AT ALL. fx._resize() computes
 * `px = floor(min(canvas.width / 256, canvas.height / 176))` and draws the
 * 256x224 logical stage at that scale, centred, because a fractional scale is
 * what makes pixel art soft. Everything below follows from that one line. The
 * two divisors are different on purpose — 256 wide, but only the 176-line SAFE
 * AREA of the 224-line raster is fitted; see STAGE_LOGICAL below.
 *
 * The old box was a hard-coded 480x320. It is exactly 3:2, which sounds like it
 * should fit — and it drew at 2x, because 480/192 is 2.5 and the floor throws
 * the remainder away. Ninety-six by sixty-four device pixels of that frame were
 * letterbox: a fifth of the width and a fifth of the height, spent on nothing.
 * Aspect ratio is not the thing to aim at. The SCALE is.
 *
 * So: work out how much room the top band can have, ask what the largest whole
 * scale that fits is, and then size the box to THAT — art plus a gutter of a
 * few pixels, never a fifth of the frame. The gutter is deliberate: fx sizes
 * the canvas from the host's border box but the browser lays it out inside the
 * border, so a canvas sized to the art exactly would have its last column
 * clipped. GUTTER covers the border on both axes with a pixel to spare.
 *
 * The budget, in order of who gets to refuse:
 *   - the combat strip is measured, not guessed; it grows with statuses
 *   - #battle-main keeps MAIN_MIN so the editor never becomes a letterbox slot
 *   - the band asks for BAND of the screen and settles for what is left
 *   - the stage never takes more than WIDE of the width, so the brief has a
 *     column to be read in
 * devicePixelRatio is in it throughout: on a 2x display the same CSS box holds
 * twice the scale, which is the whole point of asking the canvas rather than
 * the stylesheet. */
/* THE RASTER AND THE PART OF IT WE PROMISE TO SHOW ARE TWO DIFFERENT NUMBERS.
 *
 * fx.js draws 256x224 — the SNES frame, docs/08-art-direction §A-1. This box
 * is fitted to `fitH`, the 176-line safe area, and NOT to the full 224.
 *
 * Why, measured (§A-3): a naive 256x224 fit drops 1280x800 from scale 2 to
 * scale 1 — the figure halves on screen — and at 1024x640 it leaves #battle-main
 * 167px, below the MAIN_MIN of 200 that keeps the editor from becoming a
 * letterbox slot. Buying scale 2 back at 1280x800 with all 224 lines needs
 * MAIN_MIN <= 159 and BAND >= 0.676: an editor about three code lines tall. The
 * editor is the half of this screen the game is actually about, so that price
 * is refused.
 *
 * Fitting 176 holds scale 2 at 1280x800 and keeps every window above the floor.
 * The 24 rows above and below the safe area are overscan — they still get drawn,
 * they just fall off the canvas, exactly as they fell off an NTSC tube. Nothing
 * the player must read is allowed to live there. */
const STAGE_LOGICAL = { w: 256, h: 224, fitH: 176 };

function fitBattleStage() {
  const stage = $('#battle-stage');
  const screen = $('#screen-battle');
  if (!stage || !screen) return;
  const sh = screen.clientHeight;
  const sw = screen.clientWidth;
  if (sh < 80 || sw < 80) return;   // not laid out yet
  /* THE WIDE STAGE. With the HD set the fight is the whole top of the screen
   * and the problem lies over its right-hand side on glass, so the width the
   * two used to split is width both of them get. The editor's floor is the same
   * promise as below, asked for first. */
  const hdStage = !!(G.fx && G.fx.hdLive) && sw >= 860;
  screen.classList.toggle('hd-stage', hdStage);
  if (hdStage && !screen.classList.contains('coding-focus')) {
    const fighting = screen.dataset.encounterLayout === 'skirmish';
    const hudN = $('#combat-hud'), hh = hudN && hudN.classList.contains('on') ? hudN.offsetHeight : 0;
    // Where the answer is a set of choices or a row of boxes, the answer is what
    // has to be on the screen. The picture gives way to it.
    const asked = /^(mcq|puzzle)$/.test(screen.dataset.encounterLayout);
    const h = Math.round(asked ? Math.max(200, Math.min(sh * 0.36, sh - hh - 400)) : Math.max(210, Math.min(sh * (fighting ? 0.5 : 0.52), sh - (fighting ? 330 : hh + 236))));
    $('#battle-top').style.height = `${h}px`;
    stage.style.width = '100%'; stage.style.height = `${h - 3}px`;
    stage.dataset.focus = String(Math.min(0.62, 1 - Math.max(400, sw * 0.40) / sw));
    G.fx._resize();
    return;
  }
  delete stage.dataset.focus;
  // A presentation choice only: never recreate the editor or touch the run.
  if (screen.classList.contains('coding-focus')) {
    $('#battle-top').style.height = `${Math.max(120, Math.min(210, sh * .25))}px`;
    return;
  }

  // 0.62, and the exact number is load-bearing because THE SCALE IS AN
  // INTEGER. Measured at 1600x1000 with BAND 0.60: the height allowance came
  // to 510.8px against the 512 that scale 4 needs — short by ONE POINT TWO
  // PIXELS, so the whole stage rounded down a step and gave back 190px of
  // width it had room for. (The stage border is 6px, not the 4 I first
  // assumed, which is where the missing pixels went.)
  //
  // Measured across the sizes this actually opens at, 0.62 changes exactly
  // one of them and breaks none:
  //   1280x800   scale 2, editor 305px   (bandMax binds; unchanged)
  //   1440x940   scale 3, editor 297px   (bandMax binds; unchanged)
  //   1600x1000  scale 3 -> 4, editor 229px
  //   1920x1080  scale 4, editor 309px   (unchanged)
  // Anything past this has to come out of MAIN_MIN, and the editor is the half
  // of this screen the game is actually about.
  const BAND = 0.62;        // of the battle screen, before anything refuses
  /* 200 UNTIL THE RASTER MOVED, AND THE EIGHT PIXELS IT COST.
   *
   * At 1280x800 the fight screen is 753px tall and #combat-hud measures 148 —
   * not the 116 docs/08 §A-4 measured, because at this width the belt line in
   * the HUD wraps to a second row. That makes bandMax the binding constraint
   * rather than BAND:
   *   bandMax = 753 - 148 - 200 = 405
   *   artMaxH = 405 - 47 - 6 - 8 = 344,  344 / 176 = 1.955
   * One point nine five five. Scale 2 needs 352, so the whole stage rounded
   * down a step and the figure halved — the exact failure the safe area exists
   * to prevent, missed by eight pixels.
   *
   * 184 is the smallest move that clears it: bandMax = 421, artMaxH = 360,
   * 360 / 176 = 2.045, and #battle-main lands on 192 — which is the outcome
   * §A-5's own table predicts for this window (its "ed 208" is the same
   * quantity measured one node out). Driven live at all six sizes, 184 changes
   * exactly one of them and breaks none: 1024x640, 1440x940, 1600x1000,
   * 1920x1080 and 2560x1440 are all still limited by BAND or by the width, and
   * none of them comes within 20px of this floor.
   *
   * WHAT IT COSTS, IN CODE LINES, MEASURED. #editor-pane's shell driven live at
   * default text scale, before the raster move and after:
   *   1024x640    87px -> 63px    about 4 lines -> 3
   *   1280x800   105px -> 57px    about 5 lines -> 3
   *   1440x940   119px -> 135px   about 6 lines -> 7   (the launcher window)
   *   1600x1000   85px -> 77px    about 4 lines -> 4
   * The launcher window GAINS a line, because its stage dropped from scale 3 in
   * a 398-tall box to scale 2 in a 366-tall one. The loss is concentrated at
   * 1280x800, and it is the price §A-5 already quotes there ("ed 208"). If that
   * price is ever judged wrong, this is the one constant that buys it back: at
   * 200 that window returns to scale 1 — a 96-pixel figure instead of a
   * 192-pixel one — and the editor goes to about twelve lines. It is a single
   * number, and it is a real choice, not an oversight. */
  const MAIN_MIN = 184;     // the editor and the side tabs keep this much
  const WIDE = 0.52;        // the stage's share of the width
  const GUTTER = 8;         // slack so the border cannot clip the last column

  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const cs = getComputedStyle(stage);
  const bw = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
  const bh = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);

  // Everything in #battle-top that is not the stage: the strip under it, the
  // gap above the strip, the band's own padding and its bottom rule.
  const top = $('#battle-top');
  const strip = $('#enemy-strip');
  const tcs = top ? getComputedStyle(top) : null;
  const chromeV = (strip ? strip.offsetHeight + 6 : 24)
    + (tcs ? (parseFloat(tcs.paddingTop) || 0) + (parseFloat(tcs.paddingBottom) || 0)
           + (parseFloat(tcs.borderBottomWidth) || 0) : 23);
  const chromeH = tcs ? (parseFloat(tcs.paddingLeft) || 0) + (parseFloat(tcs.paddingRight) || 0)
                      : 28;

  const hudNode = $('#combat-hud');
  const hudH = hudNode && hudNode.classList.contains('on') ? hudNode.offsetHeight : 0;

  const bandMax = Math.max(140, sh - hudH - MAIN_MIN);
  const band = Math.min(sh * BAND, bandMax);
  // fitH, not h. See the note on STAGE_LOGICAL: the box holds the safe area and
  // the overscan hangs off it. fx.js _resize() fits the same number, so the two
  // agree on the scale without either importing the other's box.
  const fitH = STAGE_LOGICAL.fitH || STAGE_LOGICAL.h;
  const artMaxH = Math.max(fitH, (band - chromeV - bh - GUTTER) * dpr);
  const artMaxW = Math.max(STAGE_LOGICAL.w, (sw * WIDE - chromeH - bw - GUTTER) * dpr);

  const px = Math.max(1, Math.floor(Math.min(artMaxH / fitH,
                                             artMaxW / STAGE_LOGICAL.w)));
  const boxW = Math.round(STAGE_LOGICAL.w * px / dpr + bw + GUTTER);
  const boxH = Math.round(fitH * px / dpr + bh + GUTTER);
  stage.style.width = `${boxW}px`;
  stage.style.height = `${boxH}px`;

  // THE BAND IS THE STAGE PLUS ITS CHROME, AND NOTHING ELSE DECIDES IT.
  // #battle-top is a stretch row, so its height is the tallest item's content
  // height — and #battle-brief is a wall of problem statement. A long statement
  // on a narrow window therefore grew the band past the stage and took the
  // difference out of the editor, which is how `max-height: 332px` came to be
  // nailed to the brief in the first place. Pin the row instead: the brief
  // stretches into whatever the fight leaves and scrolls inside it.
  if (top) top.style.height = `${boxH + chromeV}px`;

  /* THE LABEL GOES BEFORE THE BOX IT NAMES.
   *
   * #editor-caption and .editor-status are both `flex: 0 0 auto`, so
   * .editor-shell — the only `1 1 auto` in the column — absorbs every pixel of
   * shrink and the box disappears while the sentence pointing at it stays put.
   * Measured at 1024x640 with the shipped text_scale range: 1.0 gave 6 code
   * lines, 1.15 gave 3, 1.25 gave 2, and 1.5 gave ZERO — .editor-shell 2px tall
   * under a 66px caption, with body{overflow:hidden} leaving no scroll room to
   * reach it and 26 typed characters landing invisibly in a textarea that was
   * still the activeElement.
   *
   * So: measure the shell WITH the caption up, and if it cannot hold two lines
   * of code, take the caption down. A label pointing at nothing is worse than
   * no label — this file's own rule, game.css:314-317. Re-showing first makes
   * the decision fresh on every call, so growing the window brings it back. The
   * default text scale never reaches this: 6 lines at 1024x640, 11 at
   * 1600x1000. */
  const cap = $('#editor-caption');
  const shell = document.querySelector('#editor-pane .editor-shell');
  const host = $('#editor-host');
  if (cap && shell && host && host.style.display !== 'none') {
    cap.style.display = '';
    const lh = parseFloat(getComputedStyle(shell).lineHeight) || 18;
    if (shell.getBoundingClientRect().height < lh * 2) cap.style.display = 'none';
  }
}

/* ---------------- vitals ---------------- */

function paintVitals() {
  const p = G.state.player;
  $('#bar-stamina').style.width = `${(p.stamina / p.stamina_max) * 100}%`;
  $('#bar-mana').style.width = `${(p.mana / p.mana_max) * 100}%`;
  $('#bar-xp').style.width = `${(p.xp_into_level / Math.max(1, p.xp_for_level)) * 100}%`;
  $('#lvl-label').textContent = `LV ${p.level} · ${p.title.toUpperCase()}`;
  const mult = p.combo >= 10 ? 1.5 : p.combo >= 5 ? 1.25 : p.combo >= 3 ? 1.1 : 1.0;
  $('#combo-val').textContent = `x${mult.toFixed(2)}${p.combo ? ` (${p.combo})` : ''}`;
  const pip = $('#points-pip');
  if (pip) pip.style.display = G.state.unspent_points > 0 ? '' : 'none';
}

async function refresh() {
  let next;
  try {
    next = await api.state();
  } catch (e) {
    // Callers await this on the path to a result modal and a nav repaint. A
    // silent rejection there leaves the player on a dead screen, so say it out
    // loud and carry on with the last state we had.
    toast('THE WORLD IS QUIET', `Could not read the game state — ${e.message}`, 'red');
    if (!G.state) throw e;  // nothing to fall back on during boot
    return G.state;
  }
  G.state = next;
  tutor.sync(next);
  if (next.run_open !== false) {
    G.overworld?.setEscort(null);
    G.escortCaption = null;
    $('#escort-caption')?.remove();
  }
  /* THE SKY RIDES ON THE REGION RECORD, AND THE RECORD IS BEING REPLACED HERE.
   *
   * Every payload carries a fresh 24-slot weather strip — two hours of sky —
   * but the overworld holds the region OBJECT it was handed at the last
   * loadRegion(), and publishWeather() is called from nowhere else. Replacing
   * G.state without rebinding therefore leaves both renderers indexing the
   * strip that was fetched when the player last TRAVELLED: after two hours in
   * one region readSky() clamps to strip[23] and the sky is frozen there for
   * good. Measured live in graph_wastes: +115 min slot 23 and still honest;
   * +125, +150, +180 and +1440 min all clamped to slot 23 with the condition
   * stuck on `clear` while gauntlet/weather.py ran through storm, ashfall and
   * mist — 212 of the next 288 slots wrong, across every fight fought in them.
   *
   * Rebinding is the whole fix, and it fixes the BATTLE too: _pollSky() calls
   * resolveSky(record), whose rule 1 re-runs publishWeather(record), which
   * re-registers the new strip under both the region id and its palette — and
   * the palette is all main.js hands the stage. One assignment, two renderers.
   * loadRegion() is left alone: it is the only thing allowed to decide WHICH
   * region the overworld is in, and this only ever refreshes the one it holds. */
  if (G.overworld && G.overworld.region) {
    const fresh = next.regions.find(r => r.id === G.overworld.region.id);
    if (fresh) {
      G.overworld.region = fresh;
      G.overworld._pollSky();
    }
  }
  // Equipment changes the sprite. hero_look() has been computed and shipped on
  // every state payload since the armour system landed and nothing ever read it,
  // so the player's gear was invisible on the character they were playing.
  if (G.overworld && next.hero) {
    wear(next.hero);
  }
  paintVitals();
  // ensureAlarm rather than paintVitalBands: the band on screen must be dropped
  // when it no longer describes the health on screen, and that check lives in
  // exactly one place.
  ensureAlarm();
  applySettings();
  syncWild();
  return G.state;
}

function applySettings() {
  const s = G.state.settings;
  document.body.classList.toggle('crt', !!s.crt);
  document.body.classList.toggle('reduced-motion', !!s.reduced_motion);
  document.body.classList.toggle('high-contrast', !!s.high_contrast);
  document.documentElement.style.setProperty('--scale', s.text_scale || 1);
  document.documentElement.style.setProperty('--scale-panel', (s.text_scale || 1) * 1.24);
  /* setEnabled(false) calls silence(), which clears `current` and tears the
   * recording down; setEnabled(true) used to restart nothing, so switching
   * Audio off and on again left the game mute until the next screen change
   * happened to call play(). Re-enabling has to resume. */
  const wasOff = !audio.enabled;
  audio.setEnabled(!!s.music);
  if (wasOff && s.music) {
    try {
      const region = currentRegion();
      audio.play(journey.placeMusic(region));
    } catch (e) { /* audio is never load-bearing */ }
  }
  if (s.vol_master !== undefined) audio.setMaster(s.vol_master);
  if (s.vol_music !== undefined) audio.setMusic(s.vol_music);
  if (s.vol_sfx !== undefined) audio.setSfx(s.vol_sfx);
  if (G.overworld) G.overworld.reducedMotion = !!s.reduced_motion;
  /* AND THE STAGE, on the same line as the field. ensureStage() read this
   * setting once, when the first fight of the session built the stage, and
   * nothing ever told it again — so toggling Reduced Motion updated the
   * overworld and left the battle on whatever the setting had been at boot.
   * That is the same disagreement between the two renderers that the weather
   * had: one of them stops and the other does not. */
  if (G.fx) G.fx.setReducedMotion(!!s.reduced_motion);
}

/* ---------------- world ---------------- */

function currentRegion() {
  const id = G.state.player.region;
  return G.state.regions.find(r => r.id === id) || G.state.regions[0];
}

function syncWild() { const o = G.overworld; if (!o || !o.wild || !G.state) return; o.wild.sync(G.state.adventure, G.state.player); const kinds = stage.PET; o.grown = new Set(((G.state.adventure || {}).evolved || []).map(id => { const p = (G.state.pets?.roster || []).find(q => q.id === id) || { id }; return kinds[p.id] || p.animal || p.id; })); }
/* One look for the map and the fight. The first state arrives before there is a
 * map to put it on, so walking into a region and opening a fight both ask. */
function wear(hero = G.state && G.state.hero) {
  if (!hero || !G.overworld) return; const stamp = JSON.stringify(hero); if (stamp === G._heroStamp) return;
  G._heroStamp = stamp; G.overworld.setEquipment(hero); void markWorld();
}
function loadRegion(regionId, spawn) {
  wear(); if (G.overworld) G.overworld.mended = new Set((G.state.adventure || {}).bridges || []);
  const region = G.state.regions.find(r => r.id === regionId) || G.state.regions[0];
  clearTimeout(G._moveSave);
  G._fieldEpoch = (G._fieldEpoch || 0) + 1;
  G.escortCaption = null;
  G.regionElement = null;
  G.state.player.region = region.id;
  G.overworld.load(region, region.tier, spawn);
  syncWild(); if ((G.state.adventure || {}).here && !Object.keys(G.state.adventure.here).some(k => k.startsWith(region.id))) void refresh();
  void markWorld();
  G.overworld.solvedNodes = new Set(JSON.parse(
    localStorage.getItem('gauntlet-nodes-' + region.id) || '[]'));
  $('#region-name').textContent = (region.numeral ? `${region.numeral} · ` : '')
    + region.name.toUpperCase();
  $('#region-blurb').textContent = region.blurb + ' ' + region.physical;

  // Arriving somewhere for the first time gets its own track, once. Walking
  // back later is ordinary overworld music — the fanfare is for the discovery,
  // not for the place.
  const seenKey = 'gauntlet-seen-regions';
  let seen;
  try { seen = new Set(JSON.parse(localStorage.getItem(seenKey) || '[]')); }
  catch (e) { seen = new Set(); }
  const firstVisit = !seen.has(region.id);
  if (firstVisit) {
    seen.add(region.id);
    try { localStorage.setItem(seenKey, JSON.stringify([...seen])); } catch (e) { /* full */ }
  }
  /* NOT WHILE THE TITLE SCREEN OWNS THE SPEAKERS. Boot calls loadRegion()
   * before showTitle() so the world is built and warm behind the title, and
   * this line started the region's track every time — which the title's own
   * track then cancelled two calls later. `titling` is on <body> from
   * index.html and every deep link clears it before it gets here, so this reads
   * "is the title up right now"; leaveTitle() plays the region track itself. */
  if (!document.body.classList.contains('titling')) {
    audio.play(firstVisit ? 'newarea' : journey.placeMusic(region));
  }
  // What roams here. One call per region: the Hunt row is per-region and the
  // forty-kilobyte client payload inside it is adopted once and ignored
  // thereafter, exactly as api.js asks.
  huntui.read(region.id).then((r) => {
    if (!r || r.error) return;
    if (currentRegion().id === region.id && G.screen === 'world') paintWorldSide();
  }).catch(() => { /* a region without a readout still walks */ });
  paintWorldSide();
}

function paintWorldSide() {
  const side = $('#world-side');
  const s_ = G.state;
  const s = G.state;
  const region = currentRegion();
  const due = s.retests_due.length;
  side.innerHTML = '';
  if (s.run_open === false && G.escortCaption?.region === region.id) {
    const caption = el('div', 'frame');
    caption.id = 'escort-caption';
    caption.setAttribute('role', 'status');
    caption.innerHTML = uikit.card(G.escortCaption.name,
      uikit.prose(G.escortCaption.lines));
    side.appendChild(caption);
  }

  const ch = s_.chapter;
  if (ch) {
    const card = el('div', 'chapter-card',
      `<div class="ct">CHAPTER ${ch.number} OF ${ch.total}</div>
       <div class="cg"><b style="color:var(--gold-hi)">${ch.title}</b><br>${ch.goal}</div>
       <div class="bar" style="margin-top:8px"><i style="width:${ch.progress.percent}%"></i></div>
       <div class="small muted" style="margin-top:5px">
         ${ch.progress.clears}/${ch.progress.clears_target} cleared ·
         mastery ${ch.progress.mastery}/${ch.progress.mastery_target}
         ${ch.next_title ? `· next: ${ch.next_title}` : ''}</div>`);
    side.appendChild(card);
  }

  // state.todo is the no-dead-end guarantee as data: the server promises it is
  // never empty, so it is rendered unconditionally and without a fallback.
  side.appendChild(el('div', 'section-title', 'WHAT NEXT'));
  const next = el('div');
  if (due) {
    next.appendChild(el('div', 'list-item',
      `<span class="t">${due} RETEST${due > 1 ? 'S' : ''} DUE</span>
       <span class="d">${s.retests_due.slice(0, 3).map(r =>
         r.family.replace(/_/g, ' ')).join(', ')} — in disguise.</span>`));
  }
  for (const item of (s.todo || []).slice(0, 4)) {
    const row = el('div', 'list-item',
      `<span class="t">${TODO_ICON[item.kind] || '·'} ${item.title}</span>
       <span class="d">${item.why}<br><span class="muted small">${
         item.region_name || ''}${item.hops ? ` · ${item.hops} hop(s) away` : ' · here'}
         </span></span>`);
    row.onclick = () => doTodo(item);
    next.appendChild(row);
  }
  side.appendChild(next);

  side.appendChild(el('div', 'section-title', 'ACTIONS'));
  const actions = el('div', 'stack');
  const btnNext = el('button', 'btn primary', 'NEXT ENCOUNTER (N)');
  btnNext.onclick = () => startNext();
  const active=G.state?.active_encounter;
  if(active?.mode==='adventure' && !active.repo_id && !active.boss_id && !active.practice_id && !(active.dungeon_room>=0) && !G.state.run_open && !G.state.dungeon && !G.state.incantation && !G.state.boss_fight){
    const resume=el('button','btn','RESUME UNFINISHED ENCOUNTER');
    resume.onclick=async()=>{resume.disabled=true;try{const payload=await api.resumeEncounter(active.problem_id);if(!resume.isConnected)return;if(payload.error)throw new Error(payload.message||payload.error);enterBattle(payload);}catch(error){if(resume.isConnected){resume.disabled=false;toast('CANNOT RESUME',error.message,'red');}}};
    actions.appendChild(resume);
  }
  const btnBoss = el('button', 'btn danger', 'CHALLENGE BOSS');
  btnBoss.onclick = () => showBossList();
  const btnShrine = el('button', 'btn', 'MEMORY SHRINE');
  btnShrine.onclick = () => doShrine();
  const btnForge = el('button', 'btn good', "ARMORER'S FORGE");
  btnForge.onclick = () => startNext({ kind: 'DEBUG_BATTLE' });
  const btnIncant = el('button', 'btn', 'SPEAK AN INCANTATION');
  btnIncant.onclick = () => showIncantList();
  // The square. Health is free there and the player should never have to
  // wonder whether they can afford to keep going.
  const btnTown = el('button', 'btn good', 'THE TOWN SQUARE');
  btnTown.onclick = () => go('town');
  // The forty-seven voices, one call, identity first.
  const btnTalk = el('button', 'btn', 'TALK TO PEOPLE HERE');
  btnTalk.onclick = () => townui.talkOnTheOverworld(region.id);
  actions.append(btnNext, btnTown, btnBoss, btnShrine, btnForge, btnIncant, btnTalk);
  // Vess works in exactly one place. The button appears where she is standing
  // and nowhere else, which is the whole reason the map is an economy: you have
  // to carry the metal back.
  // `btnForge` above is the Armorer's DEBUG battle and has nothing to do with
  // this; the smith is a different person in a different building.
  const bench = s.forge || {};
  if (bench.smith && region.id === bench.smith.region) {
    const btnSmith = el('button', 'btn good',
      bench.ready ? '✦ VESS — SHE CAN WORK IT NOW' : 'VESS, THE VILLAGE SMITH');
    btnSmith.onclick = () => showSmith();
    actions.appendChild(btnSmith);
  } else if (bench.blade && bench.smith) {
    const hint = el('div', 'small muted',
      `The bench is in ${(G.state.regions.find(r =>
        r.id === bench.smith.region) || {}).name || 'the village'}. `
      + `${bench.held_total} bar(s) in the bag.`);
    actions.appendChild(hint);
  }
  side.appendChild(actions);

  // WHAT ROAMS HERE. Drawn from the readout the region load already fetched, so
  // this costs nothing, and it is a link to the whole thing rather than a
  // summary of it — hunters.py's own argument is that the readout is the
  // feature, and the readout does not fit in a sidebar.
  const hunted = huntui.view();
  if (hunted && hunted.apex && hunted.region === region.id) {
    side.appendChild(el('div', 'section-title', 'WHAT ROAMS HERE'));
    const h = hunted.hunt || {};
    const sc = hunted.scaling || {};
    const rd = hunted.readiness || {};
    /* THE CHAPTER RAMP, said beside the readiness score. The hunt used to cost
     * 26-52 encounters flat across the whole game — the same price in chapter I
     * as in chapter XI. It ramps now, and a player has to be able to see that
     * the number they are being quoted moved because of the ground rather than
     * because of them. `pace` is hunters.pace_for() and is computed from the
     * region id and the chapter alone, which is why it is readable even inside
     * a measured run while the readiness score beside it is not. */
    const pace = hunted.pace || null;
    const row = el('div', 'list-item',
      `<span class="t" style="color:${hunted.apex.colour}">${
         hunted.apex.name.toUpperCase()}
        <span class="tag">${h.state || 'DORMANT'}</span>
        <span class="tag ${rd.score >= 60 ? 'green' : 'orange'}">READY ${
          rd.score || 0}%</span></span>
       <span class="d">${sc.blurb || ''}<br>
         <span class="muted small">${sc.target_casts || '—'} cast(s) at your
         current preparation${hunted.kills
           ? ` · killed ${hunted.kills} time(s)` : ''}</span>
         ${pace ? `<br><span class="muted small">${pace.chapter_view.numeral} ·
           ${pace.casts_ready}–${pace.casts_unready} casts here, and this
           chapter ${pace.stance === 'TEACHES' ? 'teaches' : 'tests'}. The
           length is a property of WHERE YOU ARE STANDING; readiness only says
           where in that band you land.</span>` : ''}</span>`);
    row.onclick = () => go('hunt');
    side.appendChild(row);
  }

  // THE WEATHER HERE. Every region's element is derived from the biome it
  // already declares — elements.BIOME_AFFINITY — so this is a reading of what
  // the place physically is rather than a label somebody hung on it. Five of
  // the seventeen are neutral on purpose and say so: they are the baseline the
  // other twelve are felt against, and a map where everywhere has weather is a
  // map with no contrast in it.
  side.appendChild(el('div', 'section-title', 'THE WEATHER HERE'));
  side.appendChild(affinityPanel(region));

  side.appendChild(el('div', 'section-title', 'ARMOUR'));
  const armour = el('div');
  for (const piece of G.world.armor) {
    const v = s.armor[piece.id] || 0;
    const row = el('div', 'skill-row',
      `<span class="sn">${piece.name.toUpperCase()}</span>
       <span class="bar"><i style="width:${v}%;background:${
         v > 60 ? 'var(--green)' : v > 25 ? 'var(--orange)' : 'var(--red)'}"></i></span>
       <span class="sv">${v}</span>`);
    armour.appendChild(row);
  }
  armour.appendChild(el('div', 'small muted',
    'Armour is repaired by fixing broken programs, never by a potion.'));
  side.appendChild(armour);

  // The roads out of here, from state.world.edges. The old list was a hard-coded
  // walk over every region and knew nothing about routes, requirements or the
  // fact that one of these roads is one-way.
  side.appendChild(el('div', 'section-title', 'THE ROADS OUT'));
  const travel = el('div');
  for (const road of roadsFromHere()) travel.appendChild(routeRow(road));
  const seeMap = el('button', 'btn small', 'THE WHOLE MAP');
  seeMap.onclick = () => go('map');
  travel.appendChild(seeMap);
  side.appendChild(travel);
}

/* What this region is made of, what it does to your feet, and whether the boots
 * you are standing in answer it. All of it comes from /api/region — which calls
 * elements.hazard_step with roll pinned at 1.0, so it is a PREVIEW and cannot
 * inflict anything. Nothing here is a hint about any problem: it is the room. */
function affinityPanel(region) {
  const host = el('div');
  const cached = G.regionElement;
  if (!cached || cached.region !== region.id) {
    host.appendChild(el('div', 'small muted', 'Reading the ground…'));
    ensureRegionElement(region.id);
    return host;
  }
  const e = cached.data || {};
  const art = e.view || {};
  const hazard = e.hazard || {};
  const step = e.step || {};
  const boot = e.boots ? ((G.wheel && (G.wheel.boots || [])
    .find(b => b.id === e.boots)) || null) : null;
  if (!art.id) {
    host.appendChild(el('div', 'small muted',
      `<span style="color:var(--ink-dim)">NEUTRAL</span> — ${art.blurb
        || 'Weather-free. Whatever happens here, happens because you did it.'}`));
    return host;
  }
  const pct = Math.round((step.speed !== undefined ? step.speed : 1) * 100);
  host.appendChild(el('div', 'list-item',
    `<span class="t" style="color:${art.colour}">${art.rune || ''} ${
       art.name.toUpperCase()}</span>
     <span class="d">${art.blurb}
       ${art.opposed ? `<br><span class="muted">Countered by ${
         (wheelElement(art.opposed) || {}).name || art.opposed}. Carry that and
         the fights here are two thirds as long.</span>` : ''}</span>`));
  if (hazard.name) {
    // The RISK, not the roll. `step` is a preview taken with the die pinned, so
    // its `status` is empty by construction and reading it would report every
    // hazard as harmless. What the ground can do to you is the hazard's own
    // entry in elements.HAZARDS, which is what the wheel ships.
    const spec = (G.wheel && (G.wheel.hazards || [])
      .find(h => h.id === hazard.id)) || {};
    const risk = spec.status ? (wheelStatus(spec.status) || {}) : null;
    const cost = [];
    if (pct !== 100) cost.push(`you move at ${pct}% of your pace`);
    if (risk) {
      cost.push(`roughly one step in ${Math.max(1,
        Math.round(1 / (spec.chance || 1)))} leaves you
        ${(risk.name || spec.status).toLowerCase()}`);
    }
    host.appendChild(el('div', 'list-item',
      `<span class="t" style="color:${step.protected
         ? 'var(--green)' : 'var(--orange)'}">${hazard.name.toUpperCase()}</span>
       <span class="d">${hazard.blurb}<br><span class="muted">${
         step.protected
           ? `${boot ? boot.name : 'Your boots'} answer it. Full speed, and the
              ground cannot touch you.`
           : `Unprotected — ${cost.length ? cost.join(', and ')
               : 'it costs you nothing you can measure'}. ${
               boot ? `${boot.name} do not cover this.`
                    : 'Nothing on your feet answers it.'}`}</span></span>`));
  }
  return host;
}

/* One fetch per region, cached. The overworld repaints its side panel often and
 * a request per repaint would be a request per keystroke. */
function ensureRegionElement(regionId) {
  const epoch = G._fieldEpoch;
  if (G._regionElementPending?.region === regionId && G._regionElementPending.epoch === epoch) return;
  const request = { region: regionId, epoch };
  G._regionElementPending = request;
  api.region(regionId).then((view) => {
    if (G._regionElementPending === request) G._regionElementPending = null;
    if (!view || view.error || epoch !== G._fieldEpoch || currentRegion().id !== regionId) return;
    G.regionElement = { region: regionId, data: view.element || {} };
    consumeEscortResponse(view, regionId, epoch);
    // Only if the player is still standing where the answer is about.
    if (G.screen === 'world' && currentRegion().id === regionId) paintWorldSide();
  }).catch(() => { if (G._regionElementPending === request) G._regionElementPending = null; });
}

/* These are pending presentation notices, not a second companion state or an
 * acknowledgement ledger. The server has already granted and latched a gift.
 * Keep the original movement/travel response through a dashboard refresh,
 * which intentionally does not repeat its one-shot events. */
const escortNotices = [];
const escortResponses = new WeakSet();
function escortPlayer() { return G.state?.player?.created_at; }

function consumeEscortResponse(payload, regionId, epoch = G._fieldEpoch) {
  if (!payload || typeof payload !== 'object' || payload.error || G.state?.run_open !== false) return;
  if (!escortResponses.has(payload)) {
    escortResponses.add(payload);
    for (const event of payload.escort_events || []) {
      if (!['given', 'kept'].includes(event.kind) || !event.drop?.id) continue;
      const person = payload.escort?.id === event.escort ? payload.escort : null;
      const lines = [...(event.lines || []), event.note, event.drop.mechanic].filter(Boolean);
      if (lines.length) escortNotices.push({ player: escortPlayer(),
        name: person?.name || event.drop.name, portrait: uikit.faceFor(person?.sprite),
        lines: [`${event.drop.name} — received`, ...lines] });
    }
  }
  if (epoch === G._fieldEpoch && currentRegion().id === regionId &&
      G.overworld?.region?.id === regionId && Object.hasOwn(payload, 'escort')) {
    G.overworld.setEscort(payload.escort);
    if (!payload.escort?.walking) {
      G.escortCaption = null;
      $('#escort-caption')?.remove();
    }
  }
}

function drainEscortNotices() {
  if (G.screen !== 'world' || G.state?.run_open !== false ||
      document.body.classList.contains('titling') ||
      $('#dialogue').classList.contains('show') || $('#modal-bg').classList.contains('show') ||
      G.storyQueue?.length || G.afterStory) return false;
  while (escortNotices.length) {
    const notice = escortNotices.shift();
    if (notice.player !== escortPlayer()) continue;
    say(notice.name, notice.lines, notice.portrait, 'pleased');
    return true;
  }
  return false;
}

function showEscortCaption(row, marker) {
  if (G.screen !== 'world' || G.state?.run_open !== false ||
      $('#dialogue').classList.contains('show') || $('#modal-bg').classList.contains('show')) return false;
  const region = currentRegion();
  let lines = [];
  if (marker.kind === 'building') {
    const mentor = G.world.mentors[region.mentor];
    if (!mentor) return false;
    // These houses currently share the mentor interaction. Do not assign a
    // smith or mender to a facade that actually opens mentorTalk().
    lines = [`${mentor.name} — SPACE to speak at this doorstep.`, region.physical];
  } else if (marker.kind === 'exit') {
    lines = roadsFromHere().map(road => `${road.name} → ${road.to_name}. ${
      road.passable ? `Danger ${road.danger}${road.warning ? ' · ' + road.warning : ''}.`
        : `${road.requirement} — ${road.percent}% of the way there.`}`);
  }
  if (!lines.length) return false;
  G.escortCaption = { region: region.id, name: row.name, lines: lines.filter(Boolean) };
  paintWorldSide();
  return true;
}

function saveFieldMove(x, y) {
  clearTimeout(G._moveSave);
  const regionId = currentRegion().id, epoch = G._fieldEpoch, player = escortPlayer();
  G._moveSave = setTimeout(async () => {
    if (epoch !== G._fieldEpoch || G.screen !== 'world' || G.state?.run_open !== false) return;
    try {
      const result = await api.move(regionId, x, y);
      if (player !== escortPlayer()) return;
      consumeEscortResponse(result, regionId, epoch);
      drainEscortNotices();
    } catch { /* The next field step retries the position save. */ }
  }, 900);
}

/* Every road leaving the region the server says you are standing in. Sorted
 * passable-first, because an open road is a choice and a shut one is a goal. */
function roadsFromHere() {
  const w = G.state.world || {};
  const here = w.here || G.state.player.region;
  const edges = (w.edges || []).filter(e => e.from === here
    || (!e.one_way && e.to === here));
  return edges.map(e => orientRoad(e, here))
    .sort((a, b) => (b.passable ? 1 : 0) - (a.passable ? 1 : 0));
}

/* state.world.edges orients every route from the end it was authored at, so a
 * road the player happens to be standing at the far end of arrives pointing
 * backwards — `to_name` would name the region they are already in. The gate on
 * the road is the same either way; only the destination has to be turned round. */
function orientRoad(edge, here) {
  if (edge.from === here) return edge;
  const back = ((G.state.world || {}).nodes || []).find(n => n.id === edge.from)
    || (G.state.regions || []).find(r => r.id === edge.from) || {};
  return { ...edge, from: here, to: edge.from, to_name: back.name || edge.from };
}

/* One road. A shut one is shown shut, with the server's own `requirement` and
 * its percentage, rather than left off the list. */
function routeRow(road) {
  const shut = !road.passable;
  const row = el('div', `list-item ${shut ? 'locked' : ''}`,
    `<span class="t">${shut ? '⚿ ' : ''}${road.name.toUpperCase()}
       <span class="tag ${shut ? 'red' : 'green'}">${road.to_name}</span>
       ${road.one_way ? '<span class="tag orange">ONE WAY</span>' : ''}</span>
     <span class="d">${road.prose || ''}<br>
       <span class="muted small">${shut
         ? `${road.requirement} — ${road.percent}% of the way there`
         : `danger ${road.danger}${road.warning ? ' · ' + road.warning : ''}`}</span>
     </span>`);
  if (shut) {
    // Never merely absent: pressing a shut road says which number is missing.
    row.onclick = () => toast('THE ROAD IS CLOSED', road.requirement
      + ` — ${road.percent}% of the way there.`, 'red');
    return row;
  }
  row.onclick = () => takeRoad(road);
  return row;
}

async function takeRoad(road) {
  const screen = G.screen, epoch = G._fieldEpoch, player = escortPlayer();
  clearTimeout(G._moveSave);
  let r;
  try {
    r = await api.travel(road.id);
  } catch (e) { toast('THE ROAD REFUSES', e.message, 'red'); return; }
  // A sealed refusal is a 409 the wrapper hands back as a body. Say its sentence.
  if (r.error === 'sealed') { toast(sealedTitle(r), r.message, 'red'); return; }
  if (r.error) {
    toast('THE ROAD IS CLOSED',
      (r.route && r.route.requirement) || r.error, 'red');
    return;
  }
  if (player !== escortPlayer()) return;
  consumeEscortResponse(r, r.region, -1);
  if (G.screen !== screen || G._fieldEpoch !== epoch || G.state?.run_open !== false) return;
  audio.sfx('unlock');
  await refresh();
  if (G.screen !== screen || G._fieldEpoch !== epoch || G.state?.run_open !== false) return;
  closeModal();
  loadRegion(r.region);
  consumeEscortResponse(r, r.region);
  // Travelling is reachable from the map panel as well as the world side, so
  // the screen it lands on has to be the world rather than whatever was open.
  returnToWorld();
  offerLessons('the_practical');
}

/* Icons for state.todo rows. Decoration, not meaning — every row carries its
 * own `why` and that is the sentence the player reads. */
const TODO_ICON = {
  retest: '↻', chapter: '§', boss: '☠', dungeon: '⛨', event: '✦',
  shrine: '◈', repair: '⚒', explore: '→', travel: '→', quest: '❯',
};

/* One row of state.todo, acted on. Every action kind the server can emit is
 * handled here; an unknown one lands on the adaptive picker, which is always
 * a legal answer to "what now". */
function doTodo(item) {
  const act = item.action || {};
  if (act.kind === 'encounter') return startNext({ region: act.region });
  if (act.kind === 'retest') return startNext();
  if (act.kind === 'shrine') return doShrine();
  if (act.kind === 'boss') return showBossList(item.region);
  if (act.kind === 'dungeon') return go('map');
  if (act.kind === 'objective') return go('map');
  if (act.kind === 'travel') {
    const road = roadsFromHere().find(e => e.to === act.region);
    if (road && road.passable) return takeRoad(road);
    return go('map');
  }
  return startNext();
}

function onNodeEnter(marker) {
  G.pendingNode = marker;
  if (marker.kind === 'shrine') return doShrine();
  if (marker.kind === 'chest') return openChest(marker);
  // A person. The mentor is one voice and banter.py has forty-seven more, so
  // the mentor opens and whoever else is standing here speaks after them —
  // ONE townTalk() call for all of them, never a speak() per face, or the town
  // disagrees with itself about the weather.
  if (marker.kind === 'npc') { mentorTalk(); return; }
  if (marker.kind === 'boss') return showBossList(currentRegion().id);
  if (marker.kind === 'exit') return showTravel();
  // What is standing there is what you fight.
  if (marker.kind === 'cache' || marker.kind === 'bridge') { if (!marker.used) return adventureui.openCache(ADV, marker); return; }
  const creature = G.overworld.wild.key(marker), foe = G.overworld.wild.asked(marker);
  return startNext({ region: currentRegion().id, creature, foe });
}

/* Chests hold a page of the codex and never anything else. They used to promise
 * TREASURE and report themselves "emptied", which reads as a drop you missed;
 * they are labelled as what they are, and a page can be read again. */
const CODEX_PAGES = [
  'A dict lookup is O(1) on average and O(n) in the pathological case.',
  '`all([])` is True. `any([])` is False. Try both empty cases.',
  'Python sorts are stable — equal elements keep their relative order.',
  '`deque` gives O(1) at both ends. A list gives O(n) at the front.',
  'BFS finds the shortest path in an UNWEIGHTED graph only.',
];

function openChest(marker) {
  const key = 'gauntlet-chest-' + marker.id;
  const read = !!localStorage.getItem(key);
  /* THE LID, EVERY TIME — and it says which kind of chest this is before the
   * player has read a word of the modal. audio.chest(false) is a lid and a
   * chime; audio.chest(true) is the same lid with nothing under it, which is
   * the honest sound for a page you have already read. The shake is the lid
   * hitting its stop, and it is the smallest one in the table. */
  audio.chest(read);
  screenShake(SHAKE.chest);
  G.overworld?.react('chest', marker);
  if (!read) {
    localStorage.setItem(key, '1');
    audio.sfx('unlock');
  }
  // Deterministic from the id, so a cache always held the page it held.
  let hash = 0;
  for (const ch of String(marker.id)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  say('CODEX CACHE', [
    read ? 'You have read this one. It has not changed its mind.'
         : 'No gold, no gear. Someone left a page behind instead.',
    CODEX_PAGES[hash % CODEX_PAGES.length],
  ], 'oracle');
}

function mentorTalk() {
  const region = currentRegion();
  const mentor = G.world.mentors[region.mentor] || G.world.mentors.byte;
  const weak = G.state.weakness[0];
  const lines = [mentor.greeting];
  if (weak) {
    lines.push(`Your weakest evidence right now is ${weak.replace(/_/g, ' ')}. `
      + 'That is where I would spend tonight.');
  }
  const due = G.state.retests_due[0];
  if (due) {
    lines.push(`And ${due.family.replace(/_/g, ' ')} is due for a retest. `
      + 'It will not arrive wearing the same face.');
  }
  say(mentor.name, lines, mentor.sprite);
  // And then everybody else who is standing here. Queued behind the mentor
  // rather than spoken over them, and drawn IDENTITY FIRST — the sentence that
  // says who this person is comes before the one that says what they noticed,
  // which is the difference between a town and an advice kiosk.
  G.afterStory = () => townui.talkOnTheOverworld(region.id);
}

/* The signpost at the edge of a region. Same roads as the side panel, same
 * refusals, in a modal with a way out. */
function showTravel() {
  const m = modal(`<h2>THE ROADS OUT</h2>
    <p class="small muted">A closed road is a goal with a number on it, not a
    wall. Press one to hear what it is still waiting for.</p>
    <div id="travel-rows"></div>
    <div class="actions"><button class="btn" id="m-close">STAY HERE</button></div>`);
  const rows = m.querySelector('#travel-rows');
  const roads = roadsFromHere();
  for (const road of roads) rows.appendChild(routeRow(road));
  if (!roads.length) {
    // Every region on the map has at least one road, so this is a broken read
    // rather than a place with no exits. Say which it is.
    rows.appendChild(el('p', 'small muted',
      'No roads were returned for this region. The map screen has the full sheet.'));
  }
  const map = el('button', 'btn small', 'THE WHOLE MAP');
  map.onclick = () => { closeModal(); go('map'); };
  rows.appendChild(map);
  m.querySelector('#m-close').onclick = closeModal;
}

/* ---------------- battle ---------------- */

const drafts = createDraftWriter({
  snapshot: () => G.encounter && G.encounter.mode !== 'interview' && !G.state?.run_open &&
    !G.mcq && !G.puzzle && G.editor && G.screen === 'battle' ? {
      problem_id:G.problem.id, encounter_started_at:G.encounter.encounter.started_at,
      code:G.editor.value, explanation:G.encounter.encounter.explanation || '',
    } : null,
  save: row => api.practiceDraft(row),
  status: text => { const node=$('#draft-status'); if(node)node.textContent=text; },
});
let practicePausing = false;
async function pauseAwayPractice(){
  if(practicePausing || G.state?.practice?.status !== 'active')return;
  practicePausing=true;
  try{
    await drafts.flush();
    const result=await api.practiceAction('pause');
    if(!result.error && G.state?.practice)G.state.practice.status='paused';
  }catch(_){/* The server's activity lease caps time after a lost connection. */}
  finally{practicePausing=false;}
}
window.addEventListener('pagehide',()=>{void drafts.flush();void pauseAwayPractice();});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)void pauseAwayPractice();
  else if(G.state?.practice?.status==='paused')toast('PRACTICE PAUSED','Resume your session from PRACTICE when you are ready.','blue');
});
setInterval(()=>{
  if(!document.hidden && G.state?.practice?.status==='active')void api.practiceAction('heartbeat').catch(()=>{});
},30000);

async function startNext(opts = {}) {
  // Two things can walk into each other in the same instant. It is one fight.
  if (G.starting && Date.now() - G.starting < 15000) return; G.starting = Date.now();
  try {
    await drafts.flush();
    const payload = G.state?.practice?.status === 'active' && !Object.keys(opts).length
      ? await api.practiceNext() : await api.nextEncounter({
        region: opts.region, mode: 'adventure', kind: opts.kind, foe: opts.foe,
      });
    if(payload.error)throw new Error(payload.message || payload.error);
    enterBattle(payload, { creature: opts.creature });
  } catch (e) { toast('THE WORLD RESISTS', e.message, 'red'); }
  finally { G.starting = 0; }
}

async function startProblem(id, mode = 'adventure') {
  try {
    await drafts.flush();
    const active=G.state?.active_encounter;
    const resume=mode==='adventure' && active?.problem_id===id && !active.repo_id && !active.boss_id && !active.practice_id;
    const payload=resume?await api.resumeEncounter(id):await api.startEncounter(id,mode);
    if(payload.error)throw new Error(payload.message||payload.error);
    enterBattle(payload);
  } catch (e) { toast('CANNOT ENTER', e.message, 'red'); }
}

/* THE BODY OF THE ENEMY. The server's enemy is a reading of the problem, and its
 * `sprite` is a role no animal answers to, so every early fight used to fall
 * back to the same one. The body is the creature that was standing on the map;
 * a fight that did not start on the map takes one of the region's own animals,
 * always the same one for the same problem. It is remembered for a resume. */
const CREATURE_KEY = 'gauntlet-creature';
function chooseCreature(payload, asked) {
  const e = payload.enemy; asked = asked || (payload.foe && payload.foe.key) || ''; const id = `${(payload.problem || {}).id}@${(payload.encounter || {}).started_at}`; G.creature = ''; G.metOnMap = !!asked;
  if (!e || e.boss || payload.boss) return;
  let kept = null; try { kept = JSON.parse(localStorage.getItem(CREATURE_KEY) || 'null'); } catch (err) { /* storage is off */ }
  G.creature = asked || (kept && kept.id === id && monsterart.MONSTERS[kept.key] ? kept.key : '')
    || monsterart.pickFor((payload.encounter && payload.encounter.region) || (payload.region || {}).id || currentRegion().id, sprites.hash(String((payload.problem || {}).id)));
  try { localStorage.setItem(CREATURE_KEY, JSON.stringify({ id, key: G.creature })); } catch (err) { /* storage is off */ }
  embody(e);
}
function embody(e) {
  if (!e || !G.creature || e.boss || e.embodied) return e;
  const named = /^(Lesser|Elder|Feral|Gilded|Hollow|Shrouded|Ancient|Restless) /.exec(e.name || '');
  const f = G.encounter && G.encounter.foe; e.embodied = true; e.sprite = G.creature; e.name = G.creature === 'kestrel' ? 'Kestrel' : f && f.rank === 'nemesis' ? f.name : `${f && f.rank === 'elite' ? 'Elite ' : named ? named[0] : ''}${monsterart.creatureName(G.creature)}`; return e;
}

function enterBattle(payload, { creature = '' } = {}) {
  G.encounter = payload; chooseCreature(payload, creature);
  // A fight started from inside a building — a hunt board, a sage's rung — is
  // still leaving the building. One record of where the player is, one place
  // that clears it.
  closeInterior();
  endSkirmish(); endDuel();
  // An IncantationUI from a previous fight owns #puzzle-host until it is told
  // otherwise, and renderPuzzle is about to want that node.
  destroyIncant();
  // A Mini-Repo left mounted keeps a clock running behind the battle screen.
  destroyRepo();
  // A companion card from the last fight is about to be describing the wrong
  // problem, and the once-per-run sealed notice has to be re-armed.
  partyui.beginEncounter();
  if (G.lastRoom && payload.interview && payload.enemy) payload.enemy.name = G.lastRoom.who.name;
  G.encounter = payload;
  G.fightOver = false;
  G.problem = payload.problem;
  G.explainBox = null;
  const recovery=payload.mode!=='interview' && !G.state?.run_open ? drafts.recover({problem_id:payload.problem.id,encounter_started_at:payload.encounter.started_at}) : null;
  if(recovery)payload.draft={...payload.draft,...recovery};
  if(payload.draft)payload.encounter.explanation=payload.draft.explanation || '';
  G.hints = [];
  G.probeCharges = payload.probe_charges;
  G.startedAt = ['ENCOUNTER_RESUME','PRACTICE_RESUME'].includes(payload.reason) ? Number(payload.encounter.started_at)*1000 : Date.now();
  G.interview = payload.interview || null;
  // What this fight has taken off you. Timed Practical Mode is the full seal; a boss
  // is whatever its rung has taken. Read it once, here, and let the tabs obey.
  G.seal = payload.seal || null;
  const sealed = applySeal();

  document.body.classList.toggle('interview-mode', payload.mode === 'interview');

  const p = payload.problem;
  $('#problem-title').textContent = p.title;
  $('#problem-statement').innerHTML = markdownish(reflow(p.problem_statement));

  const meta = $('#problem-meta');
  meta.innerHTML = '';
  meta.appendChild(el('span', 'tag gold', p.difficulty));
  if (payload.mode !== 'interview') {
    meta.appendChild(el('span', 'tag violet', p.pattern.replace(/_/g, ' ')));
    if (p.optimal_complexity && p.optimal_complexity.time) {
      meta.appendChild(el('span', 'tag blue', 'target ' + p.optimal_complexity.time));
    }
  }
  meta.appendChild(el('span', 'tag', p.encounter_kind.replace(/_/g, ' ')));
  if (payload.encounter.is_retest) {
    meta.appendChild(el('span', 'tag red', `MEMORY AMBUSH · ${Math.round(payload.encounter.interval_days)}d`));
  }
  const contract=payload.boss?.rematch_contract;
  if(contract && contract.rematch>0){
    const note=el('div','rematch-contract');
    note.innerHTML=`<b>${contract.constraint_changed?'CHANGED CONTRACT':'BOSS PRACTICE'}</b> ${uikit.esc(contract.what_changed)}${contract.constraint?`<br>${uikit.esc(contract.constraint)}`:''}<br><span class="muted">Practice material · does not count as unseen transfer evidence.</span>`;
    meta.appendChild(note);
  }
  if (p.reported_company) {
    meta.appendChild(el('span', 'tag green',
      `reported pattern · ${p.reported_company}`));
  }

  const ex = $('#problem-examples');
  ex.innerHTML = '';
  if (p.constraints && p.constraints.length) {
    ex.appendChild(el('div', 'muted small',
      'CONSTRAINTS: ' + p.constraints.join(' · ')));
  }
  if (p.examples && p.examples.length) {
    for (const e of p.examples) {
      ex.appendChild(el('div', 'small',
        `<span class="muted">in</span> <code>${e.input}</code> ` +
        `<span class="muted">→ out</span> <code>${e.output}</code>`));
    }
  }
  if (p.provenance_note && payload.mode !== 'interview') {
    ex.appendChild(el('div', 'muted small', `<br>${p.provenance_note}`));
  }

  // enemy
  const enemy = payload.enemy;
  $('#enemy-name').textContent = enemy.name.toUpperCase();
  $('#enemy-hp').querySelector('i').style.width = '100%';
  $('#enemy-hp-label').textContent = `${enemy.hp} / ${enemy.hp_max}`;
  setEnemyScene(payload);

  $('#battle-target').textContent = fmtTime(p.target_seconds);

  // editor
  const interview = payload.mode === 'interview';
  if (!G.editor) {
    G.editor = new Editor($('#editor-host'), {
      onRun: doRun, onSubmit: doSubmit, assist: !interview,
    });
    G.editor.input.addEventListener('input', () => drafts.changed());
    G.editor.input.addEventListener('keyup', event => {
      if(['Tab','Enter'].includes(event.key))drafts.changed();
    });
  }
  G.editor.setAssist(!interview);

  G.puzzle = null;
  $('#btn-reset').style.display = '';
  // Reset the primary button before any branch decides what it should say.
  // Without this a puzzle that was left un-ready leaves CAST disabled for every
  // subsequent encounter, and only a page reload clears it.
  $('#btn-submit').disabled = false;
  $('#btn-submit').style.display = '';
  // Cleared before the branch, so a code fight after a question never inherits
  // the question's answers as its trials.
  G.mcq = null;
  if (puzzleui.isPuzzle(p.encounter_kind)) {
    renderPuzzle(p);
  } else if (p.entry && p.entry.kind === 'mcq') {
    renderMcq(p);
  } else {
    G.editor.reset(payload.draft?.code ?? p.starter_code ?? '');
    $('#editor-host').style.display = '';
    $('#puzzle-host').style.display = 'none';
    // One verb, set on the button and on the sentence that points at it.
    const verb = p.entry.kind === 'test_forge' ? 'FORGE ✦' : 'CAST ✦';
    setEditorMode('code', verb);
    $('#btn-run').style.display = '';
    $('#btn-submit').textContent = verb;
    // The fight, one line at a time. A draft somebody was already writing goes
    // back to the editor it was written in.
    if (payload.skirmish && !recovery && !hasDraft(payload)) mountSkirmish(payload);
  }

  // Which region's apex this fight's casts count against. Read off the
  // encounter rather than off the player, because a memory ambush can be set
  // somewhere the player is not standing.
  G.huntRegion = (payload.encounter && payload.encounter.region)
    || (payload.region || {}).id || currentRegion().id;

  startTimer();
  if (!G.skirmish) mountDuel(payload);
  paintRetreat();
  // The alarm BEFORE the strip, so a player who walked into this fight already
  // hurt is told on the frame the fight appears rather than one cast later.
  noteAlarm(payload.alarm);
  // The turn, both pairs of bars, the statuses and the belt. Drawn before the
  // screen is shown so the fight never appears without its own state on it.
  paintCombatHud(hudFromPayload(payload));
  // An MCQ stays on trials even in a measured run: `approach` would hide the
  // only way to answer, and the seal is about help, not about the question.
  setTab(G.mcq ? 'trials' : visibleTab(interview ? 'approach' : 'trials'));
  show('battle');
  drafts.reset(!!payload.draft && !recovery);
  if(recovery)drafts.changed();
  tutor.enterEncounter();
  if (payload.mode !== 'interview') {
    offerLessons('the_fight', ...(!G.skirmish && !G.mcq && !G.puzzle ? ['the_code_fight'] : []));
    if (!G.skirmish && (G.state.stats.encounters || 0) >= 1) offerLessons('the_trials');
    if (!G.skirmish && (G.state.stats.encounters || 0) >= 2) offerLessons('the_tabs');
  }
  // AFTER show(), and this is the whole reason the caret was never in the
  // editor: Editor.reset() focuses the textarea, but it runs while
  // #screen-battle is still display:none and focusing a node in a hidden
  // subtree does nothing at all. So the fight opened with the caret on <body>,
  // no ring, no clue, and every report of "I can't tell where to type" was
  // literally true. A boss taunt takes it straight back — say() releases it and
  // advanceDialogue hands it over when the talking stops.
  //
  // keepSelection: this is the ONE focus that is not a hand-back. Editor.reset()
  // has just selected the __BLANK__ slot on purpose so the first keystroke
  // replaces it, and collapsing that here would delete the feature rather than
  // protect it. The guard still swallows the tail of the SPACE tap that walked
  // the player into this fight.
  focusEditor({ keepSelection: true });
  audio.play(enemy.boss ? 'boss' : 'battle');
  /* THE WAR CRY, ON THE FRAME THE FIGHT APPEARS.
   *
   * After the track starts, so the cry lands over the first bar rather than
   * into silence, and after show() so it cannot arrive before the thing making
   * it is on screen. The element comes off the payload the server already sent
   * — `element.enemy` is enemy_vitals.element — so a FIRE wolf and a COLD wolf
   * are audibly the same animal in two different coats, which is the whole
   * claim warCry() makes. A boss gets a bigger throat: `tier` is read from
   * enemy.boss inside cryInfo, and the delay lets its name card land first. */
  const cryFamily = ((payload.element || {}).enemy)
    || ((payload.enemy_vitals || {}).element || '');
  if (enemy.boss) setTimeout(() => warCry(enemy, { family: cryFamily, power: 1.25 }), 420);
  else warCry(enemy, { family: cryFamily });

  if (G.lastRoom && payload.interview && !payload.interview.index) {
    audio.sfx('boss');
    ensureStage().bossIntro({ name: G.lastRoom.who.name, taunt: (G.lastRoom.who.segments || {}).set || '' });
  } else if (enemy.boss && enemy.taunt) {
    audio.sfx('boss');
    ensureStage().bossIntro({ name: enemy.name, taunt: enemy.taunt,
                              colour: enemy.colour });
    // The herald is said before the fight, while walking out is still free —
    // never after the loss. payload.boss carries it; the seal carries it too.
    const herald = (payload.boss && payload.boss.herald)
      || (G.seal && G.seal.herald) || '';
    // The wide stage has just said the taunt in letters a foot high.
    const said = graphics.hd && stage.storyReady() ? [herald].filter(Boolean) : herald ? [enemy.taunt, herald] : [enemy.taunt];
    if (said.length) say(enemy.name.toUpperCase(), said, 'interviewer');
    if (sealed.size && G.seal && (G.seal.takes || []).length) {
      toast('THIS ONE TAKES SOMETHING',
        G.seal.takes.map(t => t.name).join(' · ')
        + ' — gone for this fight and every fight after it.', 'red');
    }
  } else if (payload.encounter.is_retest) {
    toast('MEMORY AMBUSH',
      'A pattern you learned earlier has returned wearing a different face.', 'violet');
  }
  if (payload.interview) paintInterviewTimer();
  // Not while a boss is mid-taunt: say() owns one dialogue queue and the taunt
  // is the louder of the two.
  if (!enemy.boss && G.editor && $('#editor-host').style.display !== 'none'
      && G.editor.hasBlank()) explainBlank();
}

/* 59 starters ship with a `__BLANK__` marker and nothing in the game has ever
 * said what it is. Say it once, the first time one appears, and never again. */
function explainBlank() {
  if (localStorage.getItem('gauntlet-blank-seen')) return;
  localStorage.setItem('gauntlet-blank-seen', '1');
  const mentor = G.world.mentors.byte;
  say(mentor.name, [
    `That ${BLANK} in the spell is not Python. It is a slot.`,
    'Everything around it is already written. Replace the marker — only the '
    + 'marker — with the expression that belongs there, then cast.',
    'Your cursor is already sitting on it.',
  ], mentor.sprite);
}


/* ======================================================================
 * WHAT THE THING SOUNDS LIKE
 * ======================================================================
 *
 * audio.warCry() builds a cry out of a BODY PLAN and an ELEMENT, and both of
 * those already exist in this tree — so nothing here invents a taxonomy, it
 * only carries the two fields across.
 *
 *   the plan     monsterart.MONSTER_ROLES[key], plus the resolved key's own
 *                NAME for the three plans that table has no word for. Which is
 *                why `name` below is the monsterart key and NOT enemy.name:
 *                the bestiary calls its creatures TOTAL and SEEN — Python
 *                constructs, not animals — while `sprite` is the animal, and
 *                monsterart resolves that sprite against this region's roster
 *                into a key like `skullswarm` or `bonepike`. Handing over
 *                "SEEN, the Hollow Set" would match nothing and every creature
 *                in the game would be a runner.
 *
 *   the element  the SERVER'S, first: enemy_vitals.element is what this fight
 *                is actually being fought against, and it is the field the
 *                specials and the wheel are already reading. monsterart's own
 *                `family` is the fallback for a payload that has not got one —
 *                a sealed run withholds the reading, and the sealed run still
 *                gets a cry, just not a tinted one it could be read off.
 *
 * A creature at a time. warCry() drops anything inside 120ms of the last one,
 * so anywhere more than one thing cries — the incantation field, which holds up
 * to four live names — the calls are staggered past that. See fieldCry().
 */
function cryInfo(enemy, regionId) {
  const e = enemy || {};
  const boss = !!e.boss;
  const key = monsterart.monsterKeyFor(e.sprite || e.name || '',
                                       { region: regionId || '', apex: boss });
  const spec = monsterart.MONSTERS[key] || {};
  return {
    key,
    family: spec.family || 'NEUTRAL',
    role: monsterart.MONSTER_ROLES[key] || '',
    tier: boss ? 'BOSS' : (e.rank || e.tier || ''),
  };
}

/** One creature, once. `family` overrides what monsterart thinks it is made of,
 *  because the fight's own element is the better answer when there is one. */
function warCry(enemy, { region = '', family = '', power = 1 } = {}) {
  const info = cryInfo(enemy, region || currentRegion().id);
  try {
    return audio.warCry(info.key, {
      family: family || info.family,
      role: info.role,
      tier: info.tier,
      power,
    });
  } catch (e) { return false; }
}

function ensureStage() {
  if (G.fx) return G.fx;
  G.fx = createBattleFX($('#battle-stage'), { onHD: () => fitBattleStage() });
  G.fx.setAudio(audio);
  G.fx.setReducedMotion(!!(G.state && G.state.settings.reduced_motion));
  return G.fx;
}

function setEnemyScene(payload) {
  const fx = ensureStage();
  /* THE FIGHT'S OWN PHASE, CARRIED TO THE SPRITE BUILDER.
   *
   * web/js/bosses.js has drawn six art stages since it was written and nothing
   * in the tree ever asked it for one: every boss in every fight was rendered
   * at stage 0. The fight knew its phase, the art knew how to draw one, and no
   * line carried the number from one to the other. This is that line.
   *
   * `payload.boss.fight` is gauntlet/bestiary.view() — phase, phases and the
   * art stage the SERVER computed, so the client never has to infer a stage
   * from a health fraction again. It also means walking back into a fight
   * three phases deep opens on the right creature instead of a whole one. */
  const fight = (payload.boss || {}).fight || null;
  let enemy = fight
    ? { ...payload.enemy, phase: fight.phase, phases: fight.phases,
        art_phase: fight.art_phase }
    : payload.enemy;
  /* THE LAST INTERPRETER HOLDS THE ROOM FOR THE WHOLE SITTING. It is who the
   * player walked in to face, so it is who is standing there on every question,
   * further opened up by each one. The question, its trials and its clock are
   * untouched: this swaps a figure and a name, on the staged sitting only. */
  const last = G.lastRoom && payload.interview ? G.lastRoom : null;
  if (last) enemy = Object.assign({ ...enemy }, { name: last.who.name, sprite: last.who.sprite, boss: true, colour: last.colour || enemy.colour, art_phase: Math.min(5, Math.floor((payload.interview.index || 0) / Math.max(1, payload.interview.total) * 6)) });
  else if (!payload.interview) G.lastRoom = null;
  wear(); fx.setScene({
    // A fight that began on the map is fought where it began, and a boss at home.
    region: last ? 'void' : (G.metOnMap || payload.enemy.boss ? currentRegion() : payload.region || {}).palette || 'spring',
    regionId: last ? last.who.region : ((G.metOnMap || payload.enemy.boss) && currentRegion().id) || (payload.region || {}).id || (payload.encounter || {}).region || currentRegion().id,
    enemy,
    pattern: payload.problem.pattern,
    heroLook: G.state && G.state.hero,
    // The rung the player actually paid for, in the hand, on the stage. The
    // server ships it inside hero_look because that is the one place that
    // already knows what is equipped.
    gear: G.state && G.state.hero && G.state.hero._gear,
  });
  /* A boss's pips are its PHASES, not its trials: one per phase, lit for the
   * ones still standing, which is bestiary.view's `pips`/`pips_lit` exactly.
   * The trial bar above it still counts hidden tests, and the two are
   * deliberately different numbers — one says how close this answer is, the
   * other says how much fight is left. */
  if (fight) fx.setEnemyHp(fight.pips_lit, fight.pips);
  else fx.setEnemyHp(payload.enemy.hp, payload.enemy.hp_max);
  // The ground this is being fought on. `element.region` is the region's biome
  // pushed through elements.BIOME_AFFINITY, so a cold place reads cold because
  // of what it physically is — and a neutral region gets nothing added, which
  // is what makes the other twelve feel like somewhere. Sealed runs send an
  // empty string here and the stage stays plain; that is the crutch going, not
  // the mechanic.
  const elt = payload.element || {};
  fx.setAffinity(elt.region || '', { hazard: (elt.hazard || {}).id || '' });
  fx.start();
  return fx;
}

/* ======================================================================
 * THE TURN, THE BARS, THE STATUSES AND THE BELT
 * ======================================================================
 *
 * One strip between the stage and the editor, and it is the only place in this
 * client that draws the tactical layer. Everything on it is read off the
 * server's own payload — engine._encounter_payload and the result of a graded
 * submission ship the same keys — so nothing here recomputes a number the
 * engine already decided, and nothing here decides one.
 *
 * WHY IT EXISTS AT ALL. A player losing a fight has to be able to see WHY. An
 * elemental multiplier that only ever appears as a smaller number is not a
 * mechanic, it is a rumour; a poison tick with nothing on screen is the game
 * appearing to cheat. Everything below is the difference between a tactical
 * layer and noise with numbers in it.
 *
 * WHAT IT IS NOT. It is not a way to win a fight. The attack in this game is
 * the line of Python in the editor to the right of it, and the loudest thing on
 * this strip — the belt — is deliberately the thing that cannot end a turn.
 */

/* The rulebook, fetched once at boot from /api/wheel. Every status name, every
 * duration, every hazard and every matchup label lives in elements.py; this is
 * the lookup side of that and it holds no opinions of its own. Empty until the
 * fetch lands, and every reader below tolerates that, because a HUD that throws
 * because a codex has not arrived is worse than a HUD with fewer words on it. */
function wheelStatus(id) {
  const w = G.wheel || {};
  return (w.statuses || []).find(s => s.id === id) || null;
}

function wheelElement(id) {
  const w = G.wheel || {};
  if (!id) return w.neutral || null;
  return (w.elements || []).find(e => e.id === id) || w.neutral || null;
}

function hideCombatHud() {
  const node = $('#combat-hud');
  if (node) node.classList.remove('on');
  G.hud = null;
  // The WASH goes with the fight it belonged to. The beat does not: walking out
  // of a battle at two health does not make two health safe, and the field is
  // where the potions and the Mender are. paintAlarmBeat re-decides from the
  // screen the player is actually on.
  stopWash();
  paintAlarmBeat();
}

/* ======================================================================
 * THE LOW-HEALTH ALARM
 * ======================================================================
 *
 * upkeep.py's brief, in its own words: "At low health the player sprite blinks
 * red with a heartbeat so it is impossible to miss." Two channels, ONE CLOCK —
 * `pulse_hz` is literally `bpm / 60` — because a sprite flashing at one speed
 * over a heart thumping at another reads as two unrelated warnings and a player
 * tunes both out.
 *
 * WHERE THE NUMBERS COME FROM, and this is the whole of the design here: the
 * server. `upkeep.alarm_for` ships the band, the colour, the two alphas, the
 * rate and the advice, and every door that can change a player's health hands
 * one back — a graded submission, the Mender, a hidden healer, the square. This
 * file stores the last one and draws it. It does NOT hold a copy of
 * ALARM_BANDS: WORN is at 0.50 and CRITICAL at 0.35 in exactly one file, and a
 * second copy here is how the pulse and the bar end up disagreeing about when
 * things got bad.
 *
 * WORN does not pulse, on purpose. An alarm that starts at half health runs for
 * most of every fight, and an alarm that is always on is decoration.
 */
/* The wash sits over the hero on the battle stage. fx.js places the sprite at
 * STAGE.heroX on a letterboxed, whole-number-scaled canvas and publishes `px`,
 * `ox` and `oy` for exactly this kind of question, so the overlay is positioned
 * off those rather than guessed at in percentages. If the stage has not been
 * built yet the fallback is the proportion, which is close enough to be
 * unmistakable and is never wrong by more than a letterbox. */
function placeAlarm(node) {
  const stage = $('#battle-stage');
  if (!stage) return;
  const rect = stage.getBoundingClientRect();
  // Fallback proportions are against the VISIBLE box, which is the safe area
  // (rows 24..199), not the whole 224-line raster: heroX 64 of 256 across, and
  // the ground line 175 sits (175-24)/176 down what the player can see.
  let cx = rect.width * (64 / 256);
  let cy = rect.height * ((175 - 24) / 176) - rect.height * 0.16;
  let size = Math.min(rect.width, rect.height) * 0.42;
  const fx = G.fx;
  if (fx && fx.canvas && fx.px) {
    const dpr = fx.canvas.width / Math.max(1, parseFloat(fx.canvas.style.width) || 1);
    const scale = fx.px / (dpr || 1);
    // STAGE.heroX is 64 and STAGE.ground is 175, in fx.js's 256x224 stage
    // space. The hero is sixteen by twenty-four source pixels, so its body runs
    // from ground-24 to the ground; centring 36 above the ground and covering
    // 66 puts the wash on the torso rather than on the shadow. Those two are
    // offsets from the ground line and the figure did not change size, so they
    // carry across the raster move unaltered. fx.oy is now NEGATIVE — the
    // overscan hangs off the canvas — which is exactly why this reads it rather
    // than assuming the art starts at the top of the box.
    cx = ((fx.ox / (dpr || 1)) + 64 * scale);
    cy = ((fx.oy / (dpr || 1)) + (175 - 36) * scale);
    size = 66 * scale;
  }
  node.style.left = `${Math.round(cx - size / 2)}px`;
  node.style.top = `${Math.round(cy - size / 2)}px`;
  node.style.width = `${Math.round(size)}px`;
  node.style.height = `${Math.round(size)}px`;
}

/* WHERE EACH HALF OF THE ALARM IS ALLOWED TO EXIST.
 *
 * The WASH is a node positioned over #battle-stage, so it is battle-only by
 * construction — there is no stage to hang it on anywhere else.
 *
 * The BAR and the SOUND are not. "health and focus meter should always be
 * visible even in the overworld and when at 10% the health bar should beat and
 * glow red with the sound of the heartbeats" — an alarm that only fires on the
 * screen where you cannot heal is a warning delivered too late to act on. The
 * topbar is outside .screen and therefore always up, so the band paints on
 * every screen and the heart is audible in the field as well as the fight.
 *
 * Neither half decides anything. Both read G.alarm, which is upkeep.alarm() as
 * the server last sent it — see ensureAlarm: when it goes stale this draws
 * NOTHING rather than guessing, because a copy of ALARM_BANDS living in the
 * client is how the bar and the pulse end up with two opinions. */
function paintAlarm() {
  const alarm = G.alarm;
  const on = !!(alarm && alarm.pulse && G.screen === 'battle');
  const label = $('#chud-you-hp-v');
  if (label) label.classList.toggle('alarming', !!(alarm && alarm.pulse));
  paintVitalBands();
  paintAlarmBeat();
  if (!on) { stopWash(); return; }
  const stage = $('#battle-stage');
  if (!stage) return;
  if (getComputedStyle(stage).position === 'static') stage.style.position = 'relative';
  if (!G.alarmNode || !G.alarmNode.isConnected) {
    G.alarmNode = el('div', '');
    G.alarmNode.id = 'hero-alarm';
    stage.appendChild(G.alarmNode);
  }
  const node = G.alarmNode;
  placeAlarm(node);
  node.style.background = `radial-gradient(circle, ${alarm.colour} 0%, `
    + `${alarm.colour}00 70%)`;

  const reduced = !!(G.state && G.state.settings.reduced_motion);
  if (reduced) {
    // A player who turned the movement off still has to be told. The colour
    // holds at the top of the band instead of blinking, which is the same
    // warning without the flashing — and flashing is the accessibility problem
    // this setting exists to answer.
    node.style.animation = 'none';
    node.style.opacity = String(alarm.alpha_max);
  } else {
    const period = alarm.pulse_hz ? 1 / alarm.pulse_hz : 1;
    node.style.animation = `heroalarm ${period.toFixed(3)}s ease-in-out infinite`;
    node.style.setProperty('--a0', String(alarm.alpha_min));
    node.style.setProperty('--a1', String(alarm.alpha_max));
  }

  // The sound, on the SAME clock, and that is the whole of upkeep's design
  // here: `pulse_hz` is literally `bpm / 60`, so a sprite blinking at one rate
  // over a heart thumping at another reads as two unrelated warnings and gets
  // tuned out. The interval comes off the server's own `bpm` rather than out of
  // audio.heartbeatInterval — that function re-derives the tempo from severity
  // and lands two milliseconds away, which is nothing to hear and is still two
  // places deciding one number. The severity is passed on for the SHAPE of the
  // thump, which is audio's business.
}

/* The screens the heart is allowed to be heard on. A menu, a shop, the ledger
 * and the editor are all places where a thump under the text is noise rather
 * than warning; the field and the fight are the two places the player can act
 * on it. */
const BEAT_SCREENS = new Set(['battle', 'world']);

function paintAlarmBeat() {
  const alarm = G.alarm;
  if (!alarm || !BEAT_SCREENS.has(G.screen)) { stopBeat(); return; }
  const sev = Number(alarm.severity) || 0;
  const bpm = Number(alarm.bpm) || 0;
  const wanted = (alarm.heartbeat && bpm)
    ? Math.round(60000 / bpm)
    : (alarm.heartbeat ? audio.heartbeatInterval(sev) : 0);
  if (!wanted) { stopBeat(); return; }
  if (G.alarmBeat && G.alarmBeat.ms === wanted) return;
  stopBeat();
  const id = setInterval(() => {
    // Every tick re-checks its own reason for existing: a heartbeat that
    // outlives the fight is the sixth leak this file is not going to have.
    if (!BEAT_SCREENS.has(G.screen) || !G.alarm || !G.alarm.heartbeat) {
      stopBeat(); return;
    }
    audio.heartbeat(Number(G.alarm.severity) || 0);
  }, wanted);
  G.alarmBeat = { id, ms: wanted };
  audio.heartbeat(sev);
}

/* The topbar bar itself: red at CRITICAL, red AND beating at DIRE, on the same
 * clock as everything else because --beat-ms is the server's own bpm. The CSS
 * is in game.css; this only ever moves two class names and one variable. */
function paintVitalBands() {
  const bar = $('#bar-stamina');
  const vital = bar && bar.closest ? bar.closest('.vital') : null;
  if (!vital) return;
  const a = G.alarm;
  const band = (a && a.band) || '';
  vital.classList.toggle('critical', band === 'CRITICAL');
  vital.classList.toggle('dire', band === 'DIRE');
  const bpm = Number(a && a.bpm) || 0;
  if (band === 'DIRE' && bpm) {
    vital.style.setProperty('--beat-ms', `${Math.round(60000 / bpm)}ms`);
  } else {
    vital.style.removeProperty('--beat-ms');
  }
}

function stopBeat() {
  if (G.alarmBeat) clearInterval(G.alarmBeat.id);
  G.alarmBeat = null;
}

function stopWash() {
  if (G.alarmNode && G.alarmNode.isConnected) G.alarmNode.remove();
  G.alarmNode = null;
}

function stopAlarm() {
  stopBeat();
  stopWash();
}

/* ======================================================================
 * THE UNMAKING — the spell that explains the seal
 *
 * "the python last boss casts a spell on you rendering all skills and abilities
 *  obsolete thus giving a story line to the practical no help. forces you to
 *  fight in pure python"
 *
 * It plays HERE, between the player confirming the practical and the first
 * question appearing, because that is the seam the story has to cover: the
 * fourteen things finalexam.EXAM_SEAL takes are the fourteen things he is shown
 * taking, in the same order, and unmaking.py's last act is a blank editor and a
 * cursor — which is the practical.
 *
 * THE SPELL EXPLAINS THE SEAL; IT DOES NOT CHANGE IT. Nothing here is allowed
 * to alter what the exam does, and nothing does: the payload is read-only
 * narration and `finalexam.sealed()` remains the one capability check. Skipping
 * it, or failing to fetch it, changes nothing about the exam that follows.
 *
 * There are two Unmakings and this is the CHAMBER one — the full telling, once.
 * The world-map cast is unmakingfx.js via overworld.castUnmaking, is fifteen
 * seconds, and is wordless. See docs/11-the-two-unmakings.md before merging
 * them; they are not duplicates.
 */
async function playUnmaking() {
  let payload = null;
  try { payload = await api.unmaking(); } catch (e) { payload = null; }
  // A spell that will not load is silence, and the exam is unaffected.
  if (!payload || payload.error) return;

  const reduced = !!(G.state && G.state.settings && G.state.settings.reduced_motion);
  let seq;
  try {
    spellfx.warmUnmaking({ cinematic: payload });
    seq = spellfx.createUnmakingCinematic({ cinematic: payload, reducedMotion: reduced });
  } catch (e) { return; }

  const host = el('div', '');
  host.id = 'unmaking-screen';
  host.style.cssText = 'position:fixed;inset:0;z-index:8900;background:#000';
  const cv = document.createElement('canvas');
  cv.style.cssText = 'width:100%;height:100%;display:block';
  // spellfx draws the title card and deliberately does NOT own the subtitle
  // layer, so his lines are rendered here, in the game's own voice styling.
  const line = el('div', '');
  line.style.cssText = 'position:absolute;left:0;right:0;bottom:6%;text-align:center;'
    + 'padding:0 8%;font-size:15px;line-height:1.7;color:#cfc9d8;'
    + 'text-shadow:0 2px 0 #000;pointer-events:none';
  const hint = el('div', '');
  hint.style.cssText = 'position:absolute;right:14px;bottom:10px;font-size:10px;'
    + 'color:#4a4458;pointer-events:none';
  host.append(cv, line, hint);
  document.body.appendChild(host);
  const ctx = cv.getContext('2d');
  const fit = () => {
    cv.width = Math.max(1, host.clientWidth);
    cv.height = Math.max(1, host.clientHeight);
  };
  fit();
  window.addEventListener('resize', fit);

  audio.silence();
  try { seq.begin({ cinematic: payload }); } catch (e) { /* drawn anyway */ }

  await new Promise((resolve) => {
    let last = 0, finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      window.removeEventListener('resize', fit);
      window.removeEventListener('keydown', onKey);
      if (host.isConnected) host.remove();
      resolve();
    };
    const onKey = (ev) => {
      // The skip arms only once the first dispossession has finished, so a key
      // that was already down cannot eat the spell. That policy is the
      // module's, asked rather than reimplemented.
      let armed = false;
      try { armed = seq.canSkip(); } catch (e) { armed = false; }
      if (!armed) return;
      ev.preventDefault();
      try { seq.skipToEnd(); } catch (e) { finish(); }
    };
    window.addEventListener('keydown', onKey);
    const step = (ms) => {
      if (finished) return;
      if (!last) last = ms;
      const dt = Math.min(0.1, (ms - last) / 1000);
      last = ms;
      try {
        seq.update(dt);
        seq.draw(ctx, cv.width, cv.height);
        const say = seq.speaking();
        line.textContent = say && say.text ? say.text : '';
        hint.textContent = seq.canSkip() ? 'ANY KEY' : '';
      } catch (e) { finish(); return; }
      if (seq.active) requestAnimationFrame(step);
      else finish();
    };
    requestAnimationFrame(step);
  });

  // Latch it, so a second sitting gets the wordless short form rather than two
  // minutes the player has already watched.
  try { await api.unmakingSeen(); } catch (e) { /* cosmetic */ }
}

/* ======================================================================
 * THE TRANSFORMATION — "BY THE SOURCE, I NAME IT."
 *
 * docs/09-story-bible.md §7, and transform.js's own header states the gate:
 * it fires on a CLUTCH CLEAR, and the timing is the whole point. "The sequence
 * is a reward for a thing the player did well, so it has to be gated on
 * evidence rather than on a cooldown, or it becomes an interruption instead of
 * a payoff."
 *
 * So the gate is deliberately narrow, and both halves are read off the result
 * the engine already built:
 *   - a BOSS went down while the player was in the red, or
 *   - an S rank taken with no probe spent and no hint taken.
 * Anything looser and a four-second cinematic starts landing on ordinary
 * clears, which is how a payoff becomes a thing people press escape through.
 */
/* WHAT A CLUTCH CLEAR IS NOT, learned by playing it: my first gate fired the
 * whole four-second cinematic on ENCOUNTER ONE, for correctly answering a
 * multiple-choice question about `print(10 - 4)`. An S rank with no hints is
 * not evidence of anything when the problem is GUIDED and the answer is one of
 * four buttons — the corpus is 473 GUIDED/TUTORIAL problems deep precisely so
 * the opening hours are easy, and a reward that fires there fires constantly.
 *
 * So the difficulty is part of the gate, and so is having actually WRITTEN
 * something. transform.js's own header is the specification: "a hard problem
 * solved unaided, a boss taken down at low health", and "gated on evidence
 * rather than on a cooldown, or it becomes an interruption instead of a
 * payoff". */
const CLUTCH_DIFFICULTY = new Set(['MEDIUM', 'HARD']);

/* ======================================================================
 * DYING
 *
 * "when the player reaches 0 health points hp, the screen goes black a
 *  heartbeat noise slowly does 1 then 2 then 3 progressively slower beats and
 *  blacks out. the player then wakes up at the last save point."
 *
 * The engine has already done the irreversible half by the time this runs:
 * gauntlet/death.py rewound the game, wrote the state through, and handed back
 * the report. This function is the telling of it, and it owns no rules — every
 * duration, every tempo and every word comes off `payload.heartbeat` and
 * `payload.report`, which is why the beats here and the alarm the player was
 * ignoring a second ago are one continuous heart: the first death beat is
 * upkeep.BPM_MAX, exactly where the alarm left off.
 *
 * It deliberately does not gate on a screen. You can die in a fight or in an
 * incantation out in the field, and both end the same way.
 */
function playDeath(payload) {
  if (!payload) return Promise.resolve();
  // The alarm is over; it was right, and leaving it ticking under the death
  // beats would be two hearts.
  stopAlarm();
  audio.silence();

  const reduced = !!(G.state && G.state.settings && G.state.settings.reduced_motion);
  const seq = deathfx.createDeath({
    look: (G.state && G.state.hero) || null,
    alarmColour: (payload.colour) || deathfx.DIRE_FALLBACK,
    reduced,
    report: payload.report || null,
    seen: Number(payload.seen) || 0,
  });

  const host = el('div', '');
  host.id = 'death-screen';
  host.style.cssText = 'position:fixed;inset:0;z-index:9000;background:#000';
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

  try { audio.heartbeatStop(); } catch (e) { /* audio is never load-bearing */ }
  seq.begin();

  return new Promise((resolve) => {
    let last = 0;
    const onKey = (ev) => {
      // The skip arms on deathfx's own schedule, not ours: a key already down
      // when the screen appeared must not eat the sequence.
      if (!deathfx.skipArmedAt(seq.t)) return;
      ev.preventDefault();
      seq.skip();
    };
    window.addEventListener('keydown', onKey);

    const done = () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', fit);
      if (host.isConnected) host.remove();
      resolve();
    };

    const step = (ms) => {
      if (!last) last = ms;
      const dt = (ms - last) / 1000;
      last = ms;
      seq.update(dt);
      const st = deathfx.renderDeath(seq.t, {
        reduced, alarmColour: seq.alarmColour, look: seq.look,
        words: seq.words, report: seq.report,
      });
      deathfx.blitDeath(ctx, cv.width, cv.height, st);
      if (seq.active) { requestAnimationFrame(step); return; }
      // The words hold until the player asks to leave. `active` going false is
      // the end of the ANIMATION, not the end of the screen.
      const leave = (ev) => {
        if (ev) ev.preventDefault();
        window.removeEventListener('keydown', leave);
        host.removeEventListener('click', leave);
        done();
      };
      window.addEventListener('keydown', leave);
      host.addEventListener('click', leave);
    };
    requestAnimationFrame(step);
  }).then(async () => {
    // The engine already wrote the rewound state. Read it back rather than
    // patching what we had: this client's copy is of a game that no longer
    // exists.
    hideCombatHud();
    G.encounter = null;
    await refresh();
    const where = (payload.report && payload.report.wake) || {};
    toast('YOU WAKE', where.region
      ? `${where.label || 'Last waking point'} — ${where.region}.`
      : 'Where you fell.', 'violet');
    show('world');
    if (G.overworld) audio.play(journey.placeMusic(currentRegion()));
  });
}

/* One alarm, from wherever the server just sent one. The band is latched and
 * spoken only on a transition DOWNWARD, which is upkeep.py's own instruction:
 * an advice line every frame is an advice line nobody reads. */
function noteAlarm(alarm) {
  if (!alarm || !alarm.band) return;
  G.alarm = alarm;
  const order = ['DIRE', 'CRITICAL', 'WORN', 'STEADY'];
  const worse = order.indexOf(alarm.band) < order.indexOf(G.alarmBand || 'STEADY');
  if (alarm.band !== G.alarmBand) {
    G.alarmBand = alarm.band;
    if (worse && alarm.advice) {
      toast(alarm.name.toUpperCase(), alarm.advice,
            alarm.band === 'DIRE' ? 'red' : 'violet');
    }
  }
  paintAlarm();
}

/* THE ONE THING THIS MUST NOT DO IS FETCH.
 *
 * The obvious source for an alarm is `api.town()`, and it is a trap: reading the
 * square is `upkeep.town_visit`, which HEALS FOR FREE and resets the since-town
 * counters. Walking into town is supposed to do both of those; a battle screen
 * quietly doing it to light up a sprite would heal the player at the start of
 * every fight and flatten the whole upkeep loop. The encounter payload now
 * carries `alarm` for exactly this reason.
 *
 * So every alarm this client draws was handed to it by a door the player
 * actually opened: entering an encounter, a graded submission, the Mender, a
 * hidden healer, the square. When the last one it was given does not describe
 * the health on screen — a reload at low health, before the first cast — it
 * draws nothing rather than guessing, because guessing means a copy of
 * ALARM_BANDS living here, and then the pulse and the bar have two opinions
 * about when things got bad. */
function ensureAlarm() {
  const p = (G.state || {}).player;
  const a = G.alarm;
  if (!p || !a) { paintAlarm(); return; }
  if (a.health !== p.stamina || a.health_max !== p.stamina_max) {
    // Stale. Health only moves through doors that hand one of these back, so
    // the next cast replaces it; until then the sprite says nothing, which is
    // the honest reading of "nobody has told us".
    G.alarm = null;
  }
  paintAlarm();
}

/* The belt. Every potion the player is carrying, what it would restore RIGHT
 * NOW — the falloff is already folded into `would_restore` by potions.py — and
 * for anything greyed out, the sentence saying why. A disabled button with no
 * reason is how a player concludes a mechanic is broken, which is why
 * potions.pouch_view ships `reason` next to `usable` and why it is rendered
 * here rather than inferred. */
function paintBelt(host, pouch) {
  host.innerHTML = '';
  const rows = (pouch && pouch.potions) || [];
  if (!rows.length) {
    host.appendChild(el('span', 'chud-empty',
      'Nothing on the belt. Monsters drop them and chests hold them; the '
      + 'deeper the room, the deeper the vessel.'));
    return;
  }
  for (const p of rows) {
    const btn = el('button', `potion${p.usable ? '' : ' off'}`,
      `<span class="pn" style="color:${p.colour}">${p.kind_label.toUpperCase()}</span>
       <span class="pv">${p.strength}</span>
       <span class="ph">×${p.held}${p.would_restore ? ` · +${p.would_restore}` : ''}</span>`);
    btn.title = p.usable
      ? `${p.name} — ${p.flavour || ''}${p.would_restore
          ? `\nRestores ${p.would_restore} now.` : ''}`
        + `\n${p.next_multiplier < 1
          ? `The ${Math.round(p.next_multiplier * 100)}% band — you have had `
            + 'one of these already this fight.' : 'Full band.'}`
        + '\nDrinking does not spend your turn.'
      : `${p.name} — ${p.reason}`;
    btn.disabled = !p.usable;
    if (p.usable) btn.onclick = () => drinkPotion(p, btn);
    host.appendChild(btn);
  }
}

/* Drink. THE WHOLE POINT OF THIS FUNCTION is what it does not do: it does not
 * submit, it does not end the turn, and it does not re-enable the CAST button
 * because the CAST button was never disabled. The server says so in two fields
 * and both of them are shown rather than paraphrased. */
async function drinkPotion(p, btn) {
  btn.disabled = true;
  let r;
  try {
    r = await api.potion(p.id);
  } catch (e) {
    btn.disabled = false;
    toast('THE STOPPER STICKS', e.message, 'red');
    return;
  }
  if (!r || !r.ok) {
    // Every refusal has a sentence attached — sealed, already drunk this turn,
    // nothing to cure, already full. Show the sentence.
    toast(r && r.error === 'sealed' ? sealedTitle(r) : 'SHE KEEPS IT CORKED',
          (r && r.message) || 'Not that one, not now.', 'red');
    if (r && r.pouch) paintBelt($('#chud-belt'), r.pouch);
    return;
  }
  audio.sfx('unlock');
  if (G.fx) {
    try {
      G.fx.drink({ colour: p.colour, amount: r.restored || 0, name: p.kind_label });
    } catch (e) { /* the draught still went down */ }
  }
  await refresh();
  // `must_still_cast` is potions.drink's own field and this is the one line of
  // interface the rule gets. It is a toast rather than a modal on purpose: a
  // modal would be a pause, and a pause is the first half of an inventory game.
  toast('DOWN IT GOES', `${r.prompt || ''} ${r.applied.join(' ')}`, 'green');
  // The belt, the statuses and the dose pool all moved. Repaint from the
  // server's answer rather than from what we think happened.
  paintCombatHud({
    ...(G.hud || {}),
    pouch: r.pouch,
    statuses: r.statuses || (G.hud || {}).statuses,
    drunk: r.id,
  });
}

/* The encounter payload, as the HUD reads it. */
function hudFromPayload(payload) {
  const elt = payload.element || {};
  return {
    turn: payload.turn || 0,
    statuses: payload.statuses || [],
    enemy_statuses: payload.enemy_statuses || [],
    enemy_vitals: payload.enemy_vitals || {},
    enemy_name: (payload.enemy || {}).name || '',
    element: {
      player: elt.player || '',
      enemy: elt.enemy || '',
      region: elt.region || '',
      // The encounter payload ships the enemy's element but not the matchup —
      // it is the one number the client can work out for itself, from a table
      // the server also sent. Anything else would be a second opinion.
      matchup: matchupKind(elt.player, elt.enemy),
    },
    sealed_element: !!(payload.seal && (payload.seal.sealed || []).includes('WEAKNESS_MAP')),
    hazard: (elt.hazard && elt.hazard.id) ? elt.hazard : null,
    pouch: payload.pouch || {},
    said: [],
    theirs: false,
  };
}

/* elements.matchup, client side, off the table the server sent. The five kinds
 * and the three pairs are elements.py's; this walks them and invents nothing.
 * Unknown and empty both resolve to NEUTRAL rather than throwing, for the same
 * reason elements.matchup does: an unelemented enemy is a normal thing and a
 * crash mid-fight is not. */
function matchupKind(attacker, defender) {
  const w = G.wheel || {};
  const a = attacker && (w.opposed || {})[attacker] !== undefined ? attacker : '';
  const d = defender && (w.opposed || {})[defender] !== undefined ? defender : '';
  if (!a || !d) return 'NEUTRAL';
  if ((w.opposed || {})[a] === d) return 'OPPOSED';
  if (a === d) return 'SAME';
  if ((w.secondary || {})[a] === d) return 'SECONDARY';
  if ((w.secondary || {})[d] === a) return 'WEAK_INTO';
  return 'NEUTRAL';
}

function renderPuzzle(p) {
  $('#editor-host').style.display = 'none';
  setEditorMode('puzzle');
  $('#btn-run').style.display = 'none';
  const host = $('#puzzle-host');
  host.style.display = '';
  $('#btn-submit').textContent = puzzleui.PUZZLE_VERB[p.encounter_kind] || 'ANSWER ✦';
  G.puzzle = puzzleui.createPuzzle(p, () => {
    $('#btn-submit').disabled = !G.puzzle.ready();
  });
  if (!G.puzzle) { host.textContent = 'This puzzle cannot be shown.'; return; }
  G.puzzle.render(host);
  $('#btn-submit').disabled = !G.puzzle.ready();
}

/* Choices own the main work area. Tabs can change without replacing the
 * controls or resetting the submission lock for this encounter. */
function renderMcq(p) {
  $('#editor-host').style.display = 'none';
  $('#puzzle-host').style.display = 'none';
  setEditorMode('mcq');
  $('#btn-run').style.display = 'none';
  $('#btn-reset').style.display = 'none';
  // The answers ARE the choices. Leaving a primary submit button on screen
  // just offers a way to fail an encounter without answering it.
  $('#btn-submit').style.display = 'none';
  G.mcq = p.mcq;
  paintMcq($('#mcq-choices'));
  setTab('trials');
}

/* The working area owns answers; tab changes cannot erase or unlock them. */
function paintMcq(body) {
  const mcq = G.mcq;
  if (!mcq) return;
  body.replaceChildren();
  if (mcq.code) body.appendChild(el('pre', 'spell-body', mcq.code));
  let pending = false;
  (mcq.choices || []).forEach((choice, i) => {
    const item = el('button', 'list-item answer-choice',
      `<span class="answer-number" aria-hidden="true">${i + 1}</span><span class="d">${markdownish(choice)}</span>`);
    item.type = 'button';
    item.onclick = async () => {
      if (pending) return;
      pending = true;
      body.setAttribute('aria-busy', 'true');
      const buttons = Array.from(body.querySelectorAll('button'));
      buttons.forEach(b => { b.disabled = true; });
      let accepted = false;
      try {
        const result = await api.mcq(i);
        accepted = true;
        if (G.mcq === mcq) await showResult(result);
      } catch (e) {
        toast(accepted ? 'ANSWER SAVED · DISPLAY FAILED' : 'ANSWER FAILED', e.message, 'red');
        if (!accepted && G.mcq === mcq) {
          pending = false;
          buttons.forEach(b => { b.disabled = false; });
          item.focus();
        }
      } finally { body.removeAttribute('aria-busy'); }
    };
    body.appendChild(item);
  });
}

/* ---------------------------------------------------------- the skirmish
 *
 * A code fight fought a line at a time (gauntlet/skirmish.py). It borrows
 * #puzzle-host the way an incantation does. The editor is never taken away:
 * WRITE IT RAW hands the whole problem over, and what is finally graded is the
 * same code through the same doSubmit either way. */
function hasDraft(payload) {
  const d = payload.draft && payload.draft.code, st = payload.skirmish;
  return !!(d && !(st && st.turn > 0) && d.trim() !== String(payload.problem.starter_code || '').trim());
}
function mountSkirmish(payload) {
  const host = $('#puzzle-host');
  $('#editor-host').style.display = 'none'; host.style.display = '';
  for (const id of ['#btn-run', '#btn-submit', '#btn-reset']) $(id).style.display = 'none';
  setEditorMode('skirmish');
  if (G.fx) { G.fx.petKey = payload.skirmish.companion ? 'pet/' + (stage.PET[payload.skirmish.companion.id] || payload.skirmish.companion.id) : ''; G.fx.pips = 0; G.fx.setEnemyHp(payload.skirmish.hp, payload.skirmish.hp_max); dressFoe(payload); }
  G.skirmish = new SkirmishUI(host, payload.skirmish, {
    stage: () => G.fx, reducedMotion: !!(G.state && G.state.settings.reduced_motion),
    finish: async (code) => { G.editor.value = code; await doSubmit(); },
    lost: async (message) => { endSkirmish(); G.fightOver = true; await refresh(); returnToWorld(); say('KESTREL', [String(message || '').replace(/^.*?“|”.*$/g, '')], 'ranger'); },
    raw: () => { const v = G.skirmish.v; endSkirmish(); unmountSkirmish(); G.editor.reset(v.sofar || payload.problem.starter_code || ''); focusEditor({ keepSelection: true }); drafts.changed(); fitBattleStage(); },
  });
}
/* Who this is, on the stage: a glow for an elite, company at its feet, and a
 * companion that has grown up. */
function dressFoe(payload) {
  const f = payload.foe || {}, v = payload.skirmish || {}, fx = G.fx, grown = ((G.state.adventure || {}).evolved || []);
  fx.eliteGlow = { elite: '#ff5aa0', nemesis: '#ff3030', rival: '#8fe08a' }[f.rank] || ''; fx.foeScale = f.rank === 'nemesis' ? 1.14 : 1; fx.setPack(v.pack || []); fx.dizzy = v.broken ? 99 : 0;
  fx.petGrown = !!(v.companion && grown.includes(v.companion.id)); if (v.act > 1) fx.bossPhase = v.act - 1;
}
/* The exchange of spells in front of a question that is answered all at once. */
function mountDuel(payload) {
  const d = payload.duel; endDuel(); if (!d || !d.rounds || d.done >= d.rounds || payload.mode === 'interview') return;
  if (G.fx) { const act = (G.state.pets || {}).active || []; G.fx.petKey = act[0] ? 'pet/' + (stage.PET[act[0]] || act[0]) : ''; dressFoe(payload); }
  const host = $('#editor-pane'), box = el('div', 'duel-host'); box.style.cssText = 'position:absolute;inset:0;z-index:6'; host.appendChild(box);
  const start = () => { if (!box.isConnected || G.duel) return; if (document.querySelector('#dialogue.show,#modal-bg.show,.story-layer')) { setTimeout(start, 250); return; }
    G.duel = new DuelUI(box, d, { stage: () => G.fx, reducedMotion: !!G.state.settings.reduced_motion, timed: G.state.settings.spell_timer !== false, vitals: (you) => { G.state.player.stamina = you.stamina; G.state.player.mana = you.focus; paintVitals(); }, over: (q) => { endDuel(); if (q.won) toast('SPELL BROKEN', q.won === 1 ? 'It staggers. Now answer. +10% XP.' : 'Both of them. It is reeling. +20% XP.', 'gold'); focusEditor({ keepSelection: true }); } }); };
  setTimeout(start, 900);
}
function endDuel() { if (G.duel) { G.duel.destroy(); G.duel = null; } document.querySelectorAll('.duel-host').forEach(n => n.remove()); }
function endSkirmish() { if (G.skirmish) { G.skirmish.destroy(); G.skirmish = null; } if (G.fx) { G.fx.petKey = ''; G.fx.enemyCharge = null; } }
function unmountSkirmish() {
  $('#puzzle-host').style.display = 'none'; $('#editor-host').style.display = '';
  for (const id of ['#btn-run', '#btn-submit', '#btn-reset']) $(id).style.display = '';
  setEditorMode('code');
}

function startTimer() {
  clearInterval(G.timer);
  G.timer = setInterval(() => {
    const s = (Date.now() - G.startedAt) / 1000;
    $('#battle-timer').textContent = fmtTime(s);
    if (G.problem && s > G.problem.target_seconds) {
      $('#battle-timer').style.color = 'var(--orange)';
    }
    if (G.interview) paintInterviewTimer();
    void tutor.tick();
    void nextLesson();
  }, 500);
}

function paintInterviewTimer() {
  if (!G.interview) return;
  const remaining = G.interview.seconds_remaining
    - (Date.now() - G.startedAt) / 1000;
  const node = $('#interview-timer');
  node.textContent = `${fmtTime(remaining)} · Q${G.interview.index + 1}/${G.interview.total}`;
  node.classList.toggle('critical', remaining < 300);
  audio.setIntensity(remaining < 300 ? 1 - remaining / 300 : 0);
}

/* --- the seal --- */

/* Which side tab each crutch switches off. The ladder takes them in this order
 * and never gives one back, so hiding the tab is truer than leaving a panel
 * that answers every press with a refusal. WEAKNESS_MAP is taken one rung
 * before PROBES, so hiding TACTICS on PROBES loses nothing that was still there. */
const TAB_SEAL = { spells: 'HINTS', tactics: 'PROBES', vision: 'VISUALS' };

/* The labels as index.html wrote them, captured once. An incantation borrows the
 * TRIALS tab and has to be able to give it back. */
const TAB_LABEL = (() => {
  const out = {};
  for (const b of document.querySelectorAll('#battle-side-tabs button')) {
    out[b.dataset.tab] = b.textContent;
  }
  return out;
})();

function capSealed(cap) {
  if (G.seal && Array.isArray(G.seal.sealed) && G.seal.sealed.includes(cap)) return true;
  return !!(G.encounter && G.encounter.mode === 'interview');
}

/* Hide the tabs this encounter's seal names, show the rest. Returns the sealed
 * set so the caller can say what was taken. */
function applySeal() {
  const sealed = new Set((G.seal && G.seal.sealed) || []);
  for (const b of document.querySelectorAll('#battle-side-tabs button')) {
    const cap = TAB_SEAL[b.dataset.tab];
    b.textContent = TAB_LABEL[b.dataset.tab] || b.textContent;
    b.style.display = cap && sealed.has(cap) ? 'none' : '';
  }
  return sealed;
}

/* The wanted tab if it still exists, otherwise the first one that does. TRIALS
 * is never sealed, so this always lands somewhere. */
function visibleTab(wanted) {
  const cap = TAB_SEAL[wanted];
  if (!cap || !capSealed(cap)) return wanted;
  for (const b of document.querySelectorAll('#battle-side-tabs button')) {
    if (b.style.display !== 'none') return b.dataset.tab;
  }
  return 'trials';
}

/* --- side tabs --- */
function setTab(tab) {
  // The body is about to be emptied. A Visualiser left playing would keep
  // ticking against a canvas that is no longer in the document, forever.
  stopViz();
  G.tab = tab;
  tutor.sync(G.state || {});
  for (const b of document.querySelectorAll('#battle-side-tabs button')) {
    b.classList.toggle('active', b.dataset.tab === tab);
  }
  const body = $('#battle-side-body');
  body.innerHTML = '';
  // An incantation fight has no problem, no trials and no probes. Its side is
  // the battlefield: the names in scope and what the fight is asking for.
  if (G.incant) { paintIncantSide(body); return; }
  if (G.mcq && tab === 'trials') {
    body.appendChild(el('p', 'muted', 'Your answers are in the main panel. Select one when you are ready.'));
    return;
  }
  if (tab === 'trials') paintTrials(body);
  else if (tab === 'tactics') paintTactics(body);
  else if (tab === 'spells') paintSpells(body);
  else if (tab === 'approach') paintApproach(body);
  else if (tab === 'vision') paintVision(body);
  if (G.screen === 'battle' && tab === 'trials' && (G.state.stats.encounters || 0) >= 1) {
    offerLessons('the_trials');
  }
}

document.querySelectorAll('#battle-side-tabs button').forEach(b => {
  b.onclick = () => setTab(b.dataset.tab);
});

function paintTrials(body, report) {
  if (!report) {
    body.appendChild(el('div', 'muted small',
      `${G.problem.visible_tests ? G.problem.visible_tests.length : 0} visible trials · `
      + `${G.problem.hidden_test_count || 0} hidden. Hidden trials never reveal their `
      + 'expected value — only the category of input that broke your spell.'));
    for (const t of (G.problem.visible_tests || [])) {
      body.appendChild(el('div', 'test-line',
        `<span class="icon">·</span><div class="body"><div class="name">${t.name}</div>
         <pre>${(t.args || []).map(a => JSON.stringify(a)).join(', ')} → ${JSON.stringify(t.expected)}</pre></div>`));
    }
    return;
  }
  for (const line of report.lines) {
    const icon = line.status === 'pass' ? '✔' : line.status === 'timeout' ? '⧗' : '✖';
    const node = el('div', `test-line ${line.status}`,
      `<span class="icon">${icon}</span>
       <div class="body">
         <div class="name">${line.hidden ? '🔒 ' : ''}${line.name}
           <span class="muted small">${line.ms ? line.ms.toFixed(1) + 'ms' : ''}</span></div>
         ${line.message ? `<div class="msg">${line.message}</div>` : ''}
         ${line.got !== null && line.got !== undefined
           ? `<pre>got      ${line.got}\nexpected ${line.expected}</pre>` : ''}
       </div>`);
    body.appendChild(node);
  }
}

/* A real 24x24 item sprite whose material, ornament and aura all read its
 * rarity — not a tinted glyph. Epic and above animate. */
function itemIcon(item, size = 48) {
  const canvas = document.createElement('canvas');
  const hd = graphics.hd ? itemArt(item) : null;
  if (hd) {
    const n = Math.round(size * Math.min(3, (window.devicePixelRatio || 1) * 1.5)), x = canvas.getContext('2d'), [sx, sy, w, h] = hd.r; canvas.width = canvas.height = n; canvas.style.width = canvas.style.height = size + 'px';
    const c2 = canvas.getContext('2d') || x, a = hd.tilt || 0, c = Math.cos(a), s = Math.sin(a), k = n * .94 / Math.max(w * c + h * s, w * s + h * c);
    c2.imageSmoothingEnabled = true; c2.imageSmoothingQuality = 'high'; c2.translate(n / 2, n / 2); c2.rotate(a); c2.drawImage(hd.sheet, sx, sy, w, h, -w * k / 2, -h * k / 2, w * k, h * k); return canvas;
  }
  /* A forged blade is drawn from a different table at a different size —
   * lootart.drawItem routes it there on its own, and a 24-pixel canvas would
   * clip the top quarter off every rung above five. */
  const px = lootart.isForged(item) ? lootart.FORGE_SIZE : lootart.ITEM_SIZE;
  canvas.width = px;
  canvas.height = px;
  canvas.style.width = size + 'px';
  canvas.style.height = size + 'px';
  canvas.style.imageRendering = 'pixelated';
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const forged = lootart.forgeOf(item);
  const frames = forged
    ? lootart.forgeFrameCount(forged.tier, forged)
    : lootart.itemFrameCount(item);
  const paint = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    lootart.drawItem(ctx, item, 0, 0, { scale: 1, time: performance.now() });
  };
  paint();
  if (frames > 1 && !(G.state && G.state.settings.reduced_motion)) {
    const timer = setInterval(() => {
      if (!canvas.isConnected) { clearInterval(timer); return; }
      paint();
    }, lootart.FRAME_MS);
  }
  return canvas;
}

function paintSpells(body) {
  if (G.encounter.mode === 'interview') {
    body.appendChild(el('div', 'frame', `<div style="padding:14px;line-height:1.7">
      <b style="color:var(--red)">SEALED.</b><br><br>
      Timed Practical Mode measures what you can do unaided. Spells, the mentor, the
      pattern name and the coach are all withheld — by the server, not merely
      hidden here.<br><br>
      Everything opens again the moment the attempt is scored.</div>`));
    return;
  }
  body.appendChild(el('div', 'muted small',
    'Spells cost FOCUS and lower the rank you can earn. They never block progress. '
    + 'Nobody stays stuck.'));
  (G.problem.hint_tree || []).forEach((rung) => {
    const cast = G.hints.find(h => h.level === rung.level);
    const node = el('div', `spell ${cast ? 'used' : ''}`,
      `<span class="sname">${rung.title.toUpperCase()}</span>
       <span class="scost">${cast ? 'CAST' : rung.mana + ' focus'}</span>`);
    node.onclick = async () => {
      if (cast) return;
      try {
        const r = await api.hint(rung.level);
        // A rung the companion in the field cannot read is NOT a seal and NOT
        // an empty focus bar, and toasting it as either would teach the player
        // the wrong thing about a system whose entire point is the distinction.
        // partyui draws the refusal with the roads out attached.
        if (r.error === 'above_tier') { partyui.showHintRefusal(r); return; }
        if (r.error) { toast('NOT ENOUGH FOCUS', r.message || r.error, 'red'); return; }
        // Keep the body, not just the level. setTab repaints from scratch, and a
        // hint you paid focus for should survive a trip to TRIALS and back.
        G.hints.push({ level: rung.level, body: r.body });
        audio.sfx('spell');
        if (G.fx) G.fx.castSpell(rung.spell);
        await refresh();
        setTab('spells');
        if (rung.spell === 'PHOENIX') {
          toast('PHOENIX', 'A Learning Clear still advances the story — and schedules '
            + 'a mandatory rematch.', 'violet');
        }
      } catch (e) { toast('SPELL FAILED', e.message, 'red'); }
    };
    body.appendChild(node);
    // Every hint already cast is re-rendered under its own rung, in order.
    if (cast) body.appendChild(el('div', 'spell-body', markdownish(cast.body)));
  });
}

/* Stop and forget the visualiser. Called from every path that removes its
 * canvas from the document — tab switch, leaving the battle, a new encounter. */
function stopViz() {
  if(G.trace){G.trace.destroy();G.trace=null;}
  if (!G.viz) return;
  G.viz.stop();
  G.viz = null;
  G.vizCanvas = null;
}

/* --- run / submit --- */

async function doRun(event) {
  if (!event) void tutor.used('run');
  if (!G.encounter) return;
  const btn = $('#btn-run');
  btn.disabled = true;
  btn.textContent = 'RUNNING…';
  try {
    const r = await api.run(G.editor.value);
    setTab('trials');
    const body = $('#battle-side-body');
    body.innerHTML = '';
    if (r.phase === 'syntax') {
      body.appendChild(el('div', 'test-line fail',
        `<span class="icon">✖</span><div class="body">
          <div class="name">SyntaxError${r.error.line ? ' on line ' + r.error.line : ''}</div>
          <div class="msg">${r.error.message}</div>
          ${r.error.text ? `<pre>${r.error.text}</pre>` : ''}</div>`));
      audio.sfx('fail');
    } else {
      paintTrials(body, {
        lines: r.tests.map(t => ({
          name: t.name, status: t.status, hidden: false, ms: t.ms,
          message: t.message, got: t.got, expected: t.expected,
        })),
      });
      audio.sfx(r.all_passed ? 'select' : 'hit');
    }
    if (r.stdout) {
      body.appendChild(el('div', 'section-title', 'STDOUT'));
      body.appendChild(el('pre', 'spell-body', r.stdout));
    }
    if (r.stderr) {
      body.appendChild(el('div', 'section-title', 'STDERR'));
      body.appendChild(el('pre', 'spell-body', r.stderr));
    }
  } catch (e) { toast('RUN FAILED', e.message, 'red'); }
  btn.disabled = false;
  btn.textContent = 'RUN ▶';
  /* AND GIVE THE CARET BACK. Disabling a button that holds focus drops focus to
   * <body>, and re-enabling it does not bring it back: measured, a mouse-click
   * RUN left activeElement BODY, #editor-host outline `none`, #editor-pane
   * without its `typing` class, and the next seventeen typed characters grew
   * the buffer by zero. write → RUN → keep writing is the most common loop in a
   * code fight. closeModal() already does this, which is the only reason CAST
   * recovers. No guard: nothing was talking over the screen, the player is
   * mid-sentence, and a space here is a space they meant. */
  focusEditor({ keepSelection: true, guard: false });
}

/* One cast at a time. A second click while the first is still in the air used to
 * send the spell again at a fight that was already over. */
async function doSubmit(event) {
  if (G.casting) return;
  G.casting = true;
  try { await castOnce(event); } finally { G.casting = false; }
}
async function castOnce(event) {
  if (!event) void tutor.used('cast');
  if (!G.encounter) return;
  const btn = $('#btn-submit');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'CASTING…';
  /* THE RELEASE, ON THE PRESS — not on the answer.
   *
   * Everything else about this exchange waits for the server, and it should:
   * the damage, the trials and the element's reading are all the engine's. The
   * sound of the spell LEAVING THE HAND is not. Playing it when the grade comes
   * back would put a cast noise a whole round trip after the click, which reads
   * as lag rather than as casting. castElement is told which element the player
   * is made of — `element.player` off the payload, kept on G.hud — so a FIRE
   * caster and a VOID caster do not press the same button and hear the same
   * thing. */
  audio.castElement(((G.hud || {}).element || {}).player || 'neutral');
  if (G.puzzle) {
    try {
      const answer = G.puzzle.answer();
      if (answer === null) {
        toast('MALFORMED', 'That input is not valid JSON.', 'red');
      } else {
        await showResult(await api.puzzle(answer));
      }
    } catch (e) { toast('FAILED', e.message, 'red'); }
    btn.disabled = false;
    btn.textContent = label;
    return;
  }
  try {
    await drafts.flush();
    const result = await api.submit({
      code: G.editor.value,
      declared_pattern: G.declared || '',
      explanation: G.encounter.encounter.explanation || '',
      interview: G.encounter.mode === 'interview',
    });
    // Awaited inside the try: a failure while building the report must surface
    // as a toast, not as an unhandled rejection over a cleared battle screen.
    await showResult(result);
  } catch (e) { toast('CAST FAILED', e.message, 'red'); }
  btn.disabled = false;
  btn.textContent = label;
}

async function searchHere() {
  const region = currentRegion();
  const { x, y } = G.overworld.player;
  let r;
  try {
    r = await api.search(region.id, x, y);
  } catch (e) {
    toast('YOU SEARCH', `Nothing answers — ${e.message}`, 'red');
    return;
  }
  if (!r.found) {
    audio.sfx('tick');
    toast('YOU SEARCH', 'Nothing here but stone and dust.', '');
    return;
  }
  if (!r.secret) {
    say('THE ALCOVE', [r.message], 'oracle');
    return;
  }
  audio.sfx('levelup');
  await refresh();
  const item = r.secret.item_detail;
  modal(`<h2 style="color:var(--red)">★ ${r.secret.name.toUpperCase()}</h2>
    <p>${r.secret.hint}</p>
    ${item ? `<div class="item-card" style="border-color:${item.rarity_colour}">
      <div class="grow"><div class="in" style="color:${item.rarity_colour}">${item.name}
        <span class="muted">· ${item.rarity}</span></div>
      <div class="ie">${item.effect_text.join(' · ')}</div>
      <div class="if">${item.flavour}</div></div></div>` : ''}
    <div class="actions"><button class="btn primary" id="sec-ok">TAKE IT</button></div>`);
  $('#sec-ok').onclick = closeModal;
}

function playStoryQueue() {
  const entry = (G.storyQueue || []).shift();
  if (!entry) return false;
  if (['main', 'rival'].includes(entry.kind) && stage.storyReady() && !entry.staged) {
    // The arc and the rival get the stage. If it cannot open, the same entry
    // comes straight back round to the dialogue box below.
    audio.sfx('select');
    story(stage.beatScene(entry, { mentors: G.world.mentors, here: currentRegion().id })).then((played) => {
      if (!played) { G.storyQueue.unshift({ ...entry, staged: true }); playStoryQueue(); return; }
      if (G.storyQueue.length) { playStoryQueue(); return; }
      const after = G.afterStory; G.afterStory = null; if (after) after();
    });
    return true;
  }
  const speaker = entry.speaker_name || entry.speaker || 'THE SOURCE';
  const portraitKind = entry.portrait
    || (entry.speaker === 'narrator' ? 'oracle'
        : (G.world.mentors[entry.speaker] || {}).sprite) || 'scholar';
  const lines = (entry.brief || entry.lines || []).slice();
  if (entry.objective) lines.push(`OBJECTIVE — ${entry.objective}`);
  for (const r of entry.reward_summary || []) lines.push(`REWARD — ${r}`);
  audio.sfx(entry.kind === 'milestone' ? 'unlock' : 'select');
  /* The emote rides on the story entry when the writing supplies one, and
   * EMOTE_ALIAS in sprites.js already translates the words writing actually
   * uses ("happy", "grim", "shock") into the seven this game draws. A milestone
   * with nothing to say about its own tone is PLEASED, because that is what a
   * milestone is. */
  const tone = entry.emote || entry.tone
    || (entry.kind === 'milestone' ? 'pleased' : 'neutral');
  say(String(speaker).toUpperCase(), lines, portraitKind, tone);
  return true;
}

function returnToWorld() {
  journey.returned();
  endDuel(); if (G.overworld && G.overworld.wild) G.overworld.wild.calm(4.5);
  void drafts.flush();
  const fromBattle = G.screen === 'battle';
  clearInterval(G.timer);
  stopViz();
  // The door shuts behind you on the way out to the field, wherever you were.
  closeInterior();
  // IncantationUI holds #puzzle-host, a document key listener and its own
  // clock. Leaving the screen without destroying it leaks all three.
  destroyIncant();
  destroyChild();
  destroyRepo();
  // The companion card belongs to the fight, not to the screen behind it.
  partyui.clearIntervention();
  if (G.fx) G.fx.stop();
  // The strip belongs to the fight. Left up, it goes on showing the last
  // enemy's focus bar over an overworld screen. hideCombatHud also stops the
  // heartbeat and takes the red wash off the sprite.
  hideCombatHud();
  // A rung of a sage's gauntlet that was opened from the trial screen is
  // settled HERE, on the way out, and it is settled by asking the server what
  // the record says. The client does not get to assert that it passed.
  legendui.settlePendingRung().catch(() => {});
  document.body.classList.remove('interview-mode');
  G.encounter = null;
  G.interview = null;
  G.seal = null;
  audio.setIntensity(0);
  const region = currentRegion();
  audio.play(journey.placeMusic(region));
  paintWorldSide();
  show('world');
  drainEscortNotices();
  if (fromBattle) {
    offerLessons('saving');
    if (G.state.player.stamina < G.state.player.stamina_max) offerLessons('stamina');
    if (G.lastResult && !G.lastResult.solved) offerLessons('the_fall');
  }
}

$('#btn-run').onclick = doRun;
$('#btn-focus').onclick = () => {
  const active = $('#screen-battle').classList.toggle('coding-focus');
  $('#btn-focus').setAttribute('aria-pressed', String(active));
  $('#btn-focus').textContent = active ? 'SHOW BATTLE' : 'FOCUS VIEW';
  try { localStorage.setItem('gauntlet-focus-view', String(active)); } catch (_) { /* optional preference */ }
  fitBattleStage();
};
try {
  if (localStorage.getItem('gauntlet-focus-view') === 'true') {
    $('#screen-battle').classList.add('coding-focus');
    $('#btn-focus').setAttribute('aria-pressed', 'true');
    $('#btn-focus').textContent = 'SHOW BATTLE';
  }
} catch (_) { /* Storage may be unavailable; the view still works. */ }
$('#btn-submit').onclick = doSubmit;
$('#btn-reset').onclick = () => {
  if (G.puzzle && G.problem) { renderPuzzle(G.problem); return; }
  if (G.problem) { G.editor.reset(G.problem.starter_code || ''); drafts.changed(); }
};
/* WALKING OUT. The server owns the rule (engine.retreat); this asks, says what
 * it costs before it is paid, and leaves only when it is told it may. */
function paintRetreat() {
  const b = $('#btn-flee'), r = (G.state && G.state.retreat) || {}, ordinary = G.encounter && G.encounter.mode === 'adventure' && !G.encounter.encounter?.practice_id && !G.incant;
  const n = ordinary ? Number(r.fights_left) || 0 : 0; b.textContent = n ? `RETREAT IN ${n} ${n === 1 ? 'WIN' : 'WINS'}` : 'RETREAT'; b.classList.toggle('spent', !!n);
}
async function leaveFight() {
  if (G.fightOver || !G.encounter || G.encounter.mode === 'interview' || G.incant || G.repo) { returnToWorld(); return; }
  const back = closeModal;
  let v; try { v = (await api.retreat({ ask: true })).retreat; } catch (e) { toast('CANNOT RETREAT', e.message, 'red'); return; }
  G.state.retreat = v; paintRetreat();
  const go = async (how) => { await drafts.flush(); const r = await api.retreat(how).catch(e => ({ error: e.message, message: e.message })); if (r.error) { closeModal(); toast('CANNOT RETREAT', r.message || r.error, 'red'); return; } closeModal(); await refresh(); returnToWorld(); if (r.message) toast(r.yielded ? 'YOU YIELD' : 'YOU GET CLEAR', r.message, r.yielded ? 'red' : ''); };
  if (v.free) { await go({}); return; }
  const m = modal(v.ready
    ? `<h2>RETREAT?</h2><p>You get away clean. After this you cannot retreat again until you have won <b>${v.cooldown} fights</b>.</p><div class="actions"><button class="btn danger" id="rt-go">RETREAT</button><button class="btn primary" id="rt-no">KEEP FIGHTING</button></div>`
    : `<h2>NO WAY OUT YET</h2><p>You ran from a fight not long ago. Win <b>${v.fights_left} more</b> and you can again.</p>${v.can_yield ? `<p>You have fought hard here, so you may yield instead. It costs <b>${v.yield_gold} gold</b> and your streak.</p>` : '<p>If this one truly beats you, a way to yield opens after a few honest tries.</p>'}<div class="actions"><button class="btn primary" id="rt-no">KEEP FIGHTING</button>${v.can_yield ? '<button class="btn danger" id="rt-yield">YIELD</button>' : ''}</div>`);
  m.querySelector('#rt-no').onclick = back; const a = m.querySelector('#rt-go'), y = m.querySelector('#rt-yield'); if (a) a.onclick = () => go({}); if (y) y.onclick = () => go({ give_up: true });
}
$('#btn-flee').onclick = () => { void leaveFight(); };

/* ---------------- incantation combat ---------------- */

/* A different fight entirely: no editor, no trials, no probes. You type one
 * line of real Python at a battlefield of live names, and it either binds to
 * them or it does not. IncantationUI owns #puzzle-host for the duration, which
 * is why enterBattle and returnToWorld both destroy it before touching that node. */

/* The server's enemy is a bound name; IncantationUI wants an id it can patch by.
 * The name IS the identity here — it is the thing the player types. */
function incantEnemies(inc) {
  return (inc.enemies || []).map(e => ({
    id: e.name, name: e.name, title: e.title, type: e.kind,
    value: e.binding, note: e.taunt,
    hp: e.hp, hp_max: e.hp_max, dead: !e.alive,
  }));
}

/* WHAT A LIVE NAME SOUNDS LIKE.
 *
 * The field has no sprites and no bestiary row — its creatures are Python
 * constructs, and `kind` is the only thing that says what one IS. So the cry's
 * BODY PLAN is read off that, and it is not a third taxonomy: `kind` is
 * incantation.py's own field, shipped on every field enemy, and the nine plans
 * are audio.js's. The mapping is the only judgement here, and it is made once:
 *
 *   set     no contents and perfect memory — a body made of nothing
 *   dict    many pairs answering at once, one hum
 *   list    one long ordered thing that has to be walked end to end
 *   int     a bare count. Dry, no lungs.
 *   deque   it comes at you from both ends
 *   heap    mass, and it only ever gives up its smallest
 *   grid    mass, in two directions
 *   func    it is not standing anywhere; it arrives when called
 *
 * The element is the FIELD'S OWN GROUND — elements.affinity_for(region), which
 * the server already sends as `element.region` — so a field in the Tower and a
 * field in the Mines do not sound the same even holding the same names. */
const FIELD_PLAN = Object.freeze({
  set: 'elemental', dict: 'swarm', list: 'legless', str: 'legless',
  int: 'skeletal', tuple: 'skeletal', deque: 'creeper',
  heap: 'heavy', grid: 'heavy', matrix: 'heavy', func: 'flyer',
  node: 'creeper', index: 'flyer', bool: 'skeletal', none: 'elemental',
});

function fieldCry(enemies, inc) {
  const family = ((inc || {}).element || {}).region || 'NEUTRAL';
  const live = (enemies || []).filter(e => e && !e.dead).slice(0, 4);
  live.forEach((e, i) => {
    const plan = FIELD_PLAN[String(e.type || '').toLowerCase()] || '';
    const fire = () => {
      try {
        audio.warCry(e.title || e.name || '',
                     { family, plan, power: i ? 0.85 : 1 });
      } catch (err) { /* a cry is never load-bearing */ }
    };
    // warCry drops anything inside 120ms of the last one, so a field of four
    // cried at once is one cry and three silences. 180ms apart is four names.
    if (i === 0) fire(); else setTimeout(fire, i * 180);
  });
  return live.length;
}

/* One rendered move, translated to the shape IncantationUI reads. */
function incantMoves(list) {
  return (list || []).map((m) => {
    const holes = m.holes || [];
    const fills = holes.map(h => h.prefilled || '');
    // A tier-0 scaffold only works if every hole it fills carries a real value.
    // `«the variable that takes the value»` is a label, not Python, and the
    // server refuses a line containing one — so a move whose scaffold is only
    // labels goes out at BLANKS rather than as a line that cannot be cast.
    const usable = fills.every(v => !v.includes('«')) && fills.some(v => v);
    const focus = holes.findIndex(h => h.editable);
    const scaffold = (m.tier === 0) && usable;
    return {
      id: m.id || m.incantation,
      name: m.name,
      template: m.template,
      teach: m.teach || m.note || '',
      tier: scaffold ? 0 : Math.max(1, Number(m.tier) || 0),
      prefill: scaffold ? fills : [],
      focus_hole: focus < 0 ? undefined : focus,
      locked: false,
    };
  });
}

/* The encounters a region offers. Shown as a list because an incantation fight
 * is chosen, not wandered into. */
async function showIncantList() {
  // A field left standing is still standing. Offer it back before offering a
  // new one, or the player silently abandons a fight they were winning.
  let open = null;
  try {
    const live = await api.incantState();
    if (live && live.incantation) open = live;
  } catch (e) { /* no run is the normal answer; the list still opens */ }

  let payload;
  try {
    payload = await api.incantations(currentRegion().id);
  } catch (e) { toast('NOBODY IS SPEAKING', e.message, 'red'); return; }
  if (payload.error) {
    toast('NOBODY IS SPEAKING', payload.message || payload.error, 'red');
    return;
  }
  G.incantCards = payload.encounters || [];
  const rows = G.incantCards.map(c => `<div class="list-item" data-enc="${c.id}">
      <span class="t">${c.title.toUpperCase()}</span>
      <span class="d">${c.blurb}<br>
        <span class="muted small">${(c.enemies || []).join(' · ')} — ${c.lesson}</span>
      </span></div>`).join('');
  const m = modal(`<h2>INCANTATIONS</h2>
    <p class="small">Every enemy here is a bound name. You attack by writing one
    line of Python that really does something to it — the line is parsed, bound
    and run. A wrong line costs the turn and says which of the three layers
    it broke at.</p>
    ${open ? `<div class="frame" style="padding:12px;margin-bottom:10px;
      border-color:var(--gold)">
      <div class="section-title">STILL STANDING</div>
      <p class="small">A field is open — turn ${open.incantation.turn || 0},
        ${(open.incantation.enemies || []).filter(e => e.alive).length} name(s)
        still on their feet.</p>
      <div class="actions">
        <button class="btn primary" id="inc-resume">GO BACK TO IT</button>
        <button class="btn danger" id="inc-drop">WALK AWAY FROM IT</button>
      </div></div>` : ''}
    ${rows || '<p class="small muted">Nothing is standing in this region.</p>'}
    <div class="actions"><button class="btn" id="m-close">WALK ON</button></div>`);
  const resume = m.querySelector('#inc-resume');
  if (resume) {
    resume.onclick = () => { closeModal(); enterIncantation(open); };
    m.querySelector('#inc-drop').onclick = async () => {
      await api.leaveIncant().catch(() => { /* it expires with the save */ });
      closeModal();
      showIncantList();
    };
  }
  m.querySelectorAll('[data-enc]').forEach(n => {
    n.onclick = () => { closeModal(); startIncantation(n.dataset.enc); };
  });
  m.querySelector('#m-close').onclick = closeModal;
}

async function startIncantation(encounterId) {
  let payload;
  try {
    payload = await api.startIncant(encounterId);
  } catch (e) { toast('THE WORDS WILL NOT COME', e.message, 'red'); return; }
  if (payload.error === 'sealed') { toast(sealedTitle(payload), payload.message, 'red'); return; }
  if (payload.error || !payload.incantation) {
    toast('THE WORDS WILL NOT COME', payload.message || payload.error
      || 'That battlefield could not be built.', 'red');
    return;
  }
  enterIncantation(payload);
}

function enterIncantation(payload) {
  // Whatever was holding the battle screen — an encounter, an older
  // incantation — is done with it now.
  destroyIncant();
  clearInterval(G.timer);
  stopViz();
  if (G.fx) G.fx.stop();
  G.encounter = null;
  G.problem = null;
  G.seal = null;
  G.interview = null;
  G.puzzle = null;
  G.incantRun = payload.incantation;
  G.startedAt = Date.now();

  const inc = payload.incantation;
  const card = G.incantCards.find(c => c.id === inc.encounter) || {};
  $('#problem-title').textContent = card.title || 'AN INCANTATION';
  $('#problem-statement').textContent = card.blurb
    || 'Names are standing in front of you. Say something true about them.';
  const meta = $('#problem-meta');
  meta.innerHTML = '';
  meta.appendChild(el('span', 'tag violet', 'INCANTATION'));
  if (card.chapter) meta.appendChild(el('span', 'tag', card.chapter));
  meta.appendChild(el('span', 'tag blue', `${(inc.enemies || []).length} names`));
  $('#problem-examples').innerHTML = card.lesson
    ? `<div class="muted small">${card.lesson}</div>` : '';

  const alive = (inc.enemies || []).filter(e => e.alive);
  const hp = alive.reduce((a, e) => a + e.hp, 0);
  const hpMax = (inc.enemies || []).reduce((a, e) => a + e.hp_max, 0) || 1;
  $('#enemy-name').textContent = (card.title || 'THE FIELD').toUpperCase();
  $('#enemy-hp').querySelector('i').style.width = `${(hp / hpMax) * 100}%`;
  $('#enemy-hp-label').textContent = `${hp} / ${hpMax}`;
  $('#battle-target').textContent = '—';

  // The editor and both primary buttons belong to the other kind of fight.
  // IncantationUI carries its own cast control.
  $('#editor-host').style.display = 'none';
  setEditorMode('incant');
  $('#btn-run').style.display = 'none';
  $('#btn-submit').style.display = 'none';
  $('#btn-reset').style.display = 'none';
  const host = $('#puzzle-host');
  host.style.display = '';
  host.innerHTML = '';

  // Trials, probes and spells all belong to the other kind of fight. One tab,
  // renamed to what it actually holds; applySeal puts the labels back.
  for (const b of document.querySelectorAll('#battle-side-tabs button')) {
    b.style.display = b.dataset.tab === 'trials' ? '' : 'none';
    if (b.dataset.tab === 'trials') b.textContent = 'THE FIELD';
  }

  G.incant = new IncantationUI(host, {
    mode: 'adventure',
    audio,
    // What the player is made of, so the cast that leaves their hand is that
    // element and not a generic noise. The server names it; this carries it.
    element: ((inc.element || {}).player) || 'neutral',
    reducedMotion: !!(G.state && G.state.settings.reduced_motion),
    onCast: sendCast,
  });
  G.incant.setMoveset(incantMoves(payload.moveset));
  G.incant.setEncounter({
    id: inc.encounter, mode: 'adventure', turn: (inc.turn || 0) + 1,
    timer_seconds: inc.timer_seconds || 0,
    enemies: incantEnemies(inc),
  });

  startTimer();
  paintCombatHud(hudFromIncant(payload));
  setTab('trials');
  show('battle');
  audio.play('battle');
  // The field announces itself, one name at a time, over the first bar.
  fieldCry(incantEnemies(inc), inc);
}

/* An incantation field, as the HUD reads it. The same strip, because it is the
 * same fight: the enemy is a bound name instead of a creature, but the player's
 * two bars, the statuses riding on them and the belt are identical — and the
 * turn rule is identical too, which is the reason not to build a second one. */
function hudFromIncant(payload) {
  const inc = payload.incantation || {};
  const elt = inc.element || {};
  const alive = (inc.enemies || []).filter(e => e.alive);
  return {
    // ctx.turn counts resolved casts from zero; every other turn number in this
    // client is one-based. Normalised here so the strip never has two rules.
    turn: (inc.turn || 0) + 1,
    statuses: inc.statuses || [],
    enemy_statuses: [],
    // The field, as one health pool. Every name on it is a separate target and
    // the side panel lists them individually; this is the "how much is left"
    // number, which is the one a bar is for.
    enemy_vitals: {
      hp: alive.reduce((a, e) => a + (e.hp || 0), 0),
      hp_max: (inc.enemies || []).reduce((a, e) => a + (e.hp_max || 0), 0) || 1,
      focus: 0, focus_max: 0,
    },
    enemy_name: `THE FIELD · ${alive.length} STANDING`,
    element: {
      player: elt.player || '',
      // A name is not made of anything. The region still is, and that is what
      // the strip reports here rather than inventing an element for a variable.
      enemy: '',
      region: elt.region || '',
      matchup: 'NEUTRAL',
    },
    sealed_element: false,
    hazard: null,
    pouch: payload.pouch || {},
    said: (inc.log || []).slice(-3),
    theirs: false,
  };
}

/* IncantationUI hands back its own payload; the server door already speaks it.
 * The one adjustment is the NAME rung, where there are no holes and an empty
 * `holes` list would be read as "no answers" rather than "a whole line". */
async function sendCast(payload) {
  const body = { ...payload };
  if (body.raw !== null && body.raw !== undefined) delete body.holes;
  let r;
  try {
    r = await api.incantCast(body);
  } catch (e) {
    return { ok: false, layer: 'syntax', detail: e.message,
             teach: 'The cast never reached the server.' };
  }
  if (r.error === 'sealed') {
    toast(sealedTitle(r), r.message, 'red');
    return { ok: false, layer: 'semantics', detail: r.message, teach: '' };
  }
  if (r.error) {
    return { ok: false, layer: 'semantics', detail: r.error, teach: '' };
  }
  // A field battle can kill you too, and it ends the same way a fight does.
  // Asked before anything paints: the bars below would be drawn from a run that
  // death.py has already rolled back.
  if (r.death) {
    await playDeath(r.death);
    return { ok: false, layer: 'semantics', detail: 'You fell.', teach: '' };
  }
  const inc = r.incantation || {};
  G.incantRun = inc;
  if (r.moveset && G.incant) G.incant.setMoveset(incantMoves(r.moveset));
  // A fight can change what the player is made of — boots, a draught, the
  // ground. The cast follows it rather than being fixed at the door.
  if (G.incant && inc.element) G.incant.setElement((inc.element || {}).player);
  refresh().then(() => {}).catch(() => { /* refresh already said so */ });
  if (G.incant) setTab(G.tab);

  const enemies = incantEnemies(inc);
  const hp = enemies.filter(e => !e.dead).reduce((a, e) => a + e.hp, 0);
  const hpMax = enemies.reduce((a, e) => a + e.hp_max, 0) || 1;
  $('#enemy-hp').querySelector('i').style.width = `${(hp / hpMax) * 100}%`;
  $('#enemy-hp-label').textContent = `${hp} / ${hpMax}`;
  // The strip moves with the fight: the field's log is what the other side just
  // did, and the belt's lock cleared the moment this cast resolved.
  paintCombatHud(hudFromIncant({ incantation: inc, pouch: r.pouch }));

  /* "Land the line and nothing reaches you but what it saved up for. Miss, and
   * it swings." — the field's own rule, printed on the screen, and until now
   * the swing made no sound at all. The names that are still standing are the
   * ones that answer. */
  if (!r.correct && !(r.cleared || inc.cleared)) fieldCry(enemies, inc);

  // Let the last hit land before the report. If the player walked out inside
  // those nine hundred milliseconds, there is nothing left to report on.
  if (r.cleared || inc.cleared) {
    setTimeout(() => { if (G.incant) finishIncantation(r); }, 900);
  }

  return {
    ok: !!r.correct,
    // The server's own layer names, plus `blank` for a line still holding a
    // gap. That is a line not yet formed, so it is reported as syntax.
    layer: INCANT_LAYER[r.layer] || 'semantics',
    detail: r.detail || r.teaching || '',
    teach: r.teaching || '',
    damage: r.damage,
    effect: r.effect,
    line: r.line,
    enemies,
    turn: (inc.turn || 0) + 1,
  };
}

const INCANT_LAYER = {
  syntax: 'syntax', binding: 'binding', semantics: 'semantics', blank: 'syntax',
};

function finishIncantation(result) {
  const cleared = !!(result && (result.cleared
    || (result.incantation || {}).cleared));
  destroyIncant();
  audio.sfx(cleared ? 'victory' : 'select');
  modal(`<h2 style="color:var(--gold-hi)">${cleared
      ? 'THE FIELD IS QUIET' : 'YOU STOP SPEAKING'}</h2>
    <p>${cleared
      ? 'Every name on that field answered to a line you wrote yourself. '
        + 'That is the only kind of fluency this game counts.'
      : 'The names are still standing. They will be standing tomorrow.'}</p>
    <div class="actions">
      <button class="btn primary" id="inc-more">SPEAK AGAIN</button>
      <button class="btn" id="inc-out">RETURN TO THE WORLD</button>
    </div>`);
  $('#inc-more').onclick = () => { closeModal(); returnToWorld(); showIncantList(); };
  $('#inc-out').onclick = () => { closeModal(); returnToWorld(); };
  refresh().catch(() => { /* refresh already said so */ });
}

/* Unmount and forget. Called from every path that takes #puzzle-host back:
 * entering any other encounter, leaving the battle screen, finishing a field. */
function destroyIncant() {
  const ui = G.incant;
  const running = G.incantRun;
  G.incant = null;
  G.incantRun = null;
  if (ui) {
    try { ui.destroy(); } catch (e) { /* a destroyed UI is still destroyed */ }
    const host = $('#puzzle-host');
    if (host) host.innerHTML = '';
  }
  // Tell the server the field is abandoned. Nothing waits on the answer, and a
  // run the server already cleared answers ok to this anyway.
  if (running) api.leaveIncant().catch(() => { /* it expires with the save */ });
}

/* The side panel during an incantation: who is on the field, what they are
 * bound to, and what the fight is asking for next. */
function paintIncantSide(body) {
  const inc = G.incantRun || {};
  const card = G.incantCards.find(c => c.id === inc.encounter) || {};
  if (card.lesson) body.appendChild(el('div', 'muted small', card.lesson));

  const demand = inc.demand || {};
  if (demand.name) {
    body.appendChild(el('div', 'section-title', 'WHAT THE FIELD DEMANDS'));
    body.appendChild(el('div', 'weakness',
      `<span class="wi" style="color:var(--violet)">❯</span>
       <div class="grow"><div class="wn" style="color:var(--violet)">${demand.name}</div>
       <div class="wt">${demand.suggested_target
         ? `Aimed at <code>${demand.suggested_target}</code>.`
         : 'Anything still standing.'}</div></div>`));
  }

  body.appendChild(el('div', 'section-title', 'ON THE FIELD'));
  for (const e of inc.enemies || []) {
    const pct = (e.hp / Math.max(1, e.hp_max)) * 100;
    body.appendChild(el('div', `test-line ${e.alive ? '' : 'pass'}`,
      `<span class="icon">${e.alive ? '·' : '✔'}</span>
       <div class="body">
         <div class="name">${e.name} <span class="muted small">${e.title} · ${e.kind}</span></div>
         <pre>${e.name} = ${e.binding}</pre>
         <div class="bar" style="margin-top:4px"><i style="width:${pct}%;
           background:${e.alive ? 'var(--red)' : 'var(--green)'}"></i></div>
         <div class="msg">${e.taunt}</div>
       </div>`));
  }

  const names = Object.keys(inc.bindings || {});
  if (names.length) {
    body.appendChild(el('div', 'section-title', 'EVERY NAME IN SCOPE'));
    body.appendChild(el('div', 'muted small',
      'Anything here can be typed. Only the ones above can be hit.'));
    body.appendChild(el('pre', 'spell-body',
      names.map(n => `${n} = ${inc.bindings[n]}`).join('\n')));
  }
}

/* ---------------- mini-repo battles ---------------- */

/* The screen is built here rather than in index.html because the Mini-Repo owns
 * the whole viewport while it is running — a tree, tabs, an editor and a suite
 * do not fit in the battle screen's side panel, and pretending otherwise is how
 * this ends up feeling like a quiz again. */
function ensureRepoScreen() {
  let node = $('#screen-repo');
  if (node) return node;
  node = el('section', 'screen');
  node.id = 'screen-repo';
  node.innerHTML = '<div id="repo-host" style="display:flex;flex:1;min-height:0"></div>';
  $('#app').appendChild(node);
  return node;
}

function destroyRepo() {
  if (!G.repo) return;
  const ui = G.repo;
  G.repo = null;
  G.repoPayload = null;
  try { ui.destroy(); } catch (e) { /* a destroyed panel is still destroyed */ }
}

/* Open one. `mode` is 'adventure' unless the player deliberately asks to be
 * measured, in which case the server takes the pointer, the shapes, the target
 * list and the companion away — through finalexam.sealed(), like everything
 * else that Timed Practical Mode takes. */
async function startRepo(repoId, mode = 'adventure') {
  const payload = await api.startRepo(repoId, mode);
  if (payload.error) {
    toast('NOT THIS ONE', payload.message || payload.error, 'red');
    // A repository already open is not a refusal to be stared at: the board is
    // where it can be gone back to or put down, so that is where this lands.
    if (payload.error === 'a mini-repo is already open') go('repos');
    return;
  }
  enterRepo(payload);
}

function enterRepo(payload) {
  destroyIncant();
  destroyChild();
  destroyRepo();
  clearInterval(G.timer);
  stopViz();
  partyui.beginEncounter();
  G.encounter = payload;
  G.problem = null;
  G.repoPayload = payload;
  G.seal = payload.seal || null;
  document.body.classList.toggle('interview-mode', payload.mode === 'interview');
  ensureRepoScreen();
  G.repo = new RepoUI($('#repo-host'), payload, {
    onRun: repoRun,
    onSubmit: repoSubmit,
    onLeave: leaveRepo,
    /* The banner across the top says TIMED PRACTICAL MODE and carries a clock. It is
     * the shell's, not the repo's, so the repo tells it what time it is rather
     * than letting it show the last fight's. */
    onTick: (elapsed, limit) => {
      if (payload.mode !== 'interview') return;
      const node = $('#interview-timer');
      if (!node) return;
      const left = (limit || payload.target_seconds || 0) - elapsed;
      node.textContent = fmtTime(left);
      node.classList.toggle('critical', left < 300);
    },
  });
  show('repo');
  audio.play('battle');
  const mentor = payload.mentor;
  if (mentor && payload.reason !== 'RESUME') {
    say(mentor.name, [
      'Somebody else wrote this, and they are not here to ask.',
      'Read it before you change it. The tests that are green now are green '
      + 'when you hand it back, or you have broken something that already shipped.',
    ], mentor.sprite);
  }
}

/* Ungraded. The server runs the project's own suite with the pristine test
 * files laid down last, so this cannot be used to find out what a weakened
 * test would say. */
async function repoRun(files) {
  const report = await api.repoRun(files);
  if (!report.tests) {
    // A refusal or a project that did not survive its own import. Say it out
    // loud AND hand it back, so the suite panel says what happened rather than
    // going on showing the run before it.
    toast('THE SUITE DID NOT RUN', report.message || report.error
      || 'nothing came back', 'red');
    return report;
  }
  audio.sfx(report.all_passed ? 'select' : 'hit');
  return report;
}

/* The attempt. The whole working tree goes; the server refuses it outright if
 * the suite is not the suite it handed out. */
async function repoSubmit(files) {
  const result = await api.repoSubmit(files);
  if (result.error) {
    toast('REFUSED', result.message || result.error, 'red');
    return;
  }
  await showRepoResult(result);
}

async function leaveRepo() {
  const r = await api.leaveRepo();
  destroyRepo();
  say('PUT IT DOWN', [r.message || 'Nothing was graded, so nothing was earned.'],
      'scholar');
  await refresh();
  returnToWorld();
}

const REPO_HEADLINE = {
  SOLVED: 'GREEN, ALL OF IT',
  INCOMPLETE: 'NOT DONE YET',
  REGRESSED: 'YOU BROKE SOMETHING THAT WORKED',
  BROKEN: 'THE PROJECT DOES NOT RUN',
  TAMPERED: 'THE ATTEMPT IS VOID',
};

/* ---------------- shrine ---------------- */

async function doShrine() {
  offerLessons('the_shrine');
  let q;
  try {
    q = await api.shrine();
  } catch (e) {
    toast('THE SHRINE IS SILENT', e.message, 'red');
    return;
  }
  audio.sfx('shrine');
  if (G.pendingNode?.kind === 'shrine') G.overworld?.react('shrine', G.pendingNode);
  const m = modal(`<h2>MEMORY SHRINE</h2>
    <p style="font-size:16px;color:var(--ink)">${q.question}</p>
    <input id="shrine-answer" class="explain" style="min-height:auto;height:44px"
      placeholder="type your answer — ${q.seconds} seconds" autofocus>
    <div class="small muted" id="shrine-clock">${q.seconds}s</div>
    <div class="actions">
      <button class="btn primary" id="shrine-go">ANSWER</button>
      <button class="btn" id="shrine-skip">WALK ON</button>
    </div>`);
  const input = m.querySelector('#shrine-answer');
  input.focus();
  let left = q.seconds;
  // The clock lives on G so closeModal owns it: the backdrop, ESCAPE and any
  // modal that replaces this one all kill it. Without that the callback throws
  // on a missing #shrine-clock and keeps throwing, once a second, forever.
  G.modalTimer = setInterval(() => {
    const node = m.querySelector('#shrine-clock');
    if (!node || !node.isConnected) { clearInterval(G.modalTimer); return; }
    left--;
    node.textContent = left + 's';
    if (left <= 0) { clearInterval(G.modalTimer); submitShrine(); }
  }, 1000);

  async function submitShrine() {
    clearInterval(G.modalTimer);
    G.modalTimer = null;
    let r;
    try {
      r = await api.shrineAnswer(input.value);
    } catch (e) {
      closeModal();
      toast('THE SHRINE IS UNMOVED', e.message, 'red');
      return;
    }
    await refresh();
    closeModal();
    if (r.correct) {
      audio.sfx('shrine');
      toast('THE SHRINE ANSWERS', `+${r.xp} XP · focus and stamina restored.`, 'green');
    } else {
      toast('THE SHRINE IS SILENT', `The answer was "${r.expected}". `
        + 'It will ask again.', 'violet');
    }
    paintWorldSide();
  }
  m.querySelector('#shrine-go').onclick = submitShrine;
  m.querySelector('#shrine-skip').onclick = closeModal;
  input.onkeydown = (e) => { if (e.key === 'Enter') submitShrine(); };
}

/* ---------------- bosses ---------------- */

/* THE SCENES THE SERVER WRITES, on the story stage. Each of these resolves at
 * once when there is no stage to play on, so every caller below reads the same
 * with classic graphics as it did before there was one. Never in a measured
 * run: the payloads do not exist there, and this says so a second time. */
const story = (scene) => (G.state?.run_open || G.encounter?.mode === 'interview' ? Promise.resolve(false)
  : stage.playStory(scene, { look: G.state?.hero || {}, reducedMotion: !!G.state?.settings?.reduced_motion }).catch(() => false));
const cagesSeen = new Set();
/* What the field should already know when it is drawn: which boxes have been
 * opened, and who has come home to this village. */
async function markWorld() {
  const o = G.overworld; if (!o || !o.region) return;
  for (const m of o.markers) if (m.kind === 'chest') { try { m.opened = !!localStorage.getItem('gauntlet-chest-' + m.id); } catch (e) { /* private mode */ } }
  if (!(G.state?.cleared_bosses || []).length || G.state.run_open) { o.neighbours = []; return; }
  const roll = await api.rollCall().catch(() => null); if (o !== G.overworld || !roll) return;
  o.neighbours = [...(roll.freed || []), ...(roll.released || [])].filter(p => p.home === o.region.id).map(p => p.id);
  if (o.neighbours.length) o.props = null;      // their stalls and their lamps go up with them
}

async function showCages(bossId) {
  if (cagesSeen.has(bossId)) return;
  // The pictures may still be on their way. A short wait, then the fight anyway.
  for (let i = 0; i < 25 && !stage.storyReady(); i++) { if (!i) stage.warmStory(); await new Promise(r => setTimeout(r, 120)); }
  if (!stage.storyReady()) return;
  cagesSeen.add(bossId);
  // Read before the fight is opened, so looking at the cages costs no clock.
  const roll = await api.rollCall().catch(() => null), room = roll && (roll.chambers || {})[bossId];
  if (!room || room.freed) return;
  const boss = (G.world?.bosses || []).find(b => b.id === bossId) || {};
  await story(stage.cageScene(room, boss.sprite, boss.colour));
}
/* The mastery a region demands of its prerequisites (world.unlocked_regions).
 * Walking into a boss below it is legal and occasionally correct, but the
 * player should be told which one they are doing. */
const BOSS_READY_MASTERY = 25;

/* What the player is walking into, in the numbers we already have client-side.
 * The server only refuses the final boss, so everything else is a warning the
 * player can overrule — but never a surprise. */
function bossGate(b) {
  const region = G.state.regions.find(r => r.id === b.region);
  if (region && !region.unlocked) {
    return { open: false, label: 'SEALED', colour: 'red',
      why: `${region.name} is still sealed — build mastery in the regions before it.` };
  }
  if (b.final) {
    const castle = G.state.castle || {};
    if (!castle.open) {
      const owed = [];
      for (const d of castle.regions || []) {
        if (!d.met) owed.push(`${d.skill.replace(/_/g, ' ')} ${d.mastery}/${d.required}`);
      }
      if (castle.bosses && !castle.bosses.met) {
        owed.push(`bosses ${castle.bosses.cleared}/${castle.bosses.required}`);
      }
      if (castle.gates && !castle.gates.met) {
        owed.push(`readiness gates ${castle.gates.passed}/${castle.gates.required}`);
      }
      return { open: false, label: 'THE GATE IS SHUT', colour: 'red',
        why: owed.length ? `Still owed: ${owed.join(' · ')}.`
                         : 'The castle gate is not open yet.' };
    }
    // The gate is the final boss's readiness test, and it has been passed. No
    // per-skill warning on top of it.
    return { open: true, label: 'THE GATE IS OPEN', colour: 'gold',
      why: 'Every gate is met. This is the one you have been training for.' };
  }
  /* YOU HAVE TO GO THERE. The server refuses a boss in a region the player is
   * not standing in — `Game.start_boss`, and the reason is written there — so
   * this says it on the row instead of letting the click earn a red toast.
   * Not `open: false`: the row stays live and the click travels, because a
   * button that names a place and then refuses to take you to it is worse than
   * no button. */
  const here = (G.state.player || {}).region;
  if (here && b.region && b.region !== here) {
    const there = (G.state.regions || []).find(r => r.id === b.region);
    return { open: true, travel: b.region, label: 'ELSEWHERE', colour: 'blue',
      why: `${b.name} is in ${there ? there.name : b.region.replace(/_/g, ' ')}. `
        + 'You are not. Walking there is the first move.' };
  }
  const skill = (G.state.skills || []).find(k => k.name === b.skill);
  const mastery = Math.round(skill ? skill.mastery : 0);
  if (mastery < BOSS_READY_MASTERY) {
    return { open: true, label: 'UNDER-PREPARED', colour: 'orange',
      why: `${b.skill.replace(/_/g, ' ')} mastery ${mastery}/${BOSS_READY_MASTERY}. `
        + 'You can fight it now; it will fight back at full strength.' };
  }
  return { open: true, label: '', colour: '',
    why: `${b.skill.replace(/_/g, ' ')} mastery ${mastery} — this is your weight class.` };
}

function showBossList(regionId) {
  offerLessons('the_keys');
  const bosses = G.state.bosses.filter(b => !regionId || b.region === regionId);
  const gates = new Map();
  // The ladder the player walked out of, if they walked out of one. Four to six
  // solves is long enough that "where was I" is a question this list has to be
  // able to answer.
  const fight = G.state.boss_fight || null;
  const list = (bosses.length ? bosses : G.state.bosses).map(b => {
    const best = b.records.filter(r => r.defeated)
      .reduce((a, r) => (a === null || r.seconds < a.seconds ? r : a), null);
    const gate = bossGate(b);
    gates.set(b.id, gate);
    /* WHAT IT IS HOLDING, named before the fight rather than after it. A boss
     * that drops a key the player only hears about on the corpse is a boss with
     * no reason to be fought twice; a key named at the door is a road on the
     * map with a monster in front of it. */
    const key = b.key;
    const open = fight && fight.boss === b.id ? fight : null;
    return `<div class="list-item ${gate.open ? '' : 'locked'}" data-boss="${b.id}">
      <span class="t">${b.cleared ? '☑ ' : gate.open ? '' : '⚿ '}${b.name.toUpperCase()}
        ${gate.label ? `<span class="tag ${gate.colour}">${gate.label}</span>` : ''}
        ${open ? `<span class="tag red">PHASE ${(open.phase | 0) + 1} / ${open.phases}
          — STILL OPEN</span>` : ''}</span>
      <span class="d">${b.taunt}<br>
      ${key ? `<span class="small" style="color:${key.colour}">⚿ ${key.name}</span>
        <span class="muted small"> — ${b.cleared ? 'taken' : 'still on it'};
        opens ${key.opens_name}</span><br>` : ''}
      <span class="muted small">${b.region.replace(/_/g, ' ')} ·
      ${b.records.length} attempt(s)${best ? ` · best ${fmtTime(best.seconds)} rank ${best.rank}` : ''}
      <br>${gate.why}</span>
      </span></div>`;
  }).join('');
  const held = G.state.keys_held | 0;
  const need = G.state.keys_required | 0;
  const m = modal(`<h2>BOSSES</h2>
    <p class="small">A boss is never a wall. Fail one and it enters its teaching phase —
    a mentor arrives, the complexity is reduced, and you climb back up.</p>
    <p class="small">Each one is <b>four to six graded solves</b>, one per phase,
    and it gets stronger at every turn — a heavier blow, a second element, a
    status it did not leave before, plate it was not wearing. Only a solved
    problem takes a phase down. Getting close moves the bar and never finishes
    it.</p>
    <p class="small"><span class="tag gold">${held} / ${need} KEYS</span>
    The Standing Portal in Python Village wants all fourteen. It opens the
    story's last room — never the practical, which is on the menu now.</p>
    ${list}<div class="actions"><button class="btn" id="m-close">CLOSE</button></div>`);
  m.querySelectorAll('[data-boss]').forEach(n => {
    n.onclick = async () => {
      const gate = gates.get(n.dataset.boss) || { open: true };
      // A locked boss says why it is locked rather than handing out a fight the
      // player cannot win and a one-line error afterwards.
      if (!gate.open) { toast(gate.label, gate.why, 'red'); return; }
      // And a boss that is simply somewhere else hands the player the map
      // rather than an error. The road is the answer to this one.
      if (gate.travel) {
        closeModal();
        toast('ELSEWHERE', gate.why, 'blue');
        // The road if one leaves from here, the map if it is further than that.
        // Same fallback `things_to_do` uses for a travel item; see line ~624.
        const road = roadsFromHere().find(e => e.to === gate.travel);
        if (road && road.passable) return takeRoad(road);
        return go('map');
      }
      closeModal();
      try {
        await showCages(n.dataset.boss);
        const payload = await api.startBoss(n.dataset.boss);
        if (payload.error) {
          toast('BOSS UNAVAILABLE', payload.message || payload.error, 'red');
          return;
        }
        enterBattle(payload);
      } catch (e) { toast('BOSS UNAVAILABLE', e.message, 'red'); }
    };
  });
  m.querySelector('#m-close').onclick = closeModal;
}

/* ---------------- panels ---------------- */

function panel(title, html) {
  // Overwriting #panel-body tears a mounted child panel out of the document
  // without telling it, so it is told first. Every panel goes through here.
  destroyChild();
  $('#panel-body').classList.remove('flush');
  $('#panel-body').scrollTop = 0;
  $('#panel-body').innerHTML = `<h2 class="pixel" style="color:var(--gold);
    font-size:15px;margin:0 0 16px">${title}</h2>${html}`;
  show('panel');
}

/* ======================================================================
 * THE ENDING, PLAYED — one clock against a script that came off the wire.
 * ======================================================================
 *
 * `ending.resolve()` hands over a scene in one of two shapes and this plays
 * both, because they were deliberately built to the same beat vocabulary:
 *
 *   PASS  a finale scene. Twenty-two beats, the index going out, the roll call
 *         forming up, a freeze at `freeze_at_ms` with the guitar hit and the
 *         title card on the same millisecond, and then the frame moving again
 *         for the coda.
 *   FAIL  a rematch scene. Eight beats, three acts, no title card and no
 *         guitar hit. IT IS NOT A GAME OVER and nothing here dresses it as
 *         one: nothing was spent, the portal is still open, and the report
 *         behind this carries the button that goes straight back down.
 *
 * The shared finale player owns the script clock, art and controls. This
 * adapter passes the authorized scene and returns to its original report.
 *
 * THE TWO HALVES. The title card is the freeze frame and it is NOT the end.
 * `the_prompt_stays` (pass) and `the_prompt_waits` (failure) are, and
 * `markCodaSeen()` fires on those two beat ids and on no others — a player who
 * walked out at the title card has seen half of this. */
let ENDING = null;

function playEndingCutscene(result, done) {
  stopEndingCutscene();
  const scene = (result || {}).cutscene;
  const run = { player: null };
  ENDING = run;
  const look = (G.state && G.state.hero) || {};
  run.player = finaleui.playScene(scene, {
    look,
    gear: look._gear || null,
    reducedMotion: !!(G.state && G.state.settings && G.state.settings.reduced_motion),
  }, () => {
    if (ENDING === run) ENDING = null;
    if (done) done();
  });
}

function stopEndingCutscene() {
  const run = ENDING;
  ENDING = null;
  if (run && run.player) run.player.stop();
}

async function paintAppearance(){
  const host=$('#appearance-picker');if(!host)return;
  let card;try{card=await api.appearance();}catch(error){host.textContent=error.message;return;}
  if(!host.isConnected)return;
  if(card.error||card.available===false){host.textContent=card.message||card.error||'Appearance selection is sealed during this run.';return;}
  host.innerHTML=`<label>Colors from your journey<select id="appearance-choice">${card.options.map(row=>
    `<option value="${uikit.esc(row.id)}" ${row.id===card.selected?'selected':''} ${row.unlocked?'':'disabled'}>${uikit.esc(row.name)}${row.unlocked?'':' · locked'}</option>`).join('')}</select></label>
    <p class="muted">These colors commemorate learning. They do not change equipment, scores or difficulty.</p>
    <details><summary>How each keepsake is earned</summary>${card.options.map(row=>
      `<p>${row.unlocked?'✓':'◇'} <b>${uikit.esc(row.name)}</b> — ${uikit.esc(row.requirement)}</p>`).join('')}</details>
    <span id="appearance-status" role="status"></span>`;
  const choice=host.querySelector('select');choice.onchange=async()=>{
    choice.disabled=true;
    try{const result=await api.appearanceSelect(choice.value);if(!host.isConnected)return;if(result.error)throw new Error(result.message||result.error);await refresh();if(host.isConnected)paintCharacter();}
    catch(error){if(host.isConnected){host.querySelector('#appearance-status').textContent=error.message;choice.value=card.selected;choice.disabled=false;}}
  };
}

/* GEAR lives in gearui.js. This hands it the state and the server calls. */
function paintCharacter() {
  destroyChild(); const host = $('#panel-body'); host.classList.add('flush'); show('panel');
  const call = async (what, fn, sound) => {
    try { const r = await fn(); if (r && r.error) { toast(what, r.message || r.error, 'red'); return false; } if (sound) audio.sfx(sound); G.regionElement = null; await refresh(); return r || true; } catch (e) { toast(what, e.message, 'red'); return false; }
  };
  paintGear(host, {
    state: () => G.state, icon: itemIcon, sfx: (n) => audio.sfx(n), classic: () => combatFrame('ready', 0, G.state.hero || {}, (G.state.hero || {})._gear),
    equip: async (id) => { const ok = await call('CANNOT WEAR THAT', () => api.equip(id), 'unlock'); if (ok) offerLessons('gear'); return ok; },
    unequip: (slot) => call('CANNOT TAKE THAT OFF', () => api.unequip(slot), 'select'),
    use: (id) => call('CANNOT USE THAT', () => api.consumable(id), 'pickup'),
    allocate: (k, n) => call('CANNOT SPEND THAT', () => api.allocate(k, n), 'levelup'),
    respec: async () => { const r = await call('THE ARMORER DECLINES', () => api.respec(), 'select'); if (r) toast('POINTS RETURNED', `${r.points} points back, for ${r.cost} gold.`, 'green'); return !!r; },
    forge: (body) => { forgePanel(body); offerLessons('the_forge'); },
    colours: (box) => { box.id = 'appearance-picker'; void paintAppearance(); },
  });
}

/* ======================================================================
 * THE FORGE — Vess's counter, and the blade panel that points at it.
 *
 * The whole loop this feature exists for is: a metal only drops in one place,
 * the only person who can work it stands in Python Village, and one object you
 * have owned since Chapter I becomes something people recognise across a room.
 * Two screens carry that. The PANEL says what you are carrying and what you are
 * working toward; the COUNTER says what it costs, what you are short of, where
 * that drops and how many fights it is.
 *
 * Everything below draws server data. There are no rules in here: the quote,
 * the shortfall, the substitution and the refusals are all forge.py's, read off
 * the payload rather than recomputed, so what the player was shown and what
 * they then paid cannot disagree.
 * ==================================================================== */

/* ---------------- the counter ---------------- */

async function showSmith() {
  let view;
  try {
    view = await api.forge();
  } catch (e) { toast('THE BENCH IS SHUT', e.message, 'red'); return; }
  drawSmith(view);
}

/* The report is where a drop is met, so it can be put on from there. */
document.addEventListener('click', async (e) => {
  const b = e.target.closest && e.target.closest('[data-wear]'); if (!b) return; b.disabled = true;
  try { const r = await api.equip(b.dataset.wear); if (r.error) { b.disabled = false; toast('CANNOT WEAR THAT', r.message || r.error, 'red'); return; } b.textContent = 'WORN'; audio.sfx('unlock'); await refresh(); } catch (err) { b.disabled = false; toast('CANNOT WEAR THAT', err.message, 'red'); }
});

/* ---------------- saves ---------------- */

/* ---------------- the final exam ---------------- */

/* ---------------- the world seed ---------------- */

/* ---------------- the map and the party ---------------- */

/* Two files draw the world layer and neither knows this shell exists, so this
 * is the whole of the contract. worldui.js is a class that takes a hooks object
 * and mounts into a node we give it; partyui.js paints whole panels instead, so
 * it borrows the chrome once and repaints #panel-body through it. Both are told
 * when they are being taken off the screen, because both keep clocks. */

function destroyChild() {
  if (!G.child) return;
  const child = G.child;
  G.child = null;
  try { child.destroy(); } catch (e) { /* a destroyed panel is still destroyed */ }
}

/* Everything worldui.js needs from the shell, so it never reaches into the
 * document for chrome that is not its own. */
function worldHooks() {
  const player = escortPlayer();
  return {
    audio,
    toast,
    say,
    onBack: () => returnToWorld(),
    /* The panel keeps its own copy of the dashboard; main.js keeps the
     * original, and there is only allowed to be one of those. */
    onRefresh: async () => { await refresh(); return G.state; },
    onTravelResponse: response => {
      if (player !== escortPlayer()) return;
      consumeEscortResponse(response, response?.region, -1);
      drainEscortNotices();
    },
    /* The player walked. The world screen is drawn from the region, so it has
     * to be told too or it keeps painting the place they left. api.travel
     * answers with the region's id; api.region answers with the whole view. */
    onRegion: (region, response) => {
      const id = typeof region === 'string' ? region : (region && region.id);
      if (id) {
        loadRegion(id);
        consumeEscortResponse(response || region, id);
      }
    },
    /* Rows the map does not own — an encounter, a boss, a shrine, unspent
     * points. doTodo already knows every action kind the server emits. */
    onAction: (action, entry) => doTodo({ ...(entry || {}), action }),
    /* A dungeon room that turned into a fight. */
    onEncounter: (payload) => enterBattle(payload),
  };
}

async function mountMap() {
  panel('THE MAP', `<p class="small muted">Regions, roads, what the world does
    next, and the dungeons under all of it.</p>
    <div id="child-host"></div>`);
  const host = $('#child-host');
  const ui = new WorldUI(worldHooks());
  G.child = ui;
  try {
    // A descent already in progress is where the player actually is. Opening
    // the overworld on top of it would be the map telling them otherwise.
    if (G.state && G.state.dungeon) await ui.mountDescent(host, G.state);
    else await ui.mountOverworld(host, G.state);
  } catch (e) {
    destroyChild();
    if (!host.isConnected) return;
    host.innerHTML = `<div class="frame" style="padding:14px">
      <div class="section-title">THE MAP WILL NOT DRAW</div>
      <p class="small">${e.message}</p>
      <p class="small muted">Everything on it is still reachable from the
      ledger; only the drawing failed.</p></div>`;
  }
}

/* partyui.js repaints #panel-body itself, so the wrapper below is also where it
 * gets re-registered as the mounted child — a screen that navigates to its own
 * sibling has just destroyed the previous mount through panel(). */
const PARTY_CHILD = { destroy: () => partyui.leave() };

function configureParty() {
  journey.configure({ G, toast, story, refresh, syncWild, currentRegion, party: () => SCREENS.party() });
  configureTutor();
  partyui.configure({
    practiceRegion: region => startNext({region}),
    panel: (title, html) => { panel(title, html); G.child = PARTY_CHILD; },
    modal,
    closeModal,
    toast,
    state: () => G.state,
    refresh: async () => { await refresh(); return G.state; },
    back: () => returnToWorld(),
    sfx: (name) => audio.sfx(name),
    grown: () => ((G.state.adventure || {}).book || {}).evolved || (G.state.adventure || {}).evolved || [],
    grow: journey.growPet,
  });
}

/* uikit's HOST, for the four modules that arrived with the world layer. Same
 * bargain partyui makes: they draw into this file's chrome rather than growing
 * their own, so one backdrop click closes every modal in the game and one
 * destroyChild() tears down whatever is mounted. */
function configureWorldScreens() {
  uikit.configure({
    panel,
    modal,
    closeModal,
    toast,
    say,
    sfx: (kind) => audio.sfx(kind),
    state: () => G.state,
    refresh: async () => { await refresh(); return G.state; },
    back: () => returnToWorld(),
    go: (id) => go(id),
    /* A screen that opened an encounter hands it straight back: main.js owns
     * the battle screen, and a module that drew one would be the second one. */
    onEncounter: (payload) => enterBattle(payload),
  });
}

/* Every world-layer screen mounts the same way. The module's paint() calls
 * HOST.panel synchronously, which is what destroys whatever was mounted before
 * it; registering the new child straight afterwards is what makes the NEXT
 * navigation tear this one down. */
function mountWorldScreen(mod, paint, ...args) {
  const pending = paint(...args);
  G.child = { destroy: () => { try { mod.leave(); } catch (e) { /* done */ } } };
  return Promise.resolve(pending).catch((e) => {
    toast('THAT PANEL WILL NOT OPEN', e.message, 'red');
  });
}

/* The tree is the party screen; its own strip carries the companions and the
 * codex. An unchosen class makes paintSkillTree hand over to the selection
 * screen, which is the screen that player needs anyway. */
async function mountParty() {
  try {
    await partyui.paintSkillTree();
  } catch (e) {
    toast('THAT PANEL WILL NOT OPEN', e.message, 'red');
  }
}

/* ---------------- the keyring ---------------- */

/* ---------------- the ledger ---------------- */

/* The index. Fifteen screens do not fit across a topbar, and a topbar that
 * tried would be a wall of eight-point capitals nobody reads twice. */
const LEDGER = [
  { id: 'practice', label: 'PRACTICE EXPEDITIONS', blurb: 'A manageable session, a coaching rehearsal, or a return to unfinished work.' },
  { id: 'journal', label: 'MY GRIMOIRE', blurb: 'Your code, reflections and delayed review evidence.' },
  { id: 'status', label: 'STATUS',
    blurb: 'Skills as evidence, readiness gates, weapons, achievements.' },
  { id: 'character', label: 'GEAR & BUILD',
    blurb: 'What you are wearing, what it does, and the points you have not spent.' },
  { id: 'grimoire', label: 'PATTERN GRIMOIRE',
    blurb: 'Cards earned by demonstrated use, and the ones still unearned.' },
  { id: 'saves', label: 'SAVES',
    blurb: 'Sixteen slots, the autosaves, and one undo.' },
  { id: 'repos', label: 'MINI-REPO BATTLES',
    blurb: 'Somebody else\u2019s codebase, its own tests, and a clock.' },
  { id: 'exam', label: 'THE PRACTICAL TEST',
    blurb: 'The fourteen-rung ladder, and the exam at the top of it.' },
  { id: 'interview', label: 'TIMED PRACTICAL MODE',
    blurb: 'A measured run. Nothing is taught while it is running.' },
  { id: 'seed', label: 'THIS WORLD',
    blurb: 'The shareable world code, and the ground under it.' },
  { id: 'settings', label: 'SETTINGS',
    blurb: 'Audio, accessibility, the sandbox, and your history.' },
  { id: 'town', label: 'THE TOWN SQUARE',
    blurb: 'The Mender, the smith, the shelf, and the assayer with her trials.' },
  { id: 'board', label: 'NOTICE BOARD', blurb: 'Three jobs a day, your nemesis, and Kestrel.' },
  { id: 'saga', label: 'THE STORY SO FAR', blurb: 'Everything anybody has told you, in full. Watch any of it again.' },
  { id: 'codex', label: 'THE CODEX', blurb: 'Every creature you have met, and what you know about it.' },
  { id: 'feats', label: 'FEATS & TITLES', blurb: 'Odd things worth doing, and what to call yourself after.' },
  { id: 'hunt', label: 'THE HUNT',
    blurb: 'What roams this region, what it examines, and how long it would take.' },
  { id: 'sage', label: 'THE ONE WHO SITS HERE',
    blurb: 'Sixteen hidden teachers, found by having done the work.' },
  { id: 'arts', label: 'THE SECRET ARTS',
    blurb: 'Lines of Python nobody sells you. Sixteen for your discipline.' },
  { id: 'regalia', label: 'REGALIA',
    blurb: 'Objects that buy a companion more help, and never deeper help.' },
  { id: 'sanctuaries', label: 'THE HIDDEN HEALERS',
    blurb: 'Seventeen of them, found by being hurt in the right place.' },
  { id: 'keys', label: 'THE KEYRING',
    blurb: 'Fourteen keys, the roads they open, and the door that counts them.' },
  { id: 'rollcall', label: 'THE ROLL CALL',
    blurb: 'Who each boss took, who walked out, and who is still held.' },
  { id: 'finale', label: 'THE LAST SCENE',
    blurb: 'Staged after the practical is scored, and never before.' },
];

/* The eleven modules, each in one line, each pointing at the screen that owns
 * it. The map and the party are written elsewhere and may not have landed; this
 * strip reads their dashboard keys directly, so nothing behind them is ever
 * invisible — only less interactive than it will be. */
function worldLayerHtml() {
  const s = G.state;
  const w = s.world || {};
  const events = (w.events || {}).upcoming || [];
  const dungeon = s.dungeon;
  const cls = s.class;
  const pets = s.pets || [];
  const found = pets.filter(p => p.found);
  const active = pets.filter(p => p.active);
  const relics = (s.legendaries || {}).owned || [];
  const hand = (s.legendaries || {}).hand || {};
  const exam = s.exam || {};
  const climbed = (s.cleared_bosses || []).length;

  const line = (screen, label, text) =>
    `<div class="list-item" data-ledger="${screen}" style="padding:8px 10px">
      <span class="t">${label}</span><span class="d">${text}</span></div>`;

  return [
    line('map', 'THE MAP',
      `${(w.reachable || []).length} region(s) in reach from ${
        (w.nodes || []).find(n => n.here) ? (w.nodes.find(n => n.here).name) : 'here'}
       · ${(w.open_routes || []).length} road(s) open · sky ${w.sky || '—'}
       · ${w.restored || 0} place(s) restored`),
    line('map', 'WHAT THE WORLD DOES NEXT',
      events.length
        ? `${events[0].title} — ${events[0].requirement} (${events[0].percent}%)`
        : 'Nothing is queued. The map is waiting on you, not the other way round.'),
    line('map', 'THE DESCENT',
      // `rooms` and `visited` are counts, and `rule` is the rule's key; the
      // sentence a player can read is `note`.
      dungeon
        ? `${dungeon.name} — ${dungeon.visited}/${dungeon.rooms} rooms seen,
           depth ${dungeon.depth || 0}. ${dungeon.note || ''}`
        : `No run open. ${(s.dungeons || []).length} dungeon(s) in this region.`),
    line('party', 'YOUR CLASS',
      cls
        ? `${(cls.class || {}).name || '—'} — ${cls.spent} of ${
             cls.spent + cls.points} point(s) spent, ${cls.respecs} respec(s) taken.${
             cls.dual_open && !cls.dual ? ' A second discipline is open.' : ''}`
        : `Unchosen. ${(s.class_selection || []).length} to pick from, and the
           tree does not open until you do.`),
    line('party', 'COMPANIONS',
      `${found.length}/${pets.length} found${active.length
        ? ` · ${active.map(p => p.name).join(' and ')} walking with you` : ''}.
       ${(s.pet_hints || []).length
         ? `${s.pet_hints[0].name} is out there: ${s.pet_hints[0].how}` : ''}`),
    line('party', 'RELICS',
      `${relics.length}/22 held.${hand.uses
        ? ` The Obliging Hand has been used ${hand.uses} time(s), on ${
            hand.skills_touched} skill(s).`
        : ' The Obliging Hand has not been used.'}`),
    line('exam', 'THE LADDER',
      `${climbed}/${(exam.ladder || []).length} rung(s) climbed ·
       ${(exam.format || {}).label || 'The Practical Test'} waits at the top`),
    line('seed', 'THIS WORLD', `${s.seed} — the code anyone can type to stand here.`),
  ].join('');
}

function paintTransferCard() {
  const host = $('#transfer-card');
  if (!host) return;
  api.transfer().then((t) => {
    if (!t || !$('#transfer-card')) return;          // panel closed while we read
    if (t.error) { host.innerHTML = ''; return; }
    // The band matters more than the number. A percentage built from four
    // attempts is not a percentage, so when it is not measurable yet we print
    // the sentence instead and say what would make it measurable.
    const head = t.measured
      ? `<div class="section-title">TRANSFER READINESS
           <span style="color:var(--gold)">${t.score}%</span>
           <span class="small muted">${t.band.text} at ${t.band.confidence} · n=${t.sample}</span>
         </div>`
      : `<div class="section-title">TRANSFER READINESS
           <span class="small muted">not yet measurable</span></div>`;
    const skills = (t.by_skill || []).slice(0, 6).map(r =>
      `<div class="row" style="gap:10px">
         <span class="nm" style="width:150px">${r.skill}</span>
         <span class="n" style="width:52px;text-align:right">${
           r.score === null || r.score === undefined ? '—' : r.score + '%'}</span>
         <span class="small muted">n=${r.sample}</span>
       </div>`).join('');
    host.innerHTML = head
      + `<p class="small" style="margin:8px 0">${t.note}</p>`
      + (t.verdict ? `<p class="small" style="color:var(--violet)">${t.verdict}</p>` : '')
      + (skills ? `<div style="margin-top:10px">${skills}</div>` : '')
      + `<p class="small muted" style="margin-top:10px">
           ${t.remaining} unfamiliar hold-out problem(s) left of ${t.holdout_total}.
           Nothing in Adventure Mode can move this number, which is the point of it.
         </p>`;
  }).catch(() => { host.innerHTML = ''; });
}

function paintLedger() {
  const s = G.state;
  const board = s.quests || {};
  const counts = board.counts || {};
  const facts = {
    status: `readiness ${s.readiness.overall}% · ${s.readiness.gates_passed}/${s.readiness.gates_total} gates`,
    character: `${(s.loadout.inventory || []).length} items · ${s.unspent_points} unspent`,
    grimoire: `${(s.grimoire || []).length} card(s)`,
    saves: 'sixteen slots',
    repos: `${((s.mini_repos || {}).cleared || []).length}/${
      ((s.mini_repos || {}).repos || []).length} handed back green`,
    exam: `${(s.cleared_bosses || []).length}/14 rungs climbed`,
    interview: `profile ${s.player.profile === 'GENERAL_SWE' ? 'GENERAL PYTHON' : s.player.profile.replace(/_/g, ' ')}`,
    seed: s.seed || '',
    settings: `${s.playtime || ''} played`,
    town: `${s.player.gold} gold in the purse`,
    hunt: 'seventeen apexes, one to a region',
    sage: 'sixteen sanctums, ninety-six arts',
    arts: 'earned, never bought',
    regalia: 'twenty-four objects',
    sanctuaries: 'free, and they find you',
    keys: 'fourteen bosses, fourteen roads, one door',
    rollcall: 'twenty-five names',
    finale: 'sixteen beats and a freeze frame',
  };
  panel('WHAT TO DO NEXT', `
    <div id="ledger-todo"></div>
    <div id="transfer-card" class="frame" style="margin:16px 0;padding:16px">
      <div class="section-title">TRANSFER READINESS</div>
      <p class="small muted">reading the hold-out…</p>
    </div>
    <div class="frame" style="padding:14px;margin-top:12px">
      <div class="section-title">AROUND YOU</div>
      ${worldLayerHtml()}
    </div>
    <h3 class="section-title" style="margin-top:20px">EVERY DOOR</h3>
    <div class="grid2">
      ${LEDGER.map(item => `<div class="list-item" data-ledger="${item.id}">
        <span class="t">${item.label}</span>
        <span class="d">${item.blurb}<br>
          <span class="muted small">${facts[item.id] || ''}</span></span>
      </div>`).join('')}
    </div>`);
  document.querySelectorAll('[data-ledger]').forEach(n => {
    n.onclick = () => go(n.dataset.ledger);
  });
  const todo = $('#ledger-todo');
  for (const item of (s.todo || [])) {
    const row = el('div', 'list-item',
      `<span class="t">${TODO_ICON[item.kind] || '·'} ${item.title}</span>
       <span class="d">${item.why}<br>
         <span class="muted small">${item.region_name || ''}</span></span>`);
    row.onclick = () => doTodo(item);
    todo.appendChild(row);
  }
}

/* ---------------- nav + boot ---------------- */

/* Every screen in the game, by name. The topbar carries five of them and the
 * ledger carries the rest; both arrive here, so there is exactly one place that
 * knows how to open anything. */
/* What adventureui.js is lent. */
const ADV = { place: (id) => (G.state.regions.find(r => r.id === id) || {}).name || '', replay: (e) => story(stage.beatScene({ ...e, objective: '' }, { mentors: G.world.mentors, here: e.region })), mend: (m) => { const o = G.overworld, r = o.region, p = { x: o.player.x, y: o.player.y }; (o.mended ||= new Set()).add(r.id); o.load(r, o.tier, p); syncWild(); o.solvedNodes = new Set(JSON.parse(localStorage.getItem('gauntlet-nodes-' + r.id) || '[]')); void markWorld(); setTimeout(() => o.react('cache', { x: m.x + 1 + m.run / 2, y: m.y }), 400); }, panel, toast, modal, closeModal: () => closeModal(), sfx: (n) => audio.sfx(n), refresh: () => refresh(), state: () => G.state || {}, region: () => currentRegion().id, react: (k, m) => G.overworld.react(k, m),
  face: (key, size) => { const im = stage.storyReady() && portraitHD(key, 192); if (!im) return null; const c = el('canvas'); c.width = c.height = 192; c.style.cssText = `width:${size}px;height:${size}px`; c.getContext('2d').drawImage(im, 0, 0); return c; },
  rival: async () => { const p = await api.adventure('rival'); if (p.error) { toast('NOT YET', p.message || p.error); return; } enterBattle(p, { creature: 'kestrel' }); } };
const SCREENS = {
  saga: () => adventureui.paintSaga(ADV),
  codex: () => adventureui.paintCodex(ADV),
  board: () => adventureui.paintBoard(ADV),
  feats: () => adventureui.paintFeats(ADV),
  practice: () => mountWorldScreen(learningui, learningui.paintPractice),
  journal: () => mountWorldScreen(learningui, learningui.paintJournal),
  world: () => returnToWorld(),
  quests: paintQuests,
  map: mountMap,
  party: mountParty,
  character: paintCharacter,
  ledger: () => { paintLedger(); paintTransferCard(); },
  status: paintStatus,
  grimoire: paintGrimoire,
  interview: paintInterview,
  settings: paintSettings,
  saves: paintSaves,
  exam: paintExam,
  seed: paintSeed,
  repos: paintRepos,
  // -- the world layer ---------------------------------------------------
  town: () => mountWorldScreen(townui, townui.paintTown),
  hunt: () => mountWorldScreen(huntui, huntui.paintHunt, currentRegion().id),
  sage: () => mountWorldScreen(legendui, legendui.paintSage, currentRegion().id),
  arts: () => mountWorldScreen(legendui, legendui.paintArts),
  regalia: () => mountWorldScreen(legendui, legendui.paintRegalia),
  sanctuaries: () => mountWorldScreen(legendui, legendui.paintSanctuaries),
  keys: paintKeyring,
  rollcall: () => mountWorldScreen(legendui, legendui.paintRollCall),
  finale: () => mountWorldScreen(finaleui, finaleui.paintFinaleCard),
};

/* ======================================================================
 * THE DOOR IS THE SCREEN TRANSITION
 * ======================================================================
 *
 * This game has no walk-through-a-doorway animation; it cuts. So the cut IS
 * the door, and the only thing that can say a door happened is the sound —
 * which is exactly why audio.door() exists and takes `closing`. A player who
 * clicks TOWN hears a door open, and the one who clicks away hears it shut
 * behind them.
 *
 * FIVE SCREENS, not fifteen. `arts`, `regalia`, `rollcall` and the rest are
 * reference pages — reading a list is not walking into a building, and a door
 * on every panel would turn the one signal that means "you have gone somewhere"
 * into chrome. The five below are PLACES: a square with five people standing on
 * it, a sage's hall, a hunter's board, a workshop, and two doors heavy enough
 * that the game has already built a screen about opening them.
 */
const INTERIOR = Object.freeze({
  town:  { heavy: false },
  sage:  { heavy: false },
  hunt:  { heavy: false },
  repos: { heavy: false },
  keys:  { heavy: true },   // fourteen bosses, fourteen roads, ONE DOOR
  exam:  { heavy: true },   // and the one you need all fourteen for
});

/** Shut whatever the player is standing in. Idempotent: G.interior is the one
 *  record of where they are, so a door can never close twice or hang open. */
function closeInterior() {
  const id = G.interior;
  if (!id) return false;
  G.interior = null;
  audio.door(true, { heavy: !!(INTERIOR[id] || {}).heavy });
  return true;
}

function openInterior(id) {
  const spec = INTERIOR[id];
  if (G.interior === id) return false;
  closeInterior();
  if (!spec) return false;
  G.interior = id;
  audio.door(false, { heavy: !!spec.heavy });
  if (spec.heavy) screenShake(SHAKE.door);
  return true;
}

function railNow() {
  if (G.screen !== 'panel') return; const s = G.state || {}, art = graphics.hd ? `url(/art/hd/${currentRegion().id}.webp)` : 'none'; $('#screen-panel').style.setProperty('--menu-art', art);
  paintRail($('#menu-rail'), G.menu, go, { character: unseen(s) || (s.unspent_points || 0), quests: ((s.quests || {}).counts || {}).ready || 0 });
}
function go(id) {
  audio.resume();
  /* THE BAR IS NOT A BACK DOOR. Every one of these used to walk straight out of
   * a fight, which made the RETREAT button decoration. */
  if (G.screen === 'battle' && !G.fightOver && G.encounter && G.encounter.mode !== 'interview' && !G.incant && !G.repo) { audio.sfx('miss'); toast('YOU ARE IN A FIGHT', 'Finish it, or retreat.', ''); return; }
  audio.sfx('select');
  if (id !== 'world') openInterior(id);
  const open = SCREENS[id];
  if (!open) { toast('NO SUCH SCREEN', `There is no screen called ${id}.`, 'red'); return; }
  if (id === 'world') { open(); return; }
  // Every panel reads G.state, so every panel gets a fresh one first. A failed
  // read has already said so out loud and left the last state in place.
  G.menu = id;
  refresh().then(() => open()).then(() => railNow())
    .catch((e) => toast('THAT PANEL WILL NOT OPEN', e.message, 'red'));
}

/* The bar. Seven flat buttons was already crowded and the world layer would
 * have made it fifteen; five doors and an index is the same reach with a third
 * of the noise, and the index is a screen that can say what each door is for. */
const NAV = [
  { id: 'world', label: 'WORLD' },
  // The town is the loop. It is on the bar rather than in the index because a
  // player comes back to it between every second fight, and a door you use
  // that often should not be two clicks deep.
  { id: 'town', label: 'TOWN' },
  { id: 'practice', label: 'PRACTICE' },
  { id: 'quests', label: 'QUESTS' },
  { id: 'map', label: 'MAP' },
  { id: 'party', label: 'PARTY' },
  { id: 'character', label: 'GEAR', pip: true },
  { id: 'ledger', label: '☰ MENU' },
];

function buildNav() {
  const bar = document.querySelector('#topbar .nav');
  if (!bar) return;
  bar.innerHTML = '';
  for (const entry of NAV) {
    const b = el('button', 'btn small', entry.label);
    b.dataset.nav = entry.id;
    if (entry.pip) {
      // The unspent-point pip is painted by paintVitals, which looks it up by id.
      const pip = el('span', '', ' ●');
      pip.id = 'points-pip';
      pip.style.cssText = 'display:none;color:var(--gold-hi)';
      b.appendChild(pip);
    }
    b.onclick = () => go(entry.id);
    bar.appendChild(b);
  }
}

buildNav();
menuStyle();

window.addEventListener('keydown', (e) => {
  // A key aimed at the chrome rather than at a field. focusEditor() waits these
  // out before it takes the caret, so the tail of a SPACE-tap through a mentor
  // speech never lands in the player's code.
  if (e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'INPUT') {
    G.lastChromeKey = Date.now();
  }
  if (/^(TEXTAREA|SELECT)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && !/^(checkbox|radio|range|button)$/.test(e.target.type))) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (G.mcq && G.screen === 'battle' && /^[1-9]$/.test(e.key) && !document.querySelector('#modal-bg.show,#dialogue.show')) {
    const c = document.querySelectorAll('#mcq-choices .answer-choice')[e.key - 1]; if (c && !c.disabled) { e.preventDefault(); c.click(); } return;
  }
  if (e.key === 'n' && G.screen === 'world') startNext();
  if (e.key === 'f' && G.screen === 'world') searchHere();
  const hadOverlay = !!document.querySelector('#modal-bg.show,#dialogue.show,.story-layer');
  if (e.key === 'Escape' && !G.modalLocked) {
    if ($('#modal-bg').classList.contains('show')) closeModal();
    // Skipping a speech ends it properly, so whatever was waiting on it still runs.
    if ($('#dialogue').classList.contains('show')) { G.dialogueQueue = []; advanceDialogue(); }
  }
  if (e.key === 'Escape' && G.screen === 'panel' && !G.modalLocked && !hadOverlay) { go('world'); return; }
  if ((e.key === ' ' || (e.key === 'Enter' && G.screen !== 'world')) && $('#dialogue').classList.contains('show')) {
    e.preventDefault(); advanceDialogue();
  }
});

/* The ring and the lit caption are one signal with the caret, so they are
 * driven by focus rather than by a click: tabbing in counts, and so does the
 * automatic focus an encounter does when it opens. */
(() => {
  const host = $('#editor-host');
  const pane = $('#editor-pane');
  if (!host || !pane) return;
  host.addEventListener('focusin', () => pane.classList.add('typing'));
  host.addEventListener('focusout', () => pane.classList.remove('typing'));
  // The caption names the box below it, so clicking the caption should put the
  // caret in the box. A label that says "write here" and does nothing when
  // pressed is a label a player stops believing.
  const caption = $('#editor-caption');
  /* GATED THE SAME WAY THE AUTOMATIC HANDOFF IS GATED. The caption is visible
   * and clickable while a dialogue is up — at 1600x1000 it sits at y=690 and
   * the dialogue box at y=868 — so an unconditional focus() here put the caret
   * in the textarea mid-taunt, and the global key handler stands down for a
   * focused TEXTAREA: the dialogue could no longer be advanced with SPACE, and
   * both spaces were typed into the player's code. editorIsLive() already knows
   * that an open modal and an open dialogue own the screen. */
  if (caption) {
    /* A deliberate "put the caret there": nothing is talking over the screen
     * (editorIsLive says so), so there is no tail of chrome keys to guard
     * against and no reason to disturb what was selected. */
    caption.addEventListener('click', () => {
      if (editorIsLive()) focusEditor({ keepSelection: true, guard: false });
    });
  }
})();

window.addEventListener('resize', () => {
  if (G.title) G.title.resize();
  if (G.overworld) G.overworld.resize();
  // The whole-number scale the stage can afford is a function of the viewport,
  // so it is re-decided here rather than once at the start of the fight.
  if (G.screen === 'battle') fitBattleStage();
  // The wash is positioned in pixels against the stage, so it moves when the
  // stage does.
  if (G.alarmNode) paintAlarm();
  if (G.viz && G.vizCanvas && G.vizCanvas.isConnected) G.viz.render();
});

document.addEventListener('click', () => audio.resume(), { once: true });

async function intro() {
  const check = await api.sandboxCheck();
  if (!check.network_blocked) {
    toast('SANDBOX NOTICE',
      'Network isolation could not be verified on this machine. Code still runs '
      + 'under CPU, memory and wall-clock limits.', 'red');
  }
  modal(`<h2 style="color:var(--gold-hi)">PYTHON CODING GAUNTLET LEGEND</h2>
    <p class="pixel" style="color:var(--violet);font-size:11px">THE ALGORITHM REALMS</p>
    <p style="line-height:1.9">The ancient <b style="color:var(--gold)">Source</b> once
    governed the realm. It was shattered by <b style="color:var(--red)">the Null
    King</b>, and its fragments became the fundamental patterns of computation.</p>
    <p style="line-height:1.9">You are <b style="color:var(--gold)">the Security
    Architect</b>. Your judgement is already sharp. Your defences already hold. But
    the Source cannot be restored without mastering the old language:
    <b style="color:var(--green)">Python</b>.</p>
    <p style="line-height:1.9">Sixteen regions. Fourteen bosses. Every failure opens a
    path, never a wall. Break your armour and you repair it by debugging real code.</p>
    <p class="small muted">Adventure Mode teaches. Timed Practical Mode measures.
    They are never confused.</p>
    <div class="actions">
      <button class="btn primary" id="intro-go">ENTER PYTHON VILLAGE</button>
    </div>`, { wide: true });
  $('#intro-go').onclick = () => {
    audio.resume();
    audio.sfx('unlock');
    if (!G.state.build) { chooseBuild(); return; }
    closeModal();
    const mentor = G.world.mentors.byte;
    say(mentor.name, [
      mentor.greeting,
      'You read code well. You reason about systems well. What you do not yet do is '
      + 'produce Python quickly from a blank screen.',
      'So that is what we train. Walk east. Step on anything that moves.',
      'Press SPACE to talk, N for whatever the engine thinks you most need next.',
    ], mentor.sprite);
  };
}

function chooseBuild() {
  const lo = G.state.loadout;
  const cards = Object.entries(lo.builds).map(([id, spec]) => `
    <button type="button" class="list-item" data-build="${id}">
      <span class="t">${spec.name.toUpperCase()}</span>
      <span class="d">${spec.blurb}<br>
      <span class="muted small">Starts with ${Object.entries(spec.starting)
        .filter(([, v]) => v >= 3).map(([k, v]) => `${k} ${v}`).join(', ')}
        · favours the ${lo.sets[spec.set].name}</span></span>
    </button>`).join('');
  const m = modal(`<h2>CHOOSE YOUR PATH</h2>
    <p>Three ways to fight. None of them writes Python for you — they change what a
    fight <i>costs</i> you, and what it pays. You can pay the Armorer to change your
    mind later.</p>
    ${cards}
    <p class="small muted">Every one of these is disabled inside Timed Practical Mode.</p>`);
  m.querySelectorAll('[data-build]').forEach(node => {
    node.onclick = async () => {
      let r;
      try {
        r = await api.chooseBuild(node.dataset.build);
      } catch (e) { toast('CANNOT CHOOSE', e.message, 'red'); return; }
      if (r.error) { toast('CANNOT CHOOSE', r.error, 'red'); return; }
      audio.sfx('levelup');
      await refresh();
      closeModal();
      toast(r.build.name.toUpperCase(),
        'Starting gear equipped. Check GEAR to spend your first points.', 'gold');
      loadRegion(G.state.player.region);
      offerLessons('the_square');
      const mentor = G.world.mentors.byte;
      say(mentor.name, [
        mentor.greeting,
        'You read code well. You reason about systems well. What you do not yet do is '
        + 'produce Python quickly from a blank screen.',
        'So that is what we train. Walk east. Step on anything that moves.',
        'In a fight, open TACTICS before you write. Enemies guard specific boundaries — '
        + 'empty inputs, duplicates, negatives. PROBE one and you expose it.',
        'Expose a weakness, and when your solution passes that hidden trial it strikes '
        + 'critically: more XP, better loot. That is how you fight here — by predicting '
        + 'how code breaks.',
        'Press SPACE to talk, N for whatever I think you most need next, F to search '
        + 'for what the map does not show.',
      ], mentor.sprite);
    };
  });
}

async function boot() {
  try {
    await api.ping();
  } catch (e) {
    document.body.classList.remove('titling');
    document.body.innerHTML = `<div style="padding:40px;font-family:monospace;color:#e8c37d">
      Could not reach the local game server.<br><br>${e.message}</div>`;
    return;
  }
  G.world = await api.world();
  await refresh();
  // The wheel, once. It is the rulebook — element names, status durations, what
  // cures what, which hazard a region wears, the potion catalogue — and it does
  // not change while the server is up. Soft, and the HUD degrades to ids
  // instead of names if it never lands: a codex that failed to fetch is not a
  // reason to refuse to draw a fight.
  api.wheel().then((w) => { if (w && !w.error) G.wheel = w; })
    .catch(() => { /* the HUD reads ids instead of names */ });

  // partyui.js paints through the shell's own chrome — one modal node, one
  // toast rail, one panel body. Handed over once, before any door can open.
  configureParty();
  configureWorldScreens();

  // Optional: prefer recorded audio where it exists. Absent samples are the
  // normal case and the rig synthesises everything instead.
  audio.loadSamples('/audio/').then((report) => {
    if (report && report.loaded) {
      toast('SAMPLES LOADED', `${report.loaded} licence-clear sample(s) in use.`, 'green');
    }
    if (report && report.refused && report.refused.length) {
      toast('SAMPLES REFUSED', report.refused[0], 'red');
    }
  }).catch(() => { /* synthesis covers it */ });

  G.overworld = new Overworld($('#world-canvas'));
  // The overworld reads the companion out of the state we already hold, the
  // same way partyui.js reads it — no second fetch, and no knowledge of pets
  // in this file, so the pets rewrite lands without touching the shell.
  //
  // The apex rides on the same object. huntui.stateFor MUTATES it rather than
  // spreading it into a new one, because this function is called every frame by
  // two different consumers and a fresh object per frame in that path is the
  // one thing overworld.js's budget is written to avoid.
  G.overworld.stateSource = () => huntui.stateFor(G.state);
  G.overworld.onEnter = onNodeEnter;
  const W = G.overworld.wild;
  W.allowed = () => G.screen === 'world' && !G.state?.run_open && !document.querySelector('#dialogue.show,#modal-bg.show,.story-layer,body.titling');
  W.onMeet = (m) => { G.overworld.react('fight', m); onNodeEnter(m); };
  W.onVent = (el) => { audio.sfx(el === 'COLD' ? 'ice_crack' : 'hit'); if (!G.vented) { G.vented = true; toast('MIND THE GROUND', 'It rings before it goes. Being caught slows you down for a moment.', 'red'); } };
  W.onSpot = (m, key, row, quiet) => { try { audio.warCry(key, { family: row.element, tier: m.kind === 'elite' ? 'BOSS' : '', power: quiet ? .45 : .8 }); } catch (e) { /* silent */ } };
  G.overworld.onSmash = async () => { audio.sfx('hit'); const r = await api.adventure('smash'); if (r.gold) { G.state.player.gold += r.gold; toast('GOLD', `${r.gold} in the wreckage.`, 'gold'); } };
  adventureui.adventureStyle(); let tagAt = 0; const tagLoop = () => { if (G.screen === 'world') { W.paintTags($('#wild-tags')); if (++tagAt % 12 === 0) paintMinimap($('#minimap'), G.overworld, W); } requestAnimationFrame(tagLoop); }; tagLoop();
  G.overworld.onEscortCaption = showEscortCaption;
  /* THE SHAKE, HANDED TO A FILE THAT IS OWNED ELSEWHERE.
   *
   * web/js/overworld.js belongs to the pass building the zones — the ice, the
   * lava, the footsteps — and it does not import fx.js. Rather than making that
   * pass add an import to take a screen shake, the shake is hung on the
   * instance here, next to onEnter and onApexContact, which is how everything
   * else this file lends the overworld is lent. The call over there is one
   * guarded line and nothing has to be re-derived:
   *
   *     this.shake && this.shake(9);        // lava diverted, on the same frame
   *     this.shake && this.shake(4);        // a slide ending against something
   *
   * fx.screenShake honours the reduced-motion setting itself and returns false
   * rather than throwing when there is nothing to shake, so the guard above is
   * for the field being absent, never for the call failing. */
  G.overworld.shake = (mag, opts) => screenShake(mag, opts);
  G.overworld.SHAKE = SHAKE;
  /* The canvas draws the telegraph wordlessly, which is deliberate; this is the
   * words, on the region card, where a number belongs. */
  G.overworld.onApexStage = (stage, info) => {
    huntui.onStage(stage, info);
    // A creature that has just gone quiet is worth one line, because the
    // player is owed the end of a thing that started with twenty seconds of
    // warning. DORMANT on arrival is not news, so it is latched.
    if ((stage === 'DORMANT' || stage === 'SPENT') && G._apexWasUp) {
      G._apexWasUp = false;
      toast('IT LOSES THE TRAIL', 'Whatever that was, it is not following you '
        + 'any more.', '');
    } else if (stage === 'TRACKING' || stage === 'CLOSING') {
      G._apexWasUp = true;
    }
  };
  G.overworld.onApexContact = (info) => huntui.onContact(info);
  // A fight that was open when the page was closed. The server still holds the
  // fight block, so the banner has to come back with it or the player is in a
  // fight the interface has quietly forgotten about.
  huntui.restore();
  // Click the animal, the animal answers. Every species has its own voice and
  // a legendary sounds like what it grew into.
  G.overworld.onCompanionClick = (c) => {
    if (!c) return;
    audio.resume();
    const spoke = audio.petSound(c.animal, { tier: c.tier, dead: c.dead });
    if (spoke && c.line) toast(String(c.name || c.animal).toUpperCase(), c.line, 'violet');
  };
  /* The field has run off the end of the strip it holds and is asking for a
   * fresher one. refresh() rebinds the overworld to the new record and
   * republishes it — see the block at `G.state = next` — so this is only the
   * trigger; the id guard is belt and braces against a refresh that arrives
   * after the player has already walked through a door. Overworld._pollSky()
   * asks once per exhausted strip and not once every two seconds. */
  G.overworld.onSkyStale = async () => {
    await refresh();
    const here = currentRegion();
    if (here && G.overworld.region && here.id === G.overworld.region.id) {
      G.overworld.region = here;
    }
  };
  G.overworld.onMove = saveFieldMove;
  loadRegion(G.state.player.region);
  show('world');
  G.overworld.start();

  // deep links: #world drops straight into the overworld, #problem/<id> into
  // an encounter. Both skip the title screen.
  if ((location.hash || '') === '#world') {
    document.body.classList.remove('titling');
    if (!G.state.build) await api.chooseBuild('ANALYST').catch(() => {});
    await refresh();
    loadRegion(G.state.player.region);
    show('world');
    G.overworld.start();
    return;
  }
  const deep = /^#problem\/(.+)$/.exec(location.hash || '');
  if (deep) {
    document.body.classList.remove('titling');
    if (!G.state.build) await api.chooseBuild('ANALYST').catch(() => {});
    await refresh();
    startProblem(decodeURIComponent(deep[1]));
    return;
  }

  // #repo/<id> drops straight into a Mini-Repo, and #repos onto the board.
  // Same purpose as #problem/<id>: linking somebody to the thing you are
  // talking about, and reaching a screen from a tool that cannot click.
  const repoLink = /^#repo\/([a-z0-9_-]+)$/.exec(location.hash || '');
  if (repoLink || (location.hash || '') === '#repos') {
    document.body.classList.remove('titling');
    if (!G.state.build) await api.chooseBuild('ANALYST').catch(() => {});
    await refresh();
    if (repoLink) await startRepo(repoLink[1]);
    else go('repos');
    return;
  }

  // #panel/<nav> opens any top-level screen directly. Useful for linking
  // someone to the thing you are talking about, and it is the only way to
  // reach a screen from a capture tool, which cannot click a nav button.
  const panel = /^#panel\/([a-z-]+)$/.exec(location.hash || '');
  if (panel) {
    const target = document.querySelector(`[data-nav="${panel[1]}"]`);
    if (target) {
      document.body.classList.remove('titling');
      if (!G.state.build) await api.chooseBuild('ANALYST').catch(() => {});
      await refresh();
      target.click();
      return;
    }
  }

  showTitle();
}

/* ---------------- title screen ---------------- */

function showTitle() {
  document.body.classList.add('titling');
  // The title screen gets its own track. Autoplay is usually blocked before the
  // first gesture, so audio.resume() retries this on the first click or key.
  audio.play('title');
  const started = !!(G.state.build && G.state.stats.encounters);
  G.title = new TitleScreen($('#title-canvas'), {
    hasSave: started,
    reducedMotion: !!G.state.settings.reduced_motion,
    onSelect: (id) => {
      audio.resume();
      if (id === 'move') { audio.sfx('select'); return; }
      audio.sfx('unlock');
      if (id === 'settings') { leaveTitle(); paintSettings(); return; }
      if (id === 'about') { showAbout(); return; }
      if (id === 'continue') {
        leaveTitle();
        // CONTINUE is how a returning player gets back in, and the trial only
        // ever fired from NEW GAME. An unfinished placement is offered here too.
        if (!G.state.diagnostic_done) setTimeout(runDiagnostic, 560);
        return;
      }
      leaveTitle();
      beginNewRun();
    },
  });
  G.title.resize();
  G.title.start();
  /* `audio.play('town')` used to be here, and it was cancelling the title's own
   * track five lines after the comment above promised it. audio.play() is one
   * music channel with a crossfade — a second call REPLACES the first, it does
   * not layer — so the dedicated title recording
   * (nickpanek-80s-style-surf-thrash-instrumental) was fetched and aborted on
   * every single boot, and what a player actually heard on the title screen was
   * the overworld track, which is what `town` aliases to. Measured in a browser
   * before and after: boot requested three music files and aborted two of them
   * with net::ERR_ABORTED; it now requests one and aborts none. The region's
   * track is started by leaveTitle(), which is where it belongs. */
}

function leaveTitle() {
  const layer = $('#title-layer');
  layer.classList.add('fading');
  setTimeout(() => {
    document.body.classList.remove('titling');
    layer.classList.remove('fading');
    if (G.title) { G.title.destroy(); G.title = null; }
    // Only if the world is what is behind the title: a resumed fight is not, and
    // a world running under it takes SPACE and the arrows out of the answer box.
    if (G.overworld) { G.overworld.resize(); if (G.screen === 'world') G.overworld.start(); }
    const region = currentRegion();
    audio.play(journey.placeMusic(region));
  }, 520);
}

function showAbout() {
  modal(`<h2>PYTHON CODING GAUNTLET LEGEND</h2>
    <p class="pixel" style="color:var(--violet);font-size:11px">THE ALGORITHM REALMS</p>
    <p>A 16-bit RPG whose combat system is a Python learning system.
    Adventure Mode teaches. Timed Practical Mode measures. They are never confused.</p>
    <p class="small muted">Everything here — art, music, text, problems — is original
    to this project. No third-party game assets are used. Problems drawn from publicly
    reported coding exercise patterns retain their provenance labels.</p>
    <p class="small muted">Your code runs locally under a sandbox that denies network
    access and enforces CPU, memory and wall-clock limits. Nothing leaves this machine.</p>
    <div class="actions"><button class="btn primary" id="about-back">BACK</button></div>`);
  $('#about-back').onclick = closeModal;
}

async function beginNewRun() {
  if (!G.state.diagnostic_done) { runDiagnostic(); return; }
  if (!G.state.build) { chooseBuild(); return; }
  const due = G.state.retests_due.length;
  if (due) {
    toast('RETESTS DUE', `${due} pattern${due > 1 ? 's' : ''} waiting to be proved `
      + 'again — in disguise.', 'violet');
  }
}

boot();

export {
  $, ADV, CLUTCH_DIFFICULTY, G, REPO_HEADLINE, capSealed, chooseBuild, closeModal,
  confirmThen, currentRegion, destroyRepo, drafts, el, embody, endDuel, ensureAlarm,
  ensureForgeStyle, enterBattle, enterRepo, fmtTime, go, hideCombatHud, itemIcon,
  leaveFight, loadRegion, lootHtml, markdownish, matchupKind, metalHtml, modal,
  noteAlarm, offerLessons, paintBelt, paintMcq, paintTrials, paintWorldSide,
  panel, playDeath, playEndingCutscene, playStoryQueue, refresh, returnToWorld,
  runDiagnostic, say, sealedTitle, setTab, showInterviewReport, showLootDrop,
  showSmith, startNext, startProblem, startRepo, startTimer, story, toast,
  warCry, wheelElement, wheelMatchup, wheelStatus,
};
