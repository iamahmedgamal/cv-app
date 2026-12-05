# Measures one rendered page: every word in the PDF text layer must be painted at >= 4.5:1 against the
# background it sits on (the modal colour of its own row, so a panel row and a paper row are both handled).
# Word boxes come from the PDF's text layer, colours from the 200dpi raster.
import sys, re
from PIL import Image
png, xhtml, accent = sys.argv[1], sys.argv[2], sys.argv[3]
im = Image.open(png).convert('RGB'); W, H = im.size; px = im.load()
src = open(xhtml, encoding='utf-8').read()
m = re.search(r'<page width="([\d.]+)" height="([\d.]+)"', src)
pw, ph = float(m.group(1)), float(m.group(2)); sc = W / pw
words = [(float(a), float(b), float(c), float(d), t) for a, b, c, d, t in re.findall(
    r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>', src)]
def lum(c):
    v = [x / 255 for x in c]
    v = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in v]
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
def cr(a, b):
    x, y = sorted([lum(a), lum(b)], reverse=True)
    return (x + 0.05) / (y + 0.05)
cache = {}
def modal(y):
    if y in cache: return cache[y]
    counts = {}
    for x in range(0, W, 3):
        c = px[x, y]; counts[c] = counts.get(c, 0) + 1
    cache[y] = max(counts.items(), key=lambda kv: kv[1])[0]; return cache[y]
panel = []
for y in range(0, H):
    mm = modal(y)
    if mm == (255, 255, 255) and not panel: continue
    if mm != (255, 255, 255): panel.append(y)
    elif panel: break
pbot = panel[-1] if panel else -1
worst, ww, gap = 99.0, '', -1.0
BIDI = '\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069'
for (xa, ya, xb, yb, t) in words:
    if t.strip(BIDI + ' \t\u00a0') == '': continue
    # inset the sampling box vertically: a rule drawn under a heading sits at the box edge and must not stand in for glyphs
    hgt = int(yb * sc) - int(ya * sc)
    ay, by = max(int(ya * sc) + int(hgt * 0.22), 0), min(int(yb * sc) - int(hgt * 0.22), H - 1)
    ax, bx = max(int(xa * sc) - 1, 0), min(int(xb * sc) + 1, W)
    if by - ay < 2 or bx - ax < 2: continue
    fill = modal((ay + by) // 2)
    d = []
    for y in range(ay, by):
        for x in range(ax, bx):
            c = px[x, y]; dd = abs(lum(c) - lum(fill))
            if dd > 0.15: d.append((dd, c))
    v = 1.0
    if len(d) >= 6:
        d.sort(reverse=True); core = d[:max(6, len(d) // 10)]
        txt = tuple(sum(c[i] for _, c in core) // len(core) for i in range(3))
        v = cr(txt, fill)
    if v < worst: worst, ww = v, t
    if gap < 0 and pbot > 0 and ay > pbot + 2: gap = (ya - pbot / sc) / 72 * 25.4
print('%s worst %.2f word %r gap_mm %.1f' % (accent, worst, ww, gap))
