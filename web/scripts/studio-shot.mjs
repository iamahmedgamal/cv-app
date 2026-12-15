// Screenshot + real PDF download proof against the built dist, with a seeded sample document (synthetic data).
// Usage: node scripts/studio-shot.mjs [outDir]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'dist');
const outDir = process.argv[2] || '/tmp/cv-shots';
fs.mkdirSync(outDir, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.gz': 'application/gzip', '.typ': 'text/plain', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  if (p === '/app') p = '/app.html';
  const file = path.join(root, p);
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, r));
const port = server.address().port;

const sample = {
  schemaVersion: 1, activeCvId: 'cv1', profileUpdatedAtMillis: Date.now(), applications: [],
  profile: {
    personal: { fullName: { ar: 'سارة علي', en: 'Sara Ali' }, headline: { ar: 'محاسبة', en: 'Accountant' },
      email: 'sara@example.com', phone: '+20 100 000 0000', city: { ar: 'الجيزة', en: 'Giza' }, country: { ar: 'مصر', en: 'Egypt' },
      links: [{ id: 'li', url: 'linkedin.com/in/sara' }], birthDate: '', nationality: { ar: '', en: '' }, maritalStatus: '', militaryStatus: '', drivingLicense: { ar: '', en: '' } },
    summary: { ar: 'محاسبة بخبرة في إقفال الشهر والتقارير الضريبية، أعمل بدقة وألتزم بالمواعيد وأتابع التحصيل أولًا بأول.',
      en: 'Accountant experienced in month-end closing and tax reporting, accurate, deadline-driven, and close to collections.' },
    experience: [{ id: 'e1', title: { ar: 'محاسبة', en: 'Accountant' }, company: { und: 'Acme Trading' }, location: { ar: 'القاهرة', en: 'Cairo' },
      start: '2022-01', end: '', bullets: [
        { id: 'b1', text: { ar: 'أقفلت حسابات الشهر وراجعت الفواتير قبل الإصدار', en: 'Closed monthly accounts and reviewed invoices before issue' } },
        { id: 'b2', text: { ar: 'تابعت فواتير العملاء وقلّلت التأخير في التحصيل', en: 'Followed up client invoices and reduced collection delays' } }] }],
    education: [{ id: 'd1', degree: { ar: 'بكالوريوس تجارة', en: 'BSc Commerce' }, field: { ar: 'محاسبة', en: 'Accounting' },
      school: { ar: 'جامعة القاهرة', en: 'Cairo University' }, start: '2018', end: '2022', grade: { ar: '', en: '' } }],
    skills: ['Excel', 'SAP', 'Tax reporting', 'Audit', 'Reporting'].map((s, i) => ({ id: `s${i}`, name: { und: s } })),
    languages: [{ id: 'l1', name: { ar: 'العربية', en: 'Arabic' }, level: 'native' }, { id: 'l2', name: { ar: 'الإنجليزية', en: 'English' }, level: 'advanced' }],
    courses: [{ id: 'c1', name: { ar: 'محاسبة ضريبية', en: 'Tax accounting' }, provider: { und: 'Institute' }, date: '2023-05' }],
  },
  cvs: [
    { id: 'cv1', name: 'Sara CV', locale: 'ar', templateId: 'clean-1', preset: 'international',
      sections: ['summary', 'experience', 'education', 'skills', 'languages', 'courses'].map((kind, i) => ({ id: kind, kind, visible: true, order: i })),
      fields: {}, style: { dateFormat: 'MMM YYYY', digits: 'latin', fontSizeScale: 1, fitTarget: 1 }, updatedAtMillis: Date.now() },
    { id: 'cv2', name: 'Bank job', locale: 'en', templateId: 'executive-1', preset: 'international', sourceCvId: 'cv1',
      sections: ['summary', 'experience', 'education', 'skills', 'languages', 'courses'].map((kind, i) => ({ id: kind, kind, visible: true, order: i })),
      fields: {}, style: { dateFormat: 'MMM YYYY', digits: 'latin', fontSizeScale: 1, fitTarget: 1 }, updatedAtMillis: Date.now() },
  ],
};

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/opt/meta-chromium/chrome',
  args: ['--no-sandbox', '--disable-gpu'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.evaluateOnNewDocument((doc) => {
  localStorage.setItem('cv-studio.document.v1', JSON.stringify(doc));
  localStorage.setItem('cv-studio.ui', 'ar');
}, sample);
await page.setViewport({ width: 1440, height: 1000 });
await page.goto(`http://127.0.0.1:${port}/app`, { waitUntil: 'networkidle2', timeout: 90000 });
await page.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 1500));
const state = await page.evaluate(() => ({
  sync: document.getElementById('sync')?.textContent,
  status: document.getElementById('status')?.textContent,
  templates: document.querySelectorAll('.tpl').length,
  versions: document.querySelectorAll('.version-chip').length,
  ats: [...document.querySelectorAll('.ats-item')].map(e => e.className + ':' + e.textContent.trim().slice(0, 40)),
  canvases: document.querySelectorAll('#pages canvas').length,
  downloadDisabled: document.getElementById('download')?.disabled,
}));
console.log(JSON.stringify(state, null, 1));
await page.screenshot({ path: path.join(outDir, 'editor-desktop.png') });

// real PDF download, no account involved
const cdp = await page.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: outDir });
await page.click('#download');
await new Promise(r => setTimeout(r, 6000));
await page.click('#download-docx');
await new Promise(r => setTimeout(r, 1500));

await page.setViewport({ width: 390, height: 844 });
await page.reload({ waitUntil: 'networkidle2' });
await page.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 1200));
await page.screenshot({ path: path.join(outDir, 'editor-mobile.png') });
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle2' });
await page.screenshot({ path: path.join(outDir, 'landing-mobile.png') });
console.log('page errors:', errors.length ? errors : 'none');
console.log('files:', fs.readdirSync(outDir));
await browser.close();
server.close();
