// The photo field is a file input, and a file input takes anything: drop a PDF or a .docx on it and the browser hands
// the bytes over. The field then asked createImageBitmap to decode them and printed the browser's own sentence — "The
// source image could not be decoded." — in English, inside an Arabic page, naming neither the field nor the fix.
//
//   node scripts/photo-guard-check.mjs <url> <non-image-file> <outDir>
//
// This drives the real field twice: once with a file that is not an image at all, once with a file that claims to be
// an image but is not one. Both times the status line has to be the field's own message, in the page's language, and
// no photo may be stored.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const [url, notImage, outDir = '/tmp/photoshots'] = process.argv.slice(2);
if (!url || !notImage) {
  console.error('usage: node scripts/photo-guard-check.mjs <url> <non-image-file> [outDir]');
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000 });
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('cv-studio.ui', 'ar'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#pages canvas', { timeout: 60000 });

// The photo field is off by default: turn it on, the way the person does.
await page.evaluate(() => {
  const toggle = [...document.querySelectorAll('label')].find(l => /الصورة|Photo/.test(l.textContent) && l.querySelector('input[type=checkbox]'));
  if (toggle) { const box = toggle.querySelector('input[type=checkbox]'); if (!box.checked) box.click(); }
});
await page.waitForSelector('input[type=file][accept="image/*"]', { timeout: 20000 });

const fails = [];
const readStatus = async (ms = 2000) => {
  const start = Date.now();
  let last = { text: '', kind: '' };
  while (Date.now() - start < ms) {
    last = await page.evaluate(() => ({ text: document.getElementById('status')?.textContent || '', kind: document.getElementById('status')?.dataset.kind || '' }));
    if (/صورة/.test(last.text) || last.kind === 'error') return last;
    await new Promise(r => setTimeout(r, 50));
  }
  return last;
};
const photoInput = await page.$('input[type=file][accept="image/*"]');
await photoInput.uploadFile(notImage);
const first = await readStatus();
await page.screenshot({ path: path.join(outDir, 'photo-not-an-image.png') });
if (!/صورة/.test(first.text) || /decoded|decode/.test(first.text)) fails.push(`not-an-image file: status was ${JSON.stringify(first.text)}`);
if (first.kind !== 'error') fails.push(`not-an-image file: status kind was ${JSON.stringify(first.kind)}`);

// A file that claims image/png but holds text: the decode fails after the type check passes, and the person still
// gets the field's sentence instead of the browser's.
const fake = path.join(outDir, 'fake-image.png');
fs.writeFileSync(fake, 'this is not a png');
const fakeInput = await page.$('input[type=file][accept="image/*"]');
await fakeInput.uploadFile(fake);
const second = await readStatus();
if (!/صورة/.test(second.text) || /decoded|decode/.test(second.text)) fails.push(`unreadable image: status was ${JSON.stringify(second.text)}`);

const stored = await page.evaluate(() => {
  const doc = JSON.parse(localStorage.getItem('cv-studio.document.v1') || '{}');
  return Boolean(doc.profile && doc.profile.personal && doc.profile.personal.photo);
});
if (stored) fails.push('a photo was stored from a file that is not an image');

await browser.close();
if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  process.exit(1);
}
console.log('ok: a non-image is refused with the field\'s own Arabic message, twice, and no photo is stored');
