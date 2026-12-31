"""Counterspells: the enemy's magic is Python too, and there is a piece missing.

On the last beat before an enemy acts, what it is casting is on the screen: a
few lines of real Python with one hole in them, and the value they are supposed
to make. Fill the hole in time and the spell breaks. Pick the piece and it is
interrupted; write it and it goes back where it came from.

Each one is a single idea, small enough to read inside the window, and each one
ends with a sentence saying what the idea was, whether or not you made it. The
hole is graded by RUNNING the snippet: any filling that makes the promised value
is right, including ones nobody here thought of.

`out` is the value the spell makes. `___` is the hole. Every row is executed by
`self_check`: the answer must make `makes`, and no wrong answer may.
"""
from __future__ import annotations

import ast
import hashlib

from . import sandbox

HOLE = "___"
# Seconds in the window. Generous on purpose: this is reading against a clock,
# not reflexes, and the options are on the screen the whole time.
WINDOW = {"GUIDED": 30, "TUTORIAL": 28, "EASY": 24, "MEDIUM": 20, "HARD": 18, "ELITE": 16, "BOSS": 18}
GRACE = 3.0
BAND = {"GUIDED": 0, "TUTORIAL": 0, "EASY": 1, "MEDIUM": 2, "HARD": 2, "ELITE": 2, "BOSS": 2}


def _s(intent, band, code, answer, wrong, makes, why):
    ident = "cs-" + hashlib.sha256((intent + code + answer).encode()).hexdigest()[:8]
    return {"id": ident, "intent": intent, "band": band, "code": code, "answer": answer, "wrong": list(wrong), "makes": makes, "why": why}


BANK = (
    # SCORCH: loops that build something up.
    _s("SCORCH", 0, "heat = 0\nfor ember in [3, 4, 5]:\n    heat ___ ember\nout = heat", "+=", ["=", "==", "-="], 12, "`+=` adds to what is already there. A plain `=` would keep only the last ember."),
    _s("SCORCH", 0, "flames = 0\nfor step in ___(4):\n    flames = flames + 1\nout = flames", "range", ["len", "list", "sum"], 4, "`range(4)` counts 0, 1, 2, 3: four turns of the loop, and it never reaches 4."),
    _s("SCORCH", 1, "out = [spark * 2 ___ spark in [1, 2, 3]]", "for", ["in", "while", "if"], [2, 4, 6], "A list comprehension is a loop written inside the brackets: the value first, then `for`."),
    _s("SCORCH", 2, "coals = [5, 0, 7, 0]\nout = [c for c in coals ___ c]", "if", ["for", "and", "while"], [5, 7], "A trailing `if` filters. Zero counts as false, so the cold coals are left out."),
    # RIME: strings, slices, and things that do not change.
    _s("RIME", 0, 'word = "frost"\nout = word[___]', "0", ["1", "-1", "5"], "f", "Positions start at 0. `word[1]` is the second letter."),
    _s("RIME", 0, 'out = "ice" ___ "berg"', "+", ["-", "*", "=="], "iceberg", "`+` joins two pieces of text. Text and a number will not join: one has to change first."),
    _s("RIME", 1, 'out = "rime"[___]', "::-1", ["-1", "1:", ":-1"], "emir", "A slice with a step of -1 walks backwards through the whole thing."),
    _s("RIME", 2, 'cold = "a-b-c"\nout = cold.___("-")', "split", ["join", "strip", "replace"], ["a", "b", "c"], "`split` cuts text into a list. `join` is the same road walked the other way."),
    # SPORE BURST: things that multiply. Lists and sets.
    _s("SPORE_BURST", 0, "spores = [1, 2]\nspores.___(3)\nout = spores", "append", ["add", "push", "extend"], [1, 2, 3], "Lists `append`. Sets `add`. Python has no `push` on either."),
    _s("SPORE_BURST", 1, "seen = set()\nfor s in [4, 4, 9]:\n    seen.___(s)\nout = len(seen)", "add", ["append", "insert", "push"], 2, "A set keeps one of each, so adding 4 twice still leaves one 4."),
    _s("SPORE_BURST", 1, "out = len(___([7, 7, 7, 2]))", "set", ["list", "sorted", "tuple"], 2, "`set(...)` throws away repeats, which makes counting distinct things one line."),
    _s("SPORE_BURST", 2, "a = [1, 2]\nb = a.___()\nb.append(3)\nout = a", "copy", ["sort", "reverse", "clear"], [1, 2], "`b = a` would be two names for one list. `copy` makes a second list."),
    # SUNDER: division, remainders, breaking things up.
    _s("SUNDER", 0, "out = 17 ___ 5", "//", ["/", "%", "*"], 3, "`//` divides and throws the remainder away. `/` always gives a decimal."),
    _s("SUNDER", 0, "out = 17 ___ 5", "%", ["//", "/", "-"], 2, "`%` is what is left over after dividing."),
    _s("SUNDER", 1, "stones = [8, 3, 5]\nout = ___(stones)", "max", ["min", "sum", "len"], 8, "`max` reads the whole list and hands back the largest."),
    _s("SUNDER", 2, "left, right = 0, 10\nout = (left + right) ___ 2", "//", ["%", "**", "-"], 5, "The middle of two positions has to be a whole number, so it is `//` and not `/`."),
    # ARC: keys and what they reach. Dictionaries.
    _s("ARC", 0, 'bolt = {"volts": 9}\nout = bolt[___]', '"volts"', ["volts", "0", "9"], 9, "A dictionary is looked up by its key, and a text key needs its quotes."),
    _s("ARC", 1, 'bolt = {"volts": 9}\nout = bolt.___("amps", 0)', "get", ["pop_all", "find", "index"], 0, "`get` hands back a default when the key is missing. Square brackets would raise a KeyError."),
    _s("ARC", 1, "counts = {}\nfor c in \"zap\":\n    counts[c] = counts.get(c, ___) + 1\nout = counts[\"z\"]", "0", ["1", "None", "c"], 1, "The first time a key is seen its count is 0, and then one is added."),
    _s("ARC", 2, 'arc = {"a": 1, "b": 2}\nout = [k for k, v in arc.___() if v > 1]', "items", ["keys", "values", "pairs"], ["b"], "`items()` gives you the key and the value together, one pair at a time."),
    # UNMAKE: nothing, and taking away.
    _s("UNMAKE", 0, "light = [1, 2, 3]\nlight.___()\nout = light", "pop", ["remove", "clear", "sort"], [1, 2], "`pop()` takes the last thing off. `clear()` would take all of them."),
    _s("UNMAKE", 1, "name = None\nout = name ___ None", "is", ["in", "is not", "!="], True, "`None` is one single thing, so you ask whether something `is` it."),
    _s("UNMAKE", 1, "def fade(n):\n    if n == 0:\n        ___ 0\n    return fade(n - 1)\nout = fade(3)", "return", ["print", "yield", "pass or"], 0, "A function that calls itself needs a way to stop, and stopping is a `return`."),
    _s("UNMAKE", 2, "void = {}\nout = ___ void", "not", ["is", "bool", "no"], True, "Empty things count as false, so `not void` asks whether it is empty."),
    # PRESS: the first week.
    _s("PRESS", 0, "strength = 4\nout = strength ___ 3", "*", ["+", "-", "/"], 12, "`*` multiplies. Four pressed three times is twelve."),
    _s("PRESS", 0, "def press(n):\n    ___ n + 1\nout = press(4)", "return", ["print", "def", "give"], 5, "`return` hands the value back. `print` would only show it and hand back None."),
    _s("PRESS", 0, 'out = ___("4") + 1', "int", ["str", "len", "list"], 5, "`\"4\"` is text. `int` turns it into a number you can add to."),
    _s("PRESS", 1, "n = 7\nout = \"odd\" if n % 2 == ___ else \"even\"", "1", ["0", "2", "7"], "odd", "An odd number leaves 1 when you divide it by 2."),
    # SHELL: guards.
    _s("SHELL", 1, "plates = [2, 2, 0]\nout = ___(p == 2 for p in plates)", "all", ["any", "sum", "len"], False, "`all` needs every one of them to be true. One is not, so it is False. `any` would have settled for one."),
    _s("SHELL", 1, "try:\n    out = 1 // 0\n___ ZeroDivisionError:\n    out = \"held\"", "except", ["catch", "else", "finally"], "held", "Python says `except`, not `catch`, and it names the error it expects."),
    _s("SHELL", 2, "n = 5\nout = 0 ___ n <= 5", "<", [">", "==", ">="], True, "Python lets you chain comparisons, so `0 < n <= 5` reads the way it looks."),
    # MEND: putting things in order and back together.
    _s("MEND", 1, "torn = [3, 1, 2]\nout = ___(torn)", "sorted", ["torn.sort", "reversed", "sort"], [1, 2, 3], "`sorted` hands back a new list. `.sort()` changes the old one and hands back None."),
    _s("MEND", 1, 'out = "".___(["m", "e", "n", "d"])', "join", ["split", "append", "add"], "mend", "`join` belongs to the text that goes between the pieces. Here that is nothing at all."),
    _s("MEND", 2, "wounds = [(2, \"b\"), (1, \"a\")]\nout = sorted(wounds, key=___ w: w[0])[0][1]", "lambda", ["def", "for", "function"], "a", "`lambda` is a small function with no name. Here it says what to sort by."),
    # DRAIN: taking from one end.
    _s("DRAIN", 1, "from collections import deque\nq = deque([1, 2, 3])\nout = q.___()", "popleft", ["pop", "shift", "clear"], 1, "A deque is quick at both ends. `popleft` takes from the front, which is how a queue works."),
    _s("DRAIN", 2, "import heapq\nh = [5, 1, 4]\nheapq.___(h)\nout = heapq.heappop(h)", "heapify", ["heappush", "sort", "arrange"], 1, "`heapify` arranges the list so that the smallest is always the first one out."),
    # ENRAGE: going on until something is true.
    _s("ENRAGE", 1, "rage = 1\n___ rage < 10:\n    rage *= 2\nout = rage", "while", ["if", "for", "until"], 16, "`while` asks again after every turn. `if` would only have asked once."),
    _s("ENRAGE", 1, "out = 0\nfor n in [1, 2, 9, 4]:\n    if n > 5:\n        ___\n    out += n", "break", ["continue", "pass", "stop"], 3, "`break` leaves the loop. `continue` would only have skipped the 9 and gone on to the 4."),
    _s("ENRAGE", 2, "out = [i for i, r in ___([\"calm\", \"rage\"]) if r == \"rage\"]", "enumerate", ["range", "zip", "sorted"], [1], "`enumerate` hands you the position and the value together."),
)
BY_ID = {s["id"]: s for s in BANK}


def pick(intent: str, band: str, seen=(), salt: str = "") -> dict:
    """The one this enemy is casting: nearest band first, and unseen first."""
    level = BAND.get(band, 1)
    rows = [s for s in BANK if s["intent"] == intent and s["band"] <= level] or [s for s in BANK if s["intent"] == "PRESS" and s["band"] <= level]
    fresh = [s for s in rows if s["id"] not in seen] or rows
    mark = lambda s: hashlib.sha256((salt + s["id"]).encode()).hexdigest()
    return sorted(fresh, key=lambda s: (-s["band"], mark(s)))[0]


def client(row: dict, seconds: int, salt: str = "") -> dict:
    """What the page may see: the hole, never the filling."""
    order = sorted([row["answer"], *row["wrong"][:2 if row["band"] == 0 else 3]], key=lambda t: hashlib.sha256((salt + row["id"] + t).encode()).hexdigest())
    return {"id": row["id"], "code": row["code"], "makes": repr(row["makes"]), "options": order, "seconds": seconds}


# Three ways to be asked. Which one depends on what is casting: see
# adventure.CREATURES. All three are about the same line of Python.
STYLES = ("fill", "read", "fix")
STYLE_SAYS = {"fill": "Its spell is Python, and there is a piece missing.", "read": "Its spell is whole. Say what it makes, and it has no surprise left.",
              "fix": "There is a wrong piece in its spell. Put the right one in and it turns on its owner."}


def _near(value) -> list:
    """Values that are wrong in the way a person would be wrong."""
    if isinstance(value, bool):
        return [not value, None]
    if isinstance(value, (int, float)):
        return [value + 1, value - 1, value * 2 if value else 10]
    if isinstance(value, str):
        return [value[::-1] if value[::-1] != value else value + value[:1], value.upper() if value.upper() != value else value.lower(), value[1:], value[:1]]
    if isinstance(value, (list, tuple)):
        kind = type(value)
        return [kind(reversed(value)), kind(value[:-1]), kind(list(value) + list(value[:1])), len(value)]
    if isinstance(value, dict):
        return [list(value), list(value.values()), {}]
    return [None, 0, ""]


def values(row: dict) -> list:
    right, out = repr(row["makes"]), []
    for v in _near(row["makes"]):
        if repr(v) != right and v != row["makes"] and repr(v) not in out:
            out.append(repr(v))
    return [right, *out[:2 if row["band"] == 0 else 3]]


def ask(row: dict, seconds: int, salt: str = "", style: str = "fill") -> dict:
    """`client`, for whichever way this creature asks."""
    base = {**client(row, seconds, salt), "style": style if style in STYLES else "fill"}
    if style == "read":
        opts = sorted(values(row), key=lambda t: hashlib.sha256((salt + row["id"] + t).encode()).hexdigest())
        return {**base, "code": row["code"].replace(HOLE, row["answer"], 1), "makes": "", "options": opts}
    if style == "fix":
        return {**base, "bad": row["wrong"][0], "options": [o for o in base["options"] if o != row["wrong"][0]]}
    return base


def answers(row: dict, text: str, style: str = "fill") -> bool:
    if style != "read":
        return fills(row, text)
    text = (text or "").strip()
    if not text or len(text) > 120:
        return False
    try:
        got = ast.literal_eval(text)
    except (ValueError, SyntaxError):
        got = text                      # frost, for 'frost'. The quotes are not the point.
    want = row["makes"]
    return type(got) is type(want) and got == want


def _run(row: dict, filling: str):
    body = row["code"].replace(HOLE, filling, 1)
    source = "def __spell():\n" + "\n".join("    " + r for r in body.split("\n")) + "\n    return out\n"
    return sandbox.run_tests(source, {"kind": "function", "name": "__spell"},
                             [{"name": "spell", "args": [], "expected": row["makes"], "cmp": "exact", "hidden": False}], timeout_ms=1200, wall_seconds=5)


def fills(row: dict, text: str) -> bool:
    text = (text or "").strip()
    if not text or len(text) > 80 or "\n" in text or "out" in text.split():
        return False
    if text == row["answer"]:
        return True
    if text in row["wrong"]:
        return False
    try:
        return bool(_run(row, text).all_passed)
    except Exception:
        return False


def self_check() -> dict:
    bad = []
    for row in BANK:
        if row["code"].count(HOLE) != 1:
            bad.append((row["id"], "needs exactly one hole"))
        r = _run(row, row["answer"])
        if not r.all_passed:
            bad.append((row["id"], "answer does not make it", row["code"], str(r.error or (r.tests and r.tests[0]))[:200]))
        bad += [(row["id"], "a wrong answer works", w, row["code"]) for w in row["wrong"] if _run(row, w).all_passed]
    return {"ok": not bad, "bad": bad, "count": len(BANK)}
