#!/usr/bin/env python3
"""Cut the trinket sheet into web/art/hd/icons.webp: four across, three down."""
import json
import sys
from pathlib import Path

from PIL import Image

NAMES = ["ruby", "sapphire", "amulet", "orb", "scroll", "lantern", "gear", "thorn", "trophy", "red", "blue", "lens"]
SIZE = 96
sheet = Image.open(sys.argv[1]).convert("RGBA")
w, h = sheet.width / 4, sheet.height / 3
out, meta = Image.new("RGBA", (SIZE * 4, SIZE * 3)), {}
for n, name in enumerate(NAMES):
    c, r = n % 4, n // 4
    cell = sheet.crop((round(c * w), round(r * h), round((c + 1) * w), round((r + 1) * h)))
    box = cell.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox()
    assert box, name
    cell = cell.crop(box)
    k = (SIZE - 6) / max(cell.size)
    cell = cell.resize((max(1, round(cell.width * k)), max(1, round(cell.height * k))), Image.LANCZOS)
    out.paste(cell, (c * SIZE + (SIZE - cell.width) // 2, r * SIZE + (SIZE - cell.height) // 2))
    meta[name] = [c * SIZE, r * SIZE, SIZE, SIZE]
art = Path(__file__).resolve().parents[2] / "web/art/hd"
out.save(art / "icons.webp", quality=92, method=6)
(art / "icons.json").write_text(json.dumps(meta))
print(meta)
