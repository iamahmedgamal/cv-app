// The grade label is content, so it lives in the content catalog (i18n/<locale>.json) and the editor's field label
// lives in the UI catalog (i18n/ui.<locale>.json). Two copies of the same word drift the first time someone edits one,
// so the duplication is bounded here: the two must be equal in every locale, and this fails when they are not.
import fs from 'node:fs';
let bad = 0;
for (const l of ['ar', 'en']) {
  const c = JSON.parse(fs.readFileSync(`i18n/${l}.json`, 'utf8'));
  const u = JSON.parse(fs.readFileSync(`i18n/ui.${l}.json`, 'utf8'));
  if (typeof c['edu.grade'] !== 'string' || !c['edu.grade']) { console.error(`i18n/${l}.json is missing edu.grade`); bad++; continue; }
  if (c['edu.grade'] !== u['ui.edu.grade']) {
    console.error(`i18n/${l}.json edu.grade ${JSON.stringify(c['edu.grade'])} != i18n/ui.${l}.json ui.edu.grade ${JSON.stringify(u['ui.edu.grade'])}`);
    bad++;
  }
}
if (bad) process.exit(1);
console.log('GRADE LABEL PARITY OK (content catalog and UI catalog agree in ar and en)');
