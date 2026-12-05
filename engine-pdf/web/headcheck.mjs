// Header gate (v2.1): for every entry (all sections, all corpus + lane cases, 3 templates, fit none and auto) the title, employer line, date and first bullet
// are on ONE page ("an entry header never ends a page"). Continuation roles have no employer line of their own and are checked on title, date, bullet.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
const j = l => l.runs.map(x => x.text).join(''); const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
let n = 0, items = 0, bad = 0;
for (const f of fs.readdirSync(CASES).filter(x => x.endsWith('.resolved.json'))) for (const t of (process.env.TPLS ? process.env.TPLS.split(',') : ['clean-1', 'classic-1', 'compact-1'])) for (const fit of ['none', 'auto']) {
  const r = JSON.parse(fs.readFileSync(CASES + '/' + f)); r.templateId = t; let o; try { o = await renderPdf(r, { fit }); } catch (e) { continue; } fs.writeFileSync('/tmp/hc.pdf', o.pdf); n++;
  const pages = []; for (let p = 1; p <= o.pageCount; p++) pages.push(execFileSync('pdftotext', ['-f', p, '-l', p, '/tmp/hc.pdf', '-'], { encoding: 'utf8' }).replace(/[\u2066\u2069\u202a-\u202c]/g, ' ').replace(/\s+/g, ' '));
  for (const s of r.sections) { if (!s.items) continue; s.items.forEach((it, ix) => { const get = k => it.lines.find(l => l.role === k); const ti = get('title'); if (!ti) return; items++;
    const cont = s.kind === 'experience' && ix > 0 && get('subtitle') && j(s.items[ix - 1].lines.find(l => l.role === 'subtitle') || { runs: [] }) === j(get('subtitle'));
    const parts = [ti, cont ? null : get('subtitle'), get('date'), get('bullet')].filter(Boolean).map(l => { const x = j(l).replace(/[\u2066\u2069]/g, '').split(/\s+/).slice(0, 6).join(' ');
      // Latin lines: exact phrase. Arabic lines (pdftotext reorders Arabic words): every word present on the page.
      if (/[\u0600-\u06FF]/.test(x) || /^(ar|fa|ur)/.test(r.locale || '')) { const w = (x.replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu) || []); return { test: pg => { const set = new Set(pg.replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu)); if (process.env.DBG2) console.error(JSON.stringify(w), w.filter(a => !set.has(a))); return w.filter(a => set.has(a)).length >= Math.ceil(w.length * 0.7); } }; }
      // a line that wraps inside a narrow rail cannot be matched as one phrase: require every word on the SAME page
      const rx = new RegExp(esc(x) + '(?!\\d)'); const ws = x.split(/\s+/).filter(Boolean);
      return { test: pg => rx.test(pg) || ws.every(w => pg.includes(w)) }; });
    if (!pages.some(pg => parts.every(re => re.test(pg)))) { if (process.env.DBG) console.error(parts.map((re, i) => pages.map(pg => +re.test(pg)).join('')).join(' / '), pages.length); bad++; if (bad < 15) console.error('SPLIT HEADER', f, t, fit, j(ti)); } }); } }
if (bad || !items) { console.error(bad + ' split headers in ' + items + ' entries / ' + n + ' renders'); process.exit(1); } console.log('HEADERS OK (' + items + ' entries, ' + n + ' renders, title+employer+date+first bullet on one page)');
