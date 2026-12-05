import fs from 'node:fs'; import path from 'node:path'; import { renderPdf, templateHash } from './engine.mjs';
console.log('template.typ sha256', templateHash.slice(0, 12), '(verified against template.typ.sha256)');
const root = process.argv[2] || '/downloads/cvapp/contracts/corpus/expected'; const out = path.resolve(process.argv[3] || 'out'); fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(root).filter(x => x.endsWith('.resolved.json'))) {
  const r = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')); const t0 = Date.now();
  try { const o = await renderPdf(r, { fit: 'none' }); fs.writeFileSync(path.join(out, f.replace('.resolved.json', '.pdf')), o.pdf); console.log(f, 'ok', o.pdf.length, 'bytes', o.pageCount, 'pages', Date.now() - t0, 'ms'); }
  catch (e) { console.log(f, 'FAIL', String(e).slice(0, 400)); }
}
