"""Everything between the fights, and what the fights are worth out there.

Creatures with levels and tempers, elites, a nemesis, the codex, bounties,
feats, the day's first wins and Kestrel's duels.
Each is a familiar idea from a bigger game, kept to the part that makes writing
Python more fun:

  Pokemon          an animal has a type and a level, and a book you fill
  Final Fantasy    a limit move you build up to
  Octopath         a guard with a number on it, and the turn it breaks
  Persona          bonds that pay, and the all-out moment after a break
  The Witcher      a notice board; knowing a monster makes you better at it
  Shadow of Mordor the one that beat you gets a name
  World of Warcraft rested wins, daily work, titles for odd feats

TWO RULES IT KEEPS. Nothing here grades anything: a level changes how hard a
line lands and never whether it was right. And nothing here exists in a measured
run: callers only ask on a fight that `Game._costs_to_leave` says is a fight.
"""
from __future__ import annotations

import hashlib
import time

from . import items, world

STATE_KEY = "adventure"

# How dangerous a place is, in the order the road reaches it.
REGION_LEVEL = {
    "python_village": 1, "fields_of_syntax": 3, "hashmap_highlands": 5, "stringwood_labyrinth": 7, "array_caverns": 8,
    "sliding_window_marsh": 10, "twin_pointer_pass": 12, "stack_queue_mines": 14, "debugging_dungeon": 15,
    "recursive_forest": 17, "binary_tree_canopy": 19, "matrix_citadel": 20, "graph_wastes": 22, "dp_ruins": 24,
    "complexity_tower": 26, "coding_coliseum": 27, "null_kings_castle": 30,
}

# key: (name, element, temper, interrupt style)
#   temper  hunt  comes after you if you are the lower level
#           bold  only if you walk right up to it
#           calm  stands its ground
#           shy   keeps away, and runs from anybody much stronger
#   style   fill  its spell is missing a piece
#           read  its spell is whole: say what it makes
#           fix   its spell has a wrong piece in it: put the right one in
_C = """
tuftling|Tuftling|NEUTRAL|shy|fill
fieldadder|Field Adder|NEUTRAL|bold|fill
thistleback|Thistleback|NEUTRAL|calm|fill
quillfox|Quill Fox|NEUTRAL|shy|read
mossling|Mossling|NEUTRAL|calm|fill
puddlewisp|Puddle Wisp|COLD|bold|read
gourdling|Gourdling|NEUTRAL|hunt|fix
hedgeknight|Hedge Knight|BRUTE|hunt|fix
emberwing|Emberwing|FIRE|bold|fill
cinderhound|Cinder Hound|FIRE|hunt|fill
slagworm|Slag Worm|FIRE|calm|fix
ashmoth|Ash Moth|FIRE|shy|read
rimewolf|Rime Wolf|COLD|hunt|fill
snowshrike|Snow Shrike|COLD|bold|fill
frostcairn|Frost Cairn|COLD|calm|fix
icemantis|Ice Mantis|COLD|hunt|read
webstalker|Web Stalker|POISON|hunt|read
lashvine|Lash Vine|POISON|calm|fill
spinetoad|Spine Toad|POISON|bold|fill
stiltheron|Stilt Heron|POISON|shy|read
gravelape|Gravel Ape|BRUTE|hunt|fill
drillgrub|Drill Grub|BRUTE|calm|fix
chiselmite|Chisel Mite|BRUTE|shy|fix
plinthguard|Plinth Guard|BRUTE|calm|fix
stormram|Storm Ram|LIGHTNING|hunt|fill
arcshrike|Arc Shrike|LIGHTNING|bold|read
coilworm|Coil Worm|LIGHTNING|calm|fix
rodwalker|Rod Walker|LIGHTNING|bold|fix
bonepike|Bone Pike|VOID|hunt|fix
gravehound|Grave Hound|VOID|hunt|fill
shade|Shade|VOID|bold|read
skullswarm|Skull Swarm|VOID|hunt|read
leafmonkey|Leaf Monkey|NEUTRAL|shy|fill
dartwren|Dart Wren|NEUTRAL|shy|read
gildscarab|Gild Scarab|NEUTRAL|calm|fix
tilewight|Tile Wight|NEUTRAL|hunt|read
sandjackal|Sand Jackal|NEUTRAL|hunt|fill
sanddervish|Sand Dervish|NEUTRAL|bold|read
memoriam|Memoriam|NEUTRAL|bold|read
briarbear|Briar Bear|POISON|hunt|fill
crowned_stag|Crowned Stag|NEUTRAL|bold|read
clay_sentinel|Clay Sentinel|BRUTE|bold|fix
brass_duelist|Brass Duelist|LIGHTNING|hunt|fix
scarecrow_king|Scarecrow King|FIRE|hunt|read
library_owl|Library Owl|VOID|bold|read
thunderhorn|Thunderhorn|LIGHTNING|hunt|fill
mirelord|Mirelord|POISON|hunt|fill
vaultbat|Vault Bat|BRUTE|hunt|read
hoarcolossus|Hoar Colossus|COLD|hunt|fix
kilnwalker|Kiln Walker|FIRE|hunt|fix
bonecrown|Bonecrown|VOID|hunt|read
spirewyrm|Spire Wyrm|COLD|hunt|read
kestrel|Kestrel|NEUTRAL|calm|read
"""
CREATURES = {r[0]: {"name": r[1], "element": r[2], "temper": r[3], "style": r[4]}
             for r in (line.split("|") for line in _C.strip().splitlines())}
ELITES = {"stringwood_labyrinth": "library_owl", "python_village": "scarecrow_king", "fields_of_syntax": "briarbear", "binary_tree_canopy": "crowned_stag",
          "dp_ruins": "clay_sentinel", "coding_coliseum": "brass_duelist"}

RANKS = {
    #            hp, blow, level, xp,  shield, loot
    "common":  (1.0, 1.0, 0, 1.0, 0, 0.0),
    "elite":   (1.45, 1.25, 2, 1.6, 2, 0.35),
    "nemesis": (1.55, 1.3, 2, 2.0, 2, 1.0),
    "rival":   (1.2, 1.0, 1, 1.5, 1, 0.0),
}


def _roll(*parts) -> int:
    return int(hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest()[:8], 16)


def new_state() -> dict:
    return {"codex": {}, "stats": {}, "feats": [], "title": "", "board": {"day": "", "rows": []}, "rested": {"day": "", "left": 3},
            "nemesis": None, "nemeses": 0, "duels": {"won": 0, "lost": 0, "last": ""}, "wound": "", "caches": [], "broken": {"day": "", "n": 0},
            "evolved": [], "bridges": []}


def of(state: dict) -> dict:
    row = state.setdefault(STATE_KEY, new_state())
    for key, value in new_state().items():
        row.setdefault(key, value)
    return row


def today(now: float | None = None) -> str:
    return time.strftime("%Y-%m-%d", time.localtime(now or time.time()))


# ------------------------------------------------------------- who is out there

def creature_level(region: str, marker: str, rank: str = "common") -> int:
    """The same creature is the same level every time you look at it."""
    return max(1, REGION_LEVEL.get(region, 1) + _roll(region, marker) % 4 - 1 + RANKS.get(rank, RANKS["common"])[2])


def levels_here(region: str) -> dict:
    """Every marker the map can put down, so the page never works a level out."""
    return {f"{region}-{kind}-{i}": creature_level(region, f"{region}-{kind}-{i}", rank) for kind, rank, n in (("encounter", "common", 40), ("elite", "elite", 10)) for i in range(n)}


def foe_for(state: dict, *, region: str, asked: dict | None = None, problem_id: str = "") -> dict:
    """The opponent, by the server's own reckoning. `asked` says who the player
    walked into; what that creature is worth is never the page's to say."""
    asked = asked if isinstance(asked, dict) else {}
    key = str(asked.get("key") or "")[:40]
    marker = str(asked.get("marker") or problem_id)[:80]
    rank = "elite" if asked.get("kind") == "elite" else "common"
    book, level = of(state), None
    foe = book.get("nemesis")
    if asked.get("kind") == "nemesis" and foe and foe["region"] == region:
        key, rank, level = foe["key"], "nemesis", int(foe["level"])
    elif asked.get("kind") == "rival":
        key, rank = "kestrel", "rival"
        level = int(state["player"]["level"]) + 1
    row = CREATURES.get(key) or {"name": "", "element": "", "temper": "calm", "style": "fill"}
    out = {"key": key if key in CREATURES else "", "marker": marker, "rank": rank, "level": level or creature_level(region, marker, rank),
           "name": row["name"], "element": row["element"], "style": row["style"], "region": region}
    if rank == "nemesis":
        out["name"] = foe["name"]
    known = int((book["codex"].get(out["key"]) or {}).get("won", 0))
    out["known"] = knowledge(known)
    return out


def power(mine: int, theirs: int) -> float:
    """What a level is worth to a blow you land."""
    return max(0.7, min(1.6, 1 + 0.06 * (mine - theirs)))


def menace(mine: int, theirs: int) -> float:
    """And to one that lands on you."""
    return max(0.6, min(1.6, 1 + 0.07 * (theirs - mine)))


# --------------------------------------------------------------- the codex

KNOWN_AT = (1, 3, 8, 20)
KNOWN = ("Unknown", "Met", "Studied", "Understood", "Mastered")


def knowledge(won: int) -> int:
    return sum(1 for n in KNOWN_AT if won >= n)


def codex_view(state: dict) -> dict:
    book = of(state)["codex"]
    rows = []
    for key, c in CREATURES.items():
        if key == "kestrel":
            continue
        row = book.get(key) or {}
        k = knowledge(int(row.get("won", 0)))
        rows.append({"key": key, "name": c["name"] if row else "", "element": c["element"] if k >= 1 else "", "temper": c["temper"] if k >= 2 else "",
                     "style": c["style"] if k >= 2 else "", "met": int(row.get("met", 0)), "won": int(row.get("won", 0)), "rank": k, "known": KNOWN[k],
                     "next": next((n for n in KNOWN_AT if n > int(row.get("won", 0))), None), "bonus": 5 * k if k > 1 else 0})
    return {"rows": rows, "found": sum(1 for r in rows if r["met"]), "of": len(rows), "mastered": sum(1 for r in rows if r["rank"] >= 4)}


# ------------------------------------------------------------------ bounties

def _bounties(state: dict, day: str, *, open_regions=()) -> list:
    here = [r for r in (open_regions or ["python_village"]) if r in REGION_LEVEL] or ["python_village"]
    lvl = int(state["player"]["level"])
    region = here[_roll(day, "r") % len(here)]
    pay = 20 + 4 * lvl
    pool = [
        ("win_in", 3, f"Win 3 fights in {world.REGION_BY_ID[region]['name']}.", region),
        ("typed", 12, "Write 12 lines by hand in fights.", ""),
        ("interrupt", 4, "Break 4 enemy spells before they land.", ""),
        ("break", 3, "Break through 3 enemies' shields.", ""),
        ("limit", 2, "Finish with your limit move twice.", ""),
        ("elite", 1, "Bring down an elite.", ""),
        ("clean", 2, "Win 2 fights without a wrong line.", ""),
        ("weakness", 5, "Land 5 lines that use what the enemy is weak to.", ""),
        ("cache", 1, "Open a rune cache.", ""),
    ]
    order = sorted(pool, key=lambda t: _roll(day, t[0]))[:3]
    return [{"id": f"{day}:{k}", "event": k, "need": n, "have": 0, "text": text, "region": where, "gold": int(pay * (1 + i * 0.25)), "xp": int(pay * 1.5), "done": False, "claimed": False}
            for i, (k, n, text, where) in enumerate(order)]


def board(state: dict, *, open_regions=(), now: float | None = None) -> dict:
    book, day = of(state), today(now)
    if book["board"]["day"] != day:
        book["board"] = {"day": day, "rows": _bounties(state, day, open_regions=open_regions)}
    return book["board"]


def claim(state: dict, bounty_id: str) -> dict:
    row = next((r for r in of(state)["board"]["rows"] if r["id"] == bounty_id), None)
    if not row or not row["done"] or row["claimed"]:
        return {"error": "nothing to collect", "message": "That one is not finished yet." if row and not row["done"] else "Already collected."}
    row["claimed"] = True
    state["player"]["gold"] += row["gold"]
    state["player"]["xp"] += row["xp"]
    lines = note(state, "bounty")
    return {"ok": True, "gold": row["gold"], "xp": row["xp"], "feats": lines["feats"]}


# --------------------------------------------------------------------- feats

FEATS = [
    # id, name, what for, stat, how many, title given
    ("first_blood", "First Line", "Win a fight.", "win", 1, ""),
    ("ten_wins", "Getting the Hang of It", "Win 10 fights.", "win", 10, "the Persistent"),
    ("hundred", "Centurion", "Win 100 fights.", "win", 100, "the Relentless"),
    ("hand1", "By Hand", "Write 25 lines yourself in fights.", "typed", 25, ""),
    ("hand2", "Calligrapher", "Write 200 lines yourself in fights.", "typed", 200, "the Calligrapher"),
    ("hand3", "The Long Hand", "Write 1,000 lines yourself in fights.", "typed", 1000, "of the Long Hand"),
    ("cut1", "Mid-Sentence", "Break 10 enemy spells.", "interrupt", 10, "the Interrupter"),
    ("cut2", "Speechless", "Break 75 enemy spells.", "interrupt", 75, "the Silencer"),
    ("back1", "Return to Sender", "Send 15 spells back by writing the piece.", "reflect", 15, "the Mirror"),
    ("break1", "Crowbar", "Break 10 shields.", "break", 10, "Shieldbreaker"),
    ("limit1", "Over the Line", "Use your limit move 10 times.", "limit", 10, "the Unbound"),
    ("elite1", "Bigger Than Me", "Bring down 5 elites.", "elite", 5, "Giantslayer"),
    ("elite2", "Trophy Wall", "Bring down 30 elites.", "elite", 30, "the Collector"),
    ("under1", "Punching Up", "Beat something five levels above you.", "underdog", 1, "the Underdog"),
    ("nem1", "Unfinished Business", "Beat the creature that beat you.", "nemesis", 1, "the Unforgiving"),
    ("clean1", "Spotless", "Win 10 fights without a wrong line.", "clean", 10, "the Spotless"),
    ("know1", "Naturalist", "Study 10 kinds of creature.", "studied", 10, "the Naturalist"),
    ("know2", "Field Guide", "Master 10 kinds of creature.", "mastered", 10, "the Encyclopedist"),
    ("board1", "Reliable", "Collect 10 bounties.", "bounty", 10, "the Reliable"),
    ("cache1", "Locksmith", "Open 10 rune caches.", "cache", 10, "the Locksmith"),
    ("duel1", "Even", "Beat Kestrel in a duel.", "duel", 1, "Kestrel's Equal"),
    ("weak1", "Read the Room", "Use an enemy's weakness 50 times.", "weakness", 50, "the Tactician"),
    ("chase1", "Not This Time", "Catch a captor before it gets away.", "chase", 1, "the Swift"),
    ("evo1", "Grown Up", "Help a companion grow into its full form.", "evolve", 1, "the Beloved"),
]
# Some feats hand you something to wear. feat: item
CLOAKS = {"ten_wins": "travellers_cloak", "elite1": "crimson_mantle", "board1": "leafwarden_cloak",
          "know1": "starfall_cloak", "nem1": "runebound_shroud", "evo1": "phoenix_mantle"}
FEAT_BY_ID = {f[0]: f for f in FEATS}


def note(state: dict, event: str, n: int = 1, *, region: str = "") -> dict:
    """One thing happened. Counts it, moves the board, and says what it earned."""
    book, out = of(state), {"feats": [], "bounties": []}
    if n <= 0:
        return out
    book["stats"][event] = int(book["stats"].get(event, 0)) + n
    for row in book["board"]["rows"]:
        hit = row["event"] == event or (row["event"] == "win_in" and event == "win" and row["region"] == region)
        if hit and not row["done"]:
            row["have"] = min(row["need"], row["have"] + n)
            if row["have"] >= row["need"]:
                row["done"] = True
                out["bounties"].append({"id": row["id"], "text": row["text"], "gold": row["gold"], "xp": row["xp"]})
    for fid, name, text, stat, need, title in FEATS:
        if stat == event and fid not in book["feats"] and book["stats"][event] >= need:
            book["feats"].append(fid)
            gift = CLOAKS.get(fid, "")
            bag = state.setdefault("inventory", [])
            if gift and gift not in bag:
                bag.append(gift)
            out["feats"].append({"id": fid, "name": name, "text": text, "title": title, "gift": items.BY_ID[gift].name if gift else ""})
    return out


def feats_view(state: dict) -> dict:
    book = of(state)
    return {"title": book["title"], "rows": [{"id": f[0], "name": f[1], "text": f[2], "title": f[5], "gift": items.BY_ID[CLOAKS[f[0]]].name if f[0] in CLOAKS else "", "need": f[4], "have": min(f[4], int(book["stats"].get(f[3], 0))), "done": f[0] in book["feats"]} for f in FEATS]}


def wear_title(state: dict, feat_id: str) -> dict:
    book = of(state)
    if feat_id and feat_id not in book["feats"]:
        return {"error": "not earned", "message": "That title has not been earned yet."}
    book["title"] = FEAT_BY_ID[feat_id][5] if feat_id else ""
    return {"ok": True, "title": book["title"]}


# --------------------------------------------------------- the first wins today

def rested(state: dict, now: float | None = None) -> int:
    row, day = of(state)["rested"], today(now)
    if row["day"] != day:
        row.update(day=day, left=3)
    return int(row["left"])


# ----------------------------------------------------------------- the nemesis

_EPITHETS = ("the Unanswered", "Line-Eater", "the Patient", "Ink-Drinker", "Who Waited", "the Last Word", "Null's Own", "the Loud", "Off-By-One", "the Grinning")


def beaten_by(state: dict, foe: dict) -> dict | None:
    """It won. It remembers, it grows, and it will be there when you come back."""
    if not foe or not foe.get("key") or foe.get("rank") == "rival":
        return None
    book, old = of(state), of(state).get("nemesis")
    if old and old["key"] == foe["key"] and foe.get("rank") == "nemesis":
        old["level"] += 1
        old["wins"] += 1
        return old
    name = f"{CREATURES[foe['key']]['name']} {_EPITHETS[_roll(foe['marker'], book['nemeses']) % len(_EPITHETS)]}"
    book["nemesis"] = {"key": foe["key"], "name": name, "level": int(foe["level"]) + 1, "region": foe["region"], "wins": 1}
    return book["nemesis"]


# ----------------------------------------------------------------- after a win

def settle(state: dict, foe: dict, st: dict, *, won_clean: bool, now: float | None = None) -> dict:
    """What the world makes of a win. The engine adds the numbers to the purse."""
    book, me = of(state), int(state["player"]["level"])
    rank = foe.get("rank", "common")
    out = {"foe": foe, "feats": [], "bounties": [], "xp": RANKS[rank][3], "notes": []}

    def did(event, n=1):
        got = note(state, event, n, region=foe.get("region", ""))
        out["feats"] += got["feats"]
        out["bounties"] += got["bounties"]
    did("win")
    did("typed", int(st.get("typed", 0)))
    if won_clean:
        did("clean")
    if rank == "elite":
        did("elite")
    if foe.get("level", 0) >= me + 5:
        did("underdog")
        out["xp"] *= 1.25
        out["notes"].append("It was far above you. +25% XP.")
    if rank == "nemesis" and book.get("nemesis"):
        out["notes"].append(f"{book['nemesis']['name']} is finished.")
        book["nemesis"], book["nemeses"] = None, book["nemeses"] + 1
        did("nemesis")
    if rank == "rival":
        book["duels"]["won"] += 1
        did("duel")
        out["notes"].append("Kestrel lowers her blade. “Good. Again sometime.”")
    if rested(state, now) > 0:
        book["rested"]["left"] -= 1
        out["xp"] *= 1.5
        out["rested"] = book["rested"]["left"]
        out["notes"].append("One of today's first three wins. +50% XP.")
    if foe.get("key") and rank != "rival":
        row = book["codex"].setdefault(foe["key"], {"met": 1, "won": 0})
        before = knowledge(int(row["won"]))
        row["won"] += 1
        after = knowledge(row["won"])
        out["codex"] = {"key": foe["key"], "name": CREATURES[foe["key"]]["name"], "won": row["won"], "rank": after, "known": KNOWN[after], "up": after > before,
                        "next": next((n for n in KNOWN_AT if n > row["won"]), None)}
        if after > before and after == 2:
            did("studied")
        if after > before and after == 4:
            did("mastered")
    out["xp"] = round(out["xp"], 3)
    return out


def self_check() -> dict:
    bad = [r["id"] for r in world.REGIONS if r["id"] not in REGION_LEVEL]
    bad += [k for k, c in CREATURES.items() if c["temper"] not in ("hunt", "bold", "calm", "shy") or c["style"] not in ("fill", "read", "fix")]
    bad += [e for e in ELITES.values() if e not in CREATURES]
    return {"ok": not bad, "bad": bad}
