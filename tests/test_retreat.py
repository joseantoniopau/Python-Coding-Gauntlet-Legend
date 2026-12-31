"""Running from a fight: allowed, and not twice in a row."""
import unittest

from base import GameTest


class TestRetreat(GameTest):
    def setUp(self):
        super().setUp()
        self.g = self.game()
        self.g.state["diagnostic_done"] = True

    def start(self, pid="ob-double-each", mode="adventure"):
        self.g.start_encounter(pid, mode=mode)
        return self.g.encounter

    def test_the_first_is_free_and_the_second_waits_for_two_wins(self):
        self.start()
        self.assertTrue(self.g.retreat_view()["ready"])
        self.assertTrue(self.g.retreat()["ok"])
        self.assertIsNone(self.g.encounter)
        self.start()
        said = self.g.retreat()
        self.assertIn("error", said)
        self.assertIsNotNone(self.g.encounter)
        for left in (1, 0):
            self.win_now()
            self.assertEqual(self.g.state["retreat"]["fights_left"], left)
            self.start()
        self.assertTrue(self.g.retreat()["ok"])

    def win_now(self):
        out = self.g.submit("def double_each(nums):\n    return [n * 2 for n in nums]\n")
        self.assertTrue(out.get("solved"), out)

    def test_yielding_opens_after_honest_tries_and_costs_gold(self):
        self.start()
        self.g.retreat()
        self.g.state["player"]["gold"] = 100
        self.start()
        self.assertIn("error", self.g.retreat(give_up=True))
        for _ in range(self.g.YIELD_AFTER):
            self.g.skirmish_act("strike", "zzz = nothing_like_it", "type")
            if self.g.encounter.skirmish.get("rift"):
                self.g.skirmish_act("seal", "", "click")
        self.assertTrue(self.g.retreat_view()["can_yield"])
        self.assertTrue(self.g.retreat(give_up=True)["ok"])
        self.assertEqual(self.g.state["player"]["gold"], 90)

    def test_practice_can_always_be_left(self):
        self.start()
        self.g.retreat()
        self.start(mode="practice")
        self.assertTrue(self.g.retreat_view()["free"])
        self.assertTrue(self.g.retreat()["ok"])


if __name__ == "__main__":
    unittest.main()
