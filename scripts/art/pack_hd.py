#!/usr/bin/env python3
"""Pack source paintings into web/art/hd.

    python3 scripts/art/pack_hd.py SOURCE_DIR

Development only: needs Pillow and numpy. The game itself still needs neither.
Expects t_*.png tiles, trees*.png sheets, one PNG per region id and title.png.
Missing inputs are skipped, so the pack can be rebuilt a piece at a time.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[2] / "web" / "art" / "hd"
OUT.mkdir(parents=True, exist_ok=True)

# Order is MAT in web/js/hd2d/world.js. The first five are relief around grey.
LAYERS = ["t_grass", "t_path", "t_stone", "t_sand", "t_cliff",
          "t_roof", "t_timber", "t_mason", "t_plank", "t_plain"]
STAND_IN = {"t_path": "t_grass", "t_stone": "t_cliff", "t_sand": "t_grass", "t_roof": "t_cliff",
            "t_mason": "t_cliff", "t_plank": "t_cliff", "t_plain": "t_cliff"}
N = 256

TREES = [("trees1", ["oak", "pine", "autumn"], [3.1, 3.7, 3.0]),
         ("trees2", ["twisted", "mushroom", "willow"], [2.9, 2.7, 3.2])]
PROPS = [("trees_props", ["bush", "rock", "stump", "crystal", "mushrooms", "bones"],
          [1.05, 0.85, 0.85, 1.0, 0.7, 0.75])]
GLOW = {"crystal": {"glow": 0.42}, "mushroom": {"glow": 0.25, "light": [0.5, 1.4, 2.2]}}


def pixels(im, size):
    """Shrink to the art's own pixel grid."""
    return im.resize((size, size), Image.BOX)


def materials():
    strip = np.zeros((N * 2, N * len(LAYERS), 3), np.uint8)
    for i, name in enumerate(LAYERS):
        p = SRC / f"{name}.png"
        if not p.exists():
            p = SRC / f"{STAND_IN.get(name, 't_cliff')}.png"
        if not p.exists():
            continue
        im = Image.open(p).convert("RGB")
        if name == "t_plain" and not (SRC / "t_plain.png").exists() and (SRC / "t_timber.png").exists():
            im = Image.open(SRC / "t_timber.png").convert("RGB")     # the gable is the wall above its windows
            im = im.crop((0, 0, im.width, round(im.height * 0.33)))
        a = np.asarray(pixels(im, 128).resize((N, N), Image.NEAREST)).astype(float)
        mask = np.zeros((N, N))
        if i < 5:
            lum = a.mean(axis=2, keepdims=True)
            rel = a * 0.35 + lum * 0.65
            a = rel / rel.mean(axis=(0, 1)) * 127
        elif name in ("t_timber", "t_mason"):
            r, g, b = a[..., 0], a[..., 1], a[..., 2]
            mask = ((r > 185) & (r - b > 95)) * 255.0
        strip[:N, i * N:(i + 1) * N] = np.clip(a, 0, 255)
        strip[N:, i * N:(i + 1) * N] = mask[..., None]
    Image.fromarray(strip).save(OUT / "materials.webp", quality=92, method=6)


def trees():
    cut, meta, x, tall = [], {}, 2, 0
    for sheet, names, sizes in TREES + PROPS:
        p = SRC / f"{sheet}.png"
        if not p.exists():
            continue
        im = Image.open(p).convert("RGBA")
        a = np.asarray(im)[..., 3] > 100
        cols = a.sum(axis=0) > 2
        runs, start = [], None
        for i, on in enumerate(list(cols) + [False]):
            if on and start is None:
                start = i
            if not on and start is not None:
                if i - start > im.width * 0.03:
                    runs.append((start, i))
                start = None
        if len(runs) != len(names):
            raise SystemExit(f"{sheet}: expected {len(names)} sprites, found {len(runs)}")
        for (l, r), name, size in zip(runs, names, sizes):
            rows = np.nonzero(a[:, l:r].any(axis=1))[0]
            t = im.crop((l, rows[0], r, rows[-1] + 1))
            h = 112 if sheet.startswith("trees") else 48
            t = t.resize((max(1, round(t.width * h / t.height)), h), Image.BOX)
            q = np.asarray(t).copy()
            q[..., 3] = np.where(q[..., 3] > 118, 255, 0)
            cut.append((name, Image.fromarray(q), size))
    for name, t, size in cut:
        meta[name] = {"x": x, "y": 2, "w": t.width, "h": t.height, "tall": size, **GLOW.get(name, {})}
        x += t.width + 4
        tall = max(tall, t.height)
    if not cut:
        return
    sheet = Image.new("RGBA", (x, tall + 4))
    for name, t, _ in cut:
        sheet.paste(t, (meta[name]["x"], 2))
    sheet.save(OUT / "trees.webp", lossless=True, method=6)
    (OUT / "trees.json").write_text(json.dumps(meta, indent=1) + "\n")


def scenes():
    for p in SRC.glob("*.png"):
        if p.stem.startswith("t_") or p.stem.startswith("trees") or p.stem == "title":
            continue
        im = Image.open(p).convert("RGB")
        im.resize((1536, round(1536 * im.height / im.width)), Image.LANCZOS).save(
            OUT / f"{p.stem}.webp", quality=84, method=6)
    t = SRC / "title.png"
    if t.exists():
        im = Image.open(t).convert("RGB")
        im.resize((1920, 1080), Image.LANCZOS).save(OUT / "title.webp", quality=86, method=6)


materials()
trees()
scenes()
for f in sorted(OUT.iterdir()):
    print(f"{f.name:32s} {f.stat().st_size / 1024:8.1f} KB")
