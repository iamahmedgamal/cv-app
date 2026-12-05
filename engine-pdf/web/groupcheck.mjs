// Role gate (v2.1): (1) no orphaned header: every role's title and its first bullet are on the same page; (2) a continuation role (same employer as the role above)
// does not repeat the employer line: each employer string appears once per group. A group MAY break between roles. Renders the H10 variants x 3 templates.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
let n = 0, bad = 0, breaks = 0;
const j = l => l.runs.map(x => x.text).join('');
for (const f of fs.readdirSync(CASES).filter(x => /^H10-.*\.resolved\.json$/.test(x))) for (const t of (process.env.TPLS ? process.env.TPLS.split(',') : ['clean-1', 'classic-1', 'compact-1'])) {
  const r = JSON.parse(fs.readFileSync(CASES + '/' + f)); r.templateId = t; const o = await renderPdf(r, { fit: 'none' }); fs.writeFileSync('/tmp/gc.pdf', o.pdf); n++;
  const pages = []; for (let p = 1; p <= o.pageCount; p++) pages.push(execFileSync('pdftotext', ['-f', p, '-l', p, '/tmp/gc.pdf', '-'], { encoding: 'utf8' }).replace(/\s+/g, ' '));
  const pg = s => pages.findIndex(x => x.includes(s)); const items = r.sections.find(s => s.kind === 'experience').items;
  items.forEach((it, i) => {
    const title = j(it.lines.find(l => l.role === 'title')); const b = it.lines.find(l => l.role === 'bullet'); const a = pg(title); if (a < 0) { bad++; console.error('NOT FOUND', f, t, title); return; }
    if (b) { const bt = j(b).split(' ').slice(0, 8).join(' '); const c = pg(bt); if (c < 0) { bad++; console.error('NOT FOUND', f, t, bt); } else if (c !== a) { bad++; console.error('ORPHAN HEADER', f, t, title, 'on page', a + 1, 'first bullet on page', c + 1); } }
    if (i > 0 && j(items[i - 1].lines.find(l => l.role === 'title')) && pg(title) !== pg(j(items[i - 1].lines.find(l => l.role === 'title')))) breaks++; });
  const emps = new Set(items.map(it => j(it.lines.find(l => l.role === 'subtitle'))));
  for (const e of emps) { const cnt = pages.join(' ').split(e).length - 1; if (cnt !== 1) { bad++; console.error('EMPLOYER LINE COUNT', f, t, JSON.stringify(e), cnt, '(want 1 per group)'); } } }
if (bad || !n) { console.error(bad + ' role problems in ' + n + ' renders'); process.exit(1); } console.log('ROLES OK (' + n + ' renders, no orphaned header, employer line once per group, ' + breaks + ' page breaks between roles seen)');
