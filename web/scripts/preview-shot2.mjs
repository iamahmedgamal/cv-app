// Screenshot the preview canvases alone, at 2x, so the page in the browser can be compared with the same document
// rendered by the engine in Node: if the two disagree, the preview is lying to the person who is about to download.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [url, docFile, out] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate((d) => { localStorage.clear(); localStorage.setItem('cv-studio.document.v1', d); }, fs.readFileSync(docFile, 'utf8'));
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 1500));
const el = await p.$('#pages .typst-page') || await p.$('#pages canvas');
await el.screenshot({ path: out });
console.log('shot', out);
await b.close();
