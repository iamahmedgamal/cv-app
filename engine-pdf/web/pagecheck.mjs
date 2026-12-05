// Page-number gate: a PDF of N>=2 pages carries "<page> k <of> N" on every page k (digits per the CV's digit setting, words from the resolved footer); a 1-page PDF carries none.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
const dirs = ['/downloads/cvapp/contracts/corpus/expected/', '/downloads/cvapp/contracts/parity-cases/expected/', CASES + '/']; let n = 0, multi = 0, bad = 0;
const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
for (const d of dirs) if (fs.existsSync(d)) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.resolved.json') && !(d === CASES + '/' && /^(\d|H09)/.test(x)) && new RegExp(process.env.PFX || '.').test(x))) for (const t of (process.env.TPLS ? process.env.TPLS.split(',') : ['clean-1', 'classic-1', 'compact-1'])) for (const fit of ['none', 'auto']) {
  const r = JSON.parse(fs.readFileSync(d + f, 'utf8')); r.templateId = t; const o = await renderPdf(r, fit === 'auto' ? { fit: 'auto', target: 2 } : { fit: 'none' }); fs.writeFileSync('/tmp/pc.pdf', o.pdf); n++;
  const dg = k => String(k).split('').map(c => r.footer.digitChars[+c]).join(''); if (o.pageCount > 1) multi++;
  for (let p = 1; p <= o.pageCount; p++) {
    const txt = execFileSync('pdftotext', ['-f', p, '-l', p, '/tmp/pc.pdf', '-'], { encoding: 'utf8' }).replace(BIDI, '').replace(/\s+/g, ' ');
    const sp = txt.replace(/\s+/g, ''); const want = [`${r.footer.page}${dg(p)}${r.footer.of}${dg(o.pageCount)}`, `${dg(o.pageCount)}${r.footer.of}${dg(p)}${r.footer.page}`]; const has = want.some(w => sp.includes(w)); // whitespace-insensitive: poppler drops the space before Arabic words
    if (o.pageCount > 1 && !has) { bad++; console.error('NO PAGE NUMBER', f, t, fit, 'page', p, 'of', o.pageCount); }
    if (o.pageCount === 1 && txt.includes(r.footer.page + ' ' + dg(1))) { bad++; console.error('PAGE NUMBER ON A 1-PAGE CV', f, t, fit); } } }
if (bad || !multi) { console.error(bad + ' page-number failures in ' + n + ' renders (' + multi + ' multi-page)'); process.exit(1); } console.log('PAGE NUMBERS OK (' + n + ' renders, ' + multi + ' multi-page)');
