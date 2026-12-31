# HD-2D and the skirmish

## Files

| File | What it owns |
|---|---|
| `gauntlet/skirmish.py` | Turns, options, intents, spells, reactions, companion skills, rewards |
| `gauntlet/counterspell.py` | The enemy spells with a missing piece, each one executed by its own self check |
| `gauntlet/engine.py` `skirmish_act` | reveal, strike, cast, pet, rift, seal |
| `web/js/skirmishui.js` | The panel. It holds no answers, because it is never sent any |
| `gauntlet/engine.py` `retreat` | Leaving a fight: `RETREAT_COOLDOWN`, `YIELD_AFTER`, `YIELD_GOLD` |
| `web/js/gearui.js`, `web/js/menuui.js` | The gear screen; the side menu every panel shares |
| `gauntlet/adventure.py` | Levels, tempers, elites, codex, bounties, feats, nemesis. Tables plus a self check |
| `gauntlet/engine.py` `duel_act` | The spell in front of a question that is answered whole |
| `web/js/wild.js` | What creatures and villagers do on the map, vents, the runaway, the minimap |
| `web/js/journey.js` | Music per place, companions growing up, the chase |
| `web/js/main.js`, `web/js/main-*.js` | The client: start-up, map and battle, then settings, exam, learning screens, forge, combat side panel, report |
| `web/js/storybeats.js` | Who stands where in each of the 21 main scenes. `story.BRIEF` has the words |
| `web/js/adventureui.js` | The story so far, codex, notice board, feats, rune caches and bridges |
| `scripts/ci/play.py` | A real browser, mouse and keyboard, run on every push |
| `web/js/fx.js` `skirmish(event)` | How each event looks |
| `web/js/storystage.js` | Cages, rescues, kidnappings, companions, the portal, the last arrival |
| `web/js/hd2d/` | Renderer, wardrobe (equipped gear), figures, story stage, title |
| `scripts/art/pack_*.py` | Builds `web/art/hd/` from source sheets |

## Rules that must hold

1. The answer never reaches the page. A line appears after it has landed.
2. `finalexam.sealed(enc, "SOLUTION")` is the only thing that decides whether a
   fight has choices. The Timed Practical has none.
3. `Game.submit` grades the code. The fight can lower the evidence a clear
   leaves behind, never raise it.
4. Stamina lost in a fight never goes below one. Being slow is not a death.
5. With classic graphics, or without WebGL2, everything still plays.

6. The caret belongs to whichever box is asking. `focusEditor` hands it to the
   fight, the puzzle or the editor after any speech or dialog, and the world
   ignores keys aimed at a field. Test input with a real mouse and keyboard:
   calling `.click()` from code walks straight through `pointer-events: none`.

7. Nothing on the map is faster than a walk, everything gives up, and nothing
   starts on a player who is nearly out of stamina (`scripts/verify/wild.mjs`).
8. None of the adventure layer exists in a measured run.
9. A boss is the boss for every question it asks: `engine._enemy_for` reads the
   encounter, not the problem.
10. The creature on the map is the creature in the fight: same picture, same
   level, same element. `adventure.CREATURES` is the only table of them.

## Classes

`skirmish.CRAFTS` is what each class does in a fight, `CLASS_MARK` in `fx.js` is
how it looks doing it. `classes.SET_PIECES` and `set_piece_due` hand out the
armour. `wardrobe.suitOf` decides which painting a slot is worn in: `gear.webp`
has the Analyst's steel, epic and legendary suits and everybody's own clothes,
and `gear-<class>.webp` has that class's set (`2`), legend (`3`) and other body
(`b`, and `2m`/`3m` where the face shows). `scripts/art/pack_gear.py` builds all
of them from sheets painted over the same eighteen poses.

Everything that is not a class set is in `gear-worn.webp`, by item id: painted over
the same eighteen poses on a green mannequin, keyed off it, and laid over the
wearer's own clothes. A closed or hooded helm tucks the hair in (`under`); the few
in `OPEN` sit on top of it. Held weapons are `u_<item id>`, and the six class
weapons are `f_<weapon>_<rank>` for ranks 1 to 9. Every weapon is painted point up
with its cutting edge on the right, which is the side that meets the enemy. A new
item needs its own painting: `test_nothing_you_can_equip_borrows_another_picture`
fails without one.

## Speed

- The ground is painted once per region (`BAKE_FS`, `HD2D._bake`) and only lit
  per frame. Smooth noise is a lookup (`noiseTexture`), not arithmetic.
- Opaque order is walls, figures, then ground, so hidden ground costs nothing.
- `LADDER` is what "Automatic" moves along; `px` is the number of pixels really
  painted. `_govern` goes by frame time and, where the browser offers it, by the
  graphics card's own clock. The rung is kept in `localStorage`.
- `pace.js` holds every loop to about sixty frames a second.
- Never put `backdrop-filter` over a canvas that is moving.

## Closing

The page holds `/api/here` open. The launcher quits when the last such line has
dropped, because on a Mac closing the window does not end Chrome. The
installer asks a running game to quit and then updates it.

## Numbers to tune

`REGION_LEVEL`, `RANKS` in `adventure.py`; `WEAK`, `LIMITS` in `skirmish.py`;
`SPEED`, `SIGHT`, `LEASH` in `wild.js`.

`LINE_HP`, `HIT`, `TYPE_RATE`, `RAW_RATE`, `INK_MARKS`, `SPELLS`, `INTENTS` in
`skirmish.py`; `WINDOW` in `counterspell.py`; the damage base in
`engine._skirmish_blow`.

## Art

The HD figures, scenes, gear and objects were generated with Higgsfield for this
game, then cut and packed by the scripts above. Every monster, elite,
region hunter and boss has four: resting, `@a` attack, `@h` hurt, `@d` beaten.
Companions, young and grown, have `@w` walk, `@a`, `@c` cheer and `@h`. A sheet
of poses is cut to the same painted area as the resting figure, so nothing
changes size when it moves.

The creature on an encounter marker is the one that is fought:
`monsterart.markerCreature` answers for both the map and the fight, and
`tests/test_map_creatures.py` holds them to it.

The app icon is built from `art/icon/cobra.png` by `scripts/art/pack_icon.py`.
