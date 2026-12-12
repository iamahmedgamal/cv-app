// Shoots the three screens a person meets: the front door, the editor with its rating, and the letter. Desktop and phone.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, docFile, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const errs = [];
async function shot(url, file, viewport, before) {
  const p = await b.newPage();
  p.on('pageerror', e => errs.push(`${file}: ${e.message}`));
  await p.setViewport(viewport);
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  if (before) await before(p);
  await new Promise(r => setTimeout(r, 1200));
  await p.screenshot({ path: file, fullPage: false });
  await p.close();
}
await shot(`${base}/index.html`, `${outDir}/landing-ar.png`, { width: 1440, height: 950 });
await shot(`${base}/index.html`, `${outDir}/landing-en.png`, { width: 1440, height: 950 }, async (p) => { await p.click('#lang'); });
await shot(`${base}/index.html`, `${outDir}/landing-mobile.png`, { width: 390, height: 844, isMobile: true, hasTouch: true });
const seed = async (p) => {
  await p.evaluate((d) => { localStorage.clear(); localStorage.setItem('cv-studio.document.v1', d); }, fs.readFileSync(docFile, 'utf8'));
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
};
await shot(`${base}/app.html`, `${outDir}/editor-ar.png`, { width: 1440, height: 950 }, seed);
await shot(`${base}/app.html`, `${outDir}/cover-ar.png`, { width: 1440, height: 950 }, async (p) => {
  await seed(p);
  await p.click('#nav-cover');
  await p.waitForSelector('#cover-generate');
  await p.type('.cover-posting', 'مطلوب مدير حساب لديه خبرة في إدارة العملاء والتفاوض و SQL و CRM.');
  await p.click('#cover-generate');
});
await shot(`${base}/app.html`, `${outDir}/tracker-ar.png`, { width: 1440, height: 950 }, async (p) => {
  await seed(p);
  await p.click('#nav-apps');
  await p.waitForSelector('#app-url');
  for (const link of ['https://www.linkedin.com/jobs/view/key-account-manager-at-acme-3812345678', 'https://boards.greenhouse.io/acme/jobs/4012345']) {
    await p.type('#app-url', link);
    await p.click('#app-add');
  }
});
console.log(errs.length ? `errors:\n${errs.join('\n')}` : 'no page errors');
await b.close();
