# Panel overflow check: the lowest painted text row inside the header panel must stay above the panel's bottom edge.
import sys, re
from PIL import Image
png, xhtml = sys.argv[1], sys.argv[2]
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
fill = modal((y0 + y1) // 2); fl = lum(fill)
xs = [x for x in range(W) if px[x, (y0 + y1) // 2] == fill]
x0, x1 = xs[0] + 4, xs[-1] - 4
low = None
for y in range(y1 - 3, y0 + 3, -1):
    hit = 0
    for x in range(x0, x1, 2):
        if abs(lum(px[x, y]) - fl) > 0.15: hit += 1
    if hit > 2: low = y; break
src = open(xhtml, encoding='utf-8').read()
words = len(re.findall(r'<word ', src))
if low is None: print('no text in panel', words); sys.exit(0)
print('panel mm %.1f text_lowest_to_bottom_mm %.1f words %d' % ((y1 - y0) / mm, (y1 - low) / mm, words))
