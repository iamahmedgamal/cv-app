// Date gate: every date run in the resolved data must be a contiguous token sequence in the pdf.js text layer (same measure as the QA lane's date probes).
import fs from 'node:fs'; import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'; import { renderPdf } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
const norm = s => s.normalize('NFKC').replace(/[\p{Cf}\s\u00b7]/gu, ''); const norm2 = s => s.normalize('NFC').replace(/[\p{Cf}\u064B-\u065F\u0670]/gu, ''); const tokens = s => norm2(s).split(/\s+/).filter(Boolean);
const dirs = ['/downloads/cvapp/contracts/corpus/expected/', '/downloads/cvapp/contracts/parity-cases/expected/', CASES + '/'].filter(d => fs.existsSync(d) && fs.readdirSync(d).some(f => f.endsWith('.resolved.json'))); if (!dirs.length) { console.error('no case directories hold resolved cases (checked the contracts corpus dirs and ' + CASES + ')'); process.exit(1); } let n = 0, dates = 0, bad = 0;
for (const d of dirs) if (fs.existsSync(d)) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.resolved.json'))) for (const t of (process.env.TPLS ? process.env.TPLS.split(',') : ['clean-1', 'classic-1', 'compact-1'])) {
  const r = JSON.parse(fs.readFileSync(d + f, 'utf8')); r.templateId = t; const o = await renderPdf(r, { fit: 'none' }); n++;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(o.pdf), useSystemFonts: false, verbosity: 0 }).promise; let s = '';
  for (let i = 1; i <= doc.numPages; i++) { const tc = await (await doc.getPage(i)).getTextContent(); for (const it of tc.items) s += it.str + (it.hasEOL ? '\n' : ' '); }
  const T = tokens(s); const S = norm(s);
  for (const sec of r.sections) for (const it of sec.items) for (const l of it.lines) if (l.role === 'date') { const txt = l.runs.map(x => x.text).join(''); dates++;
    const p = tokens(txt); let ok = false; for (let i = 0; i + p.length <= T.length && !ok; i++) ok = p.every((x, k) => T[i + k] === x);
    if (!ok || !S.includes(norm(txt))) { bad++; if (bad < 8) console.error('DATE NOT CONTIGUOUS', f, t, JSON.stringify(txt), ok ? '(sequence ok, flat text missing)' : '(token sequence broken)'); } } }
if (bad || !dates) { console.error(bad + ' of ' + dates + ' date lines broken in ' + n + ' renders'); process.exit(1); } console.log('DATES OK (' + n + ' renders, ' + dates + ' date lines contiguous in pdf.js text)');
