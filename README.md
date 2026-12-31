<div align="center">

<img src="web/art/icon/icon-192.png" width="112" alt="A crowned cobra in front of a sword">

# PYTHON CODING GAUNTLET LEGEND
### The Algorithm Realms

**An HD-2D RPG for learning real Python. Every turn of a fight is a line of code.**

1,018 validated problems · 17 regions · 14 bosses · 16 dungeons · 74 quests · 6 classes
No accounts. No dependencies. It all runs on your machine.

[See the game and install it](https://joseantoniopau.github.io/Python-Coding-Gauntlet-Legend/)

![The title screen](docs/assets/hd-title.jpg)

</div>

---

## The pitch

Practice starts with small expressions and builds toward complete functions,
debugging, data structures and timed practicals. Writing, testing and revisiting
Python drives the adventure. Progress reports distinguish supported practice
from unaided work and first encounters with sealed material.

The RPG systems give practice a setting and a purpose:

| The game thing | The learning thing underneath |
|---|---|
| Your attack | Python you type. Damage scales with how much the cast actually demanded |
| Enemy weaknesses | The problem's real edge cases |
| Enemy resistances | Its performance ceiling — brute force genuinely bounces off |
| Your companion | The hint system. Its tier caps how deep a hint can go |
| Memory shrines | Spaced repetition over *patterns*, in disguised variants |
| Chapter gates | Evidence you can do the earlier thing unaided |
| Gold | Paid for graded Python. The best-paying loop in the game is fresh problems |
| The last boss | A timed practical, sealed, with every crutch removed |

---

## The HD-2D overhaul

![A village by day](docs/assets/hd-village.jpg)

The field and the fight are drawn by a WebGL2 renderer written for this game
(`web/js/hd2d/`), with no libraries: height-mapped ground, layered materials,
soft shadows, volumetric fog and light shafts, wet reflections, bloom, GPU
particles, weather, and a day that follows your clock. F1 switches to the
classic pixels, and so does any machine without WebGL2. Hold SHIFT to run.

**Code fights are turn based, and a turn is one line of Python.**

![A counterspell](docs/assets/hd-interrupt.jpg)

- **Click a line or type it.** Clicking hits for 10. Typing hits for 20, or 27
  if you never open the choices. The bonus XP for typing is largest in the first
  lessons, and lines written by hand add up to stat points.
- **Write the whole thing raw** at any time, for the largest bonus. The Timed
  Practical and the last room are always raw: no choices exist there.
- **Interrupts.** An enemy spell is a small piece of Python with a hole in it.
  Fill the hole before the clock runs out and the spell breaks. Type it and it
  goes back. The clock can be turned off in the menu.
- **Retreat, not a free exit.** You can run from a fight once, then not again
  until you have won two. If a fight has beaten you after honest tries, you can
  yield for a tenth of your gold. Practice sessions can always be left.
- **Elements.** Fire and Cold, Poison and Brute, Lightning and Void oppose each
  other. Weapon, matching gear, spells and companions all sit on that wheel, and
  crossing two of them sets off a reaction.
- **Spells and companions answer things.** The spell that counters what the
  enemy is preparing lights up. Each of the twelve companions has one skill.

**And around the lesson, a role-playing game.**

![An elite](docs/assets/hd-elite.jpg)

- **Levels you can see.** Every creature wears one. Hunters chase you while they
  outrank you and leave you alone once they do not. Walking away always works.
- **Shields and breaks.** Written lines, interrupts and the Python skill a
  creature hates chip its shield. At zero it is stunned and everything you land
  counts for more.
- **A limit move** that builds as you fight, different for each class.
- **Elites, packs and a nemesis.** Whatever beats you gets a name, a level and a
  grudge, and waits on the map for you.
- **Kestrel** will race you, line for line. Win three and she comes to the last fight.
- **A codex, a notice board, feats and titles.** Learn a creature and your lines
  land harder on it. Three jobs a day. The first three wins of the day pay extra.
- **Companions grow up**, legendary gear glows on the map and in the fight, and
  all six classes have their own look.
- **Seventeen landmarks**, villagers who go indoors at night, rune caches, and a
  broken bridge, hidden path or sealed way in every region that opens to one
  line of Python.

**New in 1.5: what you wear is what you see.**

![The same hero in different helms, coats, gloves, boots and weapons](docs/assets/hd-worn.jpg)

- **Every helm, coat, glove, boot, shield and weapon has its own look** on your
  character, on the map and in a fight. No two share a picture.
- **Your hero stays your hero.** Armour goes on over your own class, so a found
  helmet never swaps your face for somebody else's.
- **Class weapons change at all nine forge ranks.**
- **Blades face the enemy.** The Berserker's axe was being held backwards.

**New in 1.4.** (1.4.1 draws the same picture for a fraction of the work.)

![Kestrel strikes](docs/assets/hd-kestrel.jpg)

![The six classes in their own clothes, their own armour, and a legend](docs/assets/hd-classes.jpg)

- **Six classes that stay themselves.** Each has two bodies, its own armour set
  and its own legendary armour, on every pose, on the map and in a fight.
- **Six ways to fight.** Every class has a craft that is always working for it and
  a limit move nobody else has. Your class set comes one piece at a time from
  your first five bosses, and sometimes from an elite.
- **Everything you fight is painted four ways:** standing, striking, hurt and
  beaten. Companions walk, attack, cheer and flinch, before and after they grow.
- **Bosses fight in three acts,** each with a new shield, and stay the same boss
  for every question they ask.
- **Cloaks.** Six of them, earned by feats and never sold.
- **The story is staged by hand** and says less at a time. The full text is kept
  under *The story so far*, where any scene can be watched again.
- **When somebody is carried off, you can run it down.** Whoever sent it starts
  the next fight hurt.
- **Every creature has its own voice.**

What is finally graded is still your code, by the same tests as before. A fight
with clicked lines cannot rank above A, and mostly clicked ones stop at B, so
the mastery record still means what it says. See
[docs/18-hd2d-and-the-skirmish.md](docs/18-hd2d-and-the-skirmish.md).

---

## Classic mode and the practice tools

![Actual Python gameplay with the battle, code editor and passing visible trials](docs/assets/gameplay.jpg)

*The classic pixel mode, which F1 switches to.*

- **Original animated art:** a dedicated 40×48 battle hero with six poses,
  equipped previews, expressive portraits, distinct creature anatomy, transformed
  boss phases, 17 regional environments and four stages of town reconstruction.
  Layered cinematics use the characters actually present in their scripts.
- **Readable workspaces:** 16px code, a reversible focus view, keyboard-operated
  choices and file tabs, an offline display font, and motion effects confined to
  scene artwork.
- **Practice at your pace:** resumable 10, 20 or 40 minute expeditions and timed practical
  rehearsals. Choose balanced practice, review, a weak skill or fresh material.
  Pause or finish deliberately; ordinary code and explanation drafts can resume.
- **Learning records:** a personal grimoire with notes, previous attempts,
  assistance records and spaced-retention evidence. VISION can step through an
  actual bounded execution of your Python on a public example, with local values,
  calls, returns and generator suspension shown separately from concept demos.
- **More reasons to return:** constraint-changing boss rematches, companion
  journey panels, learning-earned cosmetic colors and Mini-Repo investigations
  with file diffs and ungraded hypothesis/evidence/regression notes.

Rehearsals are practice. Sealed assessment keeps its separate rules and finite
holdout pool. Explanation feedback reports topic coverage and quoted evidence;
it does not pretend to judge the quality of a practical explanation.

Open `/art.html` on the running local server for the renderer gallery. It includes
animation, silhouette checks, cinematic fixtures and PNG frame export. The
[design research](docs/15-reference-research.md) maps 16-bit RPG principles
to this game; [art direction](docs/08-art-direction.md) records the original
visual contracts. Music and fonts are credited separately.

See the [delivery and validation record](docs/16-polish-delivery.md) and the
[human playtest protocol](docs/17-playtest-protocol.md). Automated checks validate
specific behavior; human engagement and retained learning still require testing.

---

## It teaches the basics first, then ramps

The corpus is deliberately bottom-heavy, because the most common way a learning
game fails is opening at a difficulty that only helps people who don't need it.

```
GUIDED    258  ██████████████░░░░  fill in one expression
TUTORIAL  215  ████████████░░░░░░  guided, with the shape given
EASY      321  ██████████████████  on your own
MEDIUM    199  ███████████░░░░░░░  applied problem solving
HARD       25  █░░░░░░░░░░░░░░░░░  the deep end
```

**Encounter one is "what does `print(10 - 4)` show?"** — four choices, no function,
no indentation, no `return`. The first twenty-two problems contain no function at
all. Seven of your first twenty encounters are rungs on a 57-step chain that
introduces one idea at a time, and no concept is used before it is taught.

If you already write Python, the diagnostic knows: ace its writing trial and you
start at chapter IV with eight EASY and three MEDIUM problems in your first
twenty instead.

**Coverage** spans the whole practical: comprehensions, slicing, unpacking, the
standard library you're expected to reach for, OOP and dunder methods,
generators, decorators, closures, context managers, exceptions, linked lists,
trees, graphs, DP, backtracking, greedy and bit manipulation — plus **Mini-Repo
Battles**, which hand you a 3–8 file project with tests and deliberately mediocre
code and ask you to add a feature or fix a bug without breaking anything.

---

## Transfer Readiness

Ordinary RPG mastery measures familiarity with material you were taught. That is
a number that flatters you.

So **122 of the 1,018 problems are sealed** — held out permanently, whole
lineages at a time, so no sealed problem has a teachable sibling. Adventure Mode,
hints, spaced repetition and the coach can never reach them. They appear only in
measured runs, cold.

**Transfer Readiness** is computed only from sealed problems, met unaided, the
first time that lineage was ever attempted. It refuses to print a percentage
until it has ten samples, and shows its confidence band. Attempting a sealed
problem spends it, pass or fail — the hold-out is finite by design.

---

## Install it

You need nothing first. The installer brings its own private copy of Python,
asks for no administrator password, puts an icon on your desktop and opens the
game. Run the same line again to update; your save is kept.

**Mac** — open Terminal and paste:

```bash
curl -fsSL https://joseantoniopau.github.io/Python-Coding-Gauntlet-Legend/install.sh | bash
```

**Windows 10 or 11** — open PowerShell and paste:

```powershell
irm https://joseantoniopau.github.io/Python-Coding-Gauntlet-Legend/install.ps1 | iex
```

If you have already downloaded the source, double-click **`Install on Mac.command`**
or **`Install on Windows.bat`** instead. A Mac may refuse to open a downloaded
`.command` file the first time, which is why the line above is the easier way.

The game looks best with Chrome, Edge, Brave or Chromium installed, which give it
a window of its own. Otherwise it opens in your usual browser.

## Run it from source

With **Python 3.11+** and a browser, and no `pip install`:

```bash
git clone https://github.com/joseantoniopau/Python-Coding-Gauntlet-Legend.git
cd Python-Coding-Gauntlet-Legend
python3 run.py
```

On Windows, `py -3 run.py` or double-click **`Play on Windows.bat`**.

The game is a local server bound to `127.0.0.1` with a per-session token. Nothing
is sent anywhere. `./scripts/build_app.sh` builds the macOS app from a checkout;
add `--install` for the first install with a desktop icon. Quit the game before
rebuilding: the script stops if the app is running, so its interface and backend
stay on the same version. The [Installers workflow](.github/workflows/installers.yml)
runs both installers on real Mac and Windows machines and starts the game from
the icon they made.

### Where your save lives

| Platform | Save directory |
|---|---|
| macOS | `~/Library/Application Support/GauntletLegend` |
| Windows | `%APPDATA%\GauntletLegend` |
| Linux | `~/.local/share/gauntlet-legend` |

---

## Running your code safely

Your solutions run in a separate process behind four independent layers:

1. **`sandbox-exec` seatbelt** (macOS) — denies all network, denies writes outside a scratch dir
2. **POSIX resource limits** — CPU seconds, address space, file size, process count
3. **A parent wall-clock kill** — for anything that gets past the first two
4. **A per-test timeout** — so one runaway test doesn't take the batch with it

`python3 run.py check` checks blocked networking and runaway-loop timeout, and
reports whether the platform's hardened sandbox is available. The broader
regression suite covers additional boundaries; this command is a smoke check.

> **On Windows, layers 1 and 2 do not exist.** There is no seatbelt and no
> `resource` module, so isolation there rests on process separation and the
> wall-clock kill. The code you run is code you wrote, so the threat model is
> "my own infinite loop shouldn't wedge the machine" — but it is genuinely weaker
> than the macOS path, and you should know that.

---

## Timed Practical Mode is actually sealed

Adventure Mode teaches. Timed Practical Mode measures. The isolation is enforced
**server-side**: the pattern label is redacted, and hints, probes, companions,
items, the smith, the coach and every one of the 142 endpoints that could help
are refused with a `409` naming the capability. A test suite scans thousands of
payloads to keep it that way.

The final practical is that mode with the clock on and every crutch gone. The
fourteen bosses before it each remove exactly one, so arriving with nothing is
something you were trained for rather than ambushed by.

And it is given a reason. Before the practical, the Null King casts **the Last
Courtesy** — fourteen small dispossessions, one per crutch, in the order the
bosses took them, ending with the Obliging Hand lifting off finger by finger
into his open palm. The hints go out. The mentor is *"not in the room. I have
not harmed them. I have stopped including them."* A clock is added, and it is
the only thing he adds.

The spell explains the seal; **it does not change it.** `gauntlet/unmaking.py`
holds no state, reads no save, and cannot reach `finalexam.sealed()`, which
remains the one capability check in the codebase. That is proven rather than
asserted: a composed exam is byte-identical across three worlds — the module
deleted, present-but-unimported, and imported first. Skipping the cinematic
changes nothing about the exam that follows.

---

## What's in it

| | |
|---|---|
| Problems | 1,018 validated · 896 teachable · 122 sealed |
| World | 17 regions · 16 dungeons · 16 Mini-Repos · 14 bosses · 17 roaming apex monsters |
| People | 34 quest NPCs · 12 mentors · 17 vendors · 16 sages · a healer, a smith and a broker |
| Progression | 6 classes · 126 skill nodes · 6 signature blades × 9 rungs · 11 metals · 96 secret arts |
| Companions | 12, tiered, one at a time · 31 pieces of regalia |
| Combat | Turn-based · 6 elements in 3 opposed pairs · 12 potions · status effects · durability |
| Content | 74 quests in 17 chains · 126 items · 22 artifacts |
| Bestiary | 57 authored creature bodies plus 3 fallbacks · 17 regional rosters · 6 boss phase stages |
| The taken | 27 people across 14 holdings · freed by the boss that took them |
| Stakes | Death rewinds the game and never the player · autosaves on region entry and boss kills |

---

## Two rewards, and they are not the same reward

Every region boss took somebody out of its village. **Beat that boss and those
specific people walk out** — with their own lines, the boon they hand you, the
road it opens, and what changes back home. A rematch frees nobody, because they
are already out.

**Passing the practical is the other one**, and it is the end of the game rather
than a payout: the Null King's index stops pointing, everyone still in a niche
gets up on their own, and the cutscene is a roll call of what you actually did.

The ending reports those two counts separately, using the people actually
recorded in the save. Its roll call distinguishes personal rescues from the
people released by the fall of the index.

You can still sit the practical from the menu at level one having freed nobody,
and it is the same sealed, timed, unassisted exam. It measures you; it does not
end the game. **The portal gates the story. The practical gates the ending.
Nothing gates the practical.**

---

## Development

```bash
python3 run.py check           # verify the sandbox
python3 run.py build-corpus    # rebuild and re-validate every problem
python3 run.py doctor          # diagnose an installation
```

Run the full Python suite with `python3 -B -m unittest discover -s tests -v`.
It runs real sandboxed programs and corpus simulations, so allow roughly
30–45 minutes. A focused module can be run with
`python3 -m unittest discover -s tests -p 'test_keys_and_seal.py'`.
Current counts and results are recorded in [the delivery report](docs/16-polish-delivery.md).

There is one more verifier that needs a running server, and it drives the real
client with no browser — the actual `web/js` modules, under an instrumented
canvas, against real HTTP:

```bash
GAUNTLET_DATA_DIR="$(mktemp -d)" python3 run.py serve --port 8801 &
node scripts/verify/headless.mjs 8801
```

It walks boot, twenty-one screens, the road to a boss, one silhouette per phase
and the practical at zero keys, and reports what rendered: draw calls, canvases
allocated in the loop, and the four failure classes a parse check cannot see.
Use a disposable save as shown: this harness changes progression and opens a
measured assessment.

Applicable coding problems carry a reference implementation to compute expected
outputs and a canonical solution shown to the player. Validation checks that
they agree. Reading and puzzle encounters use their own answer and structural
checks; they do not all contain two executable implementations.

---

## Credits and licence

The HD characters, scenes, gear, title and app icon were **generated with
Higgsfield for this game**, then cut, dressed, lit and animated by the code in
`web/js/hd2d/` and `scripts/art/`. The classic pixel art is drawn by code at
runtime. No art is copied from an existing game. Art direction is in `docs/08-art-direction.md`, the story
in `docs/09-story-bible.md`.

Music is six licence-clear tracks from [Pixabay](https://pixabay.com/music/)
under the Pixabay Content License — nickpanek, alec_koff, Alex Morgan and
myshoun, credited in `web/audio/music/CREDITS.md`. The game synthesises its own
soundtrack as a fallback if they are absent.

Problem provenance distinguishes original exercises from reported coding
exercise patterns. All tasks are presented as Python learning material.

MIT — see [LICENSE](LICENSE).
