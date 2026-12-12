// Drives the cover letter screen: open it, paste a posting, generate, and print the letter the screen holds. The text is
// printed so the claim is checkable without the picture.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [url, docFile, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1000 });
p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate((d) => { localStorage.clear(); localStorage.setItem('cv-studio.document.v1', d); }, fs.readFileSync(docFile, 'utf8'));
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await p.click('#nav-cover');
await p.waitForSelector('#cover-generate');
const posting = `We are hiring a Key Account Manager in Cairo. You will own a portfolio of enterprise accounts, run
quarterly negotiations, and report revenue in SQL and CRM. Experience with Salesforce and Power BI is a plus.`;
await p.type('.cover-posting', posting);
await p.click('#cover-generate');
await new Promise(r => setTimeout(r, 500));
await p.screenshot({ path: `${outDir}/cover.png` });
const text = await p.$eval('.cover-text', el => el.value);
console.log('--- letter ---\n' + text);
console.log('--- words ---', text.split(/\s+/).filter(Boolean).length);
await b.close();
