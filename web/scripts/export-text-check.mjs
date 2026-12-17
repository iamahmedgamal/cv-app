// The Word and PDF exports say what the document's own language says: dates in that language, an open-ended job in
// that language, separators that belong to that alphabet, and no empty heading or empty bullet in the file.
//   node scripts/export-text-check.mjs
import { docxBytes } from '../src/studio.js';

const OPEN_AR = 'حتى الآن', OPEN_EN = 'Present';
const profile = {
  personal: { fullName: { en: 'Samira Hassan', ar: 'سميرة حسن' }, headline: { en: 'Accountant', ar: 'محاسبة' },
    email: 'samira@example.com', phone: '+20 100 000 0000', city: { en: 'Cairo', ar: 'القاهرة' }, country: { en: 'Egypt', ar: 'مصر' } },
  summary: { en: 'Accountant with six years of audit work.', ar: 'محاسبة بخبرة ست سنوات في المراجعة.' },
  experience: [
    { title: { en: 'Senior Accountant', ar: 'محاسبة أولى' }, company: { en: 'Delta Audit', ar: 'شركة دلتا' },
      start: '2019-01', end: 'present', bullets: [{ text: { en: 'Closed the annual books.', ar: 'أغلقت الدفاتر.' } }, { text: { en: '', ar: '' } }] },
    { title: { en: 'Accountant', ar: 'محاسبة' }, company: { en: 'Nile Office', ar: 'مكتب النيل' },
      start: '2016-03', end: '2018-12', bullets: [{ text: { en: 'Filed tax returns.', ar: 'أعددت الإقرارات.' } }] },
  ],
  education: [{ degree: { en: 'BSc Commerce', ar: 'بكالوريوس تجارة' }, school: { en: 'Cairo University', ar: 'جامعة القاهرة' }, start: '2012', end: '2016' }],
  skills: [{ name: { en: 'Excel', ar: 'Excel' } }, { name: { en: 'SAP', ar: 'SAP' } }, { name: { en: 'Reporting', ar: 'التقارير' } }],
  languages: [{ name: { en: 'Arabic', ar: 'العربية' }, level: 'native' }, { name: { en: 'English', ar: 'الإنجليزية' }, level: 'advanced' }],
  courses: [],
};
const sections = ['summary', 'experience', 'education', 'skills', 'languages', 'courses']
  .map((kind, i) => ({ id: kind, kind, visible: true, order: i }));
const HEADINGS = new Set(['Summary', 'Experience', 'Education', 'Skills', 'Languages', 'Courses',
  'الملخص', 'الخبرة', 'التعليم', 'المهارات', 'اللغات', 'الدورات']);

function paragraphs(bytes) {
  // read word/document.xml straight out of the zip: the text a reader sees, in order
  const buf = Buffer.from(bytes); let at = 0; let xml = '';
  while (at < buf.length - 4) {
    if (buf.readUInt32LE(at) !== 0x04034b50) { at++; continue; }
    const method = buf.readUInt16LE(at + 8), size = buf.readUInt32LE(at + 18), nameLen = buf.readUInt16LE(at + 26), extra = buf.readUInt16LE(at + 28);
    const name = buf.subarray(at + 30, at + 30 + nameLen).toString('utf8');
    const data = buf.subarray(at + 30 + nameLen + extra, at + 30 + nameLen + extra + size);
    if (name === 'word/document.xml') { xml = method === 0 ? data.toString('utf8') : require('node:zlib').inflateRawSync(data).toString('utf8'); break; }
    at += 30 + nameLen + extra + size;
  }
  return [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map(m => ({
    text: [...m[0].matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map(t => t[1]).join('').trim(),
    heading: /w:spacing w:before="240"/.test(m[0]),
  }));
}

const fails = [];
const check = (name, ok, detail) => { if (!ok) fails.push(`${name}${detail ? ': ' + detail : ''}`); };

for (const locale of ['ar', 'en']) {
  const cv = { locale, sections, profile };
  const paras = paragraphs(docxBytes({ profile }, cv));
  const all = paras.map(p => p.text).join('\n');
  const L = locale === 'ar' ? 'AR' : 'EN';

  check(`${L} no ISO month anywhere`, !/\b\d{4}-\d{2}\b/.test(all), (all.match(/\b\d{4}-\d{2}\b/) || [])[0]);
  check(`${L} no empty bullet paragraph`, !paras.some(p => /^•\s*$/.test(p.text)), JSON.stringify(paras.filter(p => /^•\s*$/.test(p.text)).map(p => p.text)));
  const emptyHeading = paras.findIndex((p, i) => HEADINGS.has(p.text) && (i === paras.length - 1 || HEADINGS.has(paras[i + 1].text) || paras[i + 1].heading));
  check(`${L} no heading with nothing under it`, emptyHeading === -1, emptyHeading === -1 ? '' : paras[emptyHeading].text);
  if (locale === 'ar') {
    check('AR open date is Arabic', all.includes(OPEN_AR) && !/\bpresent\b/i.test(all), all.split('\n').find(l => /present/i.test(l)) || 'no حتى الآن');
    check('AR skills separator is the Arabic comma', /Excel،\s*SAP/.test(all), all.split('\n').find(l => /Excel/.test(l)));
    check('AR proficiency is Arabic', !/\bnative\b|\badvanced\b/i.test(all), all.split('\n').find(l => /native|advanced/i.test(l)));
  } else {
    check('EN open date is Present', all.includes(OPEN_EN) && !all.includes(OPEN_AR), all.split('\n').find(l => /present|حتى/i.test(l)));
    check('EN never uses the Arabic comma', !all.includes('،'), all.split('\n').find(l => l.includes('،')));
    check('EN dates read Jan 2019, not 2019-01', /\bJan 2019\b/.test(all), all.split('\n').find(l => /2019/.test(l)));
  }
}

if (fails.length) { console.error(`FAIL ${fails.length} rule(s):`); for (const f of fails) console.error('  - ' + f); process.exit(1); }
console.log('PASS: Word export in both languages — dates localised, open date localised, separators localised, no empty heading, no empty bullet');
