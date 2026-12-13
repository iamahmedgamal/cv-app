// Screenshots a band of the preview canvas around each given PDF baseline, so a geometry claim can be looked at as well
// as measured. Crops are the canvas element itself, not the page, so nothing else on screen can be mistaken for the CV.
//   node scripts/preview-band-shot.mjs <url> <doc.json> <y1,y2,...> <outPrefix> [lang]
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const [url, docFile, ys, prefix, lang] = process.argv.slice(2);
const lineYs = (ys || '').split(',').filter(Boolean).map(Number);
const PAGE_H = 842;

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate((d, l) => { localStorage.clear(); localStorage.setItem('cv-studio.ui', l || 'ar'); localStorage.setItem('cv-studio.document.v1', d); }, fs.readFileSync(docFile, 'utf8'), lang || 'ar');
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 120000 });
await new Promise(r => setTimeout(r, 2500));
const box = await (await p.$('#pages canvas')).boundingBox();
const out = [];
for (const yPt of lineYs) {
  const rel = (PAGE_H - yPt) / PAGE_H;
  const h = Math.max(18, box.height * 0.03);
  const clip = { x: box.x, y: box.y + box.height * rel - h / 2, width: box.width, height: h };
  const file = `${prefix}-${String(yPt).replace('.', '_')}.png`;
  await p.screenshot({ path: file, clip });
  out.push({ yPt, file, heightPx: Math.round(clip.height) });
}
console.log(JSON.stringify(out, null, 1));
await b.close();
