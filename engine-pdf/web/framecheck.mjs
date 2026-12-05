// Frame-start gate (v1.0.54): the leftmost word box on every page sits at the same offset from the page edge, within 1 mm. A boxed entry must not shift the text column relative to an unboxed paragraph.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
const TPLS = (process.env.TPLS || 'clean-1').split(',');
const dirs = (process.env.CASE_DIRS || CASES + '/').split(',');
const MARGINS = (process.env.MARGINS || 'normal,compact,relaxed').split(',');
const TOL = +(process.env.TOL || 1.0), PX = 25.4 / 72;
let n = 0, bad = 0, worst = 0;
for (const d of dirs) if (fs.existsSync(d)) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.resolved.json') && new RegExp(process.env.PFX || '.').test(x)))
  for (const t of TPLS) for (const m of MARGINS) {
    const r = JSON.parse(fs.readFileSync(d + f, 'utf8')); r.templateId = t; r.style.margins = m;
    const o = await renderPdf(r, { fit: 'none' }); fs.writeFileSync('/tmp/fc.pdf', o.pdf); n++;
    const bb = execFileSync('pdftotext', ['-bbox', '/tmp/fc.pdf', '-'], { encoding: 'utf8' });
    const pages = bb.split('<page').slice(1);
    // a sidebar look carries a rail on the start side, so on page 1 the leftmost word is rail text, not the main column:
    // measure the main column's own start edge (the rail is page 1 only, which is exactly what made this look drift)
    const off = ({ compact: -3, normal: 0, relaxed: 4 })[m] || 0;
    const mainStart = Math.max(12, 14 + off) + 58 + 8;
    const isSide = t.startsWith('sidebar');
    const starts = pages.map(p => { let xs = [...p.matchAll(/<word xMin="([\d.]+)"/g)].map(x => +x[1] * PX); if (isSide && r.dir !== 'rtl') xs = xs.filter(v => v >= mainStart - 1); return xs.length ? Math.min(...xs) : null; }).filter(x => x !== null);
    const spread = Math.max(...starts) - Math.min(...starts);
    if (spread > worst) worst = spread;
    if (spread > TOL) { bad++; console.error('FRAME START DRIFT', spread.toFixed(2) + 'mm >', TOL + 'mm', f, t, m, JSON.stringify(starts.map(v => +v.toFixed(1)))); }
  }
console.log('worst frame-start spread', worst.toFixed(2) + 'mm');
if (bad || !n) { console.error(bad + ' frame drifts in ' + n + ' renders'); process.exit(1); }
if (!n) { console.error('ZERO RENDERS: this gate examined nothing, so it has nothing to report. Case directory: ' + CASES + '. A sweep over zero renders is a failure, not a pass.'); process.exit(1); }
console.log('FRAME START OK (' + n + ' renders, leftmost word box within ' + TOL + ' mm on every page)');
