// Every destructive or naming question is drawn in the page. A native prompt()/confirm() is suppressed in some
// browsers, and the button then does nothing and says nothing - which is how "+ Copy for a job" looked dead.
//   node scripts/dialogs-in-page-check.mjs <url>
import puppeteer from 'puppeteer-core';

const url = process.argv[2] || 'https://cv-studio-0i4.pages.dev/app.html';
const TRIGGERS = [
  { name: 'copy a version', match: /Copy for a job|نسخة لوظيفة/ },
  { name: 'erase this device', match: /Erase this device|مسح بيانات هذا الجهاز/ },
  { name: 'delete the account', match: /Delete account and all data|حذف الحساب وكل البيانات/ },
  { name: 'start over', match: /^Start over$|^ابدأ من جديد$/ },
];

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1100 });
const errs = []; p.on('pageerror', e => errs.push(e.message));
let nativeDialogs = 0;
p.on('dialog', async (d) => { nativeDialogs += 1; await d.dismiss(); });
await p.goto(url, { waitUntil: 'networkidle2' });
await p.waitForSelector('#pages canvas, .version-chip', { timeout: 90000 });
await new Promise(r => setTimeout(r, 2000));

const results = [];
for (const t of TRIGGERS) {
  const found = await p.evaluate((src) => {
    const re = new RegExp(src);
    const btn = [...document.querySelectorAll('button')].find(x => re.test((x.textContent || '').trim()));
    if (!btn) return false;
    btn.scrollIntoView({ block: 'center' });
    btn.click();
    return true;
  }, t.match.source);
  if (!found) { results.push({ ...t, present: false, note: 'not on this screen' }); continue; }
  const opened = await p.waitForSelector('.ask-overlay', { timeout: 5000 }).then(() => true).catch(() => false);
  const title = opened ? await p.evaluate(() => (document.querySelector('.ask-overlay .ask-card strong') || {}).textContent || '') : '';
  const closed = opened ? await p.evaluate(() => {
    const box = document.querySelector('.ask-overlay');
    const cancel = [...box.querySelectorAll('button')].find(x => /Cancel|إلغاء/.test(x.textContent || ''));
    if (!cancel) return false;
    cancel.click();
    return true;
  }) : false;
  await new Promise(r => setTimeout(r, 400));
  const gone = await p.evaluate(() => !document.querySelector('.ask-overlay'));
  results.push({ name: t.name, present: true, opened, title: title.slice(0, 60), cancelled: closed, closed: gone });
}
await p.screenshot({ path: '/tmp/dialogs-in-page-check.png' });

const tested = results.filter(r => r.present);
const ok = tested.length > 0 && tested.every(r => r.opened && r.cancelled && r.closed) && nativeDialogs === 0;
console.log(JSON.stringify({ url, results, nativeDialogs, ok, pageErrors: errs }, null, 2));
await b.close();
process.exit(ok ? 0 : 1);
