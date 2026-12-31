"""What stands on the map is what is fought, and all of it has a painting."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# One to a region, fought by gauntlet/hunters.py under its own rules.
HUNTERS = set("margin_walker thresher storm_ordinal sporecrown zeroth_weight fenlight rimewarden cinder_phoenix fourth_orientation "
              "unreturning bough_stalker lattice_stag relighter slagmother the_doubling sand_champion the_unnamed".split())
JS = """
import './scripts/verify/stub.mjs';
const M = await import('./web/js/monsterart.js');
const out = {};
for (const r of REGIONS) {
  const seen = [M.apexKeyFor(r), M.eliteKeyFor(r), ...M.rosterFor(r), ...M.localsOf(r)].filter(Boolean);
  for (const kind of ['encounter', 'elite']) for (let i = 0; i < 40; i++) {
    const k = M.markerCreature(r, { id: `${kind}-${i}`, kind });
    if (!M.KIN[k] && k !== M.monsterKeyFor(k, { region: r })) throw Error(`${k} is fought as something else in ${r}`);
    if (!seen.includes(k)) throw Error(`${k} does not live in ${r}`);
  }
  out[r] = seen;
}
console.log(JSON.stringify(out));
"""


@unittest.skipUnless(shutil.which("node"), "needs node")
class TestMapCreatures(unittest.TestCase):
    def test_the_fight_fields_the_creature_on_the_map(self):
        import sys
        sys.path.insert(0, str(ROOT))
        from gauntlet import world
        js = JS.replace("REGIONS", json.dumps([r["id"] for r in world.REGIONS]))
        run = subprocess.run(["node", "--input-type=module", "-e", js], cwd=ROOT,
                             capture_output=True, text=True, timeout=120)
        self.assertEqual(run.returncode, 0, run.stderr[-800:])
        cast = json.loads(run.stdout.strip().splitlines()[-1])
        art = json.loads((ROOT / "web/art/hd/actors.json").read_text())
        bare = sorted({k for keys in cast.values() for k in keys if f"mob/{k}" not in art})
        self.assertEqual(bare, [])
        main = (ROOT / "web/js/main.js").read_text()
        self.assertIn("G.overworld.wild.key(marker)", main)
        from gauntlet import adventure
        named = {k for keys in cast.values() for k in keys}
        strangers = sorted(named - set(adventure.CREATURES) - HUNTERS)
        self.assertEqual(strangers, [], "the server cannot give these a level")


if __name__ == "__main__":
    unittest.main()
