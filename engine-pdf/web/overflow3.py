# Panel clearance: the lowest row of white text inside the panel, measured only on rows whose modal colour is
# the panel fill (so the panel's own antialiased edge cannot be mistaken for text).
import sys, re
from PIL import Image
png = sys.argv[1]
im = Image.open(png).convert('RGB'); W, H = im.size; px = im.load(); mm = 200 / 25.4
def lum(c):
    v = [x / 255 for x in c]
    v = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in v]
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
def modal(y):
    counts = {}
    for x in range(0, W, 3):
        c = px[x, y]; counts[c] = counts.get(c, 0) + 1
    return max(counts.items(), key=lambda kv: kv[1])[0]
panel = []
for y in range(H):
    m = modal(y)
    if m == (255, 255, 255) and not panel: continue
    if m != (255, 255, 255): panel.append(y)
    elif panel: break
y0, y1 = panel[0], panel[-1]
fill = modal((y0 + y1) // 2)
xs = [x for x in range(W) if px[x, (y0 + y1) // 2] == fill]
x0, x1 = xs[0] + 6, xs[-1] - 6
last = None
for y in range(y1 - 1, y0, -1):
    if modal(y) != fill: continue
    hit = sum(1 for x in range(x0, x1, 2) if lum(px[x, y]) > 0.80)
    if hit >= 6: last = y; break
print('panel_mm %.1f clearance_mm %.1f' % ((y1 - y0) / mm, ((y1 - last) / mm) if last else -1))
