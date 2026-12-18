// The version card's own button has to make a version. Driven in a real browser, because the failure was invisible in
// the code: the handler asked for the name with a native prompt(), and where a browser suppresses that dialog the
// button did nothing at all and said nothing.
//   node scripts/copy-version-check.mjs <url>
import puppeteer from 'puppeteer-core';

const url = process.argv[2] || 'https://cv-studio-0i4.pages.dev/app.html';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1000 });
const errs = []; p.on('pageerror', e => errs.push(e.message));
let dialogSeen = false;
p.on('dialog', async (d) => { dialogSeen = true; await d.dismiss(); });
await p.goto(url, { waitUntil: 'networkidle2' });
await p.waitForSelector('#pages canvas, .version-chip', { timeout: 90000 });
await new Promise(r => setTimeout(r, 2000));

const before = await p.evaluate(() => document.querySelectorAll('.version-chip').length);
const clicked = await p.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find(x => /Copy for a job|نسخة لوظيفة/.test(x.textContent || ''));
  if (!btn) return false;
  btn.click();
  return true;
});
await new Promise(r => setTimeout(r, 1500));
// if a text field appeared for the name, fill it and confirm the way a person would
const asked = await p.evaluate(() => {
  const box = document.querySelector('.version-ask');
  if (!box) return null;
  const input = box.querySelector('input');
  if (input) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'Version for the check');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const ok = [...box.querySelectorAll('button')].find(x => /^(Create|إنشاء)$/.test((x.textContent || '').trim()));
  if (ok) { ok.click(); return 'answered'; }
  return 'box-but-no-ok';
});
await new Promise(r => setTimeout(r, 1800));
const after = await p.evaluate(() => document.querySelectorAll('.version-chip').length);
const names = await p.evaluate(() => [...document.querySelectorAll('.version-chip')].map(c => c.textContent.trim()));
await p.screenshot({ path: '/tmp/copy-version-check.png', fullPage: false });

const ok = clicked && after === before + 1;
console.log(JSON.stringify({ before, clicked, asked, after, names, dialogSeen, ok, pageErrors: errs }, null, 2));
await b.close();
process.exit(ok ? 0 : 1);
