// Screenshots of each editor card at phone width, one file per card, so a label that is cut or in the wrong language
// can be seen in pixels instead of guessed from the DOM.   node scripts/cards.mjs <url> <ar|en> <outDir>
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:4173/';
const lang = process.argv[3] || 'ar';
const outDir = process.argv[4] || '/tmp/cards';
fs.mkdirSync(outDir, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate(l => { localStorage.clear(); localStorage.setItem('cv-studio.ui', l); }, lang);
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 1000));
const cards = await p.$$('#editor > section.card');
const names = ['personal', 'summary', 'experience', 'education', 'skills', 'languages', 'courses', 'sections', 'settings'];
for (let i = 0; i < cards.length; i++) {
  const file = `${outDir}/${lang}-${String(i).padStart(2, '0')}-${names[i] || i}.png`;
  await cards[i].screenshot({ path: file });
  console.log(file);
}
await p.screenshot({ path: `${outDir}/${lang}-top.png` });
console.log(`${outDir}/${lang}-top.png`);
await b.close();
