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
import subprocess
import shutil
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "store")
BRAND = (0x17, 0x48, 0x3F)
WHITE = (248, 246, 239)
INK = (23, 43, 40)
MIST = (200, 222, 205)
MUTED_TEXT = (82, 99, 92)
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
    """Folio Rule launcher icon, matching the approved vector source."""
    u = size / 512.0
    im = Image.new("RGBA", (size, size), BRAND + (255,))
    d = ImageDraw.Draw(im)
    points = [[(16,12),(28,12),(28,52),(64,52),(64,64),(16,64)],
              [(36,12),(64,12),(56,24),(36,24)],[(36,32),(56,32),(48,44),(36,44)]]
    for polygon in points:
        d.polygon([((64+4.8*x)*u,(73.6+4.8*y)*u) for x,y in polygon],fill=WHITE+(255,))
    return im


def feature_arabic(path, names):
    """RTL counterpart to the approved English feature graphic, with fictional résumé illustration."""
    im=Image.new("RGB",(1024,500),WHITE);d=ImageDraw.Draw(im)
    d.line((48,50,976,50),fill=(205,219,210),width=2);d.line((48,449,976,449),fill=(205,219,210),width=2)
    d.rounded_rectangle((52,76,396,424),radius=9,fill=MIST)
    d.rectangle((82,98,366,402),fill=(255,255,255))
    plex=os.path.join(ROOT,"android","app","src","main","res","font")
    def f(size,bold=False):
        return ImageFont.truetype(os.path.join(plex,"ibm_plex_sans_arabic_"+("bold" if bold else "regular")+".ttf"),size)
    # The preview is an illustration, not a promise about the actual rendering.
    for x,y,t,sz,fill,bold in [(346,112,"نور حسن",23,INK,True),(346,146,"مصممة منتجات",15,MUTED_TEXT,False),
                              (346,182,"الخبرة",16,BRAND,True),(346,276,"التعليم",16,BRAND,True)]:
        d.text((x,y),t,font=f(sz,bold),fill=fill,anchor="rt",direction="rtl")
    d.line((102,169,346,169),fill=BRAND,width=2)
    for y,w in [(212,170),(226,244),(241,222),(256,144),(307,244),(322,208),(337,132)]:
        d.rectangle((346-w,y,346,y+3),fill=(205,219,210))
    # Brand mark and word line; mark geometry never changes with translations.
    def symbol(x,y,scale):
        for poly in [[(16,12),(28,12),(28,52),(64,52),(64,64),(16,64)],[(36,12),(64,12),(56,24),(36,24)],[(36,32),(56,32),(48,44),(36,44)]]:
            d.polygon([(x+u*scale,y+v*scale) for u,v in poly],fill=BRAND)
    symbol(891,75,1.15)
    d.text((876,82),names["name_ar"],font=f(48,True),fill=BRAND,anchor="rt",direction="ltr")
    d.text((970,195),"اعرض خبرتك",font=f(46,True),fill=INK,anchor="rt",direction="rtl")
    d.text((970,252),"بشكل أوضح.",font=f(46,True),fill=INK,anchor="rt",direction="rtl")
    d.text((970,330),"سيرة ذاتية · بالعربية والإنجليزية",font=f(24),fill=MUTED_TEXT,anchor="rt",direction="rtl")
    im.save(path)
    print("wrote",os.path.relpath(path,ROOT),im.size)


def render_approved_svg(source,path):
    inkscape=shutil.which("inkscape")
    if inkscape is None:
        raise RuntimeError("Inkscape is required only to regenerate the approved fixed SVG artwork, not to run the app.")
    subprocess.run([inkscape,source,"--export-filename="+path],check=True)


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
    if not (args.name or args.name_ar or args.name_latin):
        source = os.path.join(ROOT,"branding","assets")
        render_approved_svg(os.path.join(source,"app-icon.svg"),os.path.join(out,"icon-512.png"))
        render_approved_svg(os.path.join(source,"store-feature-graphic.svg"),os.path.join(out,"feature-1024x500-en.png"))
        feature_arabic(os.path.join(out,"feature-1024x500-ar.png"),names)
        return
    icon = mark(512)
    icon.save(os.path.join(out, "icon-512.png"))
    print("wrote", os.path.relpath(os.path.join(out, "icon-512.png"), ROOT), icon.size)
    feature(os.path.join(out, "feature-1024x500-en.png"),
            names.get("name_latin") or names["name"], TAGLINE_EN, rtl=False)
    feature(os.path.join(out, "feature-1024x500-ar.png"), names["name_ar"], TAGLINE_AR, rtl=True)


if __name__ == "__main__":
    main()
