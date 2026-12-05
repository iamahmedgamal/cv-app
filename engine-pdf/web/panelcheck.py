# Panel clearance gate. Finds the panel FILL first (a column of pure fill 2 px inside its left edge), then measures the
# lowest row inside the panel whose pixels differ from that fill: that is text painted on the fill. A look with no panel
# fill prints "nopanel" and the caller skips it. Works for a dark fill with white text and for a light fill with ink text.
import sys
from PIL import Image
png = sys.argv[1]
im = Image.open(png).convert('RGB'); W, H = im.size; px = im.load(); mm = 200 / 25.4
def white(c): return c[0] > 250 and c[1] > 250 and c[2] > 250
def differs(c, f): return abs(c[0]-f[0]) + abs(c[1]-f[1]) + abs(c[2]-f[2]) > 60
ytop = None
for y in range(H):
    if any(not white(px[x, y]) for x in range(int(W*0.1), int(W*0.9), 5)): ytop = y; break
if ytop is None: print('nopanel'); sys.exit(0)
row = ytop + 2
xs0 = [x for x in range(W) if not white(px[x, row])]
if not xs0: print('nopanel'); sys.exit(0)
xc = xs0[0] + 2
fill = px[xc, row]
if white(fill): print('nopanel'); sys.exit(0)
y0 = ytop
while y0 < H and px[xc, y0] == fill: y0 += 1
y1 = y0 - 1
while y0 > 0 and px[xc, y0-1] == fill: y0 -= 1
xs = [x for x in range(W) if px[x, (y0 + y1)//2] == fill]
if not xs: print('nopanel'); sys.exit(0)
x0, x1 = xs[0] + 6, xs[-1] - 6
last = None
# Descenders are thin: an Arabic tail can be 3 px wide at 200 dpi, so the row test counts every pixel and needs
# only 2 hits. A 6-hit rule over every other pixel skipped descenders and reported clearance 0.5-0.7 mm too high
# on twotone-1 (it read 1.8 mm where an independent ink measurement read 1.1 mm).
for y in range(y1 - 1, y0, -1):
    if sum(1 for x in range(x0, x1) if differs(px[x, y], fill)) >= 2: last = y; break
if last is None: print('fill %s panel_mm %.1f clearance_mm 99.0' % (fill, (y1-y0)/mm)); sys.exit(0)
print('fill %s panel_mm %.1f clearance_mm %.1f' % (fill, (y1-y0)/mm, (y1 - last)/mm))
