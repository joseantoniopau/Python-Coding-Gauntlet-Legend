"""Levels, elites, shields, limits, duels, bounties: the RPG that sits on the lesson."""
import unittest

from base import GameTest
from gauntlet import adventure, counterspell, skirmish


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


if __name__ == "__main__":
    unittest.main()
