/* The way round the menus.
 *
 * Twenty doors used to be tiles on a page called the ledger, all the same size,
 * two clicks from anywhere. Now every panel has the same list down its side,
 * grouped by what you would be looking for, and Escape goes back to the world. */
import { esc } from './uikit.js';

export const GROUPS = [
  ['You', [['character', 'Gear & bag'], ['party', 'Skills & companions'], ['saga', 'The story so far'], ['codex', 'Codex of creatures'], ['feats', 'Feats & titles'], ['status', 'What you have proved'], ['arts', 'Secret arts'], ['regalia', 'Companion regalia']]],
  ['The road', [['ledger', 'What to do next'], ['board', 'Notice board'], ['quests', 'Quests'], ['map', 'Map'], ['town', 'Town square'], ['hunt', 'The hunt'], ['keys', 'Boss keys'], ['rollcall', 'The captives'], ['sage', 'The sage here'], ['sanctuaries', 'Hidden healers'], ['finale', 'The last scene']]],
  ['Learn', [['practice', 'Practice session'], ['journal', 'My code & notes'], ['grimoire', 'Pattern cards'], ['repos', 'Mini-repos'], ['interview', 'Timed practice'], ['exam', 'The practical test']]],
  ['Game', [['settings', 'Settings'], ['saves', 'Saves'], ['seed', 'This world']]],
];
/** go(id), and marks: {id: number} for things worth a look. */
export function paintRail(node, current, go, marks = {}) {
  if (!node) return; style();
  node.innerHTML = `<button type="button" class="back" data-to="world">Back to the world <kbd>Esc</kbd></button>${GROUPS.map(([g, rows]) => `<h3>${g}</h3>${rows.map(([id, l]) => `<button type="button" data-to="${id}" ${id === current ? 'aria-current="page"' : ''}>${esc(l)}${marks[id] ? `<b>${marks[id]}</b>` : ''}</button>`).join('')}`).join('')}`;
  node.querySelectorAll('[data-to]').forEach(b => { b.onclick = () => go(b.dataset.to); });
  const on = node.querySelector('[aria-current]'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
}
export function style() {
  if (document.getElementById('menu-style')) return; const n = document.createElement('style'); n.id = 'menu-style';
  n.textContent = `
#screen-panel.active{flex-direction:row;background:linear-gradient(rgba(8,9,20,.84),rgba(8,9,20,.93)),var(--menu-art,none) center/cover #080914}
#menu-rail{flex:0 0 212px;overflow:auto;padding:12px 10px 18px;border-right:1px solid rgba(232,200,140,.25);background:rgba(8,9,20,.6);font:15px/1.3 Georgia,'Times New Roman',serif}
#menu-rail h3{margin:16px 8px 5px;font:600 13px Georgia,serif;color:#d9ae6b}#menu-rail button{display:flex;width:100%;align-items:center;justify-content:space-between;gap:6px;padding:7px 10px;border:0;border-left:3px solid transparent;border-radius:0 4px 4px 0;background:none;color:#d9d3e4;font:inherit;text-align:left;cursor:pointer}
#menu-rail button:hover,#menu-rail button:focus-visible{background:rgba(120,140,220,.18);color:#fff;outline:none}#menu-rail [aria-current]{border-color:#ffd98f;background:rgba(255,217,143,.13);color:#fff4dc}#menu-rail b{font-weight:400;font-size:12px;background:#ff6f5a;color:#fff;border-radius:9px;padding:1px 7px}
#menu-rail .back{border:1px solid #545d84;border-radius:4px;color:#fff4dc}#menu-rail kbd{font:11px ui-monospace,monospace;border:1px solid #545d84;border-radius:3px;padding:1px 5px;color:#a7a2bb}
#panel-body{--scale:var(--scale-panel,1.2)}#panel-body.flush{padding:14px 18px!important}
#panel-body p,#panel-body li,#panel-body .d,#panel-body .small,#panel-body .ie,#panel-body .if{line-height:1.55}
#panel-body .muted,#panel-body .small.muted{color:#b6b1c8}#panel-body .list-item.locked{opacity:.86;filter:none}#panel-body .list-item.locked .t{color:#b9b4c9}#panel-body .list-item{background:rgba(16,20,42,.82)}
#panel-body select,#panel-body input[type=text]{background:#10142a;color:#fff;border:1px solid #545d84;border-radius:4px;padding:7px 9px;font:15px Georgia,serif}
.loot-drop-stage.hd{position:relative;width:240px;height:168px;margin:0 auto;display:grid;place-items:center;background:radial-gradient(ellipse at 50% 55%,color-mix(in srgb,var(--c) 42%,transparent),transparent 66%)}
.loot-drop-stage.hd canvas{animation:loot-in .7s cubic-bezier(.2,1.5,.4,1) both,loot-bob 3s 0.7s ease-in-out infinite;filter:drop-shadow(0 10px 14px #000a)}@keyframes loot-in{from{transform:translateY(-70px) scale(.4);opacity:0}}@keyframes loot-bob{50%{transform:translateY(-7px)}}.reduced-motion .loot-drop-stage.hd canvas{animation:none}
#modal>.actions:last-child{position:sticky;bottom:-22px;z-index:2;margin:12px -8px -8px;padding:12px 8px;background:linear-gradient(transparent,#12161f 26%)}
#screen-battle[data-encounter-layout=mcq] #answer-here .ah-box{max-width:none;padding:10px 14px}#screen-battle[data-encounter-layout=mcq] #answer-here p{margin:0 0 8px}#screen-battle[data-encounter-layout=mcq] .answer-choice{padding:10px 14px}
#puzzle-host input{font-size:16px}
.btn.spent{opacity:.6}body.in-fight #topbar .nav .btn{opacity:.4}
@media(max-width:900px){#screen-panel.active{flex-direction:column}#menu-rail{flex:0 0 auto;display:flex;overflow-x:auto;padding:6px;border-right:0;border-bottom:1px solid rgba(232,200,140,.25)}#menu-rail h3{display:none}#menu-rail button{width:auto;white-space:nowrap;border-left:0;border-bottom:3px solid transparent;border-radius:0}}`;
  document.head.appendChild(n);
}
