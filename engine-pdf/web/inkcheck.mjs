// Ink gate (v1.0.48): measured on the delivered PDF's pixels, not font boxes. Body and decorative ink stay >= 12 mm from the left, right and top edges; the bottom band is exempt by name for the footer but must stay >= 8 mm from the bottom edge.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
const TPLS = (process.env.TPLS || 'clean-1,classic-1,compact-1').split(',');
const MARGINS = (process.env.MARGINS || 'normal').split(',');
const dirs = (process.env.CASE_DIRS || CASES + '/').split(',');
const DPI = +(process.env.DPI || 200), PXMM = DPI / 25.4, DARK = +(process.env.DARK || 235);
const pgm = buf => { let i = 0, tok = []; const next = () => { while (buf[i] === 32 || buf[i] === 10 || buf[i] === 13 || buf[i] === 9) i++; let s = i; while (i < buf.length && ![32,10,13,9].includes(buf[i])) i++; return buf.toString('latin1', s, i); };
  if (next() !== 'P5') throw new Error('not P5'); const w = +next(), h = +next(), max = +next(); i++; return { w, h, d: buf.subarray(i) }; };
const measure = file => { const { w, h, d } = pgm(fs.readFileSync(file));
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x] < DARK) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  return { left: x0 / PXMM, right: (w - 1 - x1) / PXMM, top: y0 / PXMM, bottom: (h - 1 - y1) / PXMM }; };
let n = 0, bad = 0, worst = { left: 99, right: 99, top: 99, bottom: 99 }, at = {};
for (const d of dirs) if (fs.existsSync(d)) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.resolved.json') && new RegExp(process.env.PFX || '.').test(x)))
  for (const t of TPLS) for (const m of MARGINS) {
    const r = JSON.parse(fs.readFileSync(d + f, 'utf8')); r.templateId = t; r.style.margins = m;
    const o = await renderPdf(r, process.env.FIT === 'auto' ? { fit: 'auto', target: +(process.env.TARGET || 2) } : process.env.FIT ? { fit: 'none', level: +process.env.FIT } : { fit: 'none' }); fs.writeFileSync('/tmp/ink.pdf', o.pdf); n++;
    execFileSync('pdftoppm', ['-gray', '-r', String(DPI), '/tmp/ink.pdf', '/tmp/ink']);
    for (const p of fs.readdirSync('/tmp').filter(x => x.startsWith('ink-') && x.endsWith('.pgm'))) {
      const g = measure('/tmp/' + p); if (!g) continue;
      for (const k of ['left', 'right', 'top', 'bottom']) { const lim = k === 'bottom' ? 8 : 12;
        if (g[k] < worst[k]) { worst[k] = g[k]; at[k] = f + ' ' + t + ' ' + m; }
        if (g[k] < lim - 25.4 / DPI) { bad++; console.error('INK TOO CLOSE', k, g[k].toFixed(1) + 'mm <', lim + 'mm', f, t, m, p); } }
    }
    for (const p of fs.readdirSync('/tmp').filter(x => x.startsWith('ink-') && x.endsWith('.pgm'))) fs.unlinkSync('/tmp/' + p);
  }
console.log('worst margins (mm):', JSON.stringify(Object.fromEntries(Object.entries(worst).map(([k, v]) => [k, +v.toFixed(1)]))), '| worst at:', JSON.stringify(at));
if (bad || !n) { console.error(bad + ' ink violations in ' + n + ' renders'); process.exit(1); }
if (!n) { console.error('ZERO RENDERS: this gate examined nothing, so it has nothing to report. Case directory: ' + CASES + '. A sweep over zero renders is a failure, not a pass.'); process.exit(1); }
console.log('INK OK (' + n + ' renders, every page sides/top >= 12 mm, bottom >= 8 mm, measured on pixels at 200 dpi)');
