// Acceptance harness for a native Typst build. Usage: node native-parity.mjs <cvrender-binary> [fonts-dir]
// The binary is called once per render: cvrender --template T.typ --data resolved.json --level N --fonts DIR --tplhash H12 --out out.pdf
// and must print one JSON line {"pageCount":N} on stdout. Reference = engine.mjs (Typst WASM). Compared per render: page count, and every word box
// from pdftotext -bbox. Matrix: contracts corpus + adversarial resolved files x clean-1/classic-1/compact-1 x levels 0..3.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { renderLevel, templateHash } from './engine.mjs';
const bin = process.argv[2], fonts = process.argv[3] || path.resolve('fonts-pdf'); if (!bin) { console.error('usage: node native-parity.mjs <binary> [fontsDir]'); process.exit(2); }
const tplFile = path.resolve('template.typ'), hash = templateHash.slice(0, 12);
const dirs = (process.env.PARITY_DIRS || '../../contracts/corpus/expected/,../../contracts/parity-cases/expected/').split(',');
const bbox = p => execFileSync('pdftotext', ['-bbox', p, '-'], { encoding: 'utf8', maxBuffer: 1e8 }).replace(/<meta[^>]*>/g, '');
let n = 0, bad = 0; const t0 = Date.now(); const times = [];
for (const d of dirs) if (fs.existsSync(d)) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.resolved.json'))) for (const t of ['clean-1', 'classic-1', 'compact-1']) for (const lvl of [0, 1, 2, 3]) {
  const r = JSON.parse(fs.readFileSync(d + f, 'utf8')); r.templateId = t; fs.writeFileSync('/tmp/np-data.json', JSON.stringify(r));
  const ref = await renderLevel(r, lvl); fs.writeFileSync('/tmp/np-ref.pdf', ref.pdf);
  const s = Date.now(); let out; try { out = JSON.parse(execFileSync(bin, ['--template', tplFile, '--data', '/tmp/np-data.json', '--level', String(lvl), '--fonts', fonts, '--tplhash', hash, '--out', '/tmp/np-out.pdf'], { encoding: 'utf8' }).trim().split('\n').pop()); } catch (e) { bad++; console.log('FAIL run', f, t, lvl, String(e.message).slice(0, 120)); continue; }
  times.push(Date.now() - s); n++;
  const same = out.pageCount === ref.pageCount && bbox('/tmp/np-out.pdf') === bbox('/tmp/np-ref.pdf');
  if (!same) { bad++; console.log('DIFF', f, t, 'level', lvl, 'pages native', out.pageCount, 'ref', ref.pageCount); if (process.env.PARITY_EXPLAIN) { const a = bbox('/tmp/np-out.pdf').split('\n'), b = bbox('/tmp/np-ref.pdf').split('\n'); for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) { console.log('  first differing word box, line', i, '\n   native:', a[i], '\n   engine:', b[i]); break; } } } }
times.sort((a, b) => a - b); console.log(`${n} renders compared, differing/failed: ${bad}. native wall ms median ${times[times.length >> 1]}, max ${times.at(-1)}`);
process.exit(bad ? 1 : 0);
