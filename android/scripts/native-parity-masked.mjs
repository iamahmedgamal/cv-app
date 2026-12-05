// Native-vs-web parity with the lane G masking adopted: each PDF is normalised (7 clock/ID values in 6 places) and
// digested; the headline is the masked-identical count. Raw byte equality is reported too and drifts with the clock.
// Usage: node native-parity-masked.mjs <cvrender-binary> <fonts-dir> <engine-web-dir>
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import crypto from 'node:crypto'; import os from 'node:os';
import { normaliseDigest } from './normalise-pdf.mjs';

const bin = process.argv[2], fonts = process.argv[3] || path.resolve('fonts-pdf'), webdir = path.resolve(process.argv[4] || '.');
if (!bin) { console.error('usage: node native-parity-masked.mjs <binary> <fontsDir> <engineWebDir>'); process.exit(2); }
const { renderLevel, templateHash } = await import(path.join(webdir, 'engine.mjs'));
const tplFile = path.join(webdir, 'template.typ'), hash = templateHash.slice(0, 12);
const dirs = (process.env.PARITY_DIRS || '../../contracts/corpus/expected/,../../contracts/parity-cases/expected/').split(',');
const LOOKS = (process.env.PARITY_LOOKS || 'clean-1,classic-1,compact-1').split(',').filter(Boolean);
const LEVELS = (process.env.PARITY_LEVELS || '0,1,2,3').split(',').map(Number);
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-'));  // per-process: two runs must never share scratch files
const digFile = f => normaliseDigest(f);
let n = 0, bad = 0, rawSame = 0, maskedSame = 0, refused = 0; const t0 = Date.now(); const times = [];
for (const d of dirs) if (fs.existsSync(d)) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.resolved.json'))) for (const t of LOOKS) for (const lvl of LEVELS) {
  const r = JSON.parse(fs.readFileSync(d + f, 'utf8')); r.templateId = t;
  // contracts 1.0.63 render projection (engine-pdf/web/project.mjs): the engine reference projects marks before
  // typesetting, so the native side must be given the same projected data or the two render different documents.
  const MARKS = /[\u064B-\u065F\u0670]/g;
  const walk = o => typeof o === 'string' ? o.replace(MARKS, '') : Array.isArray(o) ? o.map(walk) : (o && typeof o === 'object') ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, walk(v)])) : o;
  fs.writeFileSync(path.join(SCRATCH, 'data.json'), JSON.stringify(walk(r)));
  const ref = await renderLevel(r, lvl); fs.writeFileSync(path.join(SCRATCH, 'ref.pdf'), ref.pdf);
  const s = Date.now(); let out;
  try { out = JSON.parse(execFileSync(bin, ['--template', tplFile, '--data', path.join(SCRATCH, 'data.json'), '--level', String(lvl), '--fonts', fonts, '--tplhash', hash, '--out', path.join(SCRATCH, 'out.pdf')], { encoding: 'utf8' }).trim().split('\n').pop()); }
  catch (e) { bad++; console.log('FAIL run', f, t, lvl, String(e.message).slice(0, 120)); continue; }
  times.push(Date.now() - s); n++;
  // the app's NativePost patches /Suspects out of the native PDF before export; the engine reference is already patched.
  // apply the same equal-length space patch here so the comparison is app output vs engine output.
  const rawNb = fs.readFileSync(path.join(SCRATCH, 'out.pdf'));
  const nb = Buffer.from(rawNb.toString('latin1').replace(/\/Suspects false/g, m => ' '.repeat(m.length)), 'latin1');
  fs.writeFileSync(path.join(SCRATCH, 'out-patched.pdf'), nb);
  const rb = ref.pdf;
  if (nb.equals(rb)) rawSame++;
  let mSame = false;
  try { mSame = digFile(path.join(SCRATCH, 'out-patched.pdf')) === digFile(path.join(SCRATCH, 'ref.pdf')); } catch (e) { refused++; console.log('REFUSED digest', f, t, lvl, String(e.message)); }
  if (mSame) maskedSame++; else { bad++; console.log('DIFF', f, t, 'level', lvl, 'pages native', out.pageCount, 'ref', ref.pageCount, 'raw equal', nb.equals(rb)); }
}
try { fs.rmSync(SCRATCH, { recursive: true, force: true }); } catch {}
times.sort((a, b) => a - b);
console.log(`${n} renders compared | masked-identical ${maskedSame}/${n} | raw byte-identical ${rawSame}/${n} (drifts with the clock) | differing/failed ${bad} | digest refusals ${refused}`);
console.log(`native wall ms median ${times[times.length >> 1]}, max ${times.at(-1)}, total ${((Date.now() - t0) / 1000).toFixed(0)}s`);
process.exit(bad ? 1 : 0);
