# Sidebar gate. Measures the delivered page, not the renderer's numbers:
#  - every word on page 1 sits wholly inside its own block (the 58 mm rail or the main column), nothing straddles the gutter
#  - the rail carries the contacts, skills and languages it was given, and no main-column word is painted in the rail
#  - the lowest rail word clears the bottom margin
#  - the colour look's fill covers the rail band and stops above the bottom margin
# pdftotext emits RTL words in visual order, so tokens are compared against both the token and its reverse.
import sys, re, json, unicodedata
png, xhtml, cfgp = sys.argv[1], sys.argv[2], sys.argv[3]
cfg = json.load(open(cfgp))
src = open(xhtml, encoding='utf-8').read()
m = re.search(r'<page width="([\d.]+)" height="([\d.]+)"', src)
pw, ph = float(m.group(1)), float(m.group(2))
words = [(float(a), float(b), float(c), float(d), t) for a, b, c, d, t in re.findall(
    r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>', src)]
BIDI = '\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069'
MARK = re.compile('[\u064b-\u0652\u0640\u0670]')
PUNCT = '،.,:;؛·–-—()[]{}«»"\''
def tok(t):
    t = ''.join(c for c in t if c not in BIDI)
    t = unicodedata.normalize('NFC', MARK.sub('', t)).strip()
    t = t.strip(PUNCT)
    return t
mx, rw, gap = cfg['mx'], cfg['railw'], cfg['gap']
if cfg['rtl']:
    rail = (pw - mx - rw, pw - mx); main = (mx, pw - mx - rw - gap)
else:
    rail = (mx, mx + rw); main = (mx + rw + gap, pw - mx)
tol = 1.2
inr, inm, bad = [], [], []
for (xa, ya, xb, yb, t) in words:
    s = tok(t)
    if s == '': continue
    if xa >= rail[0] - tol and xb <= rail[1] + tol: inr.append((xa, ya, xb, yb, s))
    elif xa >= main[0] - tol and xb <= main[1] + tol: inm.append((xa, ya, xb, yb, s))
    else: bad.append('%s [%.1f-%.1f]' % (s, xa, xb))
msgs = []
if bad: msgs.append('%d words outside both blocks: %s' % (len(bad), ' | '.join(bad[:6])))
if inr:
    low = max(w[3] for w in inr)
    if low > ph - cfg['mbot'] + tol: msgs.append('rail runs %.1f pt below the bottom margin' % (low - (ph - cfg['mbot'])))
else: msgs.append('no words found in the rail band')
seen = set()
for w in inr: seen.add(w[4]); seen.add(w[4][::-1])
# a token too long for the 50 mm rail is broken inside the column, so it arrives as consecutive words: match against
# the rail's words run together as well as word by word
flat = ''.join(w[4] for w in inr); flatr = flat[::-1]
def present(t):
    if len(t) > 20:  # broken inside the column: its prefix proves the field is there
        return t[:12] in flat or t[:12][::-1] in flat or t[:12] in flatr
    return t in seen or t in flat or t[::-1] in flat or t in flatr
missing = [t for t in cfg['railwords'] if tok(t) and len(tok(t)) > 1 and not present(tok(t))]
if missing: msgs.append('%d rail words missing from the rail: %s' % (len(missing), ' | '.join(missing[:6])))
railset = {tok(w) for w in cfg['railwords']}
stray = [t for t in cfg['mainwords'] if len(tok(t)) > 4 and tok(t) not in railset and (tok(t) in seen or tok(t)[::-1] in seen)]
if stray: msgs.append('%d main-column words painted inside the rail: %s' % (len(stray), ' | '.join(stray[:6])))
if cfg.get('fill'):
    from PIL import Image
    im = Image.open(png).convert('RGB'); W, H = im.size; px = im.load(); sc = W / pw
    f = tuple(cfg['fill']); rows = []
    x0, x1 = int((rail[0] + 2) * sc), int((rail[1] - 2) * sc)
    for y in range(0, H):
        hit = sum(1 for x in range(x0, x1, 3) if abs(px[x, y][0]-f[0]) <= 3 and abs(px[x, y][1]-f[1]) <= 3 and abs(px[x, y][2]-f[2]) <= 3)
        if hit * 3 > (x1 - x0) * 0.6: rows.append(y)
    if not rows: msgs.append('rail fill colour %s does not cover the rail band' % (f,))
    else:
        y0, y1 = min(rows) / sc, max(rows) / sc
        if y0 < cfg['mtop'] - 2: msgs.append('rail fill starts %.1f pt above the top margin' % (cfg['mtop'] - y0))
        if y1 > ph - cfg['mbot'] + tol: msgs.append('rail fill ends %.1f pt below the bottom margin' % (y1 - (ph - cfg['mbot'])))
        if y1 - y0 < 20: msgs.append('rail fill only %.1f pt tall' % (y1 - y0))
print('rail %d words, main %d words, lowest rail y %.1f / limit %.1f' % (len(inr), len(inm), (max(w[3] for w in inr) if inr else -1), ph - cfg['mbot']))
if msgs:
    for x in msgs: print('FAIL ' + x)
    sys.exit(1)
print('RAIL OK')
