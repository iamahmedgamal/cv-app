#!/usr/bin/env python3
"""Build the Play Store artwork from the app's own mark and app-name.json.

The name is never typed in this file: it is read from app-name.json, the single
place it lives until the final name is chosen.

    python3 scripts/make-store-assets.py

Writes, under store/:
    icon-512.png            512x512 launcher icon (same geometry as web/public/favicon.svg)
    feature-1024x500-en.png Play feature graphic, English
    feature-1024x500-ar.png Play feature graphic, Arabic
"""
import argparse
import json
import os
import re
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "store")
BRAND = (0x17, 0x48, 0x3E)
WHITE = (255, 255, 255)
MUTED = (0xCF, 0xE6, 0xE2)
FONTS = os.path.join(ROOT, "android", "app", "src", "main", "assets", "pdf")
TAGLINE_EN = "Write it, keep it, export the PDF"
TAGLINE_AR = "اكتب سيرتك، احفظها، وصدّرها"



ARABIC = re.compile(r"[\u0600-\u06FF]")
DEJAVU = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
DEJAVU_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def font_for(text, size, bold=False):
    """Pick a face that actually has glyphs for this string.

    DejaVu has no Arabic, so an Arabic name drawn with it comes out as empty
    boxes. Any string containing Arabic goes through Noto Naskh instead.
    """
    if ARABIC.search(text):
        face = "NotoNaskhArabic-Bold.ttf" if bold else "NotoNaskhArabic-Regular.ttf"
        return ImageFont.truetype(os.path.join(FONTS, face), size)
    return ImageFont.truetype(DEJAVU_BOLD if bold else DEJAVU, size)


def mark(size):
    """The launcher mark: a white sheet with a folded corner on the brand colour.

    Same palette and proportions as web/public/favicon.svg, drawn solid so it
    still reads at 48 dp where a hairline stroke disappears.
    """
    u = size / 32.0
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(7 * u), fill=BRAND + (255,))
    page = [(10.5 * u, 6.5 * u), (17.5 * u, 6.5 * u), (21.5 * u, 10.5 * u),
            (21.5 * u, 25.5 * u), (10.5 * u, 25.5 * u)]
    d.polygon(page, fill=WHITE + (255,))
    for y in (15, 18, 21):
        d.rounded_rectangle([13.5 * u, (y - 0.7) * u, 18.5 * u, (y + 0.7) * u],
                            radius=int(0.35 * u), fill=BRAND + (255,))
    return im


def feature(path, name, tagline, rtl):
    W, H, pad, msize = 1024, 500, 56, 200
    im = Image.new("RGB", (W, H), BRAND)
    d = ImageDraw.Draw(im)
    m = mark(msize)
    if rtl:
        im.paste(m, (W - msize - pad, (H - msize) // 2), m)
        f1 = font_for(name, 92, bold=True)
        f2 = font_for(tagline, 44)
        edge = W - msize - pad - 48
        d.text((edge, H // 2 - 30), name, font=f1, fill=WHITE, anchor="rs")
        d.text((edge, H // 2 + 70), tagline, font=f2, fill=MUTED, anchor="rs")
    else:
        im.paste(m, (pad, (H - msize) // 2), m)
        f1 = font_for(name, 80, bold=True)
        f2 = font_for(tagline, 38)
        edge = pad + msize + 48
        d.text((edge, H // 2 - 40), name, font=f1, fill=WHITE, anchor="ls")
        d.text((edge, H // 2 + 50), tagline, font=f2, fill=MUTED, anchor="ls")
    im.save(path)
    print("wrote", os.path.relpath(path, ROOT), im.size)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Build the Play artwork from app-name.json.")
    ap.add_argument("--name", help="preview this name instead of app-name.json (writes to store/preview/)")
    ap.add_argument("--name-ar", dest="name_ar", help="preview this Arabic name instead of app-name.json")
    ap.add_argument("--name-latin", dest="name_latin",
                    help="preview this Latin spelling for the English artwork instead of app-name.json")
    args = ap.parse_args(argv)
    out = OUT
    if args.name or args.name_ar:
        out = os.path.join(OUT, "preview")
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(ROOT, "app-name.json"), encoding="utf-8") as fh:
        names = json.load(fh)
    if args.name:
        names["name"] = args.name
    if args.name_ar:
        names["name_ar"] = args.name_ar
    if args.name_latin:
        names["name_latin"] = args.name_latin
    icon = mark(512)
    icon.save(os.path.join(out, "icon-512.png"))
    print("wrote", os.path.relpath(os.path.join(out, "icon-512.png"), ROOT), icon.size)
    feature(os.path.join(out, "feature-1024x500-en.png"),
            names.get("name_latin") or names["name"], TAGLINE_EN, rtl=False)
    feature(os.path.join(out, "feature-1024x500-ar.png"), names["name_ar"], TAGLINE_AR, rtl=True)


if __name__ == "__main__":
    main()
