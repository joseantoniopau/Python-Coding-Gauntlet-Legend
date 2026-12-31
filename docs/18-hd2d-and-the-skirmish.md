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

## Numbers to tune

`LINE_HP`, `HIT`, `TYPE_RATE`, `RAW_RATE`, `INK_MARKS`, `SPELLS`, `INTENTS` in
`skirmish.py`; `WINDOW` in `counterspell.py`; the damage base in
`engine._skirmish_blow`.

## Art

The HD figures, scenes, gear and objects were generated with Higgsfield for this
game, then cut and packed by the scripts above. Every monster, elite and
region hunter has a painting. The other hero classes and the second body share
the HD hero.

The creature on an encounter marker is the one that is fought:
`monsterart.markerCreature` answers for both the map and the fight, and
`tests/test_map_creatures.py` holds them to it.

The app icon is built from `art/icon/cobra.png` by `scripts/art/pack_icon.py`.
