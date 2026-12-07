// Photo gate: adding a photo must never add a page, the name stays first in the text layer, and the photo is reported shown or dropped.
import fs from 'node:fs';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TREE = path.resolve(HERE, '../..');
const need = (p, what) => { if (!fs.existsSync(p)) { console.error('FIXTURE MISSING: ' + what + ' not found at ' + p + '\n  This gate used to read a machine-local path and failed silently. Point it at the real file or set the env var named in its usage.'); process.exit(1); } return p; };
 import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
const TPLS = (process.env.TPLS || 'minimal-1').split(',');
const C = (process.env.PHOTOCORPUS || path.join(TREE, 'contracts/corpus/expected')) + '/';
const cases = (process.env.PCASE || [C + '02-en-experienced.resolved.json', C + '01-ar-experienced.resolved.json'].join(',')).split(',');
const img = need(process.env.PHOTO || path.join(TREE, 'contracts/corpus/photo.jpg'), 'a photo for the photo gate (set PHOTO=<path to a jpg/png>); the tree ships none');
if (!fs.existsSync(img)) { console.error('no photo at ' + img); process.exit(2); }
const bytes = new Uint8Array(fs.readFileSync(img)); const format = img.endsWith('.png') ? 'png' : 'jpg';
let bad = 0, n = 0;
for (const f of cases) for (const t of TPLS) {
  const r = JSON.parse(fs.readFileSync(f, 'utf8')); r.templateId = t; r.header.photo = 'blob-1';
  const plain = await renderPdf(r, { fit: 'none' });
  const ph = await renderPdf(r, { fit: 'none', photo: { bytes, format } });
  fs.writeFileSync('/tmp/pg.pdf', ph.pdf);
  const txt = execFileSync('pdftotext', ['/tmp/pg.pdf', '-'], { encoding: 'utf8' }).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  const name = r.header.name.map(x => x.text).join(' ');
  const firstOk = txt.trim().startsWith(name) || txt.trim().startsWith(name.split(' ')[0]);
  const ok = ph.pageCount === plain.pageCount && firstOk && (ph.photoShown || ph.photoDropped);
  n++; if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'FAIL', f.split('/').pop(), t, 'plain', plain.pageCount, 'photo', ph.pageCount, 'shown', ph.photoShown, ph.photoSizeMm + 'mm', 'dropped', ph.photoDropped, 'nameFirst', firstOk);
}
if (!n) { console.error('ZERO RENDERS: this gate examined nothing, so it has nothing to report. Case directory: ' + CASES + '. A sweep over zero renders is a failure, not a pass.'); process.exit(1); }
console.log(bad ? bad + ' photo failures in ' + n : 'PHOTO OK (' + n + ' look/case pairs, no page added)');
process.exit(bad ? 1 : 0);
