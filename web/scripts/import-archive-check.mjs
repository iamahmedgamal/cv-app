// Importing must not overwrite the CV that was already open. The import builds a new CV from a blank document, and the
// CV open before it is kept as a second version — but if the profile it renders from was replaced, that kept version
// now shows the imported person's name and jobs. This measures the kept version, not the new one.
//
//   node scripts/import-archive-check.mjs <url> <file> [outDir]
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const [url, file, outDir = '/tmp/archiveshots'] = process.argv.slice(2);
if (!url || !file) { console.error('usage: node scripts/import-archive-check.mjs <url> <file> [outDir]'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000 });
await page.goto(url, { waitUntil: 'domcontentloaded' });
// A CV of the person's own, written before the import.
await page.evaluate(() => {
  localStorage.clear();
  const doc = {
    schemaVersion: 1, profileUpdatedAtMillis: 1000, activeCvId: 'cv1',
    applications: [{ id: 'app1', company: 'Delta Audit', role: 'Senior Accountant', status: 'applied' }],
    profile: {
      personal: { fullName: { ar: '', en: 'Samira Hassan' }, headline: { ar: '', en: 'Accountant' }, email: 'samira@example.com', phone: '', city: { ar: '', en: 'Cairo' }, country: { ar: '', en: 'Egypt' }, links: [{ id: 'li', url: '' }], birthDate: '', nationality: { ar: '', en: '' }, maritalStatus: '', militaryStatus: '', drivingLicense: { ar: '', en: '' } },
      summary: { ar: '', en: 'Accountant with six years in audit.' },
      experience: [{ id: 'e1', title: { ar: '', en: 'Senior Accountant' }, company: { und: 'Delta Audit' }, location: { ar: '', en: '' }, start: '2019-01', end: 'present', bullets: [{ id: 'b1', text: { ar: '', en: 'Closed the annual books.' } }] }],
      education: [], skills: [], languages: [], courses: [],
    },
    cvs: [
      { id: 'cv1', name: 'My CV', locale: 'en', templateId: 'ats', preset: 'international', sections: [{ id: 'summary', kind: 'summary', visible: true, order: 0 }, { id: 'experience', kind: 'experience', visible: true, order: 1 }], fields: [], style: {}, updatedAtMillis: 1000 },
      { id: 'cv2', name: 'My CV (Arabic)', locale: 'ar', templateId: 'ats', preset: 'international', sections: [{ id: 'experience', kind: 'experience', visible: true, order: 1 }], fields: [], style: {}, updatedAtMillis: 1000 },
    ],
  };
  localStorage.setItem('cv-studio.document.v1', JSON.stringify(doc));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#pages canvas', { timeout: 60000 });

await page.evaluate(() => [...document.querySelectorAll('button')].find(b => /استيراد|Import/.test(b.textContent)).click());
await page.waitForSelector('#import-file', { timeout: 20000 });
const input = await page.$('#import-file');
await input.uploadFile(file);
await page.waitForSelector('#import-apply:not([disabled])', { timeout: 60000 });
await page.click('#import-apply');
await new Promise(r => setTimeout(r, 1200));
await page.screenshot({ path: path.join(outDir, 'after-import.png') });

const state = await page.evaluate(() => {
  const doc = JSON.parse(localStorage.getItem('cv-studio.document.v1') || '{}');
  return {
    versions: (doc.cvs || []).map(c => ({ id: c.id, name: c.name, hasProfile: Boolean(c.profile || c.archivedProfile), profileName: (c.profile && c.profile.personal && c.profile.personal.fullName && (c.profile.personal.fullName.en || c.profile.personal.fullName.ar)) || '' })),
    activeId: doc.activeCvId,
    liveName: doc.profile && doc.profile.personal && doc.profile.personal.fullName && (doc.profile.personal.fullName.en || doc.profile.personal.fullName.ar),
    liveFirstJob: doc.profile && doc.profile.experience && doc.profile.experience[0] && (doc.profile.experience[0].title.en || doc.profile.experience[0].title.ar),
    liveApps: (doc.applications || []).length,
  };
});
// Opening the kept version has to bring its profile back, not just its name in a list.
const keptId = state.versions.find(v => v.id !== state.activeId)?.id;
if (keptId) {
  await page.evaluate((id) => {
    const chip = [...document.querySelectorAll('.version-chip')].find(b => (b.textContent || '').includes('My CV') && !b.classList.contains('on'));
    if (chip) chip.click();
  }, keptId);
  await new Promise(r => setTimeout(r, 800));
}
const afterSwitch = await page.evaluate(() => {
  const doc = JSON.parse(localStorage.getItem('cv-studio.document.v1') || '{}');
  const n = doc.profile && doc.profile.personal && doc.profile.personal.fullName;
  const arch = JSON.parse(localStorage.getItem('cv-studio.localArchives.v1') || '{}');
  return {
    activeId: doc.activeCvId, name: n ? (n.en || n.ar) : '', firstJob: (doc.profile.experience || [])[0]?.title?.en || '',
    applications: (doc.applications || []).length,
    archivedApps: Object.values(arch).reduce((n2, a) => n2 + ((a && a.applications) || []).length, 0),
  };
});
await page.screenshot({ path: path.join(outDir, 'switched-back.png') });

await browser.close();

const fails = [];
if (state.versions.length < 2) fails.push(`only ${state.versions.length} version(s) after the import; the CV that was open was not kept`);
if (state.liveApps !== 0) fails.push(`the imported CV inherited ${state.liveApps} job(s) from the tracker`);
const kept = state.versions.find(v => v.id !== state.activeId);
if (kept && !kept.hasProfile) fails.push(`the kept version "${kept.name}" carries no profile of its own, so it renders the imported person's data`);
const second = state.versions.find(v => v.id === 'cv2');
if (!second || second.profileName !== 'Samira Hassan') {
  // A second version of the same person must not follow the imported profile either.
  fails.push(`the person's other version kept the name ${JSON.stringify(second && second.profileName)}`);
}
if (kept && kept.profileName !== 'Samira Hassan') {
  // the name written before the import has to survive with the version it belongs to
  fails.push(`the kept version carries the name ${JSON.stringify(kept.profileName)} instead of "Samira Hassan"`);
}
if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  console.error(JSON.stringify(state));
  process.exit(1);
}
if (keptId && afterSwitch.name !== 'Samira Hassan') fails.push(`opening the kept version showed the name ${JSON.stringify(afterSwitch.name)}`);
if (afterSwitch.archivedApps !== 1) fails.push(`the tracker written before the import is not archived on the device (${afterSwitch.archivedApps} entries)`);
if (afterSwitch.applications !== 1) fails.push(`opening the kept version did not bring its tracker back (${afterSwitch.applications} entries)`);
if (fails.length) { console.error('FAILED'); for (const f of fails) console.error('- ' + f); console.error(JSON.stringify({ state, afterSwitch })); process.exit(1); }
console.log(`ok: ${state.versions.length} versions after the import; the kept one keeps its profile and opening it brings it back (${afterSwitch.name})`);
