// Rebuilds the oversized-Latin regression fixture from the shipped Arabic experienced case.
import fs from 'node:fs';
const src = JSON.parse(fs.readFileSync(new URL('./cases/01-ar-experienced.resolved.json', import.meta.url)));
const r = structuredClone(src);
r.sections[0].items[0].lines[0].runs = [
  {text: 'اختبار ', dir: 'rtl', kind: 'text'},
  {text: 'https://example.test/' + 'VeryLongLatinToken'.repeat(20), dir: 'ltr', kind: 'latin-term', isolate: true},
  {text: '.', dir: 'rtl', kind: 'text'},
];
fs.writeFileSync(new URL('./cases/H12-ar-long-latin-prose.resolved.json', import.meta.url), JSON.stringify(r));
console.log('wrote H12-ar-long-latin-prose.resolved.json');
