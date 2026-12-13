// Drives the tracker the way a person would: open the view, paste a job link, add it, change its status, and shoot the
// screen. Also shoots the editor so the growing fields can be checked for clipping.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [url, docFile, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 950 });
p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate((d) => { localStorage.clear(); localStorage.setItem('cv-studio.document.v1', d); }, fs.readFileSync(docFile, 'utf8'));
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 800));
await p.screenshot({ path: `${outDir}/editor.png` });

await p.click('#nav-apps');
await p.waitForSelector('#app-url');
await p.screenshot({ path: `${outDir}/tracker-empty.png` });
for (const link of [
  'https://boards.greenhouse.io/acme/jobs/4012345',
  'https://www.linkedin.com/jobs/view/3812345678',
  'https://jobs.lever.co/niletech/9f2c1a3b-77aa',
  'https://www.wuzzuf.net/jobs/p/9f2c1a3b-senior-account-manager-cairo-acme',
]) {
  await p.type('#app-url', link);
  await p.click('#app-add');
  await new Promise(r => setTimeout(r, 250));
}
const rows = await p.$$('.app-row');
console.log('rows', rows.length);
// The rendered state of every row, read off the DOM the person is looking at: what each field shows, which state class
// the row carries, and the note it displays. This is the check that the row never marks a field it left blank.
console.log(JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('.app-row')].map(r => ({
  role: r.querySelector('.app-role').value,
  rolePlaceholder: r.querySelector('.app-role').placeholder,
  company: r.querySelector('.app-company').value,
  cls: r.className,
  note: (r.querySelector('.app-needs') || {}).textContent || null,
}))), null, 1));
const first = await p.$$('.app-status');
await first[1].select('interview');
await new Promise(r => setTimeout(r, 300));
await p.screenshot({ path: `${outDir}/tracker-filled.png` });
const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('cv-studio.document.v1')).applications);
console.log(JSON.stringify(stored, null, 1));
await b.close();
