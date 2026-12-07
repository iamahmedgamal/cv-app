// Sidebar gate: rail vs main column. Every word on page 1 sits wholly in one block, the rail carries the contacts,
// skills and languages it was given, nothing from the main column is painted in the rail band, the rail never runs
// past the bottom margin, the colour fill hugs the rail band, and the name is still the first word in the text layer.
import fs from 'node:fs';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TREE = path.resolve(HERE, '../..');
const need = (p, what) => { if (!fs.existsSync(p)) { console.error('FIXTURE MISSING: ' + what + ' not found at ' + p + '\n  This gate used to read a machine-local path and failed silently. Point it at the real file or set the env var named in its usage.'); process.exit(1); } return p; };
 import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
const T = JSON.parse(fs.readFileSync(need(process.env.TOKENS || path.join(TREE, 'contracts/tokens.json'), 'contracts/tokens.json'), 'utf8')).templates.items;
const MM = 72 / 25.4;
const looks = (process.env.TPLS || 'sidebar-1,sidebarcolour-1').split(',');
const cases = (process.env.BCASES || [path.join(HERE, 'cases/02-en-experienced.resolved.json'), path.join(HERE, 'cases/06-ar-multi-page.resolved.json')].join(',')).split(',');
for (const c of cases) need(c, 'resolved case');
const txt = l => l.runs.map(r => r.text).join(' ');
let bad = 0, n = 0;
for (const cf of cases) for (const t of looks) {
  const r = JSON.parse(fs.readFileSync(cf, 'utf8')); r.templateId = t;
  const meta = T[t] || {};
  r.style = { ...r.style, accent: meta.colour || '#141414' };
  const o = await renderPdf(r, { fit: 'none' }); n++;
  fs.writeFileSync('/tmp/rl.pdf', o.pdf);
  execFileSync('pdftoppm', ['-png', '-r', '200', '-f', '1', '-l', '1', '/tmp/rl.pdf', '/tmp/rl']);
  execFileSync('pdftotext', ['-f', '1', '-l', '1', '-bbox', '/tmp/rl.pdf', '/tmp/rl.xhtml']);
  // reading order comes from the text layer's own order (-raw), not from a positional re-sort: the rail sits on the
  // reading-start edge in RTL, so a positional parser reads it first. The stream order is what an ATS reads.
  const raw = execFileSync('pdftotext', ['-raw', '-f', '1', '-l', '1', '/tmp/rl.pdf', '-'], { encoding: 'utf8' })
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const nameToks = r.header.name.map(x => x.text.trim()).join(' ').split(/\s+/).filter(Boolean);
  const head = raw.slice(0, nameToks.length).map(w => w.split('').reverse().join(''));
  const nameOk = nameToks.every(t => head.includes(t) || head.includes(t.split('').reverse().join('')));
  if (!nameOk) { bad++; console.error('NAME NOT FIRST', cf.split('/').pop(), t, JSON.stringify(raw.slice(0, 4)), 'expected', nameToks.join(' ')); }
  const isr = r.dir === 'rtl';
  const railwords = [], mainwords = [];
  for (const c of r.header.contacts) for (const w of txt(c).split(/\s+/)) railwords.push(w);
  for (const s of r.sections) {
    const railsec = s.kind === 'skills' || s.kind === 'languages';
    const tgt = railsec ? railwords : mainwords;
    for (const w of s.title.text.split(/\s+/)) tgt.push(w);
    for (const it of s.items) for (const l of it.lines) if (railsec || l.role === 'title') for (const w of txt(l).split(/\s+/)) tgt.push(w);
  }
  const pageH = r.page === 'Letter' ? 792 : 841.89;
  // the same margin arithmetic the template uses, so the gate does not inherit the renderer's own claim
  const off = ({ compact: -3, normal: 0, relaxed: 4 })[(r.style && r.style.margins) || 'normal'] || 0;
  const mx0 = Math.max(12, 14 + off), my = Math.max(12, mx0 - 4);
  const mtop = my + 1.0, mbot = my + (o.pageCount > 1 ? 5.2 : 1.2);
  const cfg = { rtl: isr, mx: mx0 * MM, railw: 58 * MM, gap: 8 * MM, mtop: mtop * MM, mbot: mbot * MM,
    railwords: [...new Set(railwords)], mainwords: [...new Set(mainwords)], fill: t === 'sidebarcolour-1' ? [31, 77, 58] : null };
  fs.writeFileSync('/tmp/rl.json', JSON.stringify(cfg));
  let out;
  try { out = execFileSync('python3', ['railcheck.py', '/tmp/rl-1.png', '/tmp/rl.xhtml', '/tmp/rl.json'], { encoding: 'utf8' }); }
  catch (e) { out = (e.stdout || '') + (e.stderr || ''); console.error('RAIL FAIL', cf.split('/').pop(), t, '\n' + out); bad++; continue; }
  console.log(cf.split('/').pop().replace('.resolved.json', ''), t, 'pages', o.pageCount, out.trim().split('\n').pop());
}
if (bad) { console.error(bad + ' rail failures in ' + n + ' renders'); process.exit(1); }
if (!n) { console.error('ZERO RENDERS: this gate examined nothing, so it has nothing to report. Case directory: ' + CASES + '. A sweep over zero renders is a failure, not a pass.'); process.exit(1); }
console.log('RAIL OK (' + n + ' renders)');
