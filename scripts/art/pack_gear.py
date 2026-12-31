#!/usr/bin/env python3
"""Cut the wardrobe into web/art/hd/gear.webp + gear.json.

    python3 scripts/art/pack_gear.py SOURCE_DIR

Development only: needs Pillow, numpy and scipy.

Every suit is painted over the SAME eighteen poses, so a pose can be cut along
the same lines in every suit: head, body, hands, boots. The game then wears the
pieces independently. Weapons and shields are separate paintings, pinned to the
hand that carries them. All coordinates below are fractions of a sheet cell.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[2] / "web" / "art" / "hd"
SUITS = ["base", "steel", "epic", "legend", "berserker", "archivist", "warden", "artificer", "seer"]
FIG = 176                                  # atlas pixels for a standing hero

# neck, hands as (fist, elbow), boots as boxes, weapon (hand, degrees), shield
# Degrees: 0 points right, -90 straight up. `under` puts it behind the body.
BATTLE = {
    "ready":   dict(neck=(.49, .39), hands=[((.62, .60), (.57, .53)), ((.30, .60), (.31, .53))],
                    boots=[(.25, .735, .40, .92), (.52, .735, .66, .92)], weapon=(.622, .60, 24), shield=(.30, .55, 0)),
    "cast":    dict(neck=(.51, .385), hands=[((.78, .395), (.68, .42)), ((.305, .595), (.33, .53))],
                    boots=[(.27, .735, .43, .92), (.54, .735, .69, .92)], weapon=(.31, .60, 132), shield=None),
    "strike":  dict(neck=(.51, .435), hands=[((.63, .57), (.53, .53))],
                    boots=[(.12, .725, .345, .92), (.49, .735, .63, .92)], weapon=(.63, .565, -28), shield=None),
    "guard":   dict(neck=(.51, .40), hands=[((.64, .45), (.63, .51)), ((.45, .54), (.36, .52))],
                    boots=[(.25, .735, .39, .92), (.55, .735, .70, .92)], weapon=(.45, .535, -50), shield=(.66, .49, 0)),
    "hurt":    dict(neck=(.385, .40), hands=[((.61, .545), (.55, .49)), ((.33, .535), (.24, .53))],
                    boots=[(.30, .755, .43, .92), (.53, .72, .70, .92)], weapon=(.61, .545, 18), shield=(.29, .55, 0)),
    "victory": dict(neck=(.49, .40), hands=[((.69, .33), (.64, .38)), ((.33, .635), (.33, .56))],
                    boots=[(.30, .755, .43, .92), (.49, .755, .63, .92)], weapon=(.69, .33, -104), shield=(.33, .60, 0)),
}
D0 = [((.355, .63), (.345, .555)), ((.675, .625), (.67, .55))]
D1 = [((.35, .645), (.34, .57)), ((.65, .645), (.66, .57))]
WALK = {
    "down": [dict(neck=(.5, .39), hands=h, boots=[(.385, y, .615, .95)]) for h, y in
             ((D0, .765), (D1, .79), ([((.35, .615), (.34, .55)), ((.68, .625), (.675, .56))], .765), (D1, .79))],
    "left": [dict(neck=(.46, .375), left=True, hands=h, boots=[(.26, .775, .69, .95)]) for h in
             ([((.345, .61), (.385, .55)), ((.62, .645), (.62, .56))], [((.515, .65), (.535, .565))],
              [((.345, .61), (.385, .55)), ((.62, .645), (.62, .56))], [((.50, .64), (.53, .565))])],
    "up": [dict(neck=(.5, .355), back=True, hands=h, boots=[(.385, y, .615, .95)]) for h, y in
           (([((.295, .625), (.31, .55)), ((.655, .57), (.66, .53))], .765), ([((.31, .64), (.32, .56)), ((.68, .64), (.68, .56))], .80),
            ([((.70, .62), (.69, .55)), ((.33, .57), (.33, .53))], .765), ([((.31, .64), (.32, .56)), ((.68, .64), (.68, .56))], .80))],
}
PARTS = ["body", "boots", "head", "hands"]


def masks(p, w, h):
    """Disjoint cut-outs, painted in order so hands win over everything."""
    lab = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(lab)
    for x0, y0, x1, y1 in p["boots"]:
        d.rectangle((x0 * w, y0 * h, x1 * w, y1 * h), fill=1)
    nx, ny = p["neck"]
    if p.get("back"):
        poly = [(-.2, -.5), (.2, -.5), (.17, -.03), (.06, 0), (-.06, 0), (-.17, -.03)]
    else:
        poly = [(-.24, -.5), (.15, -.5), (.15, -.09), (.08, -.02), (.02, 0), (-.05, -.01), (-.1, -.07), (-.24, -.1)]
        if p.get("left"):
            poly = [(-x, y) for x, y in poly]
    d.polygon([((nx + x) * w, (ny + y) * h) for x, y in poly], fill=2)
    r = .047
    for a, b in p["hands"]:
        for t in np.linspace(0, 1, 9):
            x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            d.ellipse(((x - r) * w, (y - r) * h, (x + r) * w, (y + r) * h), fill=3)
    return np.asarray(lab)


def clean(q):
    a = q[..., 3] > 110
    lab, n = ndimage.label(ndimage.binary_dilation(a, iterations=5))
    if n > 1:
        size = ndimage.sum(a, lab, range(1, n + 1))
        a &= lab == int(np.argmax(size)) + 1
    q[..., 3] = np.where(a, 255, 0)
    return q


def shrink(q, scale):
    q = q.astype(float)
    q[..., :3] *= q[..., 3:] / 255
    size = (max(1, round(q.shape[1] * scale)), max(1, round(q.shape[0] * scale)))
    ch = [np.asarray(Image.fromarray(q[..., i].astype(np.float32)).resize(size, Image.BOX)) for i in range(4)]
    al = np.maximum(ch[3], 1e-3)
    return Image.fromarray(np.stack([np.clip(ch[i] / al * 255, 0, 255) for i in range(3)] + [np.where(ch[3] > 118, 255, 0)], -1).astype(np.uint8))


def box(a):
    ys, xs = np.nonzero(a)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def cell(im, cols, rows, i):
    w, h = im.width / cols, im.height / rows
    c, r = i % cols, i // cols
    return np.asarray(im.crop((round(c * w), round(r * h), round((c + 1) * w), round((r + 1) * h)))).copy()


# What each class wears beyond its own clothes: `2` its armour set, `3` a legend,
# `b` the other of its two bodies, `2m`/`3m` the same armour on that body where
# the face shows.  Same poses, same cuts, one sheet per class, so
# a player only ever downloads the class they play.
SIX = {"analyst": "base", "berserker": "berserker", "archivist": "archivist", "warden": "warden", "artificer": "artificer", "seer": "seer"}
MORE = {(c, t): f"{f}{t}" for c, f in SIX.items() for t in ("2", "3", "b", "2m", "3m")}
wear = {c: [] for c in SIX}
figs, poses = [], {}
jobs = [("battle", 3, 2, list(BATTLE.items()), None)]
jobs += [("walk", 4, 3, [(f"{f}/{i}", p) for f in ("down", "left", "up") for i, p in enumerate(WALK[f])], None)]
for sheet, cols, rows, items, _ in jobs:
    ims = {s: Image.open(SRC / f"{s}_{sheet}.png").convert("RGBA") for s in SUITS if (SRC / f"{s}_{sheet}.png").exists()}
    cellh = next(iter(ims.values())).height / rows
    for i, (name, p) in enumerate(items):
        qs = {s: clean(cell(im, cols, rows, i)) for s, im in ims.items() if isinstance(s, str)}
        h, w = next(iter(qs.values())).shape[:2]
        lab = masks(p, w, h)
        # The feet and the body's height come from the plain suit, so a taller
        # helm never makes the wearer shorter.
        b0 = box(qs["base"][..., 3] > 0)
        stand = (.72 if sheet == "battle" else .824) * cellh
        k = FIG / stand
        bs = [box(q[..., 3] > 0) for q in qs.values()]
        x0, y0 = min(b[0] for b in bs), min(b[1] for b in bs)
        x1, y1 = max(b[2] for b in bs), max(b[3] for b in bs)
        fit = lambda x, y: [round((x * w - x0) * k, 1), round((y * h - y0) * k, 1)]
        top = np.nonzero(qs["base"][b0[1]:b0[1] + (b0[3] - b0[1]) // 3, :, 3].any(axis=0))[0]
        m = {"w": round((x1 - x0) * k), "h": round((y1 - y0) * k), "foot": round((b0[3] - y0) * k),
             "mid": round(((top.min() + top.max()) / 2 - x0) * k) if sheet == "walk" else round((np.mean([(b[0] + b[2]) / 2 for b in p['boots']]) * w - x0) * k), "parts": {}}
        for f in ("weapon", "shield"):
            if p.get(f):
                m[f] = fit(p[f][0], p[f][1]) + [p[f][2]]
        m["spine"] = fit(p["neck"][0] + (.1 if p.get("left") else 0), p["neck"][1] + .14)
        for s, q in qs.items():
            for n, part in enumerate(PARTS):
                t = q.copy()
                t[..., 3] = np.where(lab == n, t[..., 3], 0)
                t = shrink(t[y0:y1, x0:x1], k)
                a = np.asarray(t)[..., 3] > 0
                if not a.any():
                    continue
                b = box(a)
                figs.append(((name, s, part), t.crop(b), b))
        poses[name] = m
        pad = int(h * .12)
        for (c, t), f in MORE.items():
            src = SRC / f"{f}_{sheet}.png"
            if not src.exists():
                continue
            if src not in ims:
                ims[src] = Image.open(src).convert("RGBA")
            q = clean(cell(ims[src], cols, rows, i))
            wide = np.zeros((h + pad * 2, w + pad * 2, 4), np.uint8)
            wide[pad:pad + h, pad:pad + w] = q[:h, :w]
            for n, part in enumerate(PARTS):
                p2 = wide.copy()
                p2[pad:pad + h, pad:pad + w, 3] = np.where(lab == n, q[:h, :w, 3], 0)
                p2 = shrink(p2[y0:y1 + pad * 2, x0:x1 + pad * 2], k)
                a = np.asarray(p2)[..., 3] > 0
                if a.any():
                    b = box(a)
                    wear[c].append(((name, t, part), p2.crop(b), (b[0] - round(pad * k), b[1] - round(pad * k))))

# -- things carried -------------------------------------------------------
THINGS = json.loads((SRC / "things.json").read_text()) if (SRC / "things.json").exists() else {}
things = {}
for sheet, spec in THINGS.items():
    p = SRC / f"{sheet}.png"
    if not p.exists():
        continue
    im = Image.open(p).convert("RGBA")
    for i, name in enumerate(spec["names"].split()):
        q = clean_all = cell(im, spec["cols"], spec["rows"], i)
        a = q[..., 3] > 110
        lab, n = ndimage.label(ndimage.binary_dilation(a, iterations=8))
        for j in range(1, n + 1):                    # drop what leaks in from next door
            ys, xs = np.nonzero(lab == j)
            if (xs.min() < 3 or ys.min() < 3 or xs.max() > q.shape[1] - 4 or ys.max() > q.shape[0] - 4) and a[lab == j].sum() < a.sum() * .2:
                a &= lab != j
        q[..., 3] = np.where(a, 255, 0)
        if not a.any():
            print("empty", sheet, name)
            continue
        b = box(a)
        q = q[b[1]:b[3], b[0]:b[2]]
        px = spec.get("px", {}).get(name, spec.get("size", 96))
        t = shrink(q, px / q.shape[0])
        figs.append(((name,), t, None))
        things[name] = {**spec.get("meta", {}).get(name, {}), **({"tall": spec["tall"][name]} if name in spec.get("tall", {}) else {})}

for c, rows in wear.items():
    if not rows:
        continue
    rows.sort(key=lambda f: -f[1].height)
    W, x, y, tall, out, at = 2048, 1, 1, 0, {}, []
    for (name, t, part), img, b in rows:
        if x + img.width + 2 > W:
            x, y, tall = 1, y + tall + 2, 0
        at.append((x, y))
        out.setdefault(name, {}).setdefault(t, {})[part] = [x, y, img.width, img.height, int(b[0]), int(b[1])]
        x, tall = x + img.width + 2, max(tall, img.height)
    im = Image.new("RGBA", (W, y + tall + 2))
    for (_, img, _), p in zip(rows, at):
        im.paste(img, p)
    im.save(OUT / f"gear-{c}.webp", quality=92, alpha_quality=100, method=6)
    (OUT / f"gear-{c}.json").write_text(json.dumps(out, separators=(",", ":"), sort_keys=True) + "\n")
    print(c, sorted({k[0][1] for k in rows}), im.size, f"{(OUT / f'gear-{c}.webp').stat().st_size / 1e6:.2f} MB")

figs.sort(key=lambda f: -f[1].height)
W, x, y, row = 2048, 1, 1, 0
place = []
for key, img, b in figs:
    if x + img.width + 2 > W:
        x, y, row = 1, y + row + 2, 0
    place.append((x, y))
    r = [x, y, img.width, img.height]
    if len(key) == 3:
        name, s, part = key
        poses[name]["parts"].setdefault(s, {})[part] = r + [int(b[0]), int(b[1])]
    else:
        things[key[0]]["r"] = r
    x += img.width + 2
    row = max(row, img.height)
sheet = Image.new("RGBA", (W, y + row + 2))
for (key, img, _), at in zip(figs, place):
    sheet.paste(img, at)
sheet.save(OUT / "gear.webp", quality=92, alpha_quality=100, method=6)
(OUT / "gear.json").write_text(json.dumps({"poses": poses, "things": things}, separators=(",", ":"), sort_keys=True) + "\n")
print(len(poses), "poses", len(things), "things", sheet.size, f"{(OUT / 'gear.webp').stat().st_size / 1e6:.2f} MB")
