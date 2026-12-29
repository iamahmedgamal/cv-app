// Pure-logic proof for the six-template studio. Run: node scripts/studio-check.mjs
import assert from 'node:assert/strict';
import { resolve } from '../../contracts/reference/resolve.mjs';
import { SIX_TEMPLATES, migrateTemplateId, atsCheck, atsTemplateRisk, keywordMatch, duplicateCv, languageTwin, deleteCv, importStartsTicked, arrangeImportedSection, mergeImportedSection, jsonBackup, parseBackup, docxBytes, crc32 } from '../src/studio.js';
import { mergeOnSignIn, pdfFileName, planSave, readAccount } from '../src/shape.js';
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
    fields: {}, style: { dateFormat: 'MMM YYYY', digits: 'latin', fontSizeScale: 1, fitTarget: 1, layoutVersion:'ats-v3', variant:'a' }, updatedAtMillis: 100 }],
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
const check = (d, pageCount = 1, pdfText = null) => {
  const cv=d.cvs[0],resolved=resolve(d,cv.id);
  return Object.fromEntries(atsCheck({doc:d,cv,resolved,pageCount,pdfText}).map(x=>[x.id,x]));
};
const resolvedText = r => [
  (r.header.name||[]).map(x=>x.text).join(''),
  (r.header.headline||[]).map(x=>x.text).join(''),
  ...(r.header.contacts||[]).map(c=>c.runs.map(x=>x.text).join('')),
  ...r.sections.flatMap(s=>[s.title.text,...s.items.flatMap(i=>i.lines.map(l=>l.runs.map(x=>x.text).join('')))])
].join('\n');
ok('ATS preflight reports layout risk not parser certification, actual extraction samples', () => {
  const d=doc(),cv=d.cvs[0],good=check(d);
  assert.deepEqual([good.template.level,good.contact.level,good.headings.level,good.pages.level],['ok','ok','ok','ok']);
  assert.equal(good.textlayer.level,'unknown');
  assert.equal(check(d,1,'Sara Ali Accountant sara@example.com Excel SAP').textlayer.level,'warn');
  assert.equal(check(d,1,'').textlayer.level,'bad');
  assert.equal(check(d,1,resolvedText(resolve(d,cv.id))).textlayer.level,'ok');
  cv.templateId='creative-1'; d.profile.personal.photo='data:image/jpeg;base64,x';cv.fields={'personal.photo':{visible:true}};
  assert.deepEqual([check(d,3).template.level,check(d,3).photo.level,check(d,3).pages.level],['warn','warn','warn']);
  assert.equal(check(d,0).pages.level,'unknown');
  assert.equal(atsTemplateRisk(cv),'complex');
  cv.templateId='clean-1';cv.style.variant='b';assert.equal(atsTemplateRisk(cv),'check');
  cv.style.variant='a';assert.equal(atsTemplateRisk(cv),'simple');
  cv.style.layoutVersion='choice-required';assert.equal(atsTemplateRisk(cv),'unknown');
});
ok('ATS visible content only: selected sections, item filters, hidden dates/skills/contacts and renamed headings',()=>{
  const d=doc(),cv=d.cvs[0];cv.sections.reverse();
  assert.equal(check(d).order.level,'ok');
  cv.fields={'personal.email':{visible:false},'personal.phone':{visible:false},'experience.e1.end':{visible:false},'skills.s0':{visible:false}};
  assert.equal(check(d).contact.level,'bad');
  assert.equal(check(d).dates.detail,'0/1');
  assert.equal(check(d).skills.detail,'4');
  cv.sections.find(x=>x.kind==='skills').visible=false;assert.equal(check(d).skills.detail,'0');
  cv.sections.find(x=>x.kind==='experience').itemIds=[];assert.equal(check(d).dates.detail,'0/0');
  cv.sections.find(x=>x.kind==='summary').titleOverride={en:'My story'};
  assert.equal(check(d).headings.level,'warn');
  d.profile.personal.photo='data:image/jpeg;base64,x';cv.preset='service-worker';
  assert.equal(check(d).photo.level,'warn');
});
ok('missing resolved document stays unknown; Arabic visual-order extraction warns',()=>{
  const d=doc();const cv=d.cvs[0];
  assert.equal(atsCheck({doc:d,cv,pdfText:'Sara'}).find(c=>c.id==='textlayer').level,'unknown');
  cv.locale='ar';const r=resolve(d,cv.id);const exact=resolvedText(r);
  assert.equal(check(d,1,exact).textlayer.level,'ok');
  assert.equal(check(d,1,exact.replace('سارة علي','علي سارة')).textlayer.level,'warn');
  assert.equal(check(d,1,exact.replace('سارة علي','سارة\u202aعلي')).textlayer.level,'ok');
});
ok('keyword match splits present and missing, drops stopwords', () => {
  const d = doc();
  const kw = keywordMatch(resolve(d,d.cvs[0].id), 'We need an accountant with Excel, SAP and Oracle experience and strong reporting');
  assert.ok(kw.matched.includes('excel') && kw.matched.includes('sap'));
  assert.ok(kw.missing.includes('oracle'));
  assert.ok(!kw.missing.includes('with'));
  // Whole tokens only: "excel" inside "excellent" and "java" inside "javascript" are not matches,
  // and the photo's base64 is not CV text.
  const sub = doc();
  sub.profile.summary.en = 'excellent javascript work';
  sub.profile.skills = [];
  sub.profile.personal.photo = 'data:image/jpeg;base64,b3JhY2xlZXhjZWw=';
  const kw2 = keywordMatch(resolve(sub,sub.cvs[0].id), 'excel java oracle');
  assert.deepEqual(kw2.matched, []);
  assert.deepEqual(kw2.missing, ['excel', 'java', 'oracle']);
  d.cvs[0].sections.find(s=>s.kind==='skills').visible=false;
  assert.ok(keywordMatch(resolve(d,d.cvs[0].id),'Excel SAP').missing.includes('excel'));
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
  const bytes = docxBytes(resolve(d, d.cvs[0].id));
  assert.equal(String.fromCharCode(...bytes.slice(0, 2)), 'PK');
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.includes('word/document.xml') && text.includes('Sara Ali') && text.includes('Experience'));
  assert.ok(text.indexOf('Sara Ali') < text.indexOf('Experience'));
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const ar = doc(); ar.cvs[0].locale = 'ar';
  const arXml = new TextDecoder().decode(docxBytes(resolve(ar, ar.cvs[0].id)));
  assert.ok(arXml.includes('سارة علي'));
  assert.ok(!arXml.includes('</w:rPr><w:rPr>'), 'one w:rPr per run, Arabic included');
});
ok('DOCX cannot leak excluded private values from the shared profile', () => {
  const d=doc();const c=d.cvs[0];
  d.profile.personal.email='PRIVATE_EMAIL_SENTINEL@example.com';
  d.profile.personal.phone='PRIVATE_PHONE_SENTINEL';
  d.profile.personal.address={en:'PRIVATE_ADDRESS_SENTINEL'};
  d.profile.personal.links[0].url='https://example.invalid/PRIVATE_LINK_SENTINEL';
  d.profile.experience[0].company={en:'PRIVATE_COMPANY_SENTINEL'};
  d.profile.experience[0].bullets[0].text={en:'PRIVATE_BULLET_SENTINEL'};
  d.profile.experience[0].start='2098-01';d.profile.experience[0].end='2099-01';
  c.fields=Object.fromEntries(['personal.email','personal.phone','personal.links.li','experience.e1.company','experience.e1.bullets.b1','experience.e1.start','experience.e1.end'].map(p=>[p,{visible:false}]));
  const xml=new TextDecoder().decode(docxBytes(resolve(d,c.id)));
  assert.ok(xml.includes('Sara Ali')&&xml.includes('Accountant')&&xml.includes('Excel'));
  assert.ok(!xml.includes('PRIVATE_')&&!xml.includes('2098')&&!xml.includes('2099'));
  assert.throws(()=>docxBytes(d),/resolved/);
});
ok('only the visible legacy endpoint prints, including open-ended experience and both language directions',()=>{
  for(const locale of ['ar','en']){
    const d=doc(),c=d.cvs[0];c.locale=locale;
    const e=d.profile.experience[0];e.start='2098-01';e.end='2042-06';
    const dates=()=>resolve(d,c.id).sections.find(s=>s.kind==='experience').items[0].lines.filter(l=>l.role==='date').map(l=>l.runs.map(r=>r.text).join('')).join('');
    const flag=(a,b)=>{c.fields={'experience.e1.start':{visible:a},'experience.e1.end':{visible:b}};};
    flag(true,true);assert.match(dates(),/2098/);assert.match(dates(),/2042/);
    flag(false,true);assert.ok(!dates().includes('2098')&&dates().includes('2042')&&!dates().includes('–'));
    flag(true,false);assert.ok(dates().includes('2098')&&!dates().includes('2042')&&!dates().includes('–'));
    flag(false,false);assert.equal(dates(),'');
    e.end='';flag(true,false);assert.ok(dates().includes('2098')&&!dates().includes('–'));
    flag(false,true);assert.ok(!dates().includes('2098')&&dates().length>0);
  }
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
