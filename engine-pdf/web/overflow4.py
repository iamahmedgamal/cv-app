# Panel extent from a column of pure fill (never crossed by text), then the lowest white text row inside it.
import sys
from PIL import Image
png = sys.argv[1]
im = Image.open(png).convert('RGB'); W, H = im.size; px = im.load(); mm = 200 / 25.4
def lum(c):
    v = [x / 255 for x in c]
    v = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in v]
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
ytop = None
for y in range(H):
    if any(px[x, y] != (255, 255, 255) for x in range(int(W * 0.1), int(W * 0.9), 5)): ytop = y; break
# the panel outsets past the text column, so a column 2px inside its left edge is pure fill all the way down
row = ytop + 2
xs0 = [x for x in range(W) if px[x, row] != (255, 255, 255)]
xc = xs0[0] + 2
fill = px[xc, row]
y0 = ytop
while y0 < H and px[xc, y0] == fill: y0 += 1
y1 = y0 - 1
while y0 > 0 and px[xc, y0 - 1] == fill: y0 -= 1
xs = [x for x in range(W) if px[x, (y0 + y1) // 2] == fill]
x0, x1 = xs[0] + 6, xs[-1] - 6
last = None
for y in range(y1 - 1, y0, -1):
    hit = sum(1 for x in range(x0, x1, 2) if lum(px[x, y]) > 0.80)
    if hit >= 6: last = y; break
print('fill %s panel_mm %.1f clearance_mm %.1f' % (fill, (y1 - y0) / mm, ((y1 - last) / mm) if last else -1))
