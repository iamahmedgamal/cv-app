// The preview of a CV nobody has written in yet: the app must say so instead of showing a blank white page, and the
// note must go the moment there is a typed word. Runs the real path: open blank, then type into the name field.
//   node scripts/empty-state-check.mjs <url> <filledFixture.json>
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:4173/';
const fixture = process.argv[3];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });

const open = async (docJson) => {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('cv-studio.ui', 'ar');
    if (d) localStorage.setItem('cv-studio.document.v1', d);
  }, docJson);
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => !!document.getElementById('empty-hint'), { timeout: 90000 });
  await new Promise(r => setTimeout(r, 5000)); // the engine renders after the shell
  return p;
};
const facts = (p) => p.evaluate(() => {
  const h = document.getElementById('empty-hint');
  return { hintHidden: h.hidden, status: document.getElementById('status').textContent, downloadDisabled: document.getElementById('download').disabled, canvases: document.querySelectorAll('#pages canvas').length };
});

// 1. a blank CV says so
const blank = await open(null);
console.log('blank   ', JSON.stringify(await facts(blank)));
await (await blank.$('.tab[data-panel="preview"]'))?.click();
await new Promise(r => setTimeout(r, 600));
await blank.screenshot({ path: '/downloads/cv-empty/blank-preview.png' });

// 2. typing one name removes the note
await (await blank.$('.tab[data-panel="editor"]'))?.click();
await new Promise(r => setTimeout(r, 300));
const nameInput = await blank.$('#editor .field-input');
await nameInput.click();
await nameInput.type('أحمد');
await new Promise(r => setTimeout(r, 4000));
console.log('typed   ', JSON.stringify(await facts(blank)));
await blank.close();

// 3. a real filled CV never shows it
const filled = await open(fs.readFileSync(fixture, 'utf8'));
console.log('filled  ', JSON.stringify(await facts(filled)));
await filled.close();
await b.close();
