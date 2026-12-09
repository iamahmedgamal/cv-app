// Prints the editor's visible text, so a language that leaks words from the other one can be caught by a grep and
// not only by an eye.   node scripts/text-dump.mjs <url> <ar|en>
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:4173/';
const lang = process.argv[3] || 'ar';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate(l => { localStorage.clear(); localStorage.setItem('cv-studio.ui', l); }, lang);
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 800));
console.log(await p.evaluate(() => document.getElementById('editor').textContent.replace(/\s+/g, ' ')));
await b.close();
