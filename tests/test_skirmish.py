"""The turn-based code fight: what it teaches, what it pays, what it never does."""
import json
import unittest

from base import GameTest
from gauntlet import classes, counterspell, finalexam, skirmish


class TestSkirmish(GameTest):
    def setUp(self):
        super().setUp()
        self.g = self.game()


    def start(self, pid="ob-double-each"):
        self.g.state["diagnostic_done"] = True
        self.g.state["encounter"] = None
        return self.g.start_encounter(pid)

    def right(self):
        st = self.g.encounter.skirmish
        return st["parts"][st["steps"][st["i"]]]["text"]

    def fight(self, how):
        view = self.start()["skirmish"]
        for _ in range(60):
            if view["done"]:
                break
            if view.get("rift"):
                self.g.skirmish_act("rift")
                view = self.g.skirmish_act("seal", "", "click")["skirmish"]
                continue
            line = self.right()
            value = line if how == "type" else str(view["options"].index(line))
            view = self.g.skirmish_act("strike", value, how)["skirmish"]
        self.assertTrue(view["done"])
        return self.g.submit(view["code"])

    def test_every_snippet_and_every_problem_holds_up(self):
        self.assertEqual(counterspell.self_check()["bad"], [])
        self.assertEqual(skirmish.self_check(self.g.teachable)["bad"], [])

    def test_the_answer_is_never_sent(self):
        payload = self.start()["skirmish"]
        for key in ("parts", "steps"):
            self.assertNotIn(key, payload)
        landed = " ".join(r["text"] for r in payload["rows"])
        self.assertNotIn("append", landed)
        self.assertNotIn("answer", json.dumps(payload.get("rift")))

    def test_a_wrong_line_does_not_advance(self):
        self.start()
        r = self.g.skirmish_act("strike", "zzz = 1", "type")
        self.assertFalse(r["ok"])
        self.assertEqual(r["skirmish"]["turn"], 0)

    def test_a_wrong_line_says_what_it_did(self):
        view = self.start()["skirmish"]
        for line in ("out = []", "for value in nums:"):
            self.assertTrue(self.g.skirmish_act("strike", line, "type")["ok"])
        self.g.skirmish_act("rift")
        self.g.skirmish_act("seal", "", "click")
        why = self.g.skirmish_act("strike", "out.append(value + 2)", "type")["why"]
        self.assertIn("[3, 4, 5]", why)
        self.assertIn("[2, 4, 6]", why)
        why = self.g.skirmish_act("strike", "out.appendleft(value * 2)", "type")["why"]
        self.assertIn("AttributeError", why)

    def test_typing_pays_more_than_clicking_and_both_are_graded(self):
        clicked, typed = self.fight("click"), None
        self.assertTrue(clicked["solved"])
        self.assertIn(clicked["rank"], ("A", "B"), "a clicked fight is not unaided work")
        self.setUp()
        typed = self.fight("type")
        self.assertTrue(typed["solved"])
        self.assertGreater(typed["skirmish"]["multiplier"], clicked["skirmish"]["multiplier"])

    def test_early_lines_pay_the_most(self):
        for table in (skirmish.TYPE_RATE, skirmish.RAW_RATE):
            self.assertGreater(table["GUIDED"], table["HARD"])

    def test_the_final_exam_has_no_choices(self):
        self.g.start_interview("FINAL_EXAM")
        self.assertFalse(self.g.interview_current().get("skirmish"))
        self.assertIn("SOLUTION", finalexam.EXAM_SEAL.sealed)

    def as_class(self, cls, pid="ob-double-each"):
        self.g.state["class"] = classes.new_state(cls)
        self.start(pid)
        return self.g.encounter.skirmish

    def test_every_class_has_a_craft_and_the_page_is_told_about_it(self):
        self.assertEqual(set(skirmish.CRAFTS), {c.id for c in classes.CLASSES})
        for cls in skirmish.CRAFTS:
            self.as_class(cls)
            view = self.g.skirmish_view()
            self.assertEqual(view["craft"]["cls"], cls)
            self.assertEqual(view["craft"]["limit"], skirmish.LIMITS[cls])

    def test_each_craft_does_what_it_says(self):
        def land(cls):
            st = self.as_class(cls)
            hp, out = st["hp"], []
            for _ in range(2):
                got = self.g.skirmish_act("strike", self.right(), "type")
                out.append(next(e["damage"] for e in got["events"] if e["t"] == "hit"))
            return out, self.g.encounter.skirmish, hp
        plain, st, _ = land("warden")
        fast, bs, _ = land("berserker")
        self.assertEqual(plain[0], fast[0])
        self.assertGreater(fast[1], plain[1])
        self.assertEqual(bs["momentum"], 2)
        _, art, _ = land("artificer")
        self.assertGreater(art["limit"], st["limit"])

        def window(cls):
            st = self.as_class(cls)
            skirmish.open_rift(st, [])
            return st["rift"]["seconds"]
        self.assertEqual(window("seer"), window("warden") + 6)

        def gain(cls):
            self.as_class(cls)
            self.g.state["player"]["mana"] = 0
            self.g.skirmish_act("strike", self.right(), "type")
            return self.g.state["player"]["mana"]
        self.assertEqual(gain("archivist"), gain("warden") + 2)

        def blow(cls):
            st, ev = self.as_class(cls), []
            self.g.state["player"]["stamina"] = 500
            self.g._skirmish_blow(self.g.encounter, st, ev, power=8, element="", name="x")
            return 500 - self.g.state["player"]["stamina"]
        self.assertLess(blow("warden"), blow("analyst"))

    def test_each_limit_does_its_own_thing(self):
        def go(cls):
            st = self.as_class(cls)
            st.update(limit=100, hp=400, hp_max=400, shield=5, shield_max=5)
            self.g.state["player"].update(mana=0, stamina=2)
            out = self.g.skirmish_act("limit")
            return self.g.encounter.skirmish, out["events"], self.g.state["player"]
        self.assertTrue(go("analyst")[0]["broken"])
        self.assertFalse(go("warden")[0]["broken"])
        self.assertLess(go("berserker")[0]["hp"], go("warden")[0]["hp"])
        self.assertEqual(go("archivist")[2]["mana"], self.g.state["player"]["mana_max"])
        st, _, player = go("warden")
        self.assertGreater(player["stamina"], 2)
        self.assertEqual(st["ward"], 2)
        self.assertEqual(go("artificer")[0]["pet"], skirmish.PET_FULL)
        self.assertTrue(any(e["t"] == "counter" for e in go("seer")[1]))


if __name__ == "__main__":
    unittest.main()
