// Live proof that an import becomes a real PDF and a real Word file: imports a file into the deployed app,
// screenshots the review sheet and the CV, then takes the bytes the app hands the person and prints their sizes.
//
//   node scripts/export-proof.mjs <url> <file> <outPrefix> [lang]
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const [url, file, outPrefix, lang = 'en'] = process.argv.slice(2);
if (!url || !file || !outPrefix) { console.error('usage: node scripts/export-proof.mjs <url> <file> <outPrefix> [lang]'); process.exit(2); }
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1100, deviceScaleFactor: 1 });
const errs = []; p.on('pageerror', e => errs.push(e.message));
const sleep = ms => new Promise(r => setTimeout(r, ms));
await p.goto(url, { waitUntil: 'networkidle2' });
await sleep(1200);
if (lang === 'ar') {
  await p.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find(x => /^(العربية|عربي|AR)$/.test(x.textContent.trim()));
    if (b) b.click();
  });
  await sleep(1200);
}

await p.evaluate(() => {
  window.__blobs = { pdf: [], docx: [] };
  const orig = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    if (blob) { if (blob.type === 'application/pdf') window.__blobs.pdf.push(blob);
      if (/wordprocessingml/.test(blob.type)) window.__blobs.docx.push(blob); }
    return orig(blob);
  };
});

// import
await p.click('#import');
await p.waitForSelector('.rev-row, .import-hint');
const inputs = await p.$$('input[type=file]');
await inputs[inputs.length - 1].uploadFile(file);
await p.waitForFunction(() => document.querySelectorAll('.rev-row').length > 0, { timeout: 90000 });
await sleep(600);
const sheet = await p.evaluate(() => ({
  rows: [...document.querySelectorAll('.rev-row')].map(r => r.innerText.replace(/\s+/g, ' ').trim()),
  hints: [...document.querySelectorAll('.import-hint')].map(h => h.innerText.replace(/\s+/g, ' ').trim()),
}));
await p.screenshot({ path: `${outPrefix}-review.png`, fullPage: true });
for (const btn of await p.$$('button')) { const t = await p.evaluate(el => el.textContent.trim(), btn); if (/^(All|الكل)$/.test(t)) { await btn.click(); break; } }
await sleep(400);
for (const btn of await p.$$('button')) { const t = await p.evaluate(el => el.textContent.trim(), btn); if (/Add to my CV|أضف/.test(t)) { await btn.click(); break; } }
await p.waitForFunction(() => !document.querySelector('.rev-row'), { timeout: 40000 });
await sleep(1800);
await p.screenshot({ path: `${outPrefix}-cv.png`, fullPage: true });
const cvText = await p.evaluate(() => document.body.innerText.replace(/\n{2,}/g, '\n').trim());

async function grab(kind, clickId, ext) {
  const before = await p.evaluate(k => window.__blobs[k].length, kind);
  await p.click(`#${clickId}`);
  await p.waitForFunction((k, n) => window.__blobs[k].length > n, { timeout: 180000 }, kind, before);
  const b64 = await p.evaluate(async (k) => {
    const blob = window.__blobs[k][window.__blobs[k].length - 1];
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = ''; const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }, kind);
  const out = `${outPrefix}.${ext}`;
  fs.writeFileSync(out, Buffer.from(b64, 'base64'));
  return out;
}
const pdf = await grab('pdf', 'download', 'pdf');
const docx = await grab('docx', 'download-docx', 'docx');

console.log(JSON.stringify({
  file, lang, url,
  pdf: { path: pdf, bytes: fs.statSync(pdf).size },
  docx: { path: docx, bytes: fs.statSync(docx).size },
  sheet, cvTextChars: cvText.length,
  pageErrors: errs,
}, null, 2));
await b.close();
