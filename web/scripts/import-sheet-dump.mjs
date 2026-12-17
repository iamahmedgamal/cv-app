// Dumps the review sheet's DOM for one file, so a stray literal ("null") can be traced to the element that prints it.
//   node scripts/import-sheet-dump.mjs <url> <file>
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const [url, file] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1000 });
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: 'load' });
await new Promise(r => setTimeout(r, 1500));
await p.click('#import');
await p.waitForSelector('input[type=file]');
const inputs = await p.$$('input[type=file]');
await inputs[inputs.length - 1].uploadFile(file);
await p.waitForFunction(() => document.querySelectorAll('.rev-row').length > 0, { timeout: 60000 });
await new Promise(r => setTimeout(r, 500));
const dump = await p.evaluate(() => {
  const rows = [...document.querySelectorAll('.rev-row')];
  const parent = rows[0] ? rows[0].parentElement : null;
  return {
    rows: rows.map(r => ({ html: r.outerHTML.replace(/\s+/g, ' ').slice(0, 300) })),
    sheetHtml: parent ? parent.outerHTML.replace(/\s+/g, ' ').slice(0, 4000) : '(no rows)',
    hasNullText: parent ? /\bnull\b/.test(parent.textContent) : false,
    nullNodes: parent ? [...parent.querySelectorAll('*')].filter(e => e.children.length === 0 && /\bnull\b/.test(e.textContent)).map(e => e.tagName + '.' + e.className + ' = ' + JSON.stringify(e.textContent)) : [],
  };
});
console.log(JSON.stringify(dump, null, 2));
await b.close();
