"""The turn-based code fight: what it teaches, what it pays, what it never does."""
import json
import unittest

from base import GameTest
from gauntlet import counterspell, finalexam, skirmish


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


if __name__ == "__main__":
    unittest.main()
