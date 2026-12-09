// Watches the download button on the live site produce an actual PDF, then reads the file back. A button that reports
// success while no file lands is the failure this catches.
//   node scripts/live-download.mjs <url> <doc.json>
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const url = process.argv[2];
const docFile = process.argv[3];
const dir = '/downloads/cv-live/dl';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const client = await p.createCDPSession();
await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, eventsEnabled: true });
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate((d) => { localStorage.clear(); localStorage.setItem('cv-studio.ui', 'ar'); localStorage.setItem('cv-studio.document.v1', d); }, fs.readFileSync(docFile, 'utf8'));
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 120000 });
await new Promise(r => setTimeout(r, 2500));
const btn = await p.$('#download');
const disabled = await p.evaluate(() => document.getElementById('download').disabled);
await btn.click();
const started = Date.now();
let file = null;
while (Date.now() - started < 60000) {
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.pdf'));
  if (files.length) { file = files[0]; break; }
  await new Promise(r => setTimeout(r, 500));
}
const status = await p.evaluate(() => document.getElementById('status').textContent);
console.log(JSON.stringify({ buttonWasDisabled: disabled, file, bytes: file ? fs.statSync(dir + '/' + file).size : 0, status }, null, 1));
await b.close();
