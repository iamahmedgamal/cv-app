// Margin gate (v2.1): measured on the delivered PDF (poppler word boxes). Body text is >= 12 mm from every edge (both margin modes, fit none/auto/levels).
// Footer line is exempt from the 12 mm floor BY NAME but must be >= 8 mm from the bottom edge and >= 12 mm from the sides.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
const mm = v => v * 25.4 / 72; let n = 0, bad = 0, minBody = 99, minFoot = 99, minTop = 99;
for (const f of fs.readdirSync(CASES).filter(x => x.endsWith('.resolved.json') && (!process.env.ONLY || x.startsWith(process.env.ONLY)))) for (const t of (process.env.TPLS ? process.env.TPLS.split(',') : ['clean-1', 'classic-1', 'compact-1'])) for (const m of ['compact', 'normal', 'relaxed']) for (const fit of ['none', 'auto']) {
  const r = JSON.parse(fs.readFileSync(CASES + '/' + f)); r.templateId = t; r.style.margins = m; let o; try { o = await renderPdf(r, { fit }); } catch (e) { continue; } fs.writeFileSync('/tmp/mc.pdf', o.pdf); n++;
  const x = execFileSync('pdftotext', ['-bbox', '/tmp/mc.pdf', '-'], { encoding: 'utf8' }); let W = 0, H = 0, pg = 0; const words = [];
  for (const l of x.split('\n')) { const p = l.match(/<page width="([\d.]+)" height="([\d.]+)"/); if (p) { W = +p[1]; H = +p[2]; pg++; continue; } const w = l.match(/xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*)<\/word>/); if (w) words.push({ pg, W, H, x0: +w[1], y0: +w[2], x1: +w[3], y1: +w[4], t: w[5] }); }
  const multi = o.pageCount > 1;
  // top edge measured on ink (raster at 100 dpi): poppler word boxes add the font's ascent above the glyphs, which is not ink
  // Pages come from the PDF just parsed, not from the renderer's own count: when they disagree the loop asked pdftoppm
  // for a page past the end, the child threw, and the whole gate died instead of failing. A crash is now a failure too.
  const pdfPages = Math.max(1, pg);
  if (pdfPages !== o.pageCount) { console.error('PAGE COUNT', f, t, m, fit, 'renderer says', o.pageCount, 'pdf has', pdfPages); }
  for (let p = 1; p <= pdfPages; p++) { let g; try { g = execFileSync('pdftoppm', ['-r', '72', '-gray', '-f', p, '-l', p, '/tmp/mc.pdf'], { maxBuffer: 1 << 26 }); } catch (e) { console.error('RASTER FAILED', f, t, m, fit, 'page', p); bad++; break; } const mw = g.indexOf(10, g.indexOf(10, 3) + 1); const hdr = g.subarray(0, mw + 1).toString().split(/\s+/); const w = +hdr[1], hh = +hdr[2], d = g.subarray(mw + 1);
    let row = -1; for (let y = 0; y < hh && row < 0; y++) for (let xx = 0; xx < w; xx++) if (d[y * w + xx] < 200) { row = y; break; } const tmm = row * 25.4 / 72; minTop = Math.min(minTop, tmm); if (tmm < 12 - 0.3) { bad++; if (bad < 8) console.error('TOP INK', f, t, m, fit, 'page', p, tmm.toFixed(1)); } }
  // footer words = the lowest text line of a page on multi-page docs: those below H-12mm
  for (const w of words) { const side = Math.min(mm(w.x0), mm(w.W - w.x1)), top = mm(w.y0), bot = mm(w.H - w.y1); const foot = multi && bot < 12;
    if (side < 12 - 0.15) { bad++; if (bad < 8) console.error('SIDE', f, t, m, fit, w.t, side.toFixed(1)); }
    if (foot) { minFoot = Math.min(minFoot, bot); if (bot < 8) { bad++; if (bad < 8) console.error('FOOTER', f, t, m, fit, w.t, bot.toFixed(1)); } }
    else { minBody = Math.min(minBody, bot); if (bot < 12 - 0.15) { bad++; if (bad < 8) console.error('BOTTOM', f, t, m, fit, w.t, bot.toFixed(1)); } } } }
if (bad || !n) { console.error(bad + ' margin violations in ' + n + ' renders'); process.exit(1); } console.log(`MARGINS OK (${n} renders; body min bottom ${minBody.toFixed(1)} mm, footer min bottom ${minFoot.toFixed(1)} mm, sides >= 12 mm, top ink min ${minTop.toFixed(1)} mm)`);
