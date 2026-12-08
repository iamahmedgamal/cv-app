// Screenshot harness for the web editor. Loads the built site in headless Chrome with a document already in local
// storage, waits for the preview canvases to appear, and writes PNGs. Used to check the page with pixels, not with
// the DOM: an editor that reports success while the preview is blank is exactly the failure this catches.
//
//   node scripts/shoot.mjs <url> <outDir> [doc.json]
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const url = process.argv[2] || 'http://localhost:4173/';
const outDir = process.argv[3] || '/tmp/shots';
const docFile = process.argv[4];
fs.mkdirSync(outDir, { recursive: true });

const doc = docFile ? fs.readFileSync(docFile, 'utf8') : null;

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
});

async function shoot(name, viewport, { mobile = false, panel = 'editor' } = {}) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  if (mobile) await page.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36');
  page.on('console', m => { if (m.type() === 'error') console.log(`[console ${name}]`, m.text()); });
  page.on('pageerror', e => console.log(`[pageerror ${name}]`, e.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  if (doc) {
    await page.evaluate(d => localStorage.setItem('cv-studio.document.v1', d), doc);
    await page.reload({ waitUntil: 'domcontentloaded' });
  }
  await page.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
  const status = await page.$eval('#status', el => el.textContent).catch(() => '');
  if (mobile) {
    const tab = await page.$(`.tab[data-panel="${panel}"]`);
    if (tab) await tab.click();
    await new Promise(r => setTimeout(r, 500));
  }
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  const canvases = await page.$$eval('#pages canvas', els => els.map(e => ({ w: e.width, h: e.height })));
  console.log(JSON.stringify({ name, status, canvases, file }));
  await page.close();
}

await shoot('desktop-editor', { width: 1440, height: 900 });
await shoot('desktop-preview', { width: 1440, height: 900, isMobile: false });
await shoot('mobile-edit', { width: 390, height: 844, isMobile: true, hasTouch: true }, { mobile: true });
await shoot('mobile-preview', { width: 390, height: 844, isMobile: true, hasTouch: true }, { mobile: true, panel: 'preview' });
await browser.close();
