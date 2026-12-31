#!/usr/bin/env python3
"""Build every app icon from art/icon/cobra.png. Needs Pillow; the results are
committed, so nobody who only wants to play ever runs this."""
import io
import struct
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "web/art/icon"
ART = Image.open(ROOT / "art/icon/cobra.png").convert("RGB")
W = ART.width


def crop(size):
    """Small icons get the face, not the whole figure."""
    if size > 64:
        box = (0.03, 0.02, 0.97, 0.96)
    elif size > 24:
        box = (0.11, 0.10, 0.89, 0.88)
    else:
        box = (0.20, 0.20, 0.80, 0.80)
    return ART.crop([round(v * W) for v in box])


def squircle(n, radius):
    big = Image.new("L", (n * 4, n * 4), 0)
    ImageDraw.Draw(big).rounded_rectangle((0, 0, n * 4 - 1, n * 4 - 1), radius * 4 * n, fill=255)
    return big.resize((n, n), Image.LANCZOS)


def tile(n, art_for):
    """The rounded tile itself, with a gilt edge."""
    face = crop(art_for).resize((n, n), Image.LANCZOS)
    if art_for <= 64:
        face = face.filter(ImageFilter.UnsharpMask(1.2, 90, 2))
    mask = squircle(n, 0.225)
    edge = max(1, round(n * 0.012))
    inner = Image.new("L", (n, n), 0)
    inner.paste(squircle(n - edge * 2, 0.215), (edge, edge))
    gold = Image.new("RGB", (n, n))
    for y in range(n):
        k = y / n
        gold.paste((round(255 - 95 * k), round(222 - 118 * k), round(150 - 96 * k)), (0, y, n, y + 1))
    out = Image.composite(face, gold, inner).convert("RGBA")
    out.putalpha(mask)
    return out


def mac(size):
    """Apple's grid: the tile fills 824 of 1024, over a soft shadow."""
    n = round(size * 824 / 1024)
    t, at = tile(n, size), (size - n) // 2
    canvas = Image.new("RGBA", (size, size))
    shade = Image.new("L", (size, size), 0)
    shade.paste(t.getchannel("A").point(lambda v: v * 45 // 100), (at, at + round(size * 0.012)))
    canvas.putalpha(shade.filter(ImageFilter.GaussianBlur(size * 0.012)))
    canvas.alpha_composite(t, (at, at))
    return canvas


def png(im):
    b = io.BytesIO()
    im.save(b, "PNG", optimize=True)
    return b.getvalue()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    kinds = [(b"icp4", 16), (b"icp5", 32), (b"icp6", 64), (b"ic07", 128), (b"ic08", 256), (b"ic09", 512), (b"ic10", 1024),
             (b"ic11", 32), (b"ic12", 64), (b"ic13", 256), (b"ic14", 512)]
    body = b"".join(k + struct.pack(">I", len(d) + 8) + d for k, d in ((k, png(mac(s))) for k, s in kinds))
    (OUT / "AppIcon.icns").write_bytes(b"icns" + struct.pack(">I", len(body) + 8) + body)

    sizes = (16, 20, 24, 32, 40, 48, 64, 128, 256)
    blobs = [png(tile(s, s)) for s in sizes]
    head, at = struct.pack("<HHH", 0, 1, len(sizes)), 6 + 16 * len(sizes)
    for s, d in zip(sizes, blobs):
        head += struct.pack("<BBBBHHII", s % 256, s % 256, 0, 0, 1, 32, len(d), at)
        at += len(d)
    (OUT / "GauntletLegend.ico").write_bytes(head + b"".join(blobs))
    for s in (32, 180, 192, 512):
        (OUT / f"icon-{s}.png").write_bytes(png(tile(s, s)))


if __name__ == "__main__":
    main()
