// Generates corpus/cases/*.json (inputs) and corpus/expected/*.resolved.json + *.lines.json (goldens) from the reference resolver.
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
import { resolve, expectedLines } from '../reference/resolve.mjs';
const here = path.dirname(url.fileURLToPath(import.meta.url));
fs.mkdirSync(path.join(here, 'cases'), { recursive: true }); fs.mkdirSync(path.join(here, 'expected'), { recursive: true });
const B = (id, ar, en) => ({ id, text: { ar, en } });
const L = (ar, en) => ({ ar, en });
const ahmed = () => ({
  personal: { fullName: { ar: 'أحمد جمال', en: 'Ahmed Gamal' }, headline: { ar: 'مدير حساب Key Account Manager', en: 'Key Account Manager' },
    email: 'test.user@example.com', phone: '+20 100 123 4567', city: L('القاهرة', 'Cairo'), country: L('مصر', 'Egypt'),
    links: [{ id: 'li', url: 'linkedin.com/in/test-user' }], photo: 'blob:photo-1', birthDate: '1996-12-21', nationality: L('مصري', 'Egyptian'),
    maritalStatus: 'single', militaryStatus: 'postponed', drivingLicense: L('رخصة خاصة', 'Private licence') },
  summary: { ar: 'مدير حساب بخبرة ٥ سنوات في إدارة العملاء لدى Orange Egypt وVodafone، حققت زيادة 25% في الإيرادات باستخدام C++ و SQL و CRM.', en: 'Account manager with 5 years managing clients at Orange Egypt and Vodafone, grew revenue by 25% using C++, SQL and CRM.' },
  experience: [
    { id: 'e1', title: L('مدير حساب', 'Key Account Manager'), company: { und: 'Orange Egypt' }, location: L('القاهرة', 'Cairo'), start: '2022-01', end: '2024-06',
      bullets: [B('b1', 'إدارة 40 حسابًا رئيسيًا بقيمة 3.5 مليون جنيه', 'Managed 40 key accounts worth EGP 3.5M'), B('b2', 'خفض معدل فقدان العملاء بنسبة 12% خلال C# و .NET', 'Cut churn by 12%')] },
    { id: 'e2', title: L('مندوب مبيعات', 'Sales Representative'), company: { und: 'Vodafone Egypt' }, start: '2019-03', end: '2021-12',
      bullets: [B('b1', 'تجاوز هدف المبيعات الشهري بنسبة 130%', 'Exceeded the monthly sales target by 30%')] }],
  education: [{ id: 'd1', degree: L('بكالوريوس تجارة', 'Bachelor of Commerce'), field: L('إدارة أعمال', 'Business Administration'), school: L('جامعة القاهرة', 'Cairo University'), start: '2014-09', end: '2018-06', grade: L('جيد جدًا', 'Very Good') }],
  skills: [{ id: 's1', name: { und: 'Excel' } }, { id: 's2', name: L('التفاوض', 'Negotiation') }, { id: 's3', name: { und: 'C++' } }],
  languages: [{ id: 'l1', name: L('العربية', 'Arabic'), level: 'native' }, { id: 'l2', name: L('الإنجليزية', 'English'), level: 'fluent', cefr: 'C1' }],
  courses: [{ id: 'c1', name: L('أساسيات التفاوض', 'Negotiation Basics'), provider: { und: 'Coursera' }, date: '2023-05' }]
});
const secs = (loc, extra = []) => [['summary', 'summary'], ['experience', 'experience'], ['education', 'education'], ['skills', 'skills'], ['languages', 'languages'], ['courses', 'courses'], ...extra].map(([id, kind], i) => ({ id, kind, visible: true, order: i }));
const cases = {};
// Two cases from the QA lane, kept in corpus/zz-cases so they are reviewable as source rather than buried in this
// generator. Both are English copies of 02-en-experienced with the contacts swapped: a 92-character email and an
// 82-character LinkedIn URL, and a 290-character unbroken address with no break opportunity at all. The second one is
// the case that catches a column painting past the side margin when the widest-prefix break regresses.
for (const f of ['zz-longtoken', 'zz-extreme']) cases[f] = JSON.parse(fs.readFileSync(path.join(here, 'zz-cases', f + '.json'), 'utf8'));
const mk = (name, profile, cv, note) => { cases[name] = { schemaVersion: 1, profile, cvs: [cv], _note: note }; };
mk('01-ar-experienced', ahmed(), { id: 'cv1', name: 'عربي', locale: 'ar', templateId: 'clean-1', preset: 'experienced', sections: secs('ar') }, 'Phone, C++, C#, .NET, %, Arabic-Indic digit, date ranges, mixed title, Latin company names.');
mk('02-en-experienced', ahmed(), { id: 'cv1', name: 'English', locale: 'en', templateId: 'clean-1', preset: 'international', sections: secs('en'), style: { dateFormat: 'MMM YYYY' } }, 'LTR baseline.');
mk('03-ar-arabic-indic-digits', ahmed(), { id: 'cv1', name: 'ar digits', locale: 'ar', templateId: 'clean-1', preset: 'experienced', sections: secs('ar'), style: { digits: 'arabic-indic' } }, 'All digits rendered as Arabic-Indic; phone and email stay Latin form but isolated.');
mk('10-en-skill-groups', { ...ahmed(), skills: [{ id: 's1', name: { und: 'Excel' }, group: L('الأدوات', 'Tools') }, { id: 's2', name: { und: 'SQL' }, group: L('الأدوات', 'Tools') }, { id: 's3', name: L('التفاوض', 'Negotiation'), group: L('المهارات الشخصية', 'Soft skills') }, { id: 's4', name: L('إدارة الحسابات', 'Account management'), group: L('المهارات الشخصية', 'Soft skills') }, { id: 's5', name: { und: 'CRM' } }] }, { id: 'cv1', name: 'groups', locale: 'en', templateId: 'clean-1', preset: 'international', sections: secs('en') }, 'Skill groups: consecutive skills with the same group label share one label line; a skill with no group stays an inline keyword.');
mk('11-ar-skill-groups', { ...ahmed(), skills: [{ id: 's1', name: { und: 'Excel' }, group: L('الأدوات', 'Tools') }, { id: 's2', name: { und: 'SQL' }, group: L('الأدوات', 'Tools') }, { id: 's3', name: L('التفاوض', 'Negotiation'), group: L('المهارات الشخصية', 'Soft skills') }, { id: 's4', name: L('إدارة الحسابات', 'Account management'), group: L('المهارات الشخصية', 'Soft skills') }] }, { id: 'cv1', name: 'مجموعات', locale: 'ar', templateId: 'clean-1', preset: 'experienced', sections: secs('ar') }, 'Arabic skill groups.');
mk('12-en-skill-label-repeat', { ...ahmed(), skills: [{ id: 's1', name: { und: 'Excel' }, group: L('الأدوات', 'Tools') }, { id: 's2', name: { und: 'SQL' }, group: L('الأدوات', 'Tools') }, { id: 's3', name: L('التفاوض', 'Negotiation'), group: L('المهارات الشخصية', 'Soft skills') }, { id: 's4', name: { und: 'CRM' }, group: L('الأدوات', 'Tools') }] }, { id: 'cv1', name: 'repeat', locale: 'en', templateId: 'clean-1', preset: 'international', sections: secs('en') }, 'A label that comes back after another one opens a second group and prints again: Tools, Soft skills, Tools. Per-run, not per-label.');
(() => { const p = ahmed(); mk('04-ar-service-worker', p, { id: 'cv1', name: 'عامل خدمات', locale: 'ar', templateId: 'clean-1', preset: 'service-worker', sections: secs('ar').filter(s => ['experience', 'skills', 'languages'].includes(s.id)).map((s, i) => ({ ...s, order: i })), fields: { 'personal.birthDate': { visible: true, display: 'age' }, 'languages.l2.level': { display: 'hidden' } } }, 'Preset shows photo, age, marital, military; language level hidden.'); })();
mk('05-ar-minimal', { personal: { fullName: { ar: 'سارة علي' }, email: 'sara@example.com' } }, { id: 'cv1', name: 'min', locale: 'ar', templateId: 'clean-1', preset: 'custom', sections: [{ id: 'experience', kind: 'experience', visible: true, order: 0 }] }, 'Minimum: name + one contact; empty section dropped.');
(() => { const p = ahmed(); p.experience = Array.from({ length: 9 }, (_, i) => ({ id: 'e' + (i + 1), title: L('مدير حساب ' + (i + 1), 'Account Manager ' + (i + 1)), company: { und: 'Company ' + (i + 1) }, start: `20${10 + i}-01`, end: `20${10 + i}-12`, bullets: [1, 2, 3, 4].map(k => B('b' + k, 'تحقيق نتائج ممتازة في مشروع رقم ' + k + ' مع فريق من 8 أشخاص وزيادة المبيعات بنسبة 15% باستخدام SQL و CRM وتقارير Power BI شهرية للإدارة العليا', 'Delivered strong results on project ' + k + ' with a team of 8, grew sales 15% using SQL, CRM and monthly Power BI reports')) })); mk('06-ar-multi-page', p, { id: 'cv1', name: 'two pages', locale: 'ar', templateId: 'clean-1', preset: 'experienced', sections: secs('ar') }, 'Forces a page break; widows and orphans.'); })();
mk('07-en-translation-gap', (() => { const p = ahmed(); delete p.experience[0].bullets[1].text.en; delete p.summary.en; return p; })(), { id: 'cv1', name: 'gap', locale: 'en', templateId: 'clean-1', preset: 'international', sections: secs('en'), translationOf: 'cv-ar' }, 'English CV with Arabic text that has no English yet: the Arabic prints as it is in the preview and the export (Muse 2026-12-28; this replaces the old silent-gap behaviour).');
mk('08-fa-no-catalog', { personal: { fullName: { fa: 'سارا احمدی' }, email: 'sara@example.com', phone: '+98 912 345 6789' }, summary: { fa: 'توسعه‌دهنده نرم‌افزار با ۳ سال تجربه' }, skills: [{ id: 's1', name: { und: 'Python' } }] }, { id: 'cv1', name: 'fa', locale: 'fa', templateId: 'clean-1', preset: 'custom', sections: secs('fa').filter(s => ['summary', 'skills'].includes(s.id)).map((s, i) => ({ ...s, order: i })) }, 'Tier 2 RTL locale without a catalog: falls back to English labels with missing_catalog warning.');
mk('09-fr-ltr-latin-accents', { personal: { fullName: { fr: 'Élodie Lefèvre' }, email: 'elodie@example.fr', city: { fr: 'Lyon' }, country: { fr: 'France' } }, summary: { fr: 'Ingénieure logiciel, spécialisée en données.' } }, { id: 'cv1', name: 'fr', locale: 'fr', templateId: 'clean-1', preset: 'custom', sections: [{ id: 'summary', kind: 'summary', visible: true, order: 0 }] }, 'Latin accents, Tier 2 LTR with no catalog.');
for (const [name, doc] of Object.entries(cases)) {
  const note = doc._note; delete doc._note;
  fs.writeFileSync(path.join(here, 'cases', name + '.json'), JSON.stringify({ ...doc }, null, 1));
  const r = resolve(doc, doc.cvs[0].id);
  fs.writeFileSync(path.join(here, 'expected', name + '.resolved.json'), JSON.stringify(r, null, 1));
  fs.writeFileSync(path.join(here, 'expected', name + '.lines.json'), JSON.stringify({ note, lines: expectedLines(r) }, null, 1));
  console.log(name, 'warnings:', r.warnings.map(w => w.code + ':' + w.path).join(',') || '-');
}
