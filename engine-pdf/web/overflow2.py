# Panel overflow, exact: panel bounds from the raster, every word box from the text layer.
import sys, re
from PIL import Image
png, xhtml = sys.argv[1], sys.argv[2]
im = Image.open(png).convert('RGB'); W, H = im.size; px = im.load()
src = open(xhtml, encoding='utf-8').read()
m = re.search(r'<page width="([\d.]+)" height="([\d.]+)"', src); pw = float(m.group(1)); sc = W / pw
ws = [(float(a), float(b), float(c), float(d), t) for a, b, c, d, t in re.findall(
    r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>', src)]
def modal(y):
    counts = {}
    for x in range(0, W, 3):
        c = px[x, y]; counts[c] = counts.get(c, 0) + 1
    return max(counts.items(), key=lambda kv: kv[1])[0]
panel = []
for y in range(H):
    mm = modal(y)
    if mm == (255, 255, 255) and not panel: continue
    if mm != (255, 255, 255): panel.append(y)
    elif panel: break
top, bot = panel[0] / sc, panel[-1] / sc
inside = [w for w in ws if top - 1 <= w[1] and w[1] < bot]
over = [w for w in inside if w[3] > bot + 0.5]
lines = len({round(w[1], 1) for w in inside})
def lum(c):
    v = [x / 255 for x in c]
    v = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in v]
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
xs = [x for x in range(W) if px[x, (panel[0] + panel[-1]) // 2] == modal((panel[0] + panel[-1]) // 2)]
x0, x1 = xs[0] + 8, xs[-1] - 8
low = None
for y in range(panel[-1] - 1, panel[0], -1):
    hit = sum(1 for x in range(x0, x1, 2) if lum(px[x, y]) > 0.80)
    if hit >= 6: low = y; break
clear = (panel[-1] - low) / (200 / 25.4) if low else -1
print('white_text_clearance_mm %.1f' % clear, end=' ')
print('panel_pt %.1f-%.1f panel_mm %.1f words_in_panel %d lines %d overflow %d max_over_pt %.1f' % (
    top, bot, (bot - top) / 72 * 25.4, len(inside), lines, len(over),
    max([w[3] - bot for w in over], default=0.0)))
