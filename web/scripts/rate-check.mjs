// Scores corpus CVs whose quality is known by inspection, so the rating is checked against something other than itself:
// an experienced CV should score high, a minimal one low, an empty document lowest.
//
//   node scripts/rate-check.mjs
import fs from 'node:fs';
import { rateCv, grade } from '../src/rate.js';
import { blankDoc } from '../src/doc.js';

const cases = [
  ['02-en-experienced', 1],
  ['01-ar-experienced', 1],
  ['05-ar-minimal', 1],
  ['06-ar-multi-page', 4],
  ['10-en-skill-groups', 1],
];
for (const [name, pages] of cases) {
  const doc = JSON.parse(fs.readFileSync(`/tmp/doc-${name}.json`, 'utf8'));
  const r = rateCv({ doc, cv: doc.cvs[0], pageCount: pages });
  console.log(`${name.padEnd(22)} ${String(r.score).padStart(3)}/100 ${grade(r.score).padEnd(10)} ${r.findings.map(f => f.id).join(', ')}`);
}
const blank = blankDoc();
const rb = rateCv({ doc: blank, cv: blank.cvs[0], pageCount: 1 });
console.log(`${'blank'.padEnd(22)} ${String(rb.score).padStart(3)}/100 ${grade(rb.score).padEnd(10)} ${rb.findings.map(f => f.id).join(', ')}`);
