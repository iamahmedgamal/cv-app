// The preview panel at phone width: the page as the user will judge it. Reports whether the rendered page is wider
// than the panel that holds it (a page you cannot see the right edge of) and shoots the panel.
//   node scripts/preview-shot.mjs <url> <doc.json|blank> <ar|en> <outPrefix>
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:4173/';
const docFile = process.argv[3];
const lang = process.argv[4] || 'ar';
const out = process.argv[5] || '/downloads/cv-preview';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await p.goto(url, { waitUntil: 'domcontentloaded' });
const doc = docFile === 'blank' ? null : fs.readFileSync(docFile, 'utf8');
await p.evaluate((d, l) => {
  localStorage.clear();
  localStorage.setItem('cv-studio.ui', l);
  if (d) localStorage.setItem('cv-studio.document.v1', d);
}, doc, lang);
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 1200));
const tab = await p.$('.tab[data-panel="preview"]');
if (tab) await tab.click();
await new Promise(r => setTimeout(r, 700));
const facts = await p.evaluate(() => {
  const pages = document.getElementById('pages');
  const cs = [...pages.querySelectorAll('canvas')].map(c => ({ w: c.getBoundingClientRect().width, h: c.getBoundingClientRect().height, px: c.width }));
  return {
    status: document.getElementById('status').textContent,
    panelWidth: Math.round(pages.getBoundingClientRect().width),
    pages,
    pageScrollWidth: pages.scrollWidth,
    docScrollWidth: document.documentElement.scrollWidth,
  };
});
await p.screenshot({ path: `${out}-top.png` });
await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await new Promise(r => setTimeout(r, 500));
await p.screenshot({ path: `${out}-bottom.png` });
console.log(JSON.stringify(facts, null, 1));
await b.close();
