// Two versions both called "My CV", with the same template and language under them, are two buttons nobody can tell
// apart — and the wrong one gets edited. After an import the new version is named after the person the file named, or
// the day it arrived, and never twice the same.
//
//   node scripts/import-version-name-check.mjs <url> <named.docx> <unnamed.docx> [outDir]
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const [url, named, unnamed, outDir = '/tmp/nameshots'] = process.argv.slice(2);
if (!url || !named || !unnamed) { console.error('usage: node scripts/import-version-name-check.mjs <url> <named.docx> <unnamed.docx> [outDir]'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000 });
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#pages canvas', { timeout: 60000 });

async function importFile(file) {
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => /استيراد|Import/.test(b.textContent)).click());
  await page.waitForSelector('#import-file', { timeout: 20000 });
  const input = await page.$('#import-file');
  await input.uploadFile(file);
  await page.waitForSelector('#import-apply:not([disabled])', { timeout: 60000 });
  await page.click('#import-apply');
  await new Promise(r => setTimeout(r, 900));
  await page.evaluate(() => document.getElementById('import-modal')?.remove());
}

await importFile(named);
const afterFirst = await page.evaluate(() => JSON.parse(localStorage.getItem('cv-studio.document.v1') || '{}').cvs.map(c => c.name));
await importFile(unnamed);
const afterSecond = await page.evaluate(() => JSON.parse(localStorage.getItem('cv-studio.document.v1') || '{}').cvs.map(c => c.name));
await page.screenshot({ path: path.join(outDir, 'version-names.png') });
await browser.close();

const fails = [];
if (!afterFirst.includes('Ahmed Example')) fails.push(`the version imported from a named file is called ${JSON.stringify(afterFirst)}`);
if (!afterSecond.some(n => /^Imported /.test(n))) fails.push(`the version imported from an unnamed file is called ${JSON.stringify(afterSecond)}`);
if (new Set(afterSecond).size !== afterSecond.length) fails.push(`two versions share a name: ${JSON.stringify(afterSecond)}`);
if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  process.exit(1);
}
console.log(`ok: versions are named apart — ${JSON.stringify(afterSecond)}`);
