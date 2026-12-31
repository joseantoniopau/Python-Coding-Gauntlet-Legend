/* THE ROAD BETWEEN FIGHTS: what a place sounds like, a companion growing up, and
 * running down whoever is carrying somebody off. main.js hands over what these
 * need once, at boot, and otherwise only calls them. */
import { api } from './api.js';
import { audio } from './audio.js';
import * as stage from './storystage.js';

const X = {};
export const configure = (ctx) => Object.assign(X, ctx);

/* What a place sounds like. The metal is for arriving and for fighting; the
 * road between has its own quieter tunes, and after dark there is one more. */
const QUIET = { python_village: 'town', fields_of_syntax: 'meadow', hashmap_highlands: 'highland', twin_pointer_pass: 'highland', stringwood_labyrinth: 'wood', recursive_forest: 'wood', binary_tree_canopy: 'wood', array_caverns: 'cave', stack_queue_mines: 'cave', sliding_window_marsh: 'marsh', dp_ruins: 'marsh' };
export function placeMusic(region) {
  const id = region && region.id, hd = X.G && X.G.overworld && X.G.overworld.hd, m = hd && hd.active && hd.mood;
  if (m && m.night > .6 && !m.base.indoor && QUIET[id]) return 'night';
  return QUIET[id] || (region && region.music) || 'overworld';
}

/* A companion who trusts you grows into what it was going to be: a short scene,
 * then the bigger animal is the one that walks behind you and fights. */
export async function growPet(pet) {
  if (!pet) return; const r = await api.adventure('evolve', { id: pet.id });
  if (r.error) { X.toast('NOT YET', r.message || r.error); return; }
  audio.sfx('unlock'); await X.refresh(); X.syncWild();
  await X.story(stage.growScene({ ...pet, said: r.lines }, X.currentRegion().id));
  X.toast(`${pet.name.toUpperCase()} HAS GROWN`, 'It hits harder now, and it looks it.', 'gold');
  X.party();
}

/* The chase. The story says somebody is carried off; for fourteen seconds the
 * map lets you do something about it. Catching the thief does not undo the
 * story, it gets something for it: whoever sent it starts the fight hurt. */
let runaway = null;
export const carryOff = (row) => { runaway = row; };
export const returned = () => { if (runaway) setTimeout(startChase, 500); };
export function startChase() {
  const o = X.G.overworld, r = runaway; if (!r || !o || !o.hd || !o.hd.active || X.G.state.run_open || X.G.state.settings?.reduced_motion) { runaway = null; return; }
  runaway = null; X.toast('AFTER IT', `It is running for the edge of the map with ${r.name}. Catch it!`, 'red', 4200);
  o.wild.flee({ folk: 'folk/' + r.escort }, async (caught, at) => {
    if (!caught) { X.toast('GONE', `${r.name} is on the other side of a door you have not reached yet.`, 'red'); return; }
    o.react('smash', { x: at.px / 16, y: at.py / 16 }); audio.sfx('crit');
    const got = await api.adventure('caught', { id: r.boss }).catch(() => ({})); X.toast('YOU RAN IT DOWN', got.text || 'It tears loose, bleeding.', 'gold', 5200); void X.refresh();
  });
}
