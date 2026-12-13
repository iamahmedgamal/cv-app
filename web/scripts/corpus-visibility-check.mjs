// Checks the import harness's own assumption: when a case says a section is not visible, is that section really absent
// from the rendered PDF? If it is present, skipping its expectation would be hiding a failure rather than measuring
// what the document prints.
import fs from 'node:fs';
import path from 'node:path';
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const { pdfLines } = await import('../src/import/pdftext.js');

const casesDir = process.argv[2] || '../contracts/corpus/cases';
const pdfDir = process.argv[3] || '/tmp/out';
const HEADS = {
  summary: /نبذة|ملخص|summary/i, experience: /الخبرة|خبرة عملية|experience/i, education: /التعليم|education/i,
  skills: /المهارات|skills/i, languages: /اللغات|languages/i, courses: /الدورات|courses/i,
};
let bad = 0;
for (const f of fs.readdirSync(pdfDir).filter(x => x.endsWith('.pdf')).sort()) {
  const caseFile = path.join(casesDir, f.replace('.pdf', '.json'));
  if (!fs.existsSync(caseFile)) continue;
  const data = JSON.parse(fs.readFileSync(caseFile, 'utf8'));
  const cvs = data.cvs && data.cvs[0];
  if (!cvs || !cvs.sections) continue;
  const hidden = cvs.sections.filter(s => s.visible === false).map(s => s.kind);
  const shownKinds = new Set(cvs.sections.filter(s => s.visible !== false).map(s => s.kind));
  const absentKinds = Object.keys(HEADS).filter(k => !shownKinds.has(k));
  if (!absentKinds.length) continue;
  const lines = await pdfLines(pdfjs, new Uint8Array(fs.readFileSync(path.join(pdfDir, f))));
  const text = lines.map(l => l.text).join(' ');
  const present = absentKinds.filter(k => HEADS[k].test(text));
  console.log(`${f.padEnd(30)} not in its section list: ${absentKinds.join(', ').padEnd(44)} headings found in the render: ${present.join(', ') || 'none'}`);
  if (present.length) bad++;
}
console.log(bad ? `\n${bad} case(s) print a section their section list says is absent` : '\nevery section a case does not list is genuinely absent from its render');
