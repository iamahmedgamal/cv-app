// Visibility matrix: for each toggle alone, all-optional-off, all-on. Asserts hidden text never appears and visible text does.
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
import { resolve, expectedLines } from './resolve.mjs';
const root = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const base = JSON.parse(fs.readFileSync(path.join(root, 'corpus/cases/01-ar-experienced.json'), 'utf8'));
const probes = { 'personal.photo': null, 'personal.birthDate': '21/12/1996', 'personal.nationality': 'مصري', 'personal.maritalStatus': 'أعزب', 'personal.militaryStatus': 'مؤجل', 'personal.drivingLicense': 'رخصة خاصة' };
let fail = 0;
const run = (fields) => { const d = structuredClone(base); d.cvs[0].fields = fields; d.cvs[0].preset = 'custom'; return resolve(d, 'cv1'); };
const txt = r => (expectedLines(r).join('\n')) + (r.header.photo || '');
for (const [k, probe] of Object.entries(probes)) {
  const off = run({}); const on = run({ [k]: { visible: true } });
  if (k === 'personal.photo') { if (off.header.photo !== null || on.header.photo === null) { fail++; console.log('FAIL', k); } continue; }
  if (txt(off).includes(probe)) { fail++; console.log('FAIL hidden leaked', k); }
  if (!txt(on).includes(probe)) { fail++; console.log('FAIL visible missing', k); }
}
const allOff = run({ 'experience.e2': { visible: false }, 'experience.e1.bullets.b2': { visible: false }, 'languages.l2.level': { display: 'hidden' } });
const t = txt(allOff);
if (t.includes('Vodafone Egypt') || t.includes('خفض معدل') || t.includes('طلاقة')) { fail++; console.log('FAIL item/bullet/level hiding'); }
const cefr = run({ 'languages.l2.level': { display: 'cefr' } });
if (!txt(cefr).includes('C1')) { fail++; console.log('FAIL cefr display'); }
const age = run({ 'personal.birthDate': { visible: true, display: 'age' } });
if (!txt(age).includes('29')) { fail++; console.log('FAIL age display'); }
console.log(fail ? 'TOGGLE MATRIX FAIL ' + fail : 'TOGGLE MATRIX PASS (' + (Object.keys(probes).length + 3) + ' checks)');
process.exit(fail ? 1 : 0);
