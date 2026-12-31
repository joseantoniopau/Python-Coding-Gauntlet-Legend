"""The skirmish: every line of the answer is a strike.

WHAT WAS WRONG
--------------
A coding fight had one move in it. You were shown a blank editor, you wrote the
whole function, and the game told you whether you had won. The wheel, the
statuses, the companions and seven enemy specials were all in the building and
none of them had a turn to act in, because the fight had no turns: it had one.

WHAT THIS DOES
--------------
It walks the SAME problem's own canonical solution one statement at a time. Each
statement is a turn, and it can be landed three ways:

    CLICK   pick it from three or four candidates.           a hit
    TYPE    write that one line yourself.                    a critical
    BLIND   write it before asking to see the candidates.    a bigger one

and the editor is still there: write the whole function raw, at any point, for
the largest reward of all. Between turns the enemy telegraphs what it is about
to do, and there is always something in your hands that answers it.

FOUR RULES IT MAY NOT BEND
--------------------------
1. THE TESTS ARE STILL THE FIGHT. A skirmish assembles source code. That source
   goes through `Game.submit` and the same grader as any other, and nothing here
   can mark a problem solved. Enemy health is theatre with consequences: empty
   it early and the enemy stops acting, and the code still has to be finished.

2. IT DOES NOT EXIST IN A MEASURED RUN. Candidates are the worked solution with
   three wrong answers beside it, so the question is `finalexam.sealed(enc,
   "SOLUTION")`, the crutch no boss takes and every measured run does. The last
   practical is written raw, as it always was.

3. A CLICK IS NOT EVIDENCE OF WRITING. `evidence()` lowers the rung the clear is
   filed under and caps the rank, so `curriculum.has_produced_code` cannot be
   satisfied by choosing. Clicking is a way in, never a way past.

4. A RIGHT ANSWER IS NEVER CALLED WRONG. Any line that is not the one on file is
   run in place against the problem's own tests. If they pass, it lands.
"""
from __future__ import annotations

import ast
import re

from . import adventure, counterspell, elements, sandbox, scaffold

CAPABILITY = "SOLUTION"
KINDS = frozenset({"CODE_BATTLE", "MISSING_RUNE", "DEBUG_BATTLE", "REFACTOR_QUEST"})
EARLY = frozenset({"GUIDED", "TUTORIAL", "EASY"})

# Longest fight per band, in turns. Past this the plainest lines are written in
# for the player, because turn nine of a warm-up teaches nothing turn four did not.
TURNS = {"GUIDED": 4, "TUTORIAL": 5, "EASY": 6, "MEDIUM": 8, "HARD": 9, "ELITE": 10, "BOSS": 10}
LINE_HP = 14
HIT = {"click": 10, "type": 20, "blind": 27}
FOCUS = {"click": 1, "type": 2, "blind": 3}
PET_FULL = 5
# What writing it yourself adds to XP. Largest at the start, where typing is the
# thing being learned and is hardest to make yourself do.
TYPE_RATE = {"GUIDED": 1.0, "TUTORIAL": 1.0, "EASY": 0.8, "MEDIUM": 0.6, "HARD": 0.5}
RAW_RATE = {"GUIDED": 1.25, "TUTORIAL": 1.25, "EASY": 1.1, "MEDIUM": 0.85, "HARD": 0.75}
# Lines written by hand, all time, at which a stat point is paid.
INK_MARKS = (10, 25, 45, 70, 100, 140, 190, 250, 320, 400, 500, 620, 760, 920, 1100)

# ---------------------------------------------------------------- the player
# `counter` names the intents a spell cancels outright. BREAKPOINT cancels
# nothing by itself: it opens the enemy's spell early, or again, and what closes
# it is reading the Python. See counterspell.py.
SPELLS = {
    "try_except": dict(name="Try / Except", element="", cost=3, level=1, counter=(), text="A ward. The next thing that would hurt you does not."),
    "restore": dict(name="Restore Point", element="", cost=6, level=1, counter=(), text="Heal a third of your stamina."),
    "breakpoint": dict(name="Breakpoint", element="LIGHTNING", cost=5, level=2, counter=(), text="Stops the enemy mid-spell and shows you its code. Fill the hole in time and the spell never happens. Leaves them Shocked."),
    "cinder": dict(name="Hot Loop", element="FIRE", cost=4, level=2, counter=("MEND", "RIME"), text="Burns, and burning things cannot mend. Your next two strikes are Fire."),
    "stillwater": dict(name="Cold Cache", element="COLD", cost=4, level=2, counter=("ENRAGE", "SCORCH"), text="Chills. Whatever it was winding up takes one beat longer."),
    "leak": dict(name="Memory Leak", element="POISON", cost=4, level=3, counter=("MEND", "SUNDER"), text="Poison, every turn, and it stops anything from healing."),
    "assertion": dict(name="Hard Assert", element="BRUTE", cost=4, level=3, counter=("SHELL", "SPORE_BURST"), text="Breaks a guard and leaves them Staggered."),
    "collect": dict(name="Garbage Collect", element="VOID", cost=5, level=4, counter=("DRAIN", "ARC"), text="Clears every affliction on you and empties theirs."),
}
OPPOSED_SPELL = {"FIRE": "stillwater", "COLD": "cinder", "POISON": "assertion", "BRUTE": "leak", "LIGHTNING": "collect", "VOID": "breakpoint"}

# Two things meeting on one enemy. (status already there, element arriving).
REACTIONS = {
    ("CHILLED", "BRUTE"): dict(name="SHATTER", text="Frozen, then struck. It breaks.", burst=9, eats=True),
    ("POISONED", "FIRE"): dict(name="IGNITE", text="The poison was flammable.", burst=10, eats=True),
    ("CHILLED", "LIGHTNING"): dict(name="CONDUCT", text="Cold metal carries it everywhere.", burst=5, gives="SHOCKED"),
    ("BURNING", "COLD"): dict(name="STEAM", text="It cannot see through the steam. It loses a beat.", burst=3, eats=True, delay=1),
    ("SHOCKED", "VOID"): dict(name="COLLAPSE", text="The charge has nowhere to go but you. Focus returns.", burst=3, focus=4, eats=True),
    ("STAGGERED", "POISON"): dict(name="FESTER", text="It gets in through the crack.", burst=2, gives="POISONED"),
}

# ----------------------------------------------------------------- the enemy
INTENTS = {
    "SCORCH": dict(name="Scorch", element="FIRE", power=1.4, inflicts="BURNING", kind="hit", tell="is drawing the heat out of the room."),
    "RIME": dict(name="Rime", element="COLD", power=1.1, inflicts="CHILLED", kind="hit", tell="is breathing in, slowly, and the floor is going white."),
    "SPORE_BURST": dict(name="Spore Burst", element="POISON", power=1.0, inflicts="POISONED", kind="hit", tell="is swelling at the seams."),
    "SUNDER": dict(name="Sunder", element="BRUTE", power=1.5, inflicts="STAGGERED", kind="hit", tell="has put its whole weight on its back foot."),
    "ARC": dict(name="Arc", element="LIGHTNING", power=1.2, inflicts="SHOCKED", kind="hit", tell="is standing very still, and your hair is not."),
    "UNMAKE": dict(name="Unmake", element="VOID", power=1.3, inflicts="VOIDED", kind="hit", tell="is taking the light out of the room a piece at a time."),
    "PRESS": dict(name="Press", element="", power=1.35, inflicts="", kind="hit", tell="is getting ready to press."),
    "SHELL": dict(name="Guard", element="", kind="shell", tell="is closing up. Your hits will land at half."),
    "MEND": dict(name="Mend", element="", kind="mend", tell="is knitting itself back together."),
    "DRAIN": dict(name="Drain", element="VOID", kind="drain", tell="has turned its attention to your focus."),
    "ENRAGE": dict(name="Enrage", element="", kind="rage", tell="is working itself up. The next blow will be worse."),
}
# Sent back, a spell arrives as the thing it cannot stand.
OPPOSED_BY = dict(elements.OPPOSED)
BY_ELEMENT = {v["element"]: k for k, v in INTENTS.items() if v["kind"] == "hit"}

# ------------------------------------------------------------- the companions
# Each animal does ONE thing, of its own element, and it is the thing that kind
# of animal would do. Bond buys how hard it lands and never what it knows.
PET_SKILLS = {
    "stub": dict(name="Headlong", text="Breaks a guard, and hits hard.", does=("break", "hit")),
    "python": dict(name="Constrict", text="Holds it still: whatever was coming is cancelled.", does=("interrupt",)),
    "llama": dict(name="Unbothered", text="Clears your afflictions and stands in front of you.", does=("cleanse", "ward")),
    "axolotl": dict(name="Regrow", text="Gives you back a third of your stamina.", does=("heal",)),
    "jaguar": dict(name="Pounce", text="A heavy strike that leaves poison in it.", does=("hit", "hit", "status")),
    "velociraptor": dict(name="Sickle", text="Interrupts, and leaves it Shocked.", does=("interrupt", "status")),
    "penguin": dict(name="Slide", text="Puts it two beats behind, and Chilled.", does=("delay", "status")),
    "nautilus": dict(name="Deep Breath", text="Returns eight focus.", does=("focus",)),
    "crow": dict(name="Witness", text="It saw that. Your next mistake is forgiven, and it Shocks.", does=("ward", "status")),
    "tortoise": dict(name="Shell Up", text="Two wards, and it does not hurry.", does=("ward", "ward")),
    "barrow": dict(name="The Old Weight", text="Heals you, and breaks whatever it is hiding behind.", does=("heal", "break", "hit")),
    "mimic": dict(name="Whatever Was Needed", text="Becomes the answer to what the enemy is doing.", does=("interrupt", "hit", "heal")),
}


# ------------------------------------------------ what the enemy is made of
# Every creature is a pattern that went wrong, so the pattern done right is what
# it cannot stand. A line that uses it lands harder and cracks the shield.
WEAK = {
    "HASH_MAP": ("a dictionary", r"\{\}|\.get\(|\.items\(|defaultdict|Counter|\w\[[^\]:]+\]\s*[+-]?="),
    "SET": ("a set", r"set\(|\.add\(|\bin\b"), "SLIDING_WINDOW": ("moving the window", r"left|right|start|while|max\(|min\("),
    "TWO_POINTER": ("moving a pointer", r"left|right|\blo\b|\bhi\b|[+-]= 1"), "STACK": ("push and pop", r"\.append\(|\.pop\("),
    "QUEUE": ("the queue", r"deque|popleft|\.append\("), "BFS": ("the queue", r"deque|popleft|\.append\("), "DFS": ("the recursive call", r"dfs|visit|\.pop\(|return"),
    "TREE": ("left and right", r"\.left|\.right"), "RECURSION": ("the base case and the call", r"return"), "BINARY_SEARCH": ("the middle", r"mid|//\s*2"),
    "MATRIX": ("rows and columns", r"row|col|\]\["), "HEAP": ("the heap", r"heap"), "PREFIX_SUM": ("the running total", r"total|prefix|\+="),
    "SORTING": ("order", r"sort"), "DP": ("the table", r"dp|memo|cache|\+"), "STRING": ("text tools", r"\.(join|split|strip|lower|upper|replace)\(|\[::|f[\"']"),
    "ARRAY": ("a loop", r"\bfor\b|\.append\("), "LANGUAGE": ("the return", r"return|="), "GREEDY": ("best so far", r"max\(|min\(|sort"), "INTERVALS": ("start and end", r"start|end|sort"),
}


def available(problem, enc) -> bool:
    from . import finalexam                 # imported late: finalexam reads the corpus
    if problem is None or enc is None or getattr(enc, "repo_id", ""):
        return False
    if problem.encounter_kind not in KINDS or problem.entry.get("kind") not in ("function", "class_ops"):
        return False
    if enc.mode in scaffold.UNSCAFFOLDED_MODES or getattr(enc, "holdout", False) or getattr(problem, "sealed", False):
        return False
    return not finalexam.sealed(enc, CAPABILITY)


# ==========================================================================
# From a solution to a list of turns
# ==========================================================================

_GIVEN = re.compile(r"^(else|try|finally)\s*:$|^(import|from)\s|^@|^(async\s+)?def\s|^class\s")


def chunks(source: str) -> list:
    """Logical statements, each with the source rows it owns joined back up."""
    rows = source.rstrip("\n").split("\n")
    owner, docs = {}, set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Module)):
            first = node.body[0] if node.body else None
            if isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant) and isinstance(first.value.value, str):
                docs.add(first.lineno - 1)
        if not isinstance(node, (ast.stmt, ast.ExceptHandler)):
            continue
        body = getattr(node, "body", None)
        end = (body[0].lineno - 1) if isinstance(body, list) and body else node.end_lineno
        owner[node.lineno - 1] = max(node.lineno, end)
    out, i = [], 0
    while i < len(rows):
        j = max(i + 1, owner.get(i, i + 1))
        # Comments between a header and its body belong to neither.
        while j > i + 1 and (not rows[j - 1].strip() or rows[j - 1].lstrip().startswith("#")):
            j -= 1
        text = "\n".join(rows[i:j])
        bare = text.strip()
        out.append({"text": bare, "indent": len(rows[i]) - len(rows[i].lstrip()),
                    "given": not bare or bare.startswith("#") or i in docs or bool(_GIVEN.match(bare))})
        i = j
    return out


def join(parts: list) -> str:
    return "\n".join((" " * p["indent"] + p["text"]) if p["text"] else "" for p in parts) + "\n"


def plan(problem) -> dict:
    parts = chunks(problem.canonical_solution)
    starter = problem.starter_code or ""
    if scaffold.MARKER in starter or problem.encounter_kind == "DEBUG_BATTLE":
        # What was handed over is handed over. Only what is missing is fought for.
        have = [r.strip() for r in starter.split("\n")]
        for p in parts:
            if not p["given"] and p["text"] in have:
                have.remove(p["text"])
                p["given"] = True
    steps = [i for i, p in enumerate(parts) if not p["given"]]
    cap = TURNS.get(problem.difficulty, 8)
    if len(steps) > cap:
        # Keep the lines the problem says carry the idea, then the rest in order.
        try:
            keyed = {problem.canonical_solution.split("\n")[s["line"]].strip() for s in scaffold.spans_of(problem)}
        except (scaffold.ScaffoldError, KeyError, IndexError):
            keyed = set()
        weight = lambda i: (parts[i]["text"].split("\n")[0] in keyed, parts[i]["text"].startswith(("for", "while", "if", "return")), "=" in parts[i]["text"], -i)
        keep = set(sorted(steps, key=weight, reverse=True)[:cap])
        for i in steps:
            parts[i]["given"] = i not in keep
        steps = [i for i in steps if i in keep]
    return {"parts": parts, "steps": steps}


def gloss(text: str) -> str:
    """What this line is FOR, without saying what it is."""
    head = text.split("\n")[0]
    try:
        node = ast.parse(head + (" pass" if head.endswith(":") else "") if "\n" not in text else text).body[0]
    except SyntaxError:
        return "Guard against the case that breaks it." if head.startswith("except") else "Ask the other question." if head.startswith("elif") else "The next line."
    if isinstance(node, ast.Return):
        return "Hand back the answer." if node.value is not None else "Stop here."
    if isinstance(node, (ast.For, ast.AsyncFor)):
        return "Walk through the values, one at a time."
    if isinstance(node, ast.While):
        return "Keep going for as long as something is true."
    if isinstance(node, ast.If):
        return "Ask a question before going on."
    if isinstance(node, ast.AugAssign):
        return "Update the value you are keeping."
    if isinstance(node, (ast.Assign, ast.AnnAssign)):
        target = node.targets[0] if isinstance(node, ast.Assign) else node.target
        if isinstance(target, ast.Name):
            return f"Give a value to `{target.id}`."
        if isinstance(target, ast.Subscript):
            return "Store something under a key or a position."
        if isinstance(target, ast.Tuple):
            return "Set up more than one name at once."
        return "Store something on the object."
    if isinstance(node, ast.Expr):
        return "Make something happen to a value you already have."
    return {ast.Break: "Leave the loop.", ast.Continue: "Skip to the next one.", ast.With: "Open something, and close it safely.",
            ast.Raise: "Refuse, out loud."}.get(type(node), "The next line.")


def same(a: str, b: str) -> bool:
    def shape(t):
        t = t.strip()
        for wrap in ("{}", "{} pass", "if 1: pass\n{} pass", "try: pass\n{} pass"):
            try:
                return ast.dump(ast.parse(wrap.format(t)))
            except SyntaxError:
                continue
        return t
    return a.strip() == b.strip() or shape(a) == shape(b)


def _mutations(text: str) -> list:
    if "\n" in text:
        return []
    out = scaffold.neighbours(text, limit=12)
    m = re.match(r"^(for .+? in |while |if |elif |return )(.+?)(:?)$", text)
    if m:
        out += [f"{m[1]}{n}{m[3]}" for n in scaffold.neighbours(m[2], limit=12)]
    m = re.match(r"^([\w.\[\], ]+ [+\-*/|&]?= )(.+)$", text)
    if m:
        out += [m[1] + n for n in scaffold.neighbours(m[2], limit=12)]
    for a, b in ((" += ", " = "), (" -= ", " += "), (" == ", " != "), ("while ", "if "), (" in ", " not in "), (".append(", ".extend("), (" = 0", " = 1"), (" = []", " = {}"), (" = {}", " = []"), ("return ", "print(")):
        if a in text:
            t = text.replace(a, b, 1)
            out.append(t + ")" if b == "print(" else t)
    return out


def candidates(problem, st: dict, count: int) -> list:
    """The right line and its plausible neighbours, in an order a reload cannot
    reroll."""
    part = st["parts"][st["steps"][st["i"]]]
    right, wrong = part["text"], []
    block = lambda t: t.endswith(":")
    later = [st["parts"][i]["text"] for i in st["steps"][st["i"] + 1:]]
    # At most one candidate is a real line met too early: order is worth
    # testing, and three of them would make it a sorting puzzle.
    for t in _mutations(right) + [t for t in later if block(t) == block(right)][:1] + [t for t in later if block(t) != block(right)][:1]:
        t = t.strip()
        if t and "\n" not in t and not same(t, right) and not any(same(t, w) for w in wrong):
            try:
                ast.parse(t + " pass" if block(t) and not t.startswith(("elif", "except")) else t if not block(t) else "pass")
            except SyntaxError:
                continue
            wrong.append(t)
    names = re.match(r"^(\w+) = ", right)
    spare = [f"{names[1]} = {v}" for v in ("[]", "0", "{}", "None", "''")] if names else []
    if right.startswith("return "):
        spare += ["return None", "return True", "return []"]
    call = re.match(r"^([\w.]+)\.(\w+)\((.*)\)$", right)
    if call:
        spare += [f"{call[1]} = {call[3] or 'None'}", f"{call[1]}[{call[3] or 0}]", f"{call[1]}.{call[2]}"]
    if right.startswith(("if ", "while ")):
        spare += [right.split(" ", 1)[0] + " True:", right.split(" ", 1)[0] + " not (" + right.split(" ", 1)[1][:-1] + "):"]
    for t in spare + ["pass", "return None", "break"]:
        if len(wrong) >= count - 1:
            break
        if not same(t, right) and t not in wrong:
            wrong.append(t)
    return scaffold._stable_shuffle([right] + wrong[:count - 1], scaffold._stable_seed(problem.id, "skirmish", st["i"], right))


# ==========================================================================
# The fight
# ==========================================================================

def begin(problem, enc, *, region_element: str = "", affinities=(), boss: bool = False, phase: int = 0, foe: dict | None = None, me: int = 1, cls: str = "") -> dict:
    made = plan(problem)
    if not made["steps"]:
        return {}
    n = len(made["steps"])
    # A boss outlasts the code it is made of, and a fight that opens without the
    # choices showing hits harder, so it is built to take more.
    hp = round(LINE_HP * n * ((1.0 if problem.difficulty in EARLY else 1.3) + (0.6 if boss else 0)))
    foe = foe or {}
    rank = adventure.RANKS.get(foe.get("rank") or "common", adventure.RANKS["common"])
    hp = round(hp * rank[0])
    if foe.get("element") and not boss:
        affinities = [foe["element"]]
    st = {"v": 2, "problem": problem.id, **made, "i": 0, "hp": hp, "hp_max": hp, "over": 0, "typed": 0, "clicked": 0, "blind": 0, "streak": 0,
          "best": 0, "ward": 0, "shell": 0, "rage": 0, "opening": 0, "brand": [], "spell_used": False, "pet": 0, "counters": 0, "missed": 0,
          "open": problem.difficulty in EARLY, "by": {}, "foe": [], "beat": 0, "seq": 0, "boss": bool(boss), "phase": int(phase),
          "elements": [e for e in (affinities or [region_element]) if e] or [elements.NEUTRAL], "band": problem.difficulty}
    weak = WEAK.get(problem.pattern)
    shield = 2 + (problem.difficulty not in EARLY) + rank[4] + (3 if boss else 0)
    st.update(cls=cls if cls in CRAFTS else "", momentum=0, rank=foe.get("rank") or "common", level=int(foe.get("level") or me), me=int(me), known=int(foe.get("known") or 0), style=foe.get("style") or "fill",
              shield=shield, shield_max=shield, broken=0, limit=0, act=1, apt=0, breaks=0, limits=0, reflected=0, weak=[weak[0], weak[1]] if weak else [],
              pack=_pack(st, problem, foe, boss))
    if st["rank"] == "rival":
        st["race"] = n + 3
    _next_intent(st)
    return st


def _pack(st: dict, problem, foe: dict, boss: bool) -> list:
    """Some of them bring company. Small, and in the way."""
    if boss or problem.difficulty in ("GUIDED", "TUTORIAL") or foe.get("rank") in ("rival", "nemesis") or not foe.get("key"):
        return []
    roll = adventure._roll(problem.id, foe.get("marker", "")) % 100
    n = (2 if roll < 12 else 1 if roll < 38 else 0) if problem.difficulty != "EASY" else (1 if roll < 25 else 0)
    hp = max(8, st["hp_max"] // 6)
    return [{"hp": hp, "hp_max": hp} for _ in range(n)]


def _next_intent(st: dict) -> None:
    primary = st["elements"][st["seq"] % len(st["elements"])]
    special = BY_ELEMENT.get(primary if primary != elements.NEUTRAL else "", "PRESS")
    if st["band"] in ("GUIDED", "TUTORIAL") and not st["boss"]:
        cycle = [special]
    elif st["band"] == "EASY" and not st["boss"]:
        cycle = [special, "SHELL"]
    else:
        cycle = [special, "SHELL", special, "MEND", "DRAIN" if "VOID" in st["elements"] else "ENRAGE"]
    kind = cycle[(st["seq"] + st["phase"]) % len(cycle)]
    st["seq"] += 1
    st["rift"] = None
    st["intent"] = {"id": kind, "in": 2 if st["boss"] else 3}


def _live(rows):
    return [elements.StatusInstance.from_dict(r) for r in rows or () if r.get("id") in elements.STATUSES]


def _hurt_foe(st: dict, base: int, element: str, ev: list, *, crit: bool = False, how: str = "", apt: bool = False, chips: int = 0) -> int:
    foe = _live(st["foe"])
    defender = elements.Defender(element=st["elements"][0], statuses=foe, max_health=st["hp_max"], elements=tuple(st["elements"]))
    hit = elements.resolve_damage(base, element or elements.NEUTRAL, defender)
    damage = hit.damage
    if st["shell"]:
        # A line you wrote yourself goes through a guard and takes it with it.
        if crit:
            st["shell"] = 0
            ev.append({"t": "break", "text": "Written by hand. The guard goes with it."})
        else:
            damage = max(1, damage // 2)
            st["shell"] -= 1
    k = adventure.power(st.get("me", 1), st.get("level", 1)) * (1 + (0.05 * st.get("known", 0) if st.get("known", 0) > 1 else 0)) * (1.5 if st.get("broken") else 1.0) * (1.4 if apt else 1.0)
    damage = max(1, int(round(damage * k)))
    # Company takes a click for its master. A line written by hand goes through everyone.
    alive = [m for m in st.get("pack") or () if m["hp"] > 0]
    if alive:
        for m in alive if crit else alive[:1]:
            m["hp"] = max(0, m["hp"] - max(6, damage // (2 if crit else 1)))
            ev.append({"t": "minion", "i": st["pack"].index(m), "hp": m["hp"], "hp_max": m["hp_max"], "text": "One of them goes down." if not m["hp"] else ""})
        if not crit:
            damage = max(1, damage // 2)
    ev.append({"t": "hit", "damage": damage, "apt": bool(apt), "element": hit.attacker_element, "kind": hit.kind, "label": elements.MATCHUP_LABEL.get(hit.kind, ""), "crit": crit, "how": how})
    _drain(st, damage)
    _react(st, element, ev)
    _chip(st, chips + (hit.kind == "OPPOSED") + bool(crit) + bool(apt), ev)
    _phase(st, ev)
    return damage


def _chip(st: dict, n: int, ev: list) -> None:
    """Shields. A weakness, a written line or the right idea each take one off,
    and the turn the last one goes is the turn to spend everything."""
    if n <= 0 or st.get("broken") or not st.get("shield") or st["hp"] <= 0:
        return
    st["shield"] = max(0, st["shield"] - n)
    ev.append({"t": "chip", "left": st["shield"], "of": st["shield_max"]})
    if st["shield"]:
        return
    st["broken"], st["shell"], st["breaks"] = 2, 0, st["breaks"] + 1
    charge(st, 20)
    if st.get("intent"):
        st["intent"]["in"] = max(st["intent"]["in"], 1) + 2
        st["rift"] = None
    ev.append({"t": "shatter", "text": "BREAK. It cannot act, and for two turns everything you land hits half as hard again."})


def _phase(st: dict, ev: list) -> None:
    """A boss is three fights. Each one starts with a new shield."""
    if not st.get("boss") or st["hp"] <= 0:
        return
    # By blood or by lines, whichever comes first: a short spell is finished long
    # before a boss is, and it still owes you all three acts.
    done = max(1 - st["hp"] / st["hp_max"], (st["i"] + 1) / max(1, len(st["steps"])) - .08)
    act = min(st.get("act", 1) + 1, 3 if done >= 2 / 3 else 2 if done >= 1 / 3 else 1)
    if act <= st.get("act", 1):
        return
    st["act"], st["broken"] = act, 0
    st["shield"] = st["shield_max"] = st["shield_max"] + 1
    st["elements"] = st["elements"][1:] + st["elements"][:1]
    st["foe"], st["rage"] = [], 1
    ev.append({"t": "phase", "n": act, "text": "It stops pretending. New shield, and it is angry." if act == 2 else "The last of it. Everything it has left."})
    if st.get("ally") and act == 2:
        st["ally"] = False
        blow = max(6, st["hp_max"] // 8)
        _drain(st, blow)
        ev.append({"t": "ally", "damage": blow, "text": "Kestrel drops out of nowhere. “You looked busy.”"})


def charge(st: dict, n: int) -> None:
    st["limit"] = min(100, st.get("limit", 0) + int(round(n * (1.4 if st.get("cls") == "artificer" else 1))))


LIMITS = {
    "analyst": "The Whole Argument", "berserker": "First Draft, Last Word", "archivist": "Everything Ever Read", "warden": "Nothing Gets Past",
    "artificer": "Built To Do This", "seer": "Seen Coming", "": "Stand and Deliver",
}


# WHO YOU ARE, IN A FIGHT. Each class has one thing that is always true of it and
# one thing its limit does that nobody else's does. They are worth about the same
# over a fight and each one leans on the habit the class was written around.
CRAFTS = {
    "analyst": ("Finds the flaw", "The right idea takes two shields off it, not one.", "Takes every shield it has left."),
    "berserker": ("Momentum", "Each right line in a row hits harder, up to half as hard again. A miss ends it.", "Hits half as hard again."),
    "archivist": ("Nothing forgotten", "Every right line gives back two more focus.", "Fills your focus."),
    "warden": ("Braced", "Everything that hits you hits a quarter less hard.", "Heals a third of your stamina and wards you twice."),
    "artificer": ("Prepared", "Your limit fills almost half as fast again.", "Your companion is ready, and its spell is two turns further off."),
    "seer": ("Already read it", "Six more seconds on every interrupt, and each one takes another shield.", "Whatever it was about to do never happens."),
}


def limit(st: dict, name: str, element: str, ev: list, *, pet: str = "") -> dict:
    """The move you have been building all fight. Everyone joins in on a break."""
    if st.get("limit", 0) < 100:
        return {"error": "not ready", "message": "Your limit is not full yet. Written lines, broken spells and hits you take all fill it."}
    st["limit"], st["limits"] = 0, st["limits"] + 1
    together = bool(st.get("broken"))
    cls, out = st.get("cls", ""), {}
    ev.append({"t": "limit", "name": name, "cls": cls, "together": together, "pet": pet if together else "", "element": element,
               "text": f"{name}." + (" It is wide open, and everybody goes in at once." if together else "")})
    for m in st.get("pack") or ():
        m["hp"] = 0
    _hurt_foe(st, int(max(22, st["hp_max"] // (3 if together else 4)) * (1.5 if cls == "berserker" else 1)), element, ev, crit=True, how="limit", chips=99 if cls == "analyst" else 2)
    if _spent(st, ev):
        return out
    if cls == "archivist":
        out["focus"] = 999
    elif cls == "warden":
        out["heal"], st["ward"] = 1 / 3, min(3, st["ward"] + 2)
    elif cls == "artificer":
        st["pet"] = PET_FULL
        st["intent"]["in"] = min(5, st["intent"]["in"] + 2)
        st["rift"] = None
    elif cls == "seer":
        countered(st, ev, name)
    return out


def _drain(st: dict, damage: int) -> None:
    st["over"] += max(0, damage - st["hp"])
    st["hp"] = max(0, st["hp"] - damage)


def _react(st: dict, element: str, ev: list) -> int:
    focus = 0
    for row in list(st["foe"]):
        rule = REACTIONS.get((row["id"], element))
        if not rule:
            continue
        if rule.get("eats"):
            st["foe"].remove(row)
        ev.append({"t": "reaction", "name": rule["name"], "text": rule["text"], "damage": rule["burst"], "element": element})
        _drain(st, rule["burst"])
        if rule.get("gives"):
            afflict(st, rule["gives"], ev)
        if rule.get("delay") and st.get("intent"):
            st["intent"]["in"] += rule["delay"]
        focus = rule.get("focus", 0)
        st["gain"] = st.get("gain", 0) + focus
        break
    return focus


def afflict(st: dict, status: str, ev: list) -> None:
    foe = _live(st["foe"])
    landed = elements.inflict(foe, status)
    st["foe"] = [s.to_dict() for s in foe]
    if landed.get("applied"):
        ev.append({"t": "foe_status", "status": status, "text": landed["line"]})


def countered(st: dict, ev: list, by: str) -> None:
    """The act never happens, and the enemy is open because of it."""
    was = INTENTS[st["intent"]["id"]]["name"]
    st["counters"] += 1
    st["opening"] = 1
    charge(st, 15)
    _chip(st, 2 if st.get("cls") == "seer" else 1, ev)
    st["gain"] = st.get("gain", 0) + 3
    ev.append({"t": "counter", "name": was, "by": by, "text": f"{by} answers {was}. It never happens, and your next strike lands on an opening."})
    _next_intent(st)


def strike(problem, st: dict, text: str, how: str, *, element: str, bond_element: str = "") -> dict:
    """One answer. Returns {"ok", "events", ...}; the caller runs the enemy."""
    ev: list = []
    here = st["steps"][st["i"]]
    part = st["parts"][here]
    text = (text or "").strip()
    ok, why = same(text, part["text"]), ""
    if not ok and text:
        ok, why = _in_place(problem, st, here, text)
    st["spell_used"] = False
    if not ok:
        st["streak"], st["missed"], st["momentum"] = 0, st["missed"] + 1, 0
        if st.get("race"):
            st["race"] = max(0, st["race"] - 2)
        return {"ok": False, "events": ev, "why": why or "Nothing was written."}
    st["by"][str(here)] = how
    st["clicked" if how == "click" else "typed"] += 1
    st["blind"] += how == "blind"
    st["streak"] = st["streak"] + 1 if how != "click" else 0
    st["best"] = max(st["best"], st["streak"])
    base = HIT[how] + min(12, 2 * max(0, st["streak"] - 1))
    if st.get("cls") == "berserker":
        base = int(round(base * (1 + 0.1 * st.get("momentum", 0))))
        st["momentum"] = min(5, st.get("momentum", 0) + 1)
    if st["opening"]:
        base, st["opening"] = int(base * 1.5), 0
    if st["brand"]:
        element = st["brand"].pop(0)
    apt = bool(st.get("weak") and re.search(st["weak"][1], text))
    st["apt"] = st.get("apt", 0) + apt
    charge(st, 8 if how == "click" else 18)
    if st.get("race"):
        st["race"] = max(0, st["race"] - 1)
    _hurt_foe(st, base, element, ev, crit=how != "click", how=how, apt=apt, chips=int(apt and st.get("cls") == "analyst"))
    st["pet"] = min(PET_FULL, st["pet"] + (1 if how == "click" else 2))
    st["gain"] = st.get("gain", 0) + FOCUS[how] + (2 if st.get("cls") == "archivist" else 0)
    st["i"] += 1
    st["open"] = st["band"] in EARLY
    if st["i"] < len(st["steps"]):
        beat(st, ev)
    return {"ok": True, "events": ev, "line": st["parts"][here]["text"]}


def _in_place(problem, st: dict, here: int, text: str) -> tuple:
    """Run it where it stands. Passing is the only definition of right."""
    parts = [dict(p) for p in st["parts"]]
    rest = st["steps"][st["i"]:]
    later = next((i for i in rest[1:] if same(text, parts[i]["text"])), None)
    if later is not None:
        # A real line, met early. Sometimes that is a perfectly good order.
        span = [i for i in rest if i <= later]
        if len({parts[i]["indent"] for i in span}) == 1 and all(parts[i]["given"] is False or i in span for i in range(here, later + 1)):
            moved = [parts[later]["text"]] + [parts[i]["text"] for i in span[:-1]]
            for i, t in zip(span, moved):
                parts[i]["text"] = t
        else:
            return False, "That line belongs in this function, but not here. Something has to happen first."
    else:
        parts[here]["text"] = text
        body = here + 1 < len(parts) and parts[here + 1]["indent"] > parts[here]["indent"]
        if text.endswith(":") and not body:
            return False, "That line opens a block, and nothing here goes inside one."
        if body and not text.endswith(":"):
            return False, "The next line is indented under this one, so this one has to end in a colon."
    report = sandbox.run_tests(join(parts), problem.entry, problem.all_tests, timeout_ms=1500, wall_seconds=8)
    if report.all_passed:
        st["parts"] = parts
        return True, ""
    if report.phase == "syntax":
        return False, "Python cannot read that line. " + _plain(report.error)
    bad = next((t for t in report.tests if not t.passed), None)
    shown = {t["name"] for t in problem.visible_tests}
    if bad is None:
        return False, "It runs forever, or not at all, with that line in place. " + _plain(report.error)
    if later is not None:
        return False, "That line belongs in this function, but not here. Something has to happen first."
    if bad.name in shown:
        case = next(t for t in problem.visible_tests if t["name"] == bad.name)
        call = f"With that line in place, `{problem.entry.get('name', 'it')}({', '.join(repr(a) for a in case['args'])[:70]})`" \
            if problem.entry.get("kind") == "function" and "args" in case else f"With that line in place, “{bad.name}”"
        if bad.status == "exception":
            return False, f"{call} stops with {_plain(bad.message)}."
        if bad.status == "timeout":
            return False, f"{call} never finishes."
        if bad.got is not None and bad.expected is not None:
            return False, f"{call} gives `{str(bad.got)[:80]}`. It should give `{str(bad.expected)[:80]}`."
        return False, f"{call} gives the wrong answer."
    return False, "With that line in place the examples pass, and an input you have not been shown does not."


def _plain(error) -> str:
    if isinstance(error, dict):
        error = error.get("message") or error.get("type") or ""
    return str(error or "").strip().split("\n")[-1][:160]


def beat(st: dict, ev: list) -> None:
    """Between turns: afflictions bite the enemy, and its clock moves."""
    if st["hp"] > 0 and st["foe"]:
        foe = _live(st["foe"])
        tick = elements.tick_statuses(foe, st["hp_max"])
        st["foe"] = [s.to_dict() for s in foe]
        if tick["damage"]:
            _drain(st, tick["damage"])
            ev.append({"t": "foe_dot", "damage": tick["damage"], "text": " ".join(tick["lines"][:2])})
    if st.get("broken"):
        st["broken"] -= 1
        if not st["broken"]:
            st["shield"] = st["shield_max"]
            ev.append({"t": "mended", "text": "It gets its guard back up."})
    if _spent(st, ev):
        return
    st["intent"]["in"] -= 1
    if st["intent"]["in"] <= 0:
        ev.append({"t": "act", "id": st["intent"]["id"]})
    elif st["intent"]["in"] == 1:
        open_rift(st, ev)


def open_rift(st: dict, ev: list) -> None:
    """The enemy's spell, as code, with a piece missing. One attempt."""
    row = counterspell.pick(st["intent"]["id"], "BOSS" if st["boss"] else st["band"], st.setdefault("read", []), f"{st['problem']}:{st['seq']}")
    st["read"] = (st["read"] + [row["id"]])[-12:]
    st["rift"] = {"id": row["id"], "at": 0.0, "seconds": counterspell.WINDOW.get(st["band"], 20) + (6 if st.get("cls") == "seer" else 0), "style": st.get("style", "fill")}
    ev.append({"t": "rift", "text": counterspell.STYLE_SAYS[st["rift"]["style"]]})


def seal_rift(st: dict, text: str, how: str, now: float, ev: list, *, timed: bool = True) -> dict:
    """Fill the hole. Picking interrupts; writing it sends it back."""
    rift, st["rift"] = st.get("rift"), None
    if not rift or not st.get("intent"):
        return {"ok": False, "why": "There is nothing being cast."}
    row = counterspell.BY_ID[rift["id"]]
    late = timed and rift["at"] and now - rift["at"] > rift["seconds"] + counterspell.GRACE
    ok = not late and counterspell.answers(row, text, rift.get("style", "fill"))
    out = {"ok": ok, "late": bool(late), "why": row["why"], "answer": row["answer"], "code": row["code"].replace(counterspell.HOLE, row["answer"], 1), "makes": repr(row["makes"])}
    if ok:
        element = INTENTS[st["intent"]["id"]]["element"]
        countered(st, ev, "You" if how == "click" else "Your own line")
        if how != "click":
            st["pet"] = min(PET_FULL, st["pet"] + 1)
            st["reflected"] = st.get("reflected", 0) + 1
            _hurt_foe(st, 14, OPPOSED_BY.get(element, elements.NEUTRAL), ev, crit=True, how="return")
            _spent(st, ev)
    else:
        ev.append({"t": "rift_lost", "text": "Too slow. The spell closes." if late else "That is not the piece. The spell closes."})
    return out


def _spent(st: dict, ev: list) -> bool:
    if st["hp"] > 0:
        return False
    if st.get("intent"):
        st["intent"] = st["rift"] = None
        ev.append({"t": "broken", "text": "It has nothing left to fight with. Finish the code and it is over."})
    return True


def cast(st: dict, spell_id: str, ev: list, *, bond: float = 1.0) -> dict:
    """Everything a spell does to the ENEMY and the clock. The engine owns the
    player's bars and applies `heal`, `ward` and `cleanse` from what comes back."""
    sp, out = SPELLS[spell_id], {"heal": 0.0, "cleanse": False}
    st["spell_used"] = True
    intent = st.get("intent")
    ev.append({"t": "spell", "id": spell_id, "name": sp["name"], "element": sp["element"]})
    if intent and intent["id"] in sp["counter"]:
        countered(st, ev, sp["name"])
    elif intent and spell_id == "breakpoint":
        open_rift(st, ev)
    if sp["element"]:
        _hurt_foe(st, int(round(5 * bond)), sp["element"], ev, how="spell")
    if spell_id == "try_except":
        st["ward"] = min(2, st["ward"] + 1)
    elif spell_id == "restore":
        out["heal"] = 1 / 3
    elif spell_id == "breakpoint":
        afflict(st, "SHOCKED", ev)
    elif spell_id == "cinder":
        afflict(st, "BURNING", ev)
        st["brand"] = ["FIRE", "FIRE"]
    elif spell_id == "stillwater":
        afflict(st, "CHILLED", ev)
        if st.get("intent"):
            st["intent"]["in"] = min(4, st["intent"]["in"] + 1)
    elif spell_id == "leak":
        afflict(st, "POISONED", ev)
    elif spell_id == "assertion":
        if st["shell"]:
            st["shell"] = 0
            ev.append({"t": "break", "text": "The guard breaks."})
        afflict(st, "STAGGERED", ev)
    elif spell_id == "collect":
        out["cleanse"], st["rage"] = True, 0
        afflict(st, "VOIDED", ev)
    _spent(st, ev)
    return out


def pet_acts(st: dict, pet_id: str, element: str, rank: int, ev: list) -> dict:
    sk, out = PET_SKILLS[pet_id], {"heal": 0.0, "cleanse": False, "focus": 0}
    st["pet"] = 0
    ev.append({"t": "pet", "pet": pet_id, "name": sk["name"], "element": element, "text": sk["text"]})
    for what in sk["does"]:
        if what == "hit":
            _hurt_foe(st, 9 + 2 * rank, element, ev, how="pet")
        elif what == "interrupt" and st.get("intent"):
            countered(st, ev, sk["name"])
        elif what == "break" and st["shell"]:
            st["shell"] = 0
            ev.append({"t": "break", "text": "The guard breaks."})
        elif what == "status" and element in elements.ELEMENTS:
            afflict(st, elements.ELEMENTS[element].status, ev)
        elif what == "delay" and st.get("intent"):
            st["intent"]["in"] = min(5, st["intent"]["in"] + 2)
        elif what == "ward":
            st["ward"] = min(3, st["ward"] + 1)
        elif what == "heal":
            out["heal"] += 0.25 + 0.03 * rank
        elif what == "cleanse":
            out["cleanse"] = True
        elif what == "focus":
            out["focus"] += 8
    _spent(st, ev)
    return out


# ==========================================================================
# What it was worth
# ==========================================================================

def share(st: dict) -> float:
    n = st.get("typed", 0) + st.get("clicked", 0)
    return st.get("typed", 0) / n if n else 0.0


def evidence(st: dict, served: int) -> tuple:
    """(rung, rank ceiling, hints). What this clear may honestly be filed as."""
    if not st or not (st.get("typed") or st.get("clicked")):
        return served, "", 0
    s = share(st)
    if s >= 1.0:
        return min(served or 3, 3), "", 0
    easy = st["band"] in ("GUIDED", "TUTORIAL")
    if s >= 0.5:
        return min(served or 2, 2), "A", 0
    return 1, "B", 0 if easy else 1


def reward(st: dict | None, band: str, *, raw: bool) -> dict:
    """The XP multiplier, itemised, so the report can say where it came from."""
    rows = []
    if raw:
        rows.append(("WRITTEN RAW", RAW_RATE.get(band, 0.75)))
    elif st:
        s = share(st)
        if s:
            rows.append((f"TYPED {st['typed']} OF {st['typed'] + st['clicked']}", round(TYPE_RATE.get(band, 0.5) * s, 3)))
        if st["blind"]:
            rows.append(("WITHOUT LOOKING", min(0.2, 0.05 * st["blind"])))
        if st["counters"]:
            rows.append((f"{st['counters']} COUNTERED", min(0.25, 0.08 * st["counters"])))
        if st["over"] >= st["hp_max"] * 0.25:
            rows.append(("OVERKILL", 0.1))
        if not st["missed"]:
            rows.append(("NO MISTAKES", 0.1))
        if st.get("breaks"):
            rows.append((f"{st['breaks']} SHIELD{'S' if st['breaks'] > 1 else ''} BROKEN", min(0.15, 0.05 * st["breaks"])))
        if st.get("limits"):
            rows.append(("LIMIT MOVE", 0.05))
    return {"multiplier": round(1 + sum(v for _, v in rows), 3), "rows": [{"name": n, "bonus": v} for n, v in rows]}


def ink(book: dict, lines: int) -> int:
    """Bank lines written by hand. Returns the stat points that just came due."""
    before = int(book.get("lines", 0))
    book["lines"] = before + int(lines)
    return sum(1 for m in INK_MARKS if before < m <= book["lines"])


def ink_view(book: dict) -> dict:
    n = int((book or {}).get("lines", 0))
    return {"lines": n, "next": next((m for m in INK_MARKS if m > n), None), "earned": sum(1 for m in INK_MARKS if m <= n)}


# ==========================================================================
# What the client is told
# ==========================================================================

def view(problem, st: dict, *, options: bool = True) -> dict:
    """Never the answer: `parts` stays on this side, and a line reaches the page
    only once it has been landed."""
    if not st:
        return {}
    done = st["i"] >= len(st["steps"])
    at = None if done else st["steps"][st["i"]]
    rows = []
    for i, p in enumerate(st["parts"]):
        if done or i < at or p["given"]:
            rows.append({"text": p["text"], "indent": p["indent"], "by": st["by"].get(str(i), ""), "ahead": bool(not done and i > at)})
        else:
            rows.append({"text": "", "indent": p["indent"], "now": i == at, "ahead": i > at})
    intent = st.get("intent")
    out = {k: st[k] for k in ("hp", "hp_max", "typed", "clicked", "blind", "streak", "ward", "shell", "rage", "opening", "spell_used", "pet", "counters", "over", "elements", "boss")}
    out.update({"turn": st["i"], "turns": len(st["steps"]), "done": done, "rows": rows, "pet_full": PET_FULL, "brand": list(st["brand"]), "foe": st["foe"],
                "gloss": "" if done else gloss(st["parts"][at]["text"]), "open": bool(st["open"]), "code": join(st["parts"]) if done else "",
                "sofar": "\n".join(" " * r["indent"] + r["text"] for r in rows if r["text"]),
                "options": candidates(problem, st, 3 if st["band"] in ("GUIDED", "TUTORIAL") else 4) if options and st["open"] and not done else [],
                "hits": HIT, "style": st.get("style", "fill"), "weak": (st.get("weak") or [""])[0], "pack": st.get("pack") or [],
                **{k: st.get(k, 0) for k in ("level", "me", "known", "shield", "shield_max", "broken", "limit", "act", "race")}, "rank": st.get("rank", "common")})
    craft = CRAFTS.get(st.get("cls", ""))
    if craft:
        out["craft"] = {"cls": st["cls"], "name": craft[0], "text": craft[1], "limit": LIMITS[st["cls"]], "limit_text": craft[2], "momentum": st.get("momentum", 0)}
    if intent:
        spec = INTENTS[intent["id"]]
        answers = [s for s, v in SPELLS.items() if intent["id"] in v["counter"]] + ["breakpoint"]
        rift = st.get("rift")
        out["rift"] = {"waiting": True, "seconds": rift["seconds"]} if rift else None
        out["intent"] = {"id": intent["id"], "name": spec["name"], "element": spec["element"], "in": intent["in"], "tell": spec["tell"], "kind": spec["kind"], "answers": list(dict.fromkeys(answers))}
    return out


def self_check(problems) -> dict:
    """Every teachable problem yields turns, and its own lines rebuild it."""
    bad, turns = [], []
    for p in problems:
        if p.encounter_kind not in KINDS or p.entry.get("kind") not in ("function", "class_ops"):
            continue
        try:
            made = plan(p)
            if not same(join(made["parts"]), p.canonical_solution) and ast.dump(ast.parse(join(made["parts"]))) != ast.dump(ast.parse(p.canonical_solution)):
                bad.append((p.id, "does not rebuild"))
            st = {**made, "i": 0}
            for k in range(len(made["steps"])):
                st["i"] = k
                opts = candidates(p, st, 4)
                right = made["parts"][made["steps"][k]]["text"]
                if opts.count(right) != 1 or len(opts) < 3:
                    bad.append((p.id, k, opts))
            turns.append(len(made["steps"]))
        except (SyntaxError, ValueError) as exc:
            bad.append((p.id, repr(exc)))
    return {"ok": not bad, "problems": len(turns), "bad": bad, "none": turns.count(0), "average": round(sum(turns) / max(1, len(turns)), 2)}
