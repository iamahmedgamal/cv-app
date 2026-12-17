// A file with no name arrives as a CV with a blank line where the name belongs. Two places have to say so: the review
// sheet, before the person adds it, and the preview, while the page still has no name at its head.
//
//   node scripts/import-name-hint-check.mjs <url> <nameless.docx> [outDir]
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const [url, file, outDir = '/tmp/namehint'] = process.argv.slice(2);
if (!url || !file) { console.error('usage: node scripts/import-name-hint-check.mjs <url> <nameless.docx> [outDir]'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('cv-studio.ui', 'ar'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#pages canvas', { timeout: 60000 });

await page.evaluate(() => [...document.querySelectorAll('button')].find(b => /استيراد|Import/.test(b.textContent)).click());
await page.waitForSelector('#import-file', { timeout: 20000 });
const input = await page.$('#import-file');
await input.uploadFile(file);
await page.waitForSelector('#import-apply:not([disabled])', { timeout: 60000 });
const sheetNote = await page.$eval('#import-no-name', el => el.textContent.trim()).catch(() => '');
await page.screenshot({ path: path.join(outDir, 'sheet.png') });
await page.click('#import-apply');
await new Promise(r => setTimeout(r, 1500));
const previewHint = await page.evaluate(() => {
  const el = document.getElementById('name-hint');
  return el ? { hidden: el.hidden, text: el.textContent.trim().slice(0, 60) } : null;
});
await page.screenshot({ path: path.join(outDir, 'preview.png') });
await browser.close();

const fails = [];
if (!/اسم/.test(sheetNote)) fails.push(`the review sheet said nothing about the missing name (${JSON.stringify(sheetNote)})`);
if (!previewHint) fails.push('no name hint in the preview');
else if (previewHint.hidden) fails.push('the preview hint stayed hidden on a CV with content and no name');
if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  process.exit(1);
}
console.log(`ok: the sheet warns before adding and the preview keeps warning while the name is empty`);
