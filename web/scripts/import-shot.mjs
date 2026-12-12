// End-to-end check of the import in a real browser: open the built site, press Import, hand it a real PDF, read the
// review sheet, add it to the CV, and screenshot the result. This is the only way to know the pdf.js worker, the
// parser and the editor all work together; the Node harness measures the parser alone.
//
//   node scripts/import-shot.mjs <url> <pdf> <outDir>
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const url = process.argv[2] || 'http://localhost:4173/';
const pdf = process.argv[3];
const outDir = process.argv[4] || '/tmp/importshots';
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 950 });
page.on('console', m => { if (m.type() === 'error') console.log('[console]', m.text()); });
page.on('pageerror', e => console.log('[pageerror]', e.message));

await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#import');
await page.click('#import');
await page.waitForSelector('#import-modal');
await page.screenshot({ path: path.join(outDir, '1-sheet.png') });

const input = await page.$('#import-file');
await input.uploadFile(pdf);
await page.waitForSelector('#import-apply:not([disabled])', { timeout: 60000 });
await new Promise(r => setTimeout(r, 400));
await page.screenshot({ path: path.join(outDir, '2-review.png') });

const rows = await page.$$eval('.rev-row', els => els.map(e => ({
  label: e.querySelector('.rev-label')?.textContent.trim(),
  value: e.querySelector('.rev-value')?.textContent.trim(),
  low: e.classList.contains('low'),
})));
console.log(JSON.stringify(rows, null, 1));

await page.click('#import-apply');
await page.waitForFunction(() => !document.querySelector('#import-modal'), { timeout: 10000 });
await new Promise(r => setTimeout(r, 2500));
await page.screenshot({ path: path.join(outDir, '3-after.png') });
const status = await page.$eval('#status', el => el.textContent).catch(() => '');
const canvases = await page.$$eval('#pages canvas', els => els.length);
console.log(JSON.stringify({ status, canvases }));
await browser.close();
