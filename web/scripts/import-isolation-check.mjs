// Proves an import produces a CV of its own: two real files imported one after the other, a PDF exported after each, and
// each PDF has to carry its own document's data and none of the other's.
//
//   node scripts/import-isolation-check.mjs <url> <fileA> <fileB> <outDir>
//
// It also prints every line the review sheet showed, so a value like a bare "null" cannot hide in it.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const [url, fileA, fileB, outDir] = process.argv.slice(2);
if (!url || !fileA || !fileB || !outDir) {
  console.error('usage: node scripts/import-isolation-check.mjs <url> <fileA> <fileB> <outDir>');
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
const errs = [];
p.on('pageerror', e => errs.push(e.message));
const cdp = await p.createCDPSession();
await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: path.resolve(outDir) });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// The bytes the app hands to the person, taken from the blob it creates for the download: a real file, not a screenshot.
async function importFile(file) {
  await p.click('#import');
  await p.waitForSelector('.rev-row, .import-hint');
  const inputs = await p.$$('input[type=file]');
  const input = inputs[inputs.length - 1];
  await input.uploadFile(file);
  await p.waitForFunction(() => document.querySelectorAll('.rev-row').length > 0, { timeout: 60000 });
  await sleep(500);
  const sheet = await p.evaluate(() => {
    const rows = [...document.querySelectorAll('.rev-row')].map(r => r.innerText.replace(/\s+/g, ' ').trim());
    const hints = [...document.querySelectorAll('.import-hint')].map(h => h.innerText.trim());
    return { rows, hints };
  });
  // The sheet starts a low-confidence row unticked by design, so a person who wants everything ticks "All" first.
  const all = await p.$$('button');
  for (const btn of all) {
    const label = await p.evaluate(el => el.textContent.trim(), btn);
    if (/^(All|الكل)$/.test(label)) { await btn.click(); break; }
  }
  await sleep(300);
  const buttons = await p.$$('button');
  for (const btn of buttons) {
    const label = await p.evaluate(el => el.textContent.trim(), btn);
    if (/Add to my CV|أضف/.test(label)) { await btn.click(); break; }
  }
  await p.waitForFunction(() => !document.querySelector('.rev-row'), { timeout: 30000 });
  await sleep(1500);
  return sheet;
}

async function installPdfHook() {
  await p.evaluate(() => {
    window.__pdfs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { if (blob && blob.type === 'application/pdf') window.__pdfs.push(blob); return orig(blob); };
  });
}

async function exportPdf(outPath) {
  const n = await p.evaluate(() => (window.__pdfs || []).length);
  await p.click('#download');
  await p.waitForFunction((want) => (window.__pdfs || []).length > want, { timeout: 120000 }, n);
  const b64 = await p.evaluate(async () => {
    const blob = window.__pdfs[window.__pdfs.length - 1];
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  });
  fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
  return outPath;
}

const textOf = async (pdfPath) => {
  const pdfjs = await import('pdfjs-dist/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).pathname;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdfPath)), isEvalSupported: false, useSystemFonts: true }).promise;
  let out = '';
  for (let i = 1; i <= doc.numPages; i++) out += (await (await doc.getPage(i)).getTextContent()).items.map(it => it.str || '').join(' ') + '\n';
  return out;
};

await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: 'load' });
await sleep(2000);
await installPdfHook();

const sheetA = await importFile(fileA);
const pdfA = await exportPdf(path.join(outDir, 'a.pdf'));
const sheetB = await importFile(fileB);
const pdfB = await exportPdf(path.join(outDir, 'b.pdf'));

const textA = await textOf(pdfA);
const textB = await textOf(pdfB);

// One distinctive string per document: the person's name on the first, the first job on the second.
// The name, and an experience entry from a section called RESEARCH EXPERIENCE: real CVs name that section by the kind
// of work it holds, and it used to be dropped into "lines we could not place".
const A_ONLY = ['Nadine Nighthawk', 'UNG Annual Research Conference'];
const B_ONLY = ['Administrative Intern', 'Methodist'];
const has = (text, needles) => needles.filter(n => text.includes(n));

const problems = [];
// A postal address is not a job title: the address line under the name used to become the headline.
if (/100 Main Street/.test(textA) && /HEADLINE|Headline/.test(textA)) problems.push('PDF A carries the street address as a headline');
for (const n of A_ONLY) if (!textA.includes(n)) problems.push(`PDF A is missing "${n}"`);
for (const n of A_ONLY) if (textB.includes(n)) problems.push(`PDF B carries "${n}" from the first document`);
for (const n of B_ONLY) if (!has(textB, [n]).length) problems.push(`PDF B is missing "${n}"`);
for (const n of B_ONLY) if (has(textA, [n]).length) problems.push(`PDF A carries "${n}" from the second document`);
for (const [name, sheet] of [['A', sheetA], ['B', sheetB]]) {
  for (const line of [...sheet.hints, ...sheet.rows]) if (/^null$/.test(line.trim())) problems.push(`the ${name} review sheet printed a bare "null"`);
}

console.log(`PDF A ${path.basename(pdfA)}: ${textA.replace(/\s+/g, ' ').slice(0, 160)}…`);
console.log(`PDF B ${path.basename(pdfB)}: ${textB.replace(/\s+/g, ' ').slice(0, 160)}…`);
console.log(`sheet A lines: ${sheetA.rows.length} rows, hints ${JSON.stringify(sheetA.hints)}`);
console.log(`sheet B lines: ${sheetB.rows.length} rows, hints ${JSON.stringify(sheetB.hints)}`);
if (errs.length) problems.push(`page errors: ${errs.join(' | ')}`);
await b.close();
if (problems.length) {
  console.error(`\nFAILED\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('\nok: each PDF carries its own document, and no sheet printed a bare null');
