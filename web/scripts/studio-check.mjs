// Pure-logic proof for the six-template studio. Run: node scripts/studio-check.mjs
import assert from 'node:assert/strict';
import { SIX_TEMPLATES, migrateTemplateId, atsCheck, keywordMatch, duplicateCv, languageTwin, deleteCv, importStartsTicked, arrangeImportedSection, mergeImportedSection, jsonBackup, parseBackup, docxBytes, crc32, archiveLiveVersions, ensureActiveProfile, switchCvProfile } from '../src/studio.js';
import { mergeOnSignIn, pdfFileName, planSave, readAccount, signInPlan, mergeCvByStamps, cvFromDoc } from '../src/shape.js';
import { normalizeDoc, profileHasText } from '../src/doc.js';
import { rateCv } from '../src/rate.js';
import { readJobUrl } from '../src/tracker.js';
import { matchPosting } from '../src/cover.js';
import { parseCv } from '../src/import/parse.js';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

const doc = () => ({
  schemaVersion: 1, profileUpdatedAtMillis: 100, activeCvId: 'cv1', applications: [],
  profile: {
    personal: { fullName: { ar: 'سارة علي', en: 'Sara Ali' }, headline: { ar: 'محاسبة', en: 'Accountant' },
      email: 'sara@example.com', phone: '+20 100 000 0000', city: { ar: 'الجيزة', en: 'Giza' }, country: { ar: 'مصر', en: 'Egypt' },
      links: [{ id: 'li', url: 'linkedin.com/in/sara' }] },
    summary: { ar: 'محاسبة', en: 'Accountant with month-end closing experience' },
    experience: [{ id: 'e1', title: { ar: 'محاسبة', en: 'Accountant' }, company: { und: 'Acme' }, location: { ar: '', en: 'Cairo' },
      start: '2022-01', end: '', bullets: [{ id: 'b1', text: { ar: 'أقفلت الشهر', en: 'Closed the month' } }] }],
    education: [{ id: 'd1', degree: { ar: 'بكالوريوس', en: 'BSc' }, field: { ar: 'محاسبة', en: 'Accounting' }, school: { ar: 'جامعة', en: 'University' }, start: '2018', end: '2022', grade: { ar: '', en: '' } }],
    skills: ['Excel', 'SAP', 'Tax', 'Audit', 'Reporting'].map((s, i) => ({ id: `s${i}`, name: { und: s } })),
    languages: [{ id: 'l1', name: { ar: 'العربية', en: 'Arabic' }, level: 'native' }],
    courses: [],
  },
  cvs: [{ id: 'cv1', name: 'Sara CV', locale: 'en', templateId: 'clean-1', preset: 'international',
    sections: ['summary', 'experience', 'education', 'skills', 'languages', 'courses'].map((kind, i) => ({ id: kind, kind, visible: true, order: i })),
    fields: {}, style: { dateFormat: 'MMM YYYY', digits: 'latin', fontSizeScale: 1, fitTarget: 1 }, updatedAtMillis: 100 }],
});

ok('exactly six templates, one ATS-safe default, creative warned', () => {
  assert.equal(SIX_TEMPLATES.length, 6);
  assert.equal(SIX_TEMPLATES[0].ats, 'safe');
  assert.equal(SIX_TEMPLATES.find(t => t.kind === 'creative').ats, 'warn');
  assert.equal(new Set(SIX_TEMPLATES.map(t => t.id)).size, 6);
});
ok('every legacy template migrates into the six', () => {
  for (const id of ['sidebar-1', 'bandcolour-1', 'timeline-1', 'cards-1', 'framed-1', 'unknown-9']) {
    assert.ok(SIX_TEMPLATES.some(t => t.id === migrateTemplateId(id)), id);
  }
});
ok('ATS check: clean CV passes, creative+photo+3 pages warned', () => {
  const d = doc();
  const good = Object.fromEntries(atsCheck({ doc: d, cv: d.cvs[0], pageCount: 1 }).map(c => [c.id, c.level]));
  assert.deepEqual([good.template, good.contact, good.headings, good.pages], ['ok', 'ok', 'ok', 'ok']);
  // Text layer is measured from extracted export text, never asserted: unmeasured is unknown,
  // extracted-with-identity is ok, extracted-empty is bad, text without name/email warns.
  assert.equal(good.textlayer, 'unknown');
  const tl = (pdfText) => atsCheck({ doc: d, cv: d.cvs[0], pageCount: 1, pdfText }).find(c => c.id === 'textlayer').level;
  assert.equal(tl('Sara Ali Accountant sara@example.com Excel SAP'), 'ok');
  assert.equal(tl(''), 'bad');
  assert.equal(tl('lorem ipsum dolor sit amet consectetur'), 'warn');
  d.cvs[0].templateId = 'creative-1';
  d.profile.personal.photo = 'data:image/jpeg;base64,x';
  d.cvs[0].fields = { 'personal.photo': { visible: true } };
  const bad = Object.fromEntries(atsCheck({ doc: d, cv: d.cvs[0], pageCount: 3 }).map(c => [c.id, c.level]));
  assert.deepEqual([bad.template, bad.photo, bad.pages], ['bad', 'warn', 'warn']);
  assert.equal(atsCheck({ doc: d, cv: d.cvs[0], pageCount: 0 }).find(c => c.id === 'pages').level, 'unknown');
  // Printed order follows the sections' `order`, not array position (restored/synced docs may differ).
  const shuffled = doc();
  shuffled.cvs[0].sections = [...shuffled.cvs[0].sections].reverse();
  assert.equal(atsCheck({ doc: shuffled, cv: shuffled.cvs[0], pageCount: 1 }).find(c => c.id === 'order').level, 'ok');
  // The service-worker preset prints the photo without an explicit toggle; ATS must still warn.
  const sw = doc(); sw.cvs[0].preset = 'service-worker'; sw.profile.personal.photo = 'data:image/jpeg;base64,x';
  assert.equal(atsCheck({ doc: sw, cv: sw.cvs[0], pageCount: 1 }).find(c => c.id === 'photo').level, 'warn');
  // Hidden contact fields do not count as contact on the printed page.
  const hidden = doc(); hidden.cvs[0].fields = { 'personal.email': { visible: false }, 'personal.phone': { visible: false } };
  assert.equal(atsCheck({ doc: hidden, cv: hidden.cvs[0], pageCount: 1 }).find(c => c.id === 'contact').level, 'bad');
});
ok('keyword match splits present and missing, drops stopwords', () => {
  const d = doc();
  const kw = keywordMatch(d, d.cvs[0], 'We need an accountant with Excel, SAP and Oracle experience and strong reporting');
  assert.ok(kw.matched.includes('excel') && kw.matched.includes('sap'));
  assert.ok(kw.missing.includes('oracle'));
  assert.ok(!kw.missing.includes('with'));
  // Whole tokens only: "excel" inside "excellent" and "java" inside "javascript" are not matches,
  // and the photo's base64 is not CV text.
  const sub = doc();
  sub.profile.summary.en = 'excellent javascript work';
  sub.profile.skills = [];
  sub.profile.personal.photo = 'data:image/jpeg;base64,b3JhY2xlZXhjZWw=';
  const kw2 = keywordMatch(sub, sub.cvs[0], 'excel java oracle');
  assert.deepEqual(kw2.matched, []);
  assert.deepEqual(kw2.missing, ['excel', 'java', 'oracle']);
});
ok('duplicate for a job + language twin + delete guards', () => {
  const d = doc();
  const copy = duplicateCv(d, 'cv1', 'Bank job');
  assert.equal(d.cvs.length, 2); assert.equal(copy.sourceCvId, 'cv1'); assert.notEqual(copy.id, 'cv1');
  copy.templateId = 'executive-1';
  assert.equal(d.cvs[0].templateId, 'clean-1', 'versions own their template');
  const twin = languageTwin(d, 'cv1');
  assert.equal(twin.locale, 'ar'); assert.equal(languageTwin(d, 'cv1').id, twin.id, 'twin is not duplicated');
  assert.equal(deleteCv(d, twin.id), true);
  assert.equal(deleteCv(d, 'cv1'), true);
  assert.equal(deleteCv(d, d.cvs[0].id), false, 'last version cannot be deleted');
});
ok('uncertain import fields start unticked', () => {
  assert.equal(importStartsTicked({ confidence: 0.95 }), true);
  assert.equal(importStartsTicked({ confidence: 0.4 }), false);
  assert.equal(importStartsTicked({}), true);
  // The guessed headline (next header line) and city/country pair start unticked; the email does not.
  const parsed = parseCv([
    { text: 'Sara Ali' }, { text: 'Accountant' }, { text: 'sara@example.com | +20 100 000 0000 | Giza, Egypt' },
    { text: 'Experience' }, { text: 'Accountant' }, { text: 'Acme' }, { text: 'Jan 2022 - Present' },
  ]);
  const byPath = Object.fromEntries(parsed.fields.map(f => [f.path, f]));
  assert.equal(importStartsTicked(byPath['personal.email']), true);
  assert.equal(importStartsTicked(byPath['personal.headline']), false);
  assert.equal(importStartsTicked(byPath['personal.city']), false);
});
ok('imported sections arrive arranged: newest first, duplicates gone, nothing invented', () => {
  const jobs = arrangeImportedSection('experience', [
    { id: 'a', end: '2019-05' }, { id: 'b', end: '' }, { id: 'c', end: '2023' }, { id: 'd', end: 'x' },
  ]);
  assert.deepEqual(jobs.map(j => j.id), ['b', 'c', 'a', 'd'], 'present first, then newest, undated last in place');
  const skills = arrangeImportedSection('skills', [
    { name: { und: 'Excel' } }, { name: { und: ' excel ' } }, { name: { und: 'SAP' } }, { name: { und: '' } },
  ]);
  assert.deepEqual(skills.map(s => s.name.und), ['Excel', 'SAP']);
});
ok('imported section merges: existing stays, duplicates skipped, nothing deleted', () => {
  const existing = [
    { id: 'e1', title: { en: 'Accountant' }, company: { und: 'Acme' }, start: '2022-01', end: '2023-12' },
    { id: 'e0', title: { en: 'Clerk' }, company: { und: 'Old Co' }, start: '2018-01', end: '2021-12' },
  ];
  const imported = [
    { title: { en: ' accountant ' }, company: { und: 'ACME' }, start: '2022-01', end: '2023-12' },
    { title: { en: 'Senior Accountant' }, company: { und: 'Beta' }, start: '2024-01', end: '' },
  ];
  const merged = mergeImportedSection('experience', existing, imported);
  assert.deepEqual(merged.map(e => e.title.en.trim()), ['Senior Accountant', 'Accountant', 'Clerk'],
    'new job added newest-first, duplicate skipped, unmentioned entry kept');
  const skills = mergeImportedSection('skills',
    [{ id: 's1', name: { und: 'Excel' } }, { id: 's2', name: { und: '' } }],
    [{ name: { und: ' excel ' } }, { name: { und: 'SAP' } }]);
  assert.deepEqual(skills.map(x => x.name.und), ['Excel', '', 'SAP'], 'blank editor row survives, duplicate skipped');
});
ok('JSON backup round-trips and rejects foreign files', () => {
  const d = doc();
  assert.deepEqual(parseBackup(jsonBackup(d)).cvs[0].id, 'cv1');
  assert.throws(() => parseBackup('{"hello":1}'));
  assert.throws(() => parseBackup(JSON.stringify({ document: { schemaVersion: 1, profile: 'x', cvs: [null] } })));
});
ok('DOCX is a real zip with document.xml in reading order', () => {
  const d = doc();
  const bytes = docxBytes(d, d.cvs[0]);
  assert.equal(String.fromCharCode(...bytes.slice(0, 2)), 'PK');
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.includes('word/document.xml') && text.includes('Sara Ali') && text.includes('Experience'));
  assert.ok(text.indexOf('Sara Ali') < text.indexOf('Experience'));
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const ar = doc(); ar.cvs[0].locale = 'ar';
  const arXml = new TextDecoder().decode(docxBytes(ar, ar.cvs[0]));
  assert.ok(arXml.includes('سارة علي'));
  assert.ok(!arXml.includes('</w:rPr><w:rPr>'), 'one w:rPr per run, Arabic included');
});
ok('sync merge: newer profile wins and conflict is reported, not hidden', () => {
  const local = doc(); local.profileUpdatedAtMillis = 200;
  const remote = doc(); remote.profileUpdatedAtMillis = 100;
  remote.profile.personal.headline.en = 'Old headline';
  const merged = mergeOnSignIn(local, remote);
  assert.equal(merged.profile.personal.headline.en, 'Accountant');
  assert.equal(merged.conflict.kept, 'local');
  // Section-level: only the differing sections are named, each with both copies for its own flip.
  assert.deepEqual(merged.conflict.sections.map(x => x.key), ['personal']);
  assert.equal(merged.conflict.sections[0].remote.headline.en, 'Old headline');
  // Same CV on two devices is reported per CV, not silently newest-wins.
  const local2 = doc(); local2.cvs[0].updatedAtMillis = 300; local2.cvs[0].name = 'Device edit';
  const remote2 = doc(); remote2.cvs[0].updatedAtMillis = 200; remote2.cvs[0].name = 'Account edit';
  const m2 = mergeOnSignIn(local2, remote2);
  assert.equal(m2.cvs[0].name, 'Device edit');
  assert.equal(m2.cvConflicts.length, 1);
  assert.equal(m2.cvConflicts[0].kept, 'local');
  assert.equal(m2.cvConflicts[0].remoteCv.name, 'Account edit');
  // Deletion marker surfaces as deleted, never as an empty account to upload over.
  const gone = readAccount({ deletedAtMillis: 123 }, []);
  assert.equal(gone.document, null);
  assert.equal(gone.deletedAtMillis, 123);
  const same = mergeOnSignIn(doc(), doc());
  assert.equal(same.conflict, null);
  // A sync caused by a template change must not restamp the profile as newly edited.
  const plan = planSave(local, new Map(), 999999);
  assert.equal(plan.writes.find(w => w.kind === 'profile').fields.changedAtMillis, 200);
});
ok('clean export file name', () => {
  assert.equal(pdfFileName('Sara Ali — Bank'), 'Sara-Ali-Bank');
  assert.equal(pdfFileName('سيرتي'), 'cv');
});
ok('LinkedIn Save-to-PDF export imports as a profile, not as the word Contact', () => {
  // The export prints a sidebar first (Contact / Top Skills / Languages / Certifications), then the
  // name block, then Summary / Experience (company, title, dates with duration, location,
  // description) / Education (school, then degree). Read as a plain CV, "Contact" became the name.
  const parsed = parseCv([
    'Contact', 'ahmed@example.com', 'www.linkedin.com/in/ahmed-example (LinkedIn)',
    'Top Skills', 'Customer Success', 'SQL',
    'Languages', 'Arabic (Native or Bilingual)', 'English (Professional Working)',
    'Certifications', 'Google Data Analytics',
    'Ahmed Example', 'Customer Success Manager at Example Co', 'Cairo, Egypt',
    'Summary', 'Customer success manager with five years in telecom.',
    'Experience',
    'Example Co', 'Customer Success Manager', 'January 2022 - Present (3 years 11 months)',
    'Cairo, Egypt', 'Led onboarding for enterprise accounts.',
    'Senior Support Specialist', 'March 2019 - December 2021 (2 years 10 months)',
    'Handled escalations.',
    'Other Co', 'Support Specialist', 'June 2017 - February 2019 (1 year 9 months)',
    'Giza, Egypt', 'Answered tickets.',
    'Education', 'Cairo University', 'Bachelor of Commerce, Business Administration · (2012 - 2016)',
  ].map(text => ({ text })));
  assert.equal(parsed.source, 'linkedin');
  assert.equal(parsed.profile.personal.fullName.en, 'Ahmed Example');
  assert.equal(parsed.profile.personal.email, 'ahmed@example.com');
  assert.equal(parsed.profile.personal.links[0].url, 'www.linkedin.com/in/ahmed-example');
  assert.equal(parsed.profile.personal.city.en, 'Cairo');
  assert.equal(parsed.profile.personal.country.en, 'Egypt');
  assert.deepEqual(parsed.profile.skills.map(x => x.name.und), ['Customer Success', 'SQL']);
  assert.deepEqual(parsed.profile.languages.map(x => [x.name.en, x.level]), [['Arabic', 'native'], ['English', 'advanced']]);
  assert.deepEqual(parsed.profile.courses.map(x => x.name.en), ['Google Data Analytics']);
  const exp = parsed.profile.experience;
  assert.equal(exp.length, 3);
  assert.deepEqual([exp[0].title.en, exp[0].company.und, exp[0].start, exp[0].end, exp[0].location.en],
    ['Customer Success Manager', 'Example Co', '2022-01', 'present', 'Cairo, Egypt']);
  assert.equal(exp[0].bullets[0].text.en, 'Led onboarding for enterprise accounts.');
  // Second role at the same company keeps the company; a new company replaces it.
  assert.deepEqual([exp[1].title.en, exp[1].company.und, exp[1].start, exp[1].end],
    ['Senior Support Specialist', 'Example Co', '2019-03', '2021-12']);
  assert.deepEqual([exp[2].title.en, exp[2].company.und], ['Support Specialist', 'Other Co']);
  const edu = parsed.profile.education[0];
  assert.deepEqual([edu.degree.en, edu.school.en, edu.start, edu.end],
    ['Bachelor of Commerce, Business Administration', 'Cairo University', '2012', '2016']);
  // Everything still goes through the review sheet: fields exist and the guessed headline is unticked.
  const byPath = Object.fromEntries(parsed.fields.map(f => [f.path, f]));
  assert.ok(byPath.experience && byPath.education && byPath.skills);
  assert.equal(importStartsTicked(byPath['personal.headline']), false);
  // A plain CV that merely links to LinkedIn is not an export.
  assert.equal(parseCv([{ text: 'Sara Ali' }, { text: 'linkedin.com/in/sara' }, { text: 'Experience' }]).source, 'cv');
});

console.log(`\nstudio-check: ${n} checks OK`);

ok('sign-in never uploads one account\'s CV into another account', () => {
  const local = { cvs: [{ id: 'cv1', name: 'Mine' }], profile: { personal: { fullName: { en: 'Previous Person' } }, experience: [{ title: { en: 'Engineer' } }] }, profileUpdatedAtMillis: 5 };
  const remote = { cvs: [{ id: 'cvA', name: 'Account copy' }], profile: { personal: { fullName: { en: 'Account Owner' } } }, profileUpdatedAtMillis: 1 };
  // A device that last synced someone else: never merge, adopt the account's own copy.
  assert.deepEqual(signInPlan({ ownerUid: 'uid-A', uid: 'uid-B', local, remote }), { action: 'adopt', foreign: true, merge: false });
  // ...and when that account is empty, start it empty rather than uploading the stranger's CV.
  assert.deepEqual(signInPlan({ ownerUid: 'uid-A', uid: 'uid-B', local, remote: null }), { action: 'blank', foreign: true, merge: false });
  // The same person coming back to their own account still merges.
  assert.deepEqual(signInPlan({ ownerUid: 'uid-A', uid: 'uid-A', local, remote }), { action: 'merge', foreign: false, merge: true });
  // A device that never synced holds this person's own work: merge it into their account.
  assert.deepEqual(signInPlan({ ownerUid: '', uid: 'uid-B', local, remote }), { action: 'merge', foreign: false, merge: true });
  // Nothing on the account and nothing worth uploading.
  const blank = { cvs: [{ id: 'cv1' }], profile: { personal: { fullName: { en: '' } }, experience: [] } };
  assert.deepEqual(signInPlan({ ownerUid: '', uid: 'uid-B', local: blank, remote: null }), { action: 'upload-empty', foreign: false, merge: false });
});

ok('a version deleted while signed out stays deleted after signing in', () => {
  const local = { cvs: [{ id: 'cv2', name: 'Kept', updatedAtMillis: 5 }], deletedCvIds: [{ id: 'cv1', at: 1000 }], profile: { personal: {} } };
  const remote = { cvs: [{ id: 'cv1', name: 'Deleted here', updatedAtMillis: 900 }, { id: 'cv2', name: 'Kept', updatedAtMillis: 5 }] };
  const merged = mergeOnSignIn(local, remote);
  assert.equal(merged.cvs.some(c => c.id === 'cv1'), false, 'the deleted version came back');
  // ...but work done on it in the account after the deletion is newer than the deletion, and wins.
  const edited = { cvs: [{ id: 'cv1', name: 'Edited elsewhere', updatedAtMillis: 2000 }, { id: 'cv2', name: 'Kept', updatedAtMillis: 5 }] };
  const merged2 = mergeOnSignIn(local, edited);
  assert.equal(merged2.cvs.some(c => c.id === 'cv1'), true, 'newer work in the account was thrown away');
});

ok('a merge result does not leave the losing copies in the document', () => {
  const local = { cvs: [{ id: 'cv1', name: 'Mine', updatedAtMillis: 9 }], profile: { personal: { fullName: { en: 'Mine' } } }, profileUpdatedAtMillis: 9 };
  const remote = { cvs: [{ id: 'cv1', name: 'Account', updatedAtMillis: 1 }], profile: { personal: { fullName: { en: 'Account' } } }, profileUpdatedAtMillis: 1 };
  const merged = mergeOnSignIn(local, remote);
  assert.ok(merged.cvConflicts.length || merged.conflict, 'the merge did not report a conflict to check the cleanup against');
  const doc = normalizeDoc({ schemaVersion: 1, activeCvId: 'cv1', ...merged, cvs: merged.cvs });
  assert.equal('cvConflicts' in doc, false, 'the losing version copies were stored in the document');
  assert.equal('conflict' in doc, false, 'the losing profile copy was stored in the document');
});

ok('a job that runs to today sorts first, in either language', () => {
  const items = [
    { title: { en: 'Old' }, end: '2020-07' },
    { title: { en: 'Current' }, end: 'present' },
    { title: { en: 'Mid' }, end: '2021-08' },
    { title: { en: 'Now' }, end: 'now' },
    { title: { en: 'Arabic current' }, end: 'حتى الآن' },
  ];
  const order = arrangeImportedSection('experience', items).map(x => x.title.en);
  assert.deepEqual(order, ['Current', 'Now', 'Arabic current', 'Mid', 'Old']);
});

ok('Word is printed from the version\'s own profile, not the live one', () => {
  const d = doc();
  d.profile.personal.fullName = { ar: '', en: 'Imported Person' };
  d.cvs[0].profile = { ...JSON.parse(JSON.stringify(d.profile)), personal: { ...d.profile.personal, fullName: { ar: '', en: 'Samira Hassan' } } };
  const xml = new TextDecoder().decode(docxBytes(d, d.cvs[0]));
  assert.ok(xml.includes('Samira Hassan'), 'the version\'s own name is missing from the Word file');
  assert.equal(xml.includes('Imported Person'), false, 'the live profile leaked into an older version\'s Word file');
});

// ---- round 3: one profile per person, and versions that belong to someone
const person = (name) => ({ personal: { fullName: { ar: '', en: name } }, experience: [], education: [], skills: [], languages: [], courses: [], summary: { ar: '', en: '' } });

ok('importing archives every version of the person, not only the open one', () => {
  const d = { profile: person('Samira'), cvs: [{ id: 'cv1', name: 'A' }, { id: 'cv2', name: 'Twin' }], activeCvId: 'cv1' };
  const archived = archiveLiveVersions(d);
  assert.equal(archived, 2, 'not every live version was archived');
  for (const c of d.cvs) assert.equal(c.profile && c.profile.personal.fullName.en, 'Samira', `version ${c.id} did not keep its person`);
});

ok('switching to another person\'s version archives the live person and brings theirs', () => {
  const d = { profile: person('Samira'), cvs: [{ id: 'cv1', name: 'A' }, { id: 'cv2', name: 'Imported', profile: person('Ahmed') }], activeCvId: 'cv1' };
  assert.equal(switchCvProfile(d, 'cv1', 'cv2'), true);
  assert.equal(d.profile.personal.fullName.en, 'Ahmed', 'the profile did not switch to the version\'s own person');
  assert.equal(d.cvs[0].profile.personal.fullName.en, 'Samira', 'the person being left was not archived');
  assert.equal(d.cvs[1].profile, undefined, 'the version now live still carries an archive of itself');
});

ok('the active version falls back to one of the same person, never onto another person', () => {
  const d = { profile: person('Samira'), cvs: [{ id: 'cv1', name: 'A' }, { id: 'cv2', name: 'Imported', profile: person('Ahmed') }], activeCvId: 'cv2' };
  const next = ensureActiveProfile(d);
  assert.equal(d.profile.personal.fullName.en, 'Ahmed', 'the profile does not match the version it landed on');
  assert.equal(d.cvs.find(c => c.id === next).profile === undefined, true, 'the editor landed on an archived version');
});

ok('in a document of two people, the losing copies keep their owner', () => {
  const local = { profile: person('Samira'), profileUpdatedAtMillis: 9, cvs: [{ id: 'cv1', name: 'A', updatedAtMillis: 9 }] };
  const remote = { profile: person('Ahmed'), profileUpdatedAtMillis: 1, cvs: [{ id: 'cv1', name: 'A', updatedAtMillis: 1 }] };
  const merged = mergeOnSignIn(local, remote);
  const loser = (merged.cvConflicts && merged.cvConflicts[0] && merged.cvConflicts[0].remoteCv) || null;
  assert.ok(loser, 'the merge did not report the copy it set aside');
  assert.equal(loser.profile && loser.profile.personal.fullName.en, 'Ahmed', 'the losing copy does not carry the person it belongs to');
});

// ---- round 4
ok('a photo is not text: a CV holding only an image is still empty', () => {
  const withPhoto = { personal: { fullName: { ar: '', en: '' }, photo: 'data:image/jpeg;base64,AAAA' }, summary: { ar: '', en: '' }, experience: [], education: [], skills: [], languages: [], courses: [] };
  assert.equal(profileHasText(withPhoto), false, 'the photo was counted as written text, so the download opened on a blank page');
  const withName = { ...withPhoto, personal: { ...withPhoto.personal, fullName: { ar: '', en: 'Samira' } } };
  assert.equal(profileHasText(withName), true, 'a real name was not counted');
});

ok('a document title is not the person\'s name', () => {
  const parsed = parseCv([
    'Curriculum Vitae', 'Samira Hassan', 'Accountant', 'samira@example.com',
    'EXPERIENCE', 'Senior Accountant', 'Delta Audit', 'January 2019 - Present', 'Closed the annual books.',
  ].map(text => ({ text })));
  assert.equal(parsed.profile.personal.fullName.en, 'Samira Hassan', `the name came out as ${JSON.stringify(parsed.profile.personal.fullName.en)}`);
});

ok('the rating counts what the page prints, not the other language', () => {
  const d = { profile: { personal: { fullName: { ar: '', en: 'Samira Hassan' }, headline: { ar: '', en: 'Accountant' }, email: 'a@b.co', phone: '+20 100 000 0000' }, summary: { ar: '', en: 'x' }, experience: [], education: [], skills: [], languages: [], courses: [] }, cvs: [] };
  const arCv = { id: 'cv1', locale: 'ar', templateId: 'ats', preset: 'international', sections: [], fields: {}, style: {} };
  const rated = rateCv({ doc: d, cv: arCv, pageCount: 1 });
  const ids = rated.findings.map(f => f.id);
  assert.ok(ids.includes('no_name'), `an Arabic page with no Arabic name was rated as named (${JSON.stringify(ids)})`);
});

ok('a word from a catalogue field is not a match in the job posting', () => {
  const d = { profile: { personal: { fullName: { ar: '', en: 'Samira' }, maritalStatus: 'single', militaryStatus: 'exempt', email: 'a@b.co' }, summary: { ar: '', en: 'Accountant' }, experience: [], education: [], skills: [], languages: [], courses: [] } };
  const cv = { id: 'cv1', locale: 'en', templateId: 'ats', preset: 'international', sections: [], fields: {}, style: {} };
  const m = keywordMatch(d, cv, 'single accountant wanted');
  assert.equal(m.matched.includes('single'), false, 'a marital-status value was counted as a keyword the CV carries');
  assert.ok(m.matched.includes('accountant'), 'a real word from the CV stopped matching');
});

ok('a current job covers the years after it, so no gap is invented', () => {
  const d = { profile: { personal: { fullName: { ar: '', en: 'S' }, email: 'a@b.co', phone: '12345678' }, summary: { ar: '', en: 'x' }, experience: [
    { title: { ar: '', en: 'A' }, company: { und: 'X' }, start: '2010-01', end: '2015-01', bullets: [{ text: { ar: '', en: 'b' } }] },
    { title: { ar: '', en: 'B' }, company: { und: 'Y' }, start: '2020-01', end: '', bullets: [{ text: { ar: '', en: 'b' } }] },
  ], education: [{ degree: { ar: '', en: 'BSc' }, school: { ar: '', en: 'U' } }], skills: [{ name: { und: 'Excel' } }], languages: [{ name: { ar: '', en: 'English' }, level: 'fluent' }], courses: [] }, cvs: [] };
  const cv = { id: 'cv1', locale: 'en', templateId: 'ats', preset: 'international', sections: [], fields: {}, style: {} };
  const ids = rateCv({ doc: d, cv, pageCount: 1 }).findings.map(f => f.id);
  assert.equal(ids.includes('gap'), true, 'the real five-year gap between the two jobs was not reported');
});

ok('a job link names the company, not the country code and not the board', () => {
  const li = readJobUrl('https://eg.linkedin.com/jobs/view/3812345678');
  assert.notEqual(String(li && li.company || '').toLowerCase(), 'eg', 'the country subdomain was read as the company');
  const wk = readJobUrl('https://apply.workable.com/acme-corp/j/ABC123/');
  assert.equal(String(wk && wk.company || '').toLowerCase(), 'acme corp', `the company on a board link came out as ${JSON.stringify(wk && wk.company)}`);
  const word = readJobUrl('hello');
  assert.equal(Boolean(word && word.company), false, `a single word became the company: ${JSON.stringify(word && word.company)}`);
});

ok('the posting match folds the Arabic preposition on both sides and keeps short tools', () => {
  const profile = { personal: { headline: { ar: 'محاسب', en: 'Accountant' } }, summary: { ar: '', en: '' }, experience: [{ title: { ar: '', en: 'Accountant' }, company: { und: 'X' }, bullets: [{ text: { ar: 'عملت على المبيعات والتقارير.', en: 'Worked on sales and reports with SQL and .NET.' } }] }], education: [], skills: [{ name: { und: 'SQL' } }], languages: [], courses: [] };
  const m = matchPosting(profile, 'en', 'We need an accountant for sales reporting with SQL and .NET experience.');
  assert.ok(m.matched.includes('sales'), `sales did not match: ${JSON.stringify(m.matched)}`);
  assert.ok(m.matched.some(w => /sql/i.test(w)), 'SQL was dropped for being short');
  assert.ok(m.matched.some(w => /^\.?net$/i.test(w)), '.NET was dropped for being short');
});

ok('an import with no name says so instead of quietly arriving nameless', () => {
  const parsed = parseCv([
    'samira@example.com',
    'EXPERIENCE', 'Senior Accountant', 'Delta Audit', 'January 2019 - Present', 'Closed the annual books.',
  ].map(text => ({ text })));
  assert.equal(parsed.profile.personal.fullName.en, '', 'the fixture named the person after all');
  assert.equal(parsed.noName, true, 'the import did not flag that the file carries no name');
  const named = parseCv(['Samira Hassan', 'Accountant', 'EXPERIENCE', 'Senior Accountant', 'Delta Audit', 'January 2019 - Present'].map(text => ({ text })));
  assert.equal(named.noName, false, 'a file with a name was flagged as nameless');
});

// Per-field sync. A CV is written to the account field by field now, so a device saving from a stale copy cannot
// erase a field it never touched. These pin the write shape and the per-field resolution.
const fieldCv = (over = {}) => ({ id: 'cv1', name: 'A', locale: 'en', templateId: 'clean-1', preset: 'international', sections: [], fields: {}, style: {}, updatedAtMillis: 100, ...over });

ok('a save writes only the field this device changed, as a merge path', () => {
  const before = fieldCv();
  const after = fieldCv({ locale: 'tr', updatedAtMillis: 200 });
  const previous = new Map([['cv1', { cv: before, stamps: { name: 100, locale: 100, templateId: 100, preset: 100, sections: 100, fields: 100, style: 100 } }]]);
  const { writes } = planSave({ profile: null, cvs: [after] }, new Map(), 300, previous);
  const cv = writes.find(w => w.kind === 'cv');
  assert.equal(cv.fields.fields.locale, 'tr', 'the changed field was not written on its own path');
  assert.equal(cv.fields.fields.name, undefined, 'an untouched field was rewritten, which is how one device erases the other');
  assert.equal(cv.fields.stamps.locale, 300, 'the field was written without a stamp, so it cannot be ordered against another device');
  assert.ok(typeof cv.fields.json === 'string', 'the whole-document copy the phone reads was dropped');
});

ok('two devices changing different fields keep both, resolved by stamp', () => {
  const base = { id: 'cv1', name: 'A', locale: 'en' };
  const local = { ...base, locale: 'tr' };
  const remote = { ...base, name: 'B' };
  const merged = mergeCvByStamps(local, { name: 100, locale: 200 }, remote, { name: 150, locale: 100 });
  assert.equal(merged.value.name, 'B', 'the other device\'s name was dropped');
  assert.equal(merged.value.locale, 'tr', 'this device\'s locale was dropped');
});

ok('the same field changed on both devices takes the later stamp', () => {
  const local = { id: 'cv1', name: 'from here' };
  const remote = { id: 'cv1', name: 'from the phone' };
  const merged = mergeCvByStamps(local, { name: 200 }, remote, { name: 150 });
  assert.equal(merged.value.name, 'from here', 'the later stamp did not win');
  assert.deepEqual(merged.conflicts, ['name'], `the field both sides changed was not named: ${JSON.stringify(merged.conflicts)}`);
  const other = mergeCvByStamps(local, { name: 100 }, remote, { name: 150 });
  assert.equal(other.value.name, 'from the phone', 'the later remote stamp did not win');
});

ok('a CV written field by field reads back, and an older whole-document copy still reads', () => {
  const perField = cvFromDoc('cv1', { fields: { name: 'A', locale: 'tr' }, stamps: { name: 5, locale: 9 }, deletedAtMillis: null });
  assert.equal(perField.locale, 'tr', 'the per-field document did not read back');
  const legacy = cvFromDoc('cv2', { json: JSON.stringify({ id: 'cv2', name: 'old shape' }), updatedAtMillis: 1 });
  assert.equal(legacy.name, 'old shape', 'a document written before the per-field shape stopped reading');
  const tomb = cvFromDoc('cv3', { deletedAtMillis: 42 });
  assert.equal(tomb, null, 'a deleted CV came back as a live one');
});

ok('a document the phone wrote as one whole copy still wins over a stale per-field map', () => {
  const doc = { json: JSON.stringify({ id: 'cv1', name: 'from the phone', locale: 'en' }), updatedAtMillis: 900, fields: { name: 'stale', locale: 'en' }, stamps: { name: 100, locale: 100 } };
  const cv = cvFromDoc('cv1', doc);
  assert.equal(cv.name, 'from the phone', 'the phone\'s whole-document write was ignored in favour of an older per-field value');
  const ours = { json: JSON.stringify({ id: 'cv1', name: 'old', locale: 'en' }), updatedAtMillis: 100, fields: { name: 'newer here', locale: 'en' }, stamps: { name: 900, locale: 900 } };
  assert.equal(cvFromDoc('cv1', ours).name, 'newer here', 'a per-field write newer than the whole copy was ignored');
});

ok('an edit typed here and not yet saved survives the snapshot that arrives first', () => {
  const base = { id: 'cv1', locale: 'en', preset: 'international' };
  const local = { ...base, locale: 'es' };                       // typed here, its own save has not gone out yet
  const remote = { ...base, preset: 'service-worker' };          // the other device's save, already in the account
  const merged = mergeCvByStamps(local, {}, remote, { locale: 400, preset: 500 }, base);
  assert.equal(merged.value.locale, 'es', 'an edit typed here was dropped by a snapshot that arrived before its save');
  assert.equal(merged.value.preset, 'service-worker', 'the other device\'s field was not taken');
});

ok('a preset change travels as one unit with its sections and visibility', () => {
  const before = { id: 'cv1', preset: 'international', sections: [{ id: 'a', order: 0 }], fields: { a: { visible: true } }, locale: 'en' };
  const after = { ...before, preset: 'service-worker', sections: [{ id: 'a', order: 0 }, { id: 'b', order: 1 }], fields: { a: { visible: false } } };
  const previous = new Map([['cv1', { cv: before, stamps: {} }]]);
  const { writes } = planSave({ profile: null, cvs: [after] }, new Map(), 500, previous);
  const cv = writes.find(w => w.kind === 'cv');
  assert.equal(cv.fields.fields.preset, 'service-worker', 'the preset was not written');
  assert.ok(cv.fields.fields.sections.length === 2, 'the sections were not written with the preset');
  assert.equal(cv.fields.stamps.__layout, 500, 'the layout was written without one shared stamp');
  assert.equal(cv.fields.stamps.preset, undefined, 'the preset was stamped on its own, so it can be split from its sections');
  assert.equal(cv.fields.fields.locale, undefined, 'an untouched field was rewritten');
});

ok('one device changing the preset and another the language leaves neither half a version', () => {
  const base = { id: 'cv1', preset: 'international', sections: [{ id: 'a', order: 0 }], fields: { a: { visible: true } }, locale: 'en' };
  const local = { ...base, preset: 'service-worker', sections: [{ id: 'b', order: 0 }], fields: { b: { visible: true } } };
  const remote = { ...base, locale: 'de' };
  const merged = mergeCvByStamps(local, { __layout: 300 }, remote, { locale: 200 }, base);
  assert.equal(merged.value.preset, 'service-worker', 'the layout that changed here was dropped');
  assert.deepEqual(merged.value.sections, [{ id: 'b', order: 0 }], 'the sections did not follow their preset');
  assert.equal(merged.value.locale, 'de', 'the other device\'s language was dropped');
});

ok('the device whose preset was taken away is told, not left to notice', () => {
  const base = { id: 'cv1', preset: 'international', sections: [], fields: {} };
  const local = { ...base, preset: 'service-worker', sections: [{ id: 'b', order: 0 }] };
  const remote = { ...base, preset: 'experienced', sections: [{ id: 'a', order: 0 }] };
  const merged = mergeCvByStamps(local, { __layout: 200 }, remote, { __layout: 300 }, base);
  assert.equal(merged.value.preset, 'experienced', 'the later preset did not win the document');
  assert.ok(merged.conflicts.includes('preset'), `the device that lost its preset was not told: ${JSON.stringify(merged.conflicts)}`);
});
