// Proves the fit rule on the measured cases. Exits 1 on any mismatch.
import fs from 'node:fs'; import { renderPdf, probeFit, chooseFit } from './engine.mjs';
const get = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const C = '/downloads/cvapp/contracts/corpus/expected/', A = '/tmp/adv2/';
// Page counts depend on the template, so vectors name the template. Measured on template v2 (levels 0..3 page counts in the note).
const cases = [[C + '06-ar-multi-page.resolved.json', 'clean-1', '4,4,4,4'], [A + 'H06-en-three-pages.resolved.json', 'clean-1', '4,3,3,3'], [A + 'H06-en-three-pages.resolved.json', 'classic-1', '4,3,3,3'], [A + 'H02-ar-60-word-bullets.resolved.json', 'clean-1', '2,2,2,2'], [A + 'H06-ar-three-pages.resolved.json', 'compact-1', '4,4,4,4']];
let bad = 0;
const exp = [ // [case idx, target, expected {pageCount, fitLevel, fitReached}]. Page counts (levels 0..3) are measured on template v2 and named per case above.
  [0, 3, { pageCount: 4, fitLevel: 0, fitReached: false }], [0, 4, { pageCount: 4, fitLevel: 0, fitReached: true }],
  [1, 3, { pageCount: 3, fitLevel: 1, fitReached: true }], [1, 2, { pageCount: 3, fitLevel: 1, fitReached: false }],
  [2, 3, { pageCount: 3, fitLevel: 1, fitReached: true }], [2, 1, { pageCount: 3, fitLevel: 1, fitReached: false }],
  [3, 1, { pageCount: 2, fitLevel: 0, fitReached: false }], [3, 2, { pageCount: 2, fitLevel: 0, fitReached: true }],
  [4, 2, { pageCount: 4, fitLevel: 0, fitReached: false }] ];
for (const [i, t, e] of exp) {
  const cv = get(cases[i][0]); cv.templateId = cases[i][1]; const r = await renderPdf(cv, { fit: 'auto', target: t });
  const ok = r.pageCount === e.pageCount && r.fitReached === e.fitReached && (e.fitLevel === undefined || r.fitLevel === e.fitLevel) && (!e.lower || r.fitLevel > 0);
  console.log(ok ? 'ok  ' : 'FAIL', cases[i][0].split('/').pop() + ' ' + cases[i][1], 'target', t, '->', r.pageCount, 'pages level', r.fitLevel, 'reached', r.fitReached, 'natural', r.naturalPages); if (!ok) bad++;
}
// chooseFit unit cases (pure rule): [pages by level 0..3], target -> level, reached
const unit = [[[3,3,3,3],2,0,false],[[4,4,4,3],2,3,false],[[4,3,3,2],2,3,true],[[4,3,2,2],2,2,true],[[3,2,2,2],1,1,false],[[1,1,1,1],1,0,true],[[5,4,3,3],2,2,false],[[4,4,4,4],2,0,false]];
for (const [p, t, lv, rc] of unit) { const r = chooseFit(p, t); const ok = r.level === lv && r.reached === rc; console.log(ok ? 'ok  ' : 'FAIL', 'chooseFit', JSON.stringify(p), 'target', t, '->', r.level, r.reached); if (!ok) bad++; }
const pcv = get(cases[1][0]); pcv.templateId = 'clean-1'; const pr = await probeFit(pcv, { target: 3 }); const okp = pr.levels.length === 4 && pr.chosen === 1 && pr.fitReached && pr.levels.map(l => l.pageCount).join() === '4,3,3,3';
console.log(okp ? 'ok  ' : 'FAIL', 'probeFit H06-en clean-1 target 3', JSON.stringify(pr.levels.map(l => l.pageCount)), 'chosen', pr.chosen); if (!okp) bad++;
process.exit(bad ? 1 : 0);
