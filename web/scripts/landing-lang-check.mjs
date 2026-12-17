// The landing page asks for a language before the editor exists, and wrote its own storage key. Picking English there
// opened an Arabic editor, so the first thing the person saw was in a language they had just declined.
//
//   node scripts/landing-lang-check.mjs <url> [outDir]
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const [url, outDir = '/tmp/langshots'] = process.argv.slice(2);
if (!url) { console.error('usage: node scripts/landing-lang-check.mjs <url> [outDir]'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 950 });
// The landing choice only, the way the landing page leaves it.
await page.evaluateOnNewDocument(() => {
  try { localStorage.clear(); localStorage.setItem('cv-studio.landing', 'en'); } catch { /* nothing to clear */ }
});
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#pages canvas', { timeout: 60000 });
const facts = await page.evaluate(() => ({
  dir: document.documentElement.dir || document.body.dir,
  header: (document.querySelector('.topbar')?.textContent || '').slice(0, 60),
}));
await page.screenshot({ path: path.join(outDir, 'english-editor.png') });
await browser.close();

const fails = [];
if (facts.dir !== 'ltr') fails.push(`the editor opened ${JSON.stringify(facts.dir)} after choosing English`);
if (/استيراد|عربي/.test(facts.header)) fails.push(`the header is Arabic: ${JSON.stringify(facts.header)}`);
if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  process.exit(1);
}
console.log(`ok: choosing English on the landing page opens an English editor (dir=${facts.dir})`);
