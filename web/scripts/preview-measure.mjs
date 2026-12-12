// Measures the preview's own layout, not a picture of it: the renderer mounts a positioned text layer behind the
// canvas, so the x of every run is readable from the DOM. This answers "which end of the line is the bullet on" with
// numbers for the browser, the same way the PDF's text items answer it for the file.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [url, docFile] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate((d) => { localStorage.clear(); localStorage.setItem('cv-studio.document.v1', d); }, fs.readFileSync(docFile, 'utf8'));
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 1200));
const found = await p.evaluate(() => {
  // the app hides the text layer; showing it again is how its own positions can be read
  for (const el of document.querySelectorAll('#pages [class*="typst-content"]')) el.style.display = 'block';
  const nodes = [...document.querySelectorAll('#pages *')].filter(n => n.children.length === 0 && n.textContent.trim());
  const line = nodes.filter(n => /فقدان/.test(n.textContent) || /12%/.test(n.textContent) || n.textContent.trim() === '•');
  return line.map(n => ({ text: n.textContent.trim().slice(0, 40), x: Math.round(n.getBoundingClientRect().x), right: Math.round(n.getBoundingClientRect().right), y: Math.round(n.getBoundingClientRect().y) }));
});
console.log(JSON.stringify(found, null, 1));
await b.close();
