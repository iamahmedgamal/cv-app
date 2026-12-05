// Usage: node pdf-sanity.mjs <dir>. Every PDF must: open in poppler with EMPTY stderr, pass qpdf --check, carry Keywords tpl-<hash>, contain no "/Suspects false".
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const hash = fs.readFileSync(new URL('./template.typ.sha256', import.meta.url), 'utf8').trim().slice(0, 12); let bad = 0, n = 0;
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.pdf') ? [path.join(d, e.name)] : []);
for (const f of walk(process.argv[2])) { n++;
  const i = spawnSync('pdfinfo', [f], { encoding: 'utf8' }), q = spawnSync('qpdf', ['--check', f], { encoding: 'utf8' });
  const why = [];
  if (i.stderr.trim()) why.push('poppler stderr: ' + i.stderr.trim().split('\n')[0]);
  if (!/No syntax or stream encoding errors/.test(q.stdout + q.stderr)) why.push('qpdf check failed');
  if (!i.stdout.includes('tpl-' + hash)) why.push('template hash missing or different');
  const ff = spawnSync('pdffonts', [f], { encoding: 'utf8' }).stdout.split('\n').slice(2).map(l => l.trim().split(/\s+/)[0].replace(/^[A-Z]{6}\+/, '')).filter(Boolean);
  const okFonts = new Set(JSON.parse(fs.readFileSync(new URL('../../contracts/fonts.lock.json', import.meta.url), 'utf8')).pdf.fonts.map(f => f.file.replace('.ttf', '')));
  for (const x of ff) if (!okFonts.has(x)) why.push('font outside the pdf set: ' + x);
  if (fs.readFileSync(f).includes('/Suspects false')) why.push('/Suspects false present');
  if (why.length) { bad++; console.error('FAIL', f, why.join('; ')); } }
if (bad || !n) { console.error(bad + ' failing of ' + n); process.exit(1); } console.log('PDF SANITY OK (' + n + ' pdfs: poppler silent, qpdf clean, hash ' + hash + ', no /Suspects false, only fonts from the pdf set)');
