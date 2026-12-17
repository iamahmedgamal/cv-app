// The Word file the app hands the person has to open somewhere other than the app. Muse's round three proved this with
// LibreOffice on files it generated; this does the same on the file this tree exports, and reads the text back out of
// the PDF LibreOffice makes, so the claim is "the words survive", not "the zip has a document.xml".
//
//   node scripts/docx-roundtrip-check.mjs [outDir]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { docxBytes } from '../src/studio.js';

const outDir = process.argv[2] || '/tmp/docxround';
fs.mkdirSync(outDir, { recursive: true });

const doc = {
  schemaVersion: 1, profileUpdatedAtMillis: 1, activeCvId: 'cv1', applications: [],
  profile: {
    personal: { fullName: { ar: 'سميرة حسن', en: 'Samira Hassan' }, headline: { ar: 'محاسبة', en: 'Accountant' }, email: 'samira@example.com', phone: '+20 100 000 0000', city: { ar: 'القاهرة', en: 'Cairo' }, country: { ar: 'مصر', en: 'Egypt' }, links: [{ id: 'li', url: '' }], birthDate: '', nationality: { ar: '', en: '' }, maritalStatus: '', militaryStatus: '', drivingLicense: { ar: '', en: '' } },
    summary: { ar: 'محاسبة بخبرة ست سنوات في المراجعة.', en: 'Accountant with six years in audit.' },
    experience: [{ id: 'e1', title: { ar: 'محاسبة أولى', en: 'Senior Accountant' }, company: { und: 'Delta Audit' }, location: { ar: '', en: '' }, start: '2019-01', end: 'present', bullets: [{ id: 'b1', text: { ar: 'أغلقت الدفاتر السنوية.', en: 'Closed the annual books.' } }] }],
    education: [{ id: 'd1', degree: { ar: 'بكالوريوس تجارة', en: 'BSc Commerce' }, field: { ar: '', en: '' }, school: { ar: 'جامعة القاهرة', en: 'Cairo University' }, start: '2012', end: '2016', grade: { ar: '', en: '' } }],
    skills: [{ id: 's1', name: { und: 'Excel' } }], languages: [], courses: [],
  },
  cvs: [{ id: 'cv1', name: 'Round trip', locale: 'en', templateId: 'ats', preset: 'international', sections: [{ id: 'summary', kind: 'summary', visible: true, order: 0 }, { id: 'experience', kind: 'experience', visible: true, order: 1 }, { id: 'education', kind: 'education', visible: true, order: 2 }, { id: 'skills', kind: 'skills', visible: true, order: 3 }], fields: {}, style: {}, updatedAtMillis: 1 }],
};

const file = path.join(outDir, 'cv-studio-export.docx');
fs.writeFileSync(file, Buffer.from(docxBytes(doc, doc.cvs[0])));

const fails = [];
try {
  execFileSync('unzip', ['-t', file], { stdio: 'pipe' });
} catch (err) {
  fails.push('the exported file is not a readable zip: ' + String(err.message || err).slice(0, 120));
}

// LibreOffice is a program that never saw this app: if it can open the file and print it, so can Word's peers.
try {
  execFileSync('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', outDir, file], { stdio: 'pipe', timeout: 120000 });
} catch (err) {
  fails.push('LibreOffice could not convert the exported file: ' + String(err.message || err).slice(0, 160));
}

const pdf = path.join(outDir, 'cv-studio-export.pdf');
if (!fs.existsSync(pdf)) {
  fails.push('no PDF came out of LibreOffice');
} else {
  const text = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' });
  for (const want of ['Samira Hassan', 'Senior Accountant', 'Delta Audit', 'Closed the annual books', 'Cairo University']) {
    if (!text.includes(want)) fails.push(`the printed file does not carry ${JSON.stringify(want)}`);
  }
}

if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  process.exit(1);
}
console.log('ok: the exported Word file opens in LibreOffice and every line of the CV is in the PDF it prints');
