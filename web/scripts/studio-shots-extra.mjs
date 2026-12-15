// Extra proof shots for the studio round, on the same built dist and the same kind of seeded sample as
// studio-shot.mjs: the six templates, the two versions, the ATS card before and after a real PDF download and
// after an edit, one page, the mobile order, the import review sheet, and the import merge rules checked against
// the document that comes back out of localStorage. No account, no network: every request is local and any
// request that leaves the origin is recorded and printed.
//
//   node scripts/studio-shots-extra.mjs <outDir> [importFile]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'dist');
const outDir = process.argv[2] || '/tmp/cv-shots-extra';
const importFile = process.argv[3] || '/downloads/shots/Sara-CV.pdf';
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.gz': 'application/gzip',
  '.typ': 'text/plain', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  if (p === '/app') p = '/app.html';
  const file = path.join(root, p);
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, r));
const port = server.address().port;
const origin = `http://127.0.0.1:${port}`;

// A person who already wrote part of a CV: the import has to merge into this, not replace it.
const existing = {
  schemaVersion: 1, activeCvId: 'cv1', profileUpdatedAtMillis: Date.now(), applications: [],
  profile: {
    personal: { fullName: { ar: 'أحمد جمال', en: 'Ahmed Gamal' }, headline: { ar: 'محاسب', en: 'Accountant' },
      email: 'ahmed@example.com', phone: '+20 100 111 2222', city: { ar: 'الجيزة', en: 'Giza' }, country: { ar: 'مصر', en: 'Egypt' },
      links: [{ id: 'li', url: 'linkedin.com/in/ahmed' }], birthDate: '', nationality: { ar: '', en: '' }, maritalStatus: '', militaryStatus: '', drivingLicense: { ar: '', en: '' } },
    summary: { ar: 'ملخص كتبته بنفسي قبل الاستيراد.', en: 'A summary I wrote myself before importing.' },
    experience: [{ id: 'e1', title: { und: 'Accountant' }, company: { und: 'Acme Trading' }, location: { ar: 'القاهرة', en: 'Cairo' },
      start: '2022-01', end: '', bullets: [{ id: 'b1', text: { ar: 'قفلت حسابات الشهر', en: 'Closed monthly accounts' } }] }],
    education: [{ id: 'd1', degree: { ar: 'بكالوريوس تجارة' }, field: { ar: 'محاسبة' }, school: { ar: 'جامعة القاهرة' }, start: '2018', end: '2022', grade: { ar: '', en: '' } }],
    skills: [{ id: 's0', name: { und: 'Excel' } }, { id: 's1', name: { und: 'SAP' } }],
    languages: [{ id: 'l1', name: { ar: 'العربية', en: 'Arabic' }, level: 'native' }],
    courses: [],
  },
  cvs: [
    { id: 'cv1', name: 'سيرتي', locale: 'ar', templateId: 'clean-1', preset: 'international',
      sections: ['summary', 'experience', 'education', 'skills', 'languages', 'courses'].map((kind, i) => ({ id: kind, kind, visible: true, order: i })),
      fields: {}, style: { dateFormat: 'MMM YYYY', digits: 'latin', fontSizeScale: 1, fitTarget: 1 }, updatedAtMillis: Date.now() },
    { id: 'cv2', name: 'Bank job', locale: 'en', templateId: 'executive-1', preset: 'international', sourceCvId: 'cv1',
      sections: ['summary', 'experience', 'education', 'skills', 'languages', 'courses'].map((kind, i) => ({ id: kind, kind, visible: true, order: i })),
      fields: {}, style: { dateFormat: 'MMM YYYY', digits: 'latin', fontSizeScale: 1, fitTarget: 1 }, updatedAtMillis: Date.now() },
  ],
};

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-gpu'] });
const page = await browser.newPage();
const errors = [];
const offOrigin = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('request', r => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) offOrigin.push(u); });
await page.evaluateOnNewDocument((doc) => {
  localStorage.setItem('cv-studio.document.v1', JSON.stringify(doc));
  localStorage.setItem('cv-studio.ui', 'ar');
}, existing);
await page.setViewport({ width: 1440, height: 1000 });
await page.goto(`${origin}/app`, { waitUntil: 'networkidle2', timeout: 90000 });
await page.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 1500));

const shot = async (sel, name) => {
  const el = await page.$(sel);
  if (!el) throw new Error(`missing ${sel}`);
  await el.screenshot({ path: path.join(outDir, name) });
};
const ats = async () => page.evaluate(() => [...document.querySelectorAll('.ats-item')].map(e => ({
  level: (e.className.match(/ats-item\s+(\w+)/) || [])[1], text: e.textContent.trim() })));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const report = { templates: [], versions: 0, ats: {}, import: {}, offOrigin, errors: [] };

// 1) the six templates, one shot of the page each
const chips = await page.$$('.tpl');
report.templatesChips = chips.length;
for (let i = 0; i < chips.length; i++) {
  const all = await page.$$('.tpl');
  const label = await page.evaluate(el => el.textContent.trim(), all[i]);
  await all[i].click();
  await sleep(1200);
  const pages = await page.evaluate(() => document.querySelectorAll('#pages canvas').length);
  const name = `template-${i + 1}.png`;
  await shot('#pages', name);
  report.templates.push({ index: i + 1, label, pages, file: name });
}

// back to the ATS-safe default for the download proof
await (await page.$$('.tpl'))[0].click();
await sleep(1200);
report.versions = await page.evaluate(() => document.querySelectorAll('.version-chip').length);
await shot('.versions-card', 'versions.png');
await shot('#ats-card', 'ats-before-download.png');
report.ats.before = await ats();

// 2) real PDF download, then the ATS line that was "measured after download"
const cdp = await page.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: outDir });
await page.click('#download');
let measured = null;
for (let i = 0; i < 60; i++) {
  await sleep(1000);
  const list = await ats();
  const line = list.find(x => /PDF/.test(x.text));
  if (line && line.level !== 'unknown') { measured = line; break; }
}
report.ats.afterDownload = measured || (await ats()).find(x => /PDF/.test(x.text));
await shot('#ats-card', 'ats-after-download.png');
await page.click('#download-docx');
await sleep(2000);

// 3) any edit should send it back to unmeasured
const nameInput = await page.$('.personal-card .field-input');
await nameInput.click({ clickCount: 3 });
await page.keyboard.type('أحمد جمال عبد الحميد');
await sleep(2000);
report.ats.afterEditWhileTyping = (await ats()).find(x => /PDF/.test(x.text));
await shot('#ats-card', 'ats-after-edit-typing.png');
// leave the field the way a person does: the card has to come up to date on its own
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await sleep(1800);
report.ats.afterLeavingField = (await ats()).find(x => /PDF/.test(x.text));
await shot('#ats-card', 'ats-after-leaving-field.png');

// 4) one page
report.pageCount = await page.evaluate(() => document.querySelectorAll('#pages canvas').length);

// 5) mobile: personal details first, then the cards after writing
await page.setViewport({ width: 390, height: 844 });
await page.reload({ waitUntil: 'networkidle2' });
await page.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await sleep(1500);
await shot('#editor', 'mobile-personal-first.png');
await page.evaluate(() => {
  const card = document.querySelector('.rating-card');
  if (card) card.scrollIntoView({ block: 'start' });
});
await sleep(800);
await page.screenshot({ path: path.join(outDir, 'mobile-cards.png') });
await page.setViewport({ width: 1440, height: 1000 });

// 6) the import review sheet on a CV that already has data
await page.reload({ waitUntil: 'networkidle2' });
await page.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await sleep(1200);
const before = await page.evaluate(() => JSON.parse(localStorage.getItem('cv-studio.document.v1')));
await page.click('#import');
await page.waitForSelector('#import-modal', { timeout: 15000 });
const input = await page.$('#import-file');
await input.uploadFile(importFile);
await page.waitForFunction(() => document.querySelectorAll('#import-review input[type=checkbox]').length > 0, { timeout: 60000 });
await sleep(800);
await shot('#import-modal', 'import-review.png');
report.import.reviewRows = await page.evaluate(() => document.querySelectorAll('#import-review input[type=checkbox]').length);
// Apply with the tick state the sheet itself chose: uncertain fields start unticked, and that is the
// behaviour a person meets. Nothing here is force-ticked.
report.import.tickedByDefault = await page.evaluate(() => [...document.querySelectorAll('#import-review input[type=checkbox]')].filter(b => b.checked).length);
await page.click('#import-apply');
await sleep(3000);
await page.screenshot({ path: path.join(outDir, 'import-after-apply.png') });
const after = await page.evaluate(() => JSON.parse(localStorage.getItem('cv-studio.document.v1')));

// 7) the merge rules, checked on the document itself
const flat = (v) => (v == null ? '' : typeof v === 'object' ? [v.und, v.ar, v.en].filter(Boolean).join('|') : String(v));
const name = (v) => flat(v).trim().toLowerCase().replace(/\s+/g, ' ');
const skills = (d) => (d.profile.skills || []).map(s => name(s.name));
const expKey = (e) => [name(e.title), name(e.company), String(e.start || '')].join('::');
const exps = (d) => d.profile.experience || [];
const langs = (d) => (d.profile.languages || []).map(l => name(l.name));
report.import.before = {
  name: flat(before.profile.personal.fullName), summary: flat(before.profile.summary).slice(0, 60),
  skills: skills(before), languages: langs(before), experience: exps(before).map(expKey),
};
report.import.after = {
  name: flat(after.profile.personal.fullName), summary: flat(after.profile.summary).slice(0, 60),
  skills: skills(after), languages: langs(after), experience: exps(after).map(expKey),
  education: (after.profile.education || []).map(e => [name(e.degree), name(e.school), String(e.start || '')].join('::')),
};
const dupSkills = report.import.after.skills.filter((s, i, a) => a.indexOf(s) !== i);
const dupLangs = report.import.after.languages.filter((s, i, a) => a.indexOf(s) !== i);
const dupExp = report.import.after.experience.filter((s, i, a) => a.indexOf(s) !== i);
const endKey = (e) => String(e.end || '').trim() || '9999-99';
const order = exps(after).map(endKey);
report.import.checks = {
  nameStayed: report.import.after.name === report.import.before.name,
  summaryStayed: report.import.after.summary === report.import.before.summary,
  tickedByDefault: report.import.tickedByDefault,
  noDuplicateSkills: dupSkills.length === 0,
  noDuplicateLanguages: dupLangs.length === 0,
  noDuplicateExperience: dupExp.length === 0,
  newestFirst: order.every((k, i) => i === 0 || order[i - 1] >= k),
  nothingLost: report.import.before.skills.every(s => report.import.after.skills.includes(s)),
};

report.errors = errors;
console.log(JSON.stringify(report, null, 1));
console.log('files:', fs.readdirSync(outDir).sort());
await browser.close();
server.close();
