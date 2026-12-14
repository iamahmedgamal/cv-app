// Proves the letters pdf.js used to drop are back, on the worker the browser actually runs.
//
//   node scripts/text-recovery-check.mjs [pdf] [worker]
//
// Defaults: the first corpus render (contracts/build-corpus.mjs writes /tmp/out) and vendor/pdfjs/pdf.worker.min.mjs.
// Two numbers, both measured, both printed: how many standalone waws the page yields, and whether the summary line
// reads "C++ و SQL و CRM" instead of losing the waws. Upstream pdf.js 4.10.38 returns 0 standalone waws and 612
// characters on this page; with the fix it returns 6 and 618, and poppler's pdftotext (not ours) returns 621.
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const pdf = process.argv[2] || '/tmp/out/01-ar-experienced.pdf';
const worker = process.argv[3] || path.join(here, '..', 'vendor', 'pdfjs', 'pdf.worker.min.mjs');

if (!fs.existsSync(pdf)) {
  console.error(`no PDF at ${pdf}; build the corpus first: node contracts/build-corpus.mjs (from the repo root)`);
  process.exit(1);
}
const workerSrc = fs.readFileSync(worker, 'utf8');
const patched = workerSrc.includes('/* PDFJS-TEXT-FIX */');

const pdfjs = await import('pdfjs-dist/build/pdf.mjs');
pdfjs.GlobalWorkerOptions.workerSrc = worker;
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdf)), isEvalSupported: false, useSystemFonts: true }).promise;
const page = await doc.getPage(1);
const content = await page.getTextContent();

const items = content.items.filter(i => typeof i.str === 'string' && i.str !== '');
const standalone = items.filter(i => i.str.trim() === '\u0648');
const chars = content.items.map(i => i.str || '').join('').replace(/[\s\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '').length;
const whole = content.items.map(i => i.str || '').join(' ').replace(/\s+/g, ' ');
const summaryKeepsItsWaws = whole.includes('C++ \u0648 SQL \u0648 CRM');

console.log(`worker            ${path.relative(process.cwd(), worker)}  fix=${patched ? 'yes' : 'NO'}`);
console.log(`page 1 characters ${chars}   (upstream pdf.js 612, poppler pdftotext 621)`);
console.log(`standalone waws   ${standalone.length}   (upstream pdf.js 0)`);
console.log(`summary tail      ${summaryKeepsItsWaws ? 'keeps "C++ و SQL و CRM"' : 'LOST its waws'}`);

if (!patched || !standalone.length || !summaryKeepsItsWaws) {
  console.error('\nthe worker in use is not the patched one, or the fix is not taking effect: run node vendor/pdfjs/apply.mjs --refresh');
  process.exit(1);
}
console.log('\nok: the letters are in the text layer');
