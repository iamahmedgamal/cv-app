// The web writes the app's Firestore shape; this writes what the web would put on the wire for one real document, so a
// Kotlin test can prove the app decodes it. Run from the repo root: node web/scripts/make-shape-fixture.mjs
import fs from 'node:fs';
import path from 'node:path';

const repo = process.cwd();
const doc = JSON.parse(fs.readFileSync(path.join(repo, 'contracts/corpus/cases/01-ar-experienced.json'), 'utf8'));
const now = 1767225600000;
// A second CV the corpus does not carry, so the collection path is exercised too: same fields, own id and name.
const cloned = { ...doc.cvs[0], id: doc.cvs[0].id + '-copy', name: (doc.cvs[0].name ?? '') + ' copy' };
const cvs = [...doc.cvs, cloned];
const out = {
  note: 'produced by web/scripts/make-shape-fixture.mjs from contracts/corpus/cases/01-ar-experienced.json',
  profileDoc: { json: JSON.stringify(doc.profile), changedAtMillis: now },
  cvDocs: cvs.map(cv => ({ id: cv.id, fields: { json: JSON.stringify(cv), updatedAtMillis: cv.updatedAtMillis ?? now } })),
  sourceNames: cvs.map(cv => cv.name ?? null),
  sourceIds: cvs.map(cv => cv.id),
};
const dest = path.join(repo, 'android/core/src/test/resources/web-shape.json');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out, null, 2) + '\n');
console.log(`wrote ${dest}: profile + ${out.cvDocs.length} cv(s)`);
