// Block vs no-block on the web engine: for every file in blocks/<set>, render its case at the block's look and fit level with
// and without the `render` key, and compare the masked normalised digest (normalise-pdf.mjs) and page count.
// usage: TEMPLATE_ALLOW_UNLOCKED=1 node cmp-blocks.mjs <base|tokens|stress> [filter-substring]
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { execFileSync } from 'node:child_process';
import { renderLevel } from './engine.mjs';
const HERE = path.dirname(new URL(import.meta.url).pathname); const set = process.argv[2], filt = process.argv[3] || '';
const dir = path.join(HERE, 'blocks', set === 'base' ? '' : set); const tmp = path.join(os.tmpdir(), `cb_${process.pid}.pdf`);
const dig = f => execFileSync('node', [path.join(HERE, 'normalise-pdf.mjs'), f], { encoding: 'utf8' }).split(/\s+/)[0].slice(0, 16);
const run = async (r, l) => { const o = await renderLevel(r, l); fs.writeFileSync(tmp, o.pdf); return { d: dig(tmp), p: o.pageCount }; };
let same = 0, diff = 0, err = 0;
for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json') && x.includes(filt) && x !== 'MANIFEST.json').sort()) {
  const blk = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const cs = set === 'stress' ? '06-ar-multi-page' : '02-en-experienced';
  const base = JSON.parse(fs.readFileSync(path.join(HERE, 'cases', cs + '.resolved.json'), 'utf8'));
  base.templateId = blk.templateId; base.style = { ...base.style, accent: blk.accent, fontSizeScale: blk.inputs.fontSizeScale };
  try {
    const a = await run(base, blk.fitLevel); const w = structuredClone(base); w.render = blk; const b = await run(w, blk.fitLevel);
    if (a.d === b.d && a.p === b.p) same++; else { diff++; console.log('DIFF', set + '/' + f, 'pages', a.p, b.p, 'digest', a.d, b.d); }
  } catch (e) { err++; console.log('ERR', set + '/' + f, String(e.message).replace(/\s+/g, ' ').slice(0, 300)); }
}
try { fs.unlinkSync(tmp); } catch {}
console.log(`${set}: ${same} identical, ${diff} differ, ${err} refused/errored`);
