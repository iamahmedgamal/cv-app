// Measures the geometry the preview actually produces. The preview's own text layer is hidden by the renderer, so its
// rects read as zero and the DOM cannot answer where the bullet sits. The file the download button hands the user is
// compiled from the same resolved document, so that file is the measurement: click the button, keep the PDF, read the
// text items of page 1, and print for every line that carries a bullet where the bullet is against the text run.
//   node scripts/preview-measure.mjs <url> <doc.json> [out.pdf]
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const [url, docFile, outFile] = process.argv.slice(2);
const dir = '/downloads/cv-live/dl-measure';
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
const client = await p.createCDPSession();
await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, eventsEnabled: true });
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate((d) => { localStorage.clear(); localStorage.setItem('cv-studio.ui', 'ar'); localStorage.setItem('cv-studio.document.v1', d); }, fs.readFileSync(docFile, 'utf8'));
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 120000 });
await new Promise(r => setTimeout(r, 2500));
await (await p.$('#download')).click();
let file = null;
const started = Date.now();
while (Date.now() - started < 60000) {
  const f = fs.readdirSync(dir).filter(n => n.endsWith('.pdf'));
  if (f.length) { file = path.join(dir, f[0]); break; }
  await new Promise(r => setTimeout(r, 500));
}
await b.close();
if (!file) { console.log(JSON.stringify({ error: 'no PDF landed from the download button' })); process.exit(1); }
if (outFile) fs.copyFileSync(file, outFile);

const data = new Uint8Array(fs.readFileSync(file));
const pdf = await pdfjs.getDocument({ data, useSystemFonts: true, disableFontFace: true }).promise;
const page = await pdf.getPage(1);
const tc = await page.getTextContent();
const lines = new Map();
for (const it of tc.items) {
  if (!it.str || !it.str.trim()) continue;
  const x = it.transform[4];
  const y = Math.round(it.transform[5] * 2) / 2;
  if (!lines.has(y)) lines.set(y, []);
  lines.get(y).push({ s: it.str, x, w: it.width || 0 });
}
const out = [];
for (const [y, items] of [...lines.entries()].sort((a, b2) => b2[0] - a[0])) {
  const bullets = items.filter(i => i.s.trim() === '•');
  if (!bullets.length) continue;
  const text = items.filter(i => i.s.trim() !== '•');
  if (!text.length) continue;
  const bx = bullets[0].x;
  const left = Math.min(...text.map(i => i.x));
  const right = Math.max(...text.map(i => i.x + i.w));
  const join = [...items].sort((a, b2) => a.x - b2.x).map(i => i.s.trim()).join(' ');
  out.push({
    y,
    bulletX: Math.round(bx * 10) / 10,
    textLeft: Math.round(left * 10) / 10,
    textRight: Math.round(right * 10) / 10,
    bulletAtRightEnd: bx > left + 1,
    text: join.slice(0, 70),
  });
}
console.log(JSON.stringify({ file: path.basename(file), bytes: fs.statSync(file).size, pages: pdf.numPages, bulletLines: out.length, lines: out }, null, 1));
