// Text layer must equal the resolved strings: every section title in the resolved JSON appears in the PDF text with the SAME casing.
// Usage: node casecheck.mjs  (renders every contract + adversarial resolved case in all 3 templates, fit none)
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
const dirs = (process.env.CASE_DIRS ? process.env.CASE_DIRS.split(',') : ['/downloads/cvapp/contracts/corpus/expected/', '/downloads/cvapp/contracts/parity-cases/expected/', CASES + '/']).filter(d => fs.existsSync(d) && fs.readdirSync(d).some(f => f.endsWith('.resolved.json'))); if (!dirs.length) { console.error('no case directories hold resolved cases (checked the contracts corpus dirs and ' + CASES + ')'); process.exit(1); } let n = 0, bad = 0;
for (const d of dirs) if (fs.existsSync(d)) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.resolved.json'))) for (const t of (process.env.TPLS ? process.env.TPLS.split(',') : ['clean-1', 'classic-1', 'compact-1'])) {
  const r = JSON.parse(fs.readFileSync(d + f, 'utf8')); r.templateId = t; fs.writeFileSync('/tmp/cc.pdf', (await renderPdf(r)).pdf); n++;
  const txt = execFileSync('pdftotext', ['/tmp/cc.pdf', '-'], { encoding: 'utf8' }).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  const norm = s => s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ');
  const txtN = norm(txt), words = new Set(txtN.split(' '));
  for (const s of r.sections) { const title = s.title?.text; if (!title) continue; const tN = norm(title).trim();
    if (!txtN.includes(tN)) { bad++; const miss = tN.split(' ').filter(w => !words.has(w)); console.error('CASE/TEXT MISMATCH', f, t, 'title', JSON.stringify(tN), 'missing words', JSON.stringify(miss)); } } }
if (bad || !n) { console.error(bad + ' mismatches in ' + n + ' renders'); process.exit(1); } console.log('CASE CHECK OK (' + n + ' renders, every section title word present exactly as resolved)');
