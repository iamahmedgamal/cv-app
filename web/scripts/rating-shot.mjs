// Opens the editor and shoots the rating card, so the score is seen on the screen and not only in a node script.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [url, docFile, out] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 950 });
p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate((d) => { localStorage.clear(); localStorage.setItem('cv-studio.document.v1', d); }, fs.readFileSync(docFile, 'utf8'));
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 1200));
const card = await p.$('#rating-card');
await card.screenshot({ path: out });
console.log(await p.$eval('#rating-card', el => el.innerText.replace(/\n+/g, ' | ')));
await b.close();
