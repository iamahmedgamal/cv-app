// A PDF whose text layer is not text — a CV saved from an old Word or a legacy Arabic font — used to arrive as two
// rows of symbols ("¢ ﺟﺎﻣﻌﺔ اﻟﺴﻠﻄﺎن ﻗﺎﺑﻮس") offered as a name and a job title. The sheet now measures the text layer
// before showing anything and stops with one sentence instead.
//
//   node scripts/unreadable-text-check.mjs <url> <unreadable.pdf> <clean-arabic.pdf> <outDir>
//
// Both files are real: the first is a public Arabic CV form whose glyphs sit in the Presentation Forms block, the
// second is the corpus's own Arabic render. The measure has to refuse the first and pass the second — a guard that
// rejects sound files is worse than no guard.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const [url, garbled, clean, outDir = '/tmp/unreadableshots'] = process.argv.slice(2);
if (!url || !garbled || !clean) {
  console.error('usage: node scripts/unreadable-text-check.mjs <url> <unreadable.pdf> <clean-arabic.pdf> [outDir]');
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('cv-studio.ui', 'ar'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#pages canvas', { timeout: 60000 });

async function openSheet() {
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => /استيراد|Import/.test(b.textContent)).click());
  await page.waitForSelector('#import-file', { timeout: 20000 });
  return page.$('#import-file');
}

const fails = [];

// 1. The unreadable file: one sentence, no rows, apply stays disabled.
let input = await openSheet();
await input.uploadFile(garbled);
await page.waitForFunction(() => {
  const el = document.getElementById('import-unreadable');
  return Boolean(el && el.textContent.trim());
}, { timeout: 60000 });
const msg = await page.$eval('#import-unreadable', el => el.textContent.trim());
const rows = await page.$$eval('.rev-row', els => els.length);
const applyDisabled = await page.$eval('#import-apply', el => el.disabled);
await page.screenshot({ path: path.join(outDir, 'unreadable.png') });
if (!/غير مقروء/.test(msg)) fails.push(`message was ${JSON.stringify(msg)}`);
if (rows !== 0) fails.push(`${rows} review row(s) shown for an unreadable file`);
if (!applyDisabled) fails.push('apply was enabled for an unreadable file');
await page.evaluate(() => document.getElementById('import-modal')?.remove());

// 2. A sound Arabic CV: the same sheet has to work as before.
input = await openSheet();
await input.uploadFile(clean);
await page.waitForSelector('.rev-row', { timeout: 60000 });
const cleanRows = await page.$$eval('.rev-row', els => els.length);
const unreadableShown = await page.$('#import-unreadable');
if (!cleanRows) fails.push('a sound Arabic PDF produced no rows');
if (unreadableShown) fails.push('a sound Arabic PDF was refused as unreadable');
await page.screenshot({ path: path.join(outDir, 'clean.png') });

await browser.close();
if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  process.exit(1);
}
console.log(`ok: the unreadable file gets one sentence and no rows; the sound Arabic file still shows ${cleanRows} rows`);
