// Measures the preview canvas itself, in pixels, on the lines the downloaded PDF says carry a bullet. The renderer's
// text layer is hidden so DOM rects are useless; the canvas is the thing the user actually sees, so the ink is the
// measurement. For each line it prints the horizontal ink clusters of that line's band: a bullet is a narrow cluster
// set apart from the text run, and its position relative to the run says which end of the line it sits on.
//   node scripts/preview-canvas-measure.mjs <url> <doc.json> <lineY,...>   (lineY are PDF baselines, page height 842)
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const [url, docFile, ys] = process.argv.slice(2);
const lineYs = (ys || '').split(',').filter(Boolean).map(Number);
const PAGE_H = 842;

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate((d) => { localStorage.clear(); localStorage.setItem('cv-studio.ui', 'ar'); localStorage.setItem('cv-studio.document.v1', d); }, fs.readFileSync(docFile, 'utf8'));
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 120000 });
await new Promise(r => setTimeout(r, 2500));

const res = await p.evaluate(({ lineYs, PAGE_H }) => {
  const c = document.querySelectorAll('#pages canvas')[0];
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  const img = ctx.getImageData(0, 0, W, H).data;
  const dark = (i) => img[i + 3] > 128 && (img[i] * 0.3 + img[i + 1] * 0.59 + img[i + 2] * 0.11) < 140;
  const out = [];
  for (const yPt of lineYs) {
    const top = Math.round((PAGE_H - yPt) / PAGE_H * H);
    const band = Math.max(3, Math.round(H / PAGE_H * 6));
    const colInk = new Array(W).fill(0);
    for (let r = top - band; r <= top + band; r++) {
      if (r < 0 || r >= H) continue;
      const base = r * W * 4;
      for (let x = 0; x < W; x++) if (dark(base + x * 4)) colInk[x]++;
    }
    const clusters = [];
    let start = -1, gap = 0;
    for (let x = 0; x < W; x++) {
      if (colInk[x] > 0) { if (start < 0) start = x; gap = 0; }
      else if (start >= 0) { gap++; if (gap > 6) { clusters.push([start, x - gap]); start = -1; gap = 0; } }
    }
    if (start >= 0) clusters.push([start, W - 1 - gap]);
    const merged = [];
    for (const cl of clusters) {
      const last = merged[merged.length - 1];
      if (last && cl[0] - last[1] <= 10) last[1] = cl[1];
      else merged.push([...cl]);
    }
    const box = merged.length ? [merged[0][0], merged[merged.length - 1][1]] : [0, 0];
    out.push({
      yPt, canvasH: H, bandTop: top,
      inkFrom: box[0], inkTo: box[1],
      clusters: merged.map(([a, z]) => ({ from: a, to: z, width: z - a + 1 })),
      rightmost: merged.length ? merged[merged.length - 1] : null,
      leftmost: merged.length ? merged[0] : null,
    });
  }
  return { canvasW: W, canvasH: H, lines: out };
}, { lineYs, PAGE_H });
console.log(JSON.stringify(res, null, 1));
await b.close();
