#!/usr/bin/env python3
"""Cut the cast sheets into one atlas: web/art/hd/actors.webp + actors.json.

    python3 scripts/art/pack_actors.py SOURCE_DIR

Development only: needs Pillow, numpy and scipy. Each sheet is a plain grid; a
figure is whatever is painted inside its cell. Missing sheets are skipped.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[2] / "web" / "art" / "hd"
CLASSES = ["analyst", "berserker", "archivist", "warden", "artificer", "seer"]

# sheet: (cols, rows, key prefix, names, height in tiles, atlas pixels per figure)
G = {
    "mob0": (3, 2, "mob", "emberwing cinderhound slagworm ashmoth rimewolf snowshrike", 1.75, 128),
    "mob1": (3, 2, "mob", "frostcairn icemantis webstalker lashvine spinetoad stiltheron", 1.8, 128),
    "mob2": (3, 2, "mob", "gravelape drillgrub chiselmite plinthguard stormram arcshrike", 1.8, 128),
    "mob3": (3, 2, "mob", "coilworm rodwalker bonepike gravehound shade skullswarm", 1.85, 128),
    "mob4": (3, 2, "mob", "tuftling fieldadder leafmonkey dartwren gildscarab tilewight", 1.6, 128),
    "mob7": (3, 2, "mob", "thistleback quillfox mossling puddlewisp gourdling hedgeknight", 1.45, 128),
    "big5": (3, 2, "mob", "briarbear crowned_stag clay_sentinel brass_duelist scarecrow_king library_owl", 2.7, 200),
    "evo0": (3, 2, "evo", "jaguar snake llama penguin raptor axolotl", 1.5, 130),
    "evo1": (3, 2, "evo", "tortoise nautilus crow boar octopus beast", 1.5, 130),
    "land0": (3, 2, "land", "python_village fields_of_syntax hashmap_highlands stringwood_labyrinth array_caverns sliding_window_marsh", 5.0, 300),
    "land1": (3, 2, "land", "twin_pointer_pass stack_queue_mines matrix_citadel recursive_forest binary_tree_canopy graph_wastes", 5.0, 300),
    "land2": (3, 2, "land", "dp_ruins debugging_dungeon complexity_tower coding_coliseum null_kings_castle -", 5.0, 300),
    "mob6": (3, 2, "mob", "bonecrown sandjackal sanddervish - - strayling", 1.7, 160),
    "big0": (3, 2, "mob", "margin_walker lattice_stag bough_stalker cinder_phoenix fourth_orientation unreturning", 3.1, 200),
    "big1": (3, 2, "mob", "sporecrown thresher slagmother sand_champion storm_ordinal zeroth_weight", 3.1, 200),
    "big2": (3, 2, "mob", "fenlight rimewarden relighter the_doubling the_unnamed thunderhorn", 3.0, 200),
    "big3": (3, 2, "mob", "vaultbat mirelord hoarcolossus kilnwalker memoriam spirewyrm", 2.6, 200),
    "boss0": (2, 2, "boss", "lich dragon knight titan", 4.3, 288),
    "boss1": (2, 2, "boss", "colossus hydra wraith behemoth", 4.3, 288),
    "boss2": (2, 2, "boss", "golem ent necromancer automaton", 4.3, 288),
    "boss3": (2, 2, "boss", "demon wyrm interpreter interviewer", 4.6, 288),
    "pet0": (3, 2, "pet", "jaguar snake llama penguin raptor axolotl", 1.05, 88),
    "pet1": (3, 2, "pet", "tortoise nautilus crow boar octopus beast", 1.05, 88),
    "king": (3, 2, "king", "still offer read take open gone", 2.6, 230),
    "folk0": (4, 2, "folk", "sennet_crale ibb_tallow nessa_vey josa_fell perrin_oake ysold_quen alek_rill hessa_dunmar", 1.75, 168),
    "folk1": (4, 2, "folk", "torv_bael ona_kesk wenna_ives calla_prowd oskar_lind halla_vane ferris_ames jessamy_roke", 1.75, 168),
    "folk2": (4, 2, "folk", "abel_sarrow greave iolanthe_brask corin_ashe wilmot_tace corr_vane hedda_ferrin varna_strand", 1.75, 168),
    "folk3": (4, 2, "folk", "thessaly_brun yoren_halt ivo_brannt pel kestrel vail merchant child", 1.75, 168),
    "folk4": (4, 3, "folk", "byte archivist ranger window_mage druid cartographer armorer oracle testsmith chronomancer scribe steward", 1.8, 168),
    "kes1": (3, 1, "folk", "kestrel@a kestrel@h kestrel@d", 1.75, 168),
    "npc0": (4, 2, "npc", "0 1 2 3 4 5 6 7", 1.75, 120),
}
POSES = "ready cast strike guard hurt victory"
FLOAT = {"emberwing": .16, "ashmoth": .2, "arcshrike": .18, "skullswarm": .12, "shade": .06, "dartwren": .25,
         "straywisp": .2, "vaultbat": .18, "cinder_phoenix": .1, "fenlight": .1, "wraith": .05, "nautilus": .3,
         "the_unnamed": .05, "octopus": .1, "crow": .3}
FLIP = {"lashvine", "lashvine@h", "lashvine@d", "lashvine@a", "icemantis@a", "webstalker@a", "spinetoad@a", "stiltheron@a"}                       # painted facing the wrong way
GLOW = {"emberwing": .3, "cinderhound": .16, "slagworm": .2, "straywisp": .35, "fenlight": .3, "slagmother": .2,
        "cinder_phoenix": .3, "relighter": .15}
TALL = {"pel": 1.25, "child": 1.2, "byte": 1.3, "wenna_ives": 1.68, "torv_bael": 1.62, "ferris_ames": 1.6, "yoren_halt": 1.65, "ivo_brannt": 1.72, "tuftling": 1.15, "fieldadder": 1.2, "dartwren": 1.0, "drillgrub": 1.35, "chiselmite": 1.2, "spinetoad": 1.4,
        "gildscarab": 1.4, "llama": 1.45, "snake": .8, "axolotl": .75, "tortoise": .8, "crow": .8, "stiltheron": 2.2,
        "cinderhound": 1.5, "rimewolf": 1.55, "gravehound": 1.5, "sandjackal": 1.45, "sanddervish": 1.8,
        "bonecrown": 2.7, "mirelord": 2.0, "the_doubling": 3.2, "vaultbat": 2.4}
# Sheets whose profile row came out facing right. Every profile is stored facing
# LEFT, the way the cast faces in a fight; the game mirrors it for the other way.
RIGHT = set((SRC / "right.txt").read_text().split()) if (SRC / "right.txt").exists() else set()


def clean(cell):
    """Hard-edge the figure and drop specks that belong to a neighbour."""
    q = np.asarray(cell).copy()
    a = q[..., 3] > 110
    lab, n = ndimage.label(ndimage.binary_dilation(a, iterations=6))
    if n > 1:
        size = ndimage.sum(a, lab, range(1, n + 1))
        main = int(np.argmax(size)) + 1
        for i in range(1, n + 1):
            if i == main:
                continue
            ys, xs = np.nonzero(lab == i)
            edge = ys.min() < 4 or xs.min() < 4 or ys.max() > q.shape[0] - 5 or xs.max() > q.shape[1] - 5
            if edge or size[i - 1] < size[main - 1] * 0.0006:
                a &= lab != i
    q[..., 3] = np.where(a, 255, 0)
    return Image.fromarray(q), a


def cells(path, cols, rows):
    im = Image.open(path).convert("RGBA")
    w, h = im.width / cols, im.height / rows
    return [im.crop((round(c * w), round(r * h), round((c + 1) * w), round((r + 1) * h)))
            for r in range(rows) for c in range(cols)]


def shrink(im, box, scale):
    im = im.crop(box)
    # Colour is averaged with alpha weighting so outlines never pick up fringe.
    q = np.asarray(im).astype(float)
    q[..., :3] *= q[..., 3:] / 255
    size = (max(1, round(im.width * scale)), max(1, round(im.height * scale)))
    ch = [np.asarray(Image.fromarray(q[..., i].astype(np.float32)).resize(size, Image.BOX)) for i in range(4)]
    al = np.maximum(ch[3], 1e-3)
    out = np.stack([np.clip(ch[i] / al * 255, 0, 255) for i in range(3)] + [np.where(ch[3] > 118, 255, 0)], -1)
    return Image.fromarray(out.astype(np.uint8))


figs = []


def bbox(a):
    ys, xs = np.nonzero(a)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


# The same creatures mid-attack: `<sheet>a.png`, same cells, keyed `<name>@a`.
# Cut at the SAME scale as the resting pose, so nothing grows when it strikes.
SCALE = {}
for sheet, spec in list(G.items()):
    if (SRC / f"{sheet}a.png").exists():
        G[sheet + "a"] = (*spec[:3], " ".join(n if n == "-" else n + "@a" for n in spec[3].split()), *spec[4:])

# More poses in one sheet, stacked in blocks: hurt then defeated for what you
# fight, walk then cheer then hurt for what walks with you. These are matched to
# the resting figure by how much paint is in them, because lying down is short.
for sheet, spec in list(G.items()):
    more = "wch" if spec[2] in ("pet", "evo") else "hd"
    if not sheet.endswith("a") and (SRC / f"{sheet}{more[0]}.png").exists():
        names = " ".join(n if n == "-" else f"{n}@{m}" for m in more for n in spec[3].split())
        G[sheet + more[0]] = (spec[0] * (2 if spec[2] == "boss" else 1), spec[1] * len(more) // (2 if spec[2] == "boss" else 1), spec[2], names, *spec[4:])
AREA = {}

for sheet, (cols, rows, kind, names, tall, px) in G.items():
    p = SRC / f"{sheet}.png"
    if not p.exists():
        continue
    for name, cell in zip(names.split(), cells(p, cols, rows)):
        if name == "-":
            continue
        im, a = clean(cell)
        if a.sum() < 400:
            print("empty", sheet, name)
            continue
        b = bbox(a)
        base = name.split("@")[0]
        t = TALL.get(base, tall) if kind in ("mob", "pet", "folk") else tall
        k = SCALE.setdefault(f"{kind}/{base}", px / (b[3] - b[1]) * cell.height / 1000) * 1000 / cell.height
        if name == base:
            AREA[f"{kind}/{base}"] = a.sum() * k * k
        elif sheet == "kes1" or name[-1] in "hdwc" and name[-2] == "@":
            k = (AREA[f"{kind}/{base}"] / a.sum()) ** .5
        img = shrink(im, b, k)
        if name in FLIP:
            img = img.transpose(Image.FLIP_LEFT_RIGHT)
        figs.append((f"{kind}/{name}", img, {"tall": t, "air": 0 if name.endswith("@d") else FLOAT.get(base, 0), "glow": GLOW.get(base, 0), "rel": round(img.height / px, 3) if name != base else 0}))

for cls in CLASSES:
    for body in ("", "_b"):
        w = SRC / f"hero_{cls}{body}_walk.png"
        if w.exists():
            cs = [clean(c) for c in cells(w, 4, 3)]
            for r, face in enumerate(("down", "left", "up")):
                row = cs[r * 4:r * 4 + 4]
                bs = [bbox(a) for _, a in row]
                hh = max(b[3] - b[1] for b in bs)
                for i, ((im, a), b) in enumerate(zip(row, bs)):
                    # One canvas size per row, anchored on the body's own middle,
                    # so a stride never makes the figure hop sideways.
                    top = np.nonzero(a[b[1]:b[1] + (b[3] - b[1]) // 3].any(axis=0))[0]
                    mid = int((top.min() + top.max()) / 2)
                    half = max(mid - b[0], b[2] - mid) + 1
                    half = max(half, max((q[2] - q[0]) // 2 for q in bs))
                    img = shrink(im, (mid - half, b[3] - hh, mid + half, b[3]), 120 / hh)
                    if face == "left" and f"{cls}{body}" in RIGHT:
                        img = img.transpose(Image.FLIP_LEFT_RIGHT)
                    figs.append((f"hero/{cls}{body}/{face}/{i}", img, {"tall": 1.8}))
        b_ = SRC / f"hero_{cls}{body}_battle.png"
        if b_.exists():
            cs = [clean(c) for c in cells(b_, 3, 2)]
            stand = bbox(cs[0][1])
            k = 176 / (stand[3] - stand[1])
            for pose, (im, a) in zip(POSES.split(), cs):
                b = bbox(a)
                img = shrink(im, b, k)
                figs.append((f"hero/{cls}{body}/{pose}", img, {"tall": 1.8, "rel": round(img.height / 176, 3)}))

# Shelf-pack, tallest first.
figs.sort(key=lambda f: -f[1].height)
W, x, y, row, meta = 4096, 1, 1, 0, {}
for key, img, m in figs:
    if x + img.width + 2 > W:
        x, y, row = 1, y + row + 2, 0
    meta[key] = {"x": x, "y": y, "w": img.width, "h": img.height, **{k: v for k, v in m.items() if v}}
    x += img.width + 2
    row = max(row, img.height)
sheet = Image.new("RGBA", (W, y + row + 2))
for key, img, _ in figs:
    sheet.paste(img, (meta[key]["x"], meta[key]["y"]))
sheet.save(OUT / "actors.webp", quality=92, alpha_quality=100, method=6, exact=False)
(OUT / "actors.json").write_text(json.dumps(meta, separators=(",", ":"), sort_keys=True) + "\n")
print(len(figs), "figures", sheet.size, f"{(OUT / 'actors.webp').stat().st_size / 1e6:.2f} MB")
