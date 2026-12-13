// Drives the real import sheet with a real PDF and prints, row by row, whether the sheet asks the person to check the
// value. This is the proof that a line the extractor read across a hole is presented as uncertain rather than as fact.
//   node scripts/import-review-check.mjs <url> <pdf> <out.png>
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const [url, pdf, out] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
const errs = [];
p.on('pageerror', e => errs.push(e.message));
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('cv-studio.ui', 'ar'); });
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 120000 });
await p.evaluate(() => [...document.querySelectorAll('button')].find(b => /استيراد|Import/.test(b.textContent)).click());
await p.waitForSelector('#import-file', { timeout: 20000 });
const input = await p.$('#import-file');
await input.uploadFile(pdf);
await p.waitForSelector('.rev-row', { timeout: 60000 });
await new Promise(r => setTimeout(r, 1200));
const rows = await p.evaluate(() => [...document.querySelectorAll('.rev-row')].map(r => ({
  label: (r.querySelector('.rev-label') || {}).textContent || '',
  marked: r.classList.contains('low'),
  badge: (r.querySelector('.badge') || {}).textContent || null,
  value: (r.querySelector('.rev-value') || {}).textContent || '',
})));
if (out) await p.screenshot({ path: out, fullPage: true });
console.log(JSON.stringify({ pageErrors: errs, marked: rows.filter(r => r.marked).length, rows: rows.map(r => `${r.marked ? 'CHECK' : 'ok   '} ${r.label} = ${r.value.slice(0, 44)}`) }, null, 1));
await b.close();
