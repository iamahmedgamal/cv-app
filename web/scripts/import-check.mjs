// Measures the importer against CVs whose correct values we already know.
//
//   node scripts/import-check.mjs /tmp/out ../contracts/corpus/cases      (run from web/)
//
// The PDFs are the engine's own renders (same template, same fonts the user prints with), and the expected values come
// from the corpus case that produced each render, so a field either matches the source CV or it does not. The point is
// a number, not a demo: "12 of 14 fields" is checkable, "the import works" is not.
import fs from 'node:fs';
import path from 'node:path';
import { parseCv } from '../src/import/parse.js';
// Fields the engine cannot hand over: the letter is drawn and missing from the text layer. Listed once, counted apart.
const limited = JSON.parse(fs.readFileSync(new URL('../../contracts/corpus/engine-limited.json', import.meta.url), 'utf8')).cases;
let limitedFields = 0;
import { pdfLines as extractLines } from '../src/import/pdftext.js';

const pdfjs = await import('pdfjs-dist/build/pdf.mjs');
// Measure the worker the browser actually runs, not a copy of it: the fix for the lost letters lives in that file.
const WORKER = process.env.PDFJS_WORKER || new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).pathname;
pdfjs.GlobalWorkerOptions.workerSrc = WORKER;

const dir = process.argv[2] || '/tmp/out';
const cases = process.argv[3] || path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../contracts/corpus/cases');
let totalFields = 0; let totalHits = 0;

let matched = 0;
for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.pdf')).sort()) {
  const caseFile = path.join(cases, f.replace('.pdf', '.json'));
  if (!fs.existsSync(caseFile)) continue;
  matched++;
  const caseData = JSON.parse(fs.readFileSync(caseFile, 'utf8'));
  const expected = caseData.profile;
  // A case can print only some of its sections: the service-worker preset hides the summary, the education and the
  // courses, and the render then has no such text. Scoring the importer on text the document does not contain is a
  // harness defect, not an importer one, so the hidden kinds are skipped and named.
  const shown = caseData.cvs && caseData.cvs[0] && caseData.cvs[0].sections
    ? new Set(caseData.cvs[0].sections.filter(x => x.visible !== false).map(x => x.kind))
    : null;
  const lines = await extractLines(pdfjs, new Uint8Array(fs.readFileSync(path.join(dir, f))));
  const r = parseCv(lines);
  const loc = r.locale;
  const got = r.profile;
  const checks = [
    ['name', expected.personal.fullName?.[loc], got.personal.fullName?.[loc]],
    ['headline', expected.personal.headline?.[loc], got.personal.headline?.[loc]],
    ['email', expected.personal.email, got.personal.email],
    ['phone', expected.personal.phone, got.personal.phone],
    ['city', expected.personal.city?.[loc], got.personal.city?.[loc]],
    ['country', expected.personal.country?.[loc], got.personal.country?.[loc]],
    ['link', expected.personal.links?.[0]?.url, got.personal.links?.[0]?.url],
    ['summary', expected.summary?.[loc], got.summary?.[loc]],
    ['experience', (expected.experience || []).length, got.experience.length],
    ['education', (expected.education || []).length, got.education.length],
    ['skills', (expected.skills || []).length, got.skills.length],
    ['languages', (expected.languages || []).length, got.languages.length],
    ['courses', (expected.courses || []).length, got.courses.length],
  ];
  const hits = []; const misses = []; const engineMisses = []; const notPrinted = [];
  const caseName = f.replace('.pdf', '');
  for (const [name, exp, actual] of checks) {
    if (exp === undefined || exp === null || exp === '') { continue; }
    if (shown && !shown.has(name) && ['summary', 'experience', 'education', 'skills', 'languages', 'courses'].includes(name)) {
      notPrinted.push(name);
      continue;
    }
    const ok = typeof exp === 'number' ? actual === exp : norm(exp) === norm(actual);
    const line = `${name}: ${JSON.stringify(exp)}${ok ? '' : ` -> ${JSON.stringify(actual)}`}`;
    if (ok) hits.push(line);
    else if (limited[caseName] && limited[caseName][name]) { engineMisses.push(line); limitedFields++; }
    else misses.push(line);
  }
  totalFields += hits.length + misses.length + engineMisses.length; totalHits += hits.length;
  console.log(`\n== ${f}  [${loc}]  ${hits.length}/${hits.length + misses.length}`);
  console.log('  ok   ', hits.join(' | ') || '-');
  if (misses.length) console.log('  miss ', misses.join(' | '));
  if (notPrinted.length) console.log('  not printed by this case', notPrinted.join(', '));
  if (engineMisses.length) console.log('  engine-limited', engineMisses.map(m => m.split(':')[0]).join(', '), '(letter drawn, absent from the text layer)');
  if (r.skipped.length) console.log('  skipped', r.skipped.slice(0, 3).map(s => JSON.stringify(s.line).slice(0, 70)).join(' | '));
}

// A numeral's shape is a rendering choice, not a field value: the engine draws ٢٥ where the source says 25 and 5
// where the source says ٥, and the importer returns what the page shows. Fold both sides to ASCII digits before
// comparing, so a localized digit is not counted as a lost field.
function foldDigits(v) { return String(v ?? '').replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0)); }
function norm(v) { return foldDigits(v).replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); }
if (!matched) {
  console.error(`no case file matched the PDFs in ${dir}; the cases directory is ${cases}. A 0/0 score is a wrong path, not a failed import.`);
  process.exit(1);
}
const importerFields = totalFields - limitedFields;
console.log(`\nIMPORTER ${totalHits}/${importerFields} = ${Math.round(100 * totalHits / Math.max(1, importerFields))}% of the fields the engine can hand over`);
console.log(`ENGINE-LIMITED ${limitedFields} field(s) not counted above: drawn on the page, missing from the text layer`);
console.log(`ALL FIELDS ${totalHits}/${totalFields} = ${Math.round(100 * totalHits / Math.max(1, totalFields))}%`);
