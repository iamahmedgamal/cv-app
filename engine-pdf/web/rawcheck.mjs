// Raw text-layer order gate. `pdftotext -raw` must show every bullet glyph next to its own text, and the bullets of one CV in document order.
// A drawn (vector) dot has no glyph, so it fails the glyph test; dots emitted away from their text fail the order test.
// Arabic: raw word order is visual and not promised, so only the glyph count is checked there.
// Usage: node rawcheck.mjs [templateOverride.typ]  (renders every case x 3 templates; with an argument it only prints and exits 0 when it FAILS, for the proof)
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g; const clean = s => s.normalize('NFC').replace(BIDI, '').replace(/[\s\u00a0]+/g, ' ').trim();
const dirs = ['/downloads/cvapp/contracts/corpus/expected/', '/downloads/cvapp/contracts/parity-cases/expected/', CASES + '/']; let n = 0, bullets = 0, bad = 0;
for (const d of dirs) if (fs.existsSync(d)) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.resolved.json'))) for (const t of (process.env.TPLS ? process.env.TPLS.split(',') : ['clean-1', 'classic-1', 'compact-1'])) {
  const r = JSON.parse(fs.readFileSync(d + f, 'utf8')); r.templateId = t; r.style = { ...r.style }; 
  fs.writeFileSync('/tmp/rc.pdf', (await renderPdf(r, { fit: 'none' })).pdf); n++;
  const raw = clean(execFileSync('pdftotext', ['-raw', '/tmp/rc.pdf', '-'], { encoding: 'utf8' })); let cur = 0; const rtl = r.dir === 'rtl'; let nb = 0;
  for (const s of r.sections) for (const it of s.items || []) for (const l of it.lines) if (l.role === 'bullet') {
    nb++; if (rtl) continue; const words = clean(l.runs.map(x => x.text).join('')).split(' ').slice(0, 2).join(' '); if (!words) continue; bullets++;
    const a = raw.indexOf('• ' + words, cur), b = raw.indexOf(words + ' •', cur);   // LTR: "• text"; RTL runs may come out as "text •"
    const at = [a, b].filter(i => i >= 0).sort((x, y) => x - y)[0];
    if (at === undefined) { bad++; if (bad < 6) console.error('RAW ORDER/GLYPH FAIL', f, t, JSON.stringify(words)); } else cur = at + 1; }
  if (rtl) { const g = (raw.match(/•/g) || []).length; if (g < nb) { bad++; console.error('RAW GLYPH FAIL', f, t, g, 'glyphs for', nb, 'bullets'); } } }
if (bad || !bullets) { console.error(bad + ' bullets not in raw order, of ' + bullets + ' in ' + n + ' renders'); process.exit(1); }
if (!n) { console.error('ZERO RENDERS: this gate examined nothing, so it has nothing to report. Case directory: ' + CASES + '. A sweep over zero renders is a failure, not a pass.'); process.exit(1); }
console.log('RAW ORDER OK (' + n + ' renders, ' + bullets + ' bullets, each glyph beside its text and in document order)');
