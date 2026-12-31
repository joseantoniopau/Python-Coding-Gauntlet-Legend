"""Levels, elites, shields, limits, duels, bounties: the RPG that sits on the lesson."""
import unittest

from base import GameTest
from gauntlet import adventure, classes, counterspell, items, shop, skirmish, story, world


class TestAdventure(GameTest):
    def setUp(self):
        super().setUp()
        self.g = self.game()
        self.g.state["diagnostic_done"] = True

    def fight(self, kind="encounter", key="tuftling", pid="ob-double-each"):
        self.g._asked_foe = {"key": key, "kind": kind, "marker": "m1"}
        return self.g.start_encounter(pid)

    def test_the_tables_agree_with_themselves(self):
        self.assertEqual(adventure.self_check()["bad"], [])

    def test_an_elite_is_harder_and_pays_more(self):
        plain = self.fight()["skirmish"]
        self.g.state["encounter"] = None
        big = self.fight("elite", "crowned_stag")["skirmish"]
        self.assertGreater(big["hp_max"], plain["hp_max"])
        self.assertGreater(big["shield_max"], plain["shield_max"])
        more = lambda rank: adventure.RANKS[rank][3]
        self.assertGreater(more("elite"), more("common"))

    def test_the_page_never_receives_the_answer(self):
        import json
        out = json.dumps(self.fight())
        self.assertNotIn('"answer"', out)
        self.assertNotIn("reference_solution", out)

    def test_a_question_asked_whole_still_has_a_fight_in_front_of_it(self):
        out = self.fight(pid="fs-see-a-value")
        self.assertEqual(out["duel"]["rounds"], 1)
        rift = self.g.duel_act("rift")["rift"]
        self.assertGreaterEqual(len(rift["options"]), 2)
        self.assertNotIn("answer", rift)
        end = self.g.duel_act("seal", "definitely not it")
        self.assertFalse(end["sealed"]["ok"])
        self.assertEqual(end["duel"]["done"], 1)

    def test_a_measured_run_has_none_of_this(self):
        self.g._asked_foe = {"key": "crowned_stag", "kind": "elite", "marker": "m"}
        out = self.g.start_encounter("ob-double-each", mode="interview", interview_id="x")
        self.assertFalse(out.get("duel"))
        self.assertFalse(out.get("skirmish"))

    def test_a_bridge_is_mended_once_and_for_good(self):
        look = self.g.rune_cache("fields_of_syntax", "look", what="bridge")
        self.assertIn("lock", look)
        key = next(r for r in counterspell.BANK if any(counterspell.answers(r, o) for o in look["lock"]["options"]) and r["code"].split("\n")[0] == look["lock"]["code"].split("\n")[0])
        right = next(o for o in look["lock"]["options"] if counterspell.answers(key, o))
        gold = self.g.state["player"]["gold"]
        self.assertTrue(self.g.rune_cache("fields_of_syntax", "try", right, what="bridge")["ok"])
        self.assertGreater(self.g.state["player"]["gold"], gold)
        self.assertIn("error", self.g.rune_cache("fields_of_syntax", "look", what="bridge"))
        self.assertIn("lock", self.g.rune_cache("fields_of_syntax", "look"), "a bridge is not the day's cache")

    def test_kestrel_waits_until_you_have_met_and_losing_is_free(self):
        self.assertIn("error", self.g.rival_duel())
        self.g.state.setdefault("story", {}).setdefault("rival", {})["meetings"] = 1
        out = self.g.rival_duel()
        self.assertEqual(out["foe"]["rank"], "rival")
        self.assertTrue(out["skirmish"]["race"])

    def test_the_captor_can_only_be_run_down_once(self):
        from gauntlet import world
        boss = world.BOSSES[0]["id"]
        self.assertTrue(self.g.caught(boss)["ok"])
        self.assertIn("error", self.g.caught(boss))
        self.assertIn("error", self.g.caught("nobody"))

    def test_a_companion_grows_when_it_trusts_you_and_not_before(self):
        pet = next(iter(self.g.state["pets"].get("found") or ["python"]))
        self.g.state["pets"]["found"] = [pet]
        self.g.state["pets"].setdefault("bond", {})[pet] = 5
        self.assertIn("error", self.g.evolve(pet))
        self.g.state["pets"]["bond"][pet] = 500
        self.assertTrue(self.g.evolve(pet)["ok"])
        self.assertIn("error", self.g.evolve(pet))

    def test_every_interrupt_has_exactly_one_right_answer_in_every_style(self):
        for row in counterspell.BANK:
            for style in counterspell.STYLES:
                q = counterspell.ask(row, 20, "s", style)
                right = [o for o in q["options"] if counterspell.answers(row, o, style)] if style == "read" else [o for o in q["options"] if counterspell.answers(row, o)]
                self.assertEqual(len(right), 1, (row["id"], style, q["options"]))

    def test_a_cloak_is_earned_and_never_sold(self):
        for feat, cloak in adventure.CLOAKS.items():
            self.assertIn(feat, adventure.FEAT_BY_ID)
            self.assertEqual(items.BY_ID[cloak].slot, "cloak")
        self.assertIn("cloak", items.SLOTS)
        self.assertNotIn("cloak", shop.RACK_SLOTS)
        out = {"feats": []}
        for _ in range(12):
            got = adventure.note(self.g.state, adventure.FEAT_BY_ID["ten_wins"][3])
            out["feats"] += got["feats"]
        self.assertIn("travellers_cloak", self.g.state["inventory"])
        self.assertEqual(self.g.state["inventory"].count("travellers_cloak"), 1)
        self.assertTrue(any(f["gift"] for f in out["feats"]))

    def test_the_story_on_stage_is_short_and_the_journal_keeps_all_of_it(self):
        self.assertEqual(story.validate(), [])
        for lines in story.BRIEF.values():
            self.assertTrue(all(len(line) <= 140 for line in lines))

    def test_every_class_can_finish_its_own_set_and_wear_it(self):
        for spec in classes.CLASSES:
            pieces, bag = classes.SET_PIECES[spec.id], []
            self.assertEqual({items.BY_ID[p].slot for p in pieces}, {"chest", "head", "hands", "feet", "trinket"})
            self.assertEqual(classes.set_piece_due(spec.id, bag, 0), "")
            for bosses in range(1, 9):
                due = classes.set_piece_due(spec.id, bag, bosses)
                if due:
                    bag.append(due)
            self.assertEqual(sorted(bag), sorted(pieces))
            self.assertTrue(all(classes.equippable(p, spec.id) for p in pieces))
        self.assertEqual(classes.set_piece_due("", [], 9), "")

    def test_a_win_hands_over_the_piece_a_boss_owed(self):
        self.g.state["class"] = classes.new_state("warden")
        self.g.state["cleared_bosses"] = ["hash_titan"]
        self.g.start_encounter("ob-double-each")
        won = self.g.submit(self.g.by_id["ob-double-each"].canonical_solution)
        self.assertEqual(won["set_piece"]["id"], "bulwark_plate")
        self.assertEqual((won["set_piece"]["have"], won["set_piece"]["of"]), (1, 5))
        self.assertIn("bulwark_plate", self.g.state["inventory"])
        look = self.g._hero_look()
        self.assertEqual(look["sprite"], "warden")
        self.g.start_encounter("ob-double-each")
        self.assertIsNone(self.g.submit(self.g.by_id["ob-double-each"].canonical_solution)["set_piece"])

    def test_the_runaway_is_caught_once(self):
        first = self.g.caught("hash_titan")
        self.assertTrue(first["ok"])
        self.assertEqual(self.g.state["adventure"]["wound"], "hash_titan")
        self.assertIn("error", self.g.caught("hash_titan"))
        self.assertIn("error", self.g.caught("nobody"))

    def test_a_boss_is_the_same_boss_whatever_it_asks(self):
        boss = world.BOSS_BY_ID["hash_titan"]
        self.g.state["player"]["region"] = boss["region"]
        asked = [p.id for p in self.g.teachable if p.pattern == "HASH_MAP" and p.encounter_kind == "CODE_BATTLE"][:3]
        for pid in [boss["problem_id"], *asked]:
            self.g.state["encounter"] = None
            self.g._encounter = None
            enemy = self.g.start_encounter(pid, boss_id="hash_titan", reason="BOSS")["enemy"]
            self.assertTrue(enemy["boss"], pid)
            self.assertEqual((enemy["name"], enemy["sprite"]), (boss["name"], boss["sprite"]))
        self.g.state["encounter"] = None
        self.g._encounter = None
        self.assertFalse(self.g.start_encounter(boss["problem_id"])["enemy"]["boss"])

    def test_a_boss_gives_all_three_acts_even_on_a_short_problem(self):
        for lines in (2, 3, 5, 9):
            st = {"boss": True, "hp": 100, "hp_max": 100, "i": 0, "steps": [0] * lines, "act": 1, "shield_max": 3, "elements": ["fire", "cold"]}
            acts = []
            for turn in range(lines * 2):
                st["i"] = min(lines - 1, turn // 2)
                st["hp"] = max(1, 100 - int(60 * (turn + 1) / (lines * 2)))
                ev = []
                skirmish._phase(st, ev)
                acts += [e["n"] for e in ev if e["t"] == "phase"]
            self.assertEqual(acts, [2, 3], lines)


if __name__ == "__main__":
    unittest.main()
