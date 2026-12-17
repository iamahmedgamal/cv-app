// Every link the CV prints is a link the person can change. The editor showed the first one only, so a second link
// brought in by a restore or a sync printed in the PDF and in Word with no way to fix or remove it.
//
//   node scripts/links-edit-check.mjs <url> [outDir]
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { blankDoc } from '../src/doc.js';

const [url, outDir = '/tmp/linkshots'] = process.argv.slice(2);
if (!url) { console.error('usage: node scripts/links-edit-check.mjs <url> [outDir]'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1200 });
// The document is set before any of the app's own code runs, so the two links are certainly there on the first paint.
const seeded = blankDoc();
seeded.profile.personal.fullName = { ar: '', en: 'Samira Hassan' };
seeded.profile.personal.links = [{ id: 'li', url: 'linkedin.com/in/samira' }, { id: 'gh', url: 'github.com/samira' }];
await page.evaluateOnNewDocument((json) => {
  try { localStorage.setItem('cv-studio.document.v1', json); } catch { /* the page will say so itself */ }
}, JSON.stringify(seeded));
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#pages canvas', { timeout: 60000 });
await new Promise(r => setTimeout(r, 800));

const inputs = await page.$$eval('.link-row input, .link-row textarea', els => els.map(e => e.value));
await page.screenshot({ path: path.join(outDir, 'links.png'), fullPage: false });
await browser.close();

const fails = [];
if (inputs.length !== 2) fails.push(`${inputs.length} link field(s) for 2 links`);
if (!inputs.includes('github.com/samira')) fails.push(`the second link is not editable: ${JSON.stringify(inputs)}`);
if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  process.exit(1);
}
console.log(`ok: both printed links have a field of their own — ${JSON.stringify(inputs)}`);
