// Text lines from an uploaded CV -> the profile fields the editor holds.
//
// Pure: no DOM, no PDF library, no network. The caller turns a PDF or a .docx into lines (see pdftext.js and
// docxtext.js) and this file decides what each line is. Everything it returns is a *candidate*: the review screen
// shows each value with the line it came from, and the person keeps or drops it. Nothing is written to the document
// here, because a field that was guessed wrong and silently applied is worse than a field that was not found.
//
// A line is { text, size?, y?, x0?, x1?, page? }. Only `text` is required; size (font height in pt) is used to pick
// the name when a PDF gives it, and y/x are only used by the extractors to build the lines in the first place.

export const FIELD_LABELS = {
  fullName: 'name', headline: 'headline', email: 'email', phone: 'phone', city: 'city', country: 'country',
  link: 'link', birthDate: 'birthDate', nationality: 'nationality', summary: 'summary',
  experience: 'experience', education: 'education', skills: 'skills', languages: 'languages', courses: 'courses',
};

// Section headings, lowercased and stripped of punctuation. A CV that uses a heading not listed here is reported as a
// skipped section with its line, not folded into the wrong section.
const HEADINGS = [
  ['summary', ['summary', 'professional summary', 'profile', 'about', 'about me', 'objective', 'career objective', 'personal statement',
    'نبذة', 'نبذة مهنية', 'ملخص', 'الملخص', 'ملخص مهني', 'الهدف الوظيفي', 'هدف وظيفي', 'عني', 'عنّي', 'الملف الشخصي']],
  // Real CVs name this section by the kind of work it holds: research, teaching, clinical, volunteer, leadership,
  // projects. Every one of those is a list of jobs with dates, so they belong in experience. A CV whose section is
  // called RESEARCH EXPERIENCE used to lose all of it to the "lines we could not place" list.
  ['experience', ['experience', 'work experience', 'professional experience', 'employment', 'employment history', 'work history', 'career history',
    'research experience', 'teaching experience', 'clinical experience', 'relevant experience', 'professional background',
    'internship', 'internships', 'internship experience', 'volunteer experience', 'volunteer work', 'volunteering',
    'leadership experience', 'leadership activities', 'activities', 'extracurricular activities', 'projects', 'academic projects',
    'field experience', 'practicum', 'professional training',
    'الخبرة', 'الخبرات', 'الخبرة العملية', 'الخبرات العملية', 'المسار الوظيفي', 'الخبرة المهنية', 'تاريخ العمل',
    'الخبرة البحثية', 'الخبرات البحثية', 'الخبرة التدريسية', 'الخبرة التطوعية', 'الأعمال التطوعية', 'المشاريع', 'الأنشطة',
    'الأنشطة الطلابية', 'التدريب العملي', 'الخبرة الميدانية']],
  ['education', ['education', 'academic background', 'qualifications', 'education and training', 'academic qualifications',
    'التعليم', 'التعليم والمؤهلات', 'المؤهل', 'المؤهلات', 'المؤهلات العلمية', 'الدراسة', 'التعليم والتأهيل']],
  ['skills', ['top skills', 'skills', 'key skills', 'technical skills', 'core skills', 'skills and abilities', 'competencies', 'expertise',
    'المهارات', 'المهارات الأساسية', 'المهارات التقنية', 'الكفاءات', 'القدرات']],
  ['languages', ['languages', 'language skills', 'اللغات', 'اللغة']],
  ['courses', ['courses', 'certifications', 'certificates', 'training', 'courses and certifications', 'professional development', 'licences', 'licenses',
    'الدورات', 'الدورات التدريبية', 'الشهادات', 'الشهادات والدورات', 'التدريب', 'الرخص']],
  ['contact', ['contact', 'contact info', 'بيانات التواصل']],
  ['personal', ['personal details', 'personal information', 'personal data', 'البيانات الشخصية', 'المعلومات الشخصية', 'بيانات شخصية']],
];

const LEVELS = {
  native: ['native', 'mother tongue', 'اللغة الأم', 'لغة أم', 'الأم'],
  fluent: ['fluent', 'full professional', 'بطلاقة', 'طلاقة', 'إجادة تامة'],
  advanced: ['advanced', 'professional working', 'متقدم', 'متقدمة', 'جيد جدا', 'جيد جدًا'],
  intermediate: ['intermediate', 'limited working', 'متوسط', 'متوسطة'],
  basic: ['basic', 'elementary', 'beginner', 'مبتدئ', 'أساسيات', 'ضعيف'],
};

const MARITAL = {
  single: ['single', 'أعزب', 'عازب'],
  married: ['married', 'متزوج', 'متزوجة'],
  divorced: ['divorced', 'مطلق', 'مطلقة'],
  widowed: ['widowed', 'أرمل', 'أرملة'],
};

const MILITARY = {
  completed: ['completed', 'finished', 'أدى الخدمة', 'تمت الخدمة', 'أنهى الخدمة', 'خدمة مؤداة'],
  postponed: ['postponed', 'deferred', 'مؤجل', 'مؤجلة', 'تأجيل'],
  exempt: ['exempt', 'exemption', 'معفى', 'معفاة', 'إعفاء'],
};

// ---------------------------------------------------------------- text cleaning

// Bidi marks, zero-width joiners and the extractor's own decorations: none of them belong in a field value, and they
// make an Arabic line compare unequal to the same line typed by hand.
export function clean(s) {
  return String(s || '')
    // A combining mark belongs to the letter before it. An engine that gives the mark its own advance makes "حسابًا"
    // come back as "حسا ًيبا", and no field in a CV should ever contain that space.
    .replace(/([\u0621-\u064A])\s+([\u064B-\u065F\u0670])/g, '$1$2')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

const isArabicChar = (c) => {
  const n = c.codePointAt(0);
  return (n >= 0x0600 && n <= 0x06FF) || (n >= 0xFB50 && n <= 0xFDFF) || (n >= 0xFE70 && n <= 0xFEFF);
};
export const arabicCount = (s) => [...s].filter(isArabicChar).length;
export const latinCount = (s) => [...s].filter(c => /[A-Za-z0-9]/.test(c)).length;
export const looksArabic = (s) => arabicCount(s) > latinCount(s);

// pdf.js walks a page left to right, so an Arabic line arrives in visual order: "أحمد جمال" comes back as "جمال أحمد"
// and "مدير حساب Key Account Manager" as "Key Account Manager حساب مدير". Arabic words are each intact; only their
// sequence is mirrored. A Latin run inside the line is different: it renders left to right as a unit, so its own word
// order survives ("Key Account Manager" stays in that order, "+20 100 123 4567" stays a phone).
//
// So the repair reverses the sequence of *units*, where a unit is one non-Latin token or a whole Latin run, and leaves
// the inside of a Latin run alone. Reversing every token instead would turn "C++ and SQL" into "SQL and C++" and
// break the phone number apart.
export function repairRtlLine(s) {
  if (!looksArabic(s)) return s;
  const tokens = s.split(' ');
  const isLatin = (t) => /[A-Za-z0-9]/.test(t);
  const units = [];
  for (let i = 0; i < tokens.length;) {
    if (!isLatin(tokens[i])) { units.push([tokens[i++]]); continue; }
    let j = i;
    while (j < tokens.length && isLatin(tokens[j])) j++;
    units.push(tokens.slice(i, j));
    i = j;
  }
  units.reverse();
  return units.flat().join(' ');
}

// ---------------------------------------------------------------- detectors
const EMAIL = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const URL = /((https?:\/\/)?(www\.)?(linkedin\.com|github\.com|gitlab\.com|behance\.net|dribbble\.com|medium\.com|x\.com|twitter\.com)\/[^\s,;|]+)|((https?:\/\/)[^\s,;|]+)/i;
// A phone number: 8 to 15 digits, allowing spaces, dashes, dots, parentheses and one leading plus. Anchored on a run so
// a year range ("2019 - 2021") and a date ("01/2022") are not read as a phone.
const PHONE = /(\(?\+?\d[\d\s().-]{6,18}\d\)?)/;
const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};
const AR_MONTHS = {
  'يناير': 1, 'فبراير': 2, 'مارس': 3, 'أبريل': 4, 'ابريل': 4, 'مايو': 5, 'يونيو': 6, 'يوليو': 7,
  'أغسطس': 8, 'اغسطس': 8, 'سبتمبر': 9, 'أكتوبر': 10, 'اكتوبر': 10, 'نوفمبر': 11, 'ديسمبر': 12,
};
const PRESENT = ['present', 'now', 'current', 'date', 'until now', 'till now', 'الآن', 'الان', 'حتى الآن', 'حتي الان', 'حاليا', 'حاليًا', 'تاريخ الحاضر'];

const pad2 = (n) => String(n).padStart(2, '0');
// A CV can print its dates in Arabic-Indic digits (٢٠٢٢). The date helpers only understand ASCII ones, so a range
// written that way was not recognised as a range at all and the whole line became a job title.
const toAsciiDigits = (t) => String(t).replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, c => String(c.charCodeAt(0) - 0x06F0));

// "Jan 2022", "01/2022", "2022-01", "2022", "يناير 2022", "2022" -> "YYYY-MM" (or "YYYY" when only the year is known,
// which the editor stores as January of that year and the review screen shows as the year).
export function parseMonth(text) {
  const s = toAsciiDigits(clean(text)).toLowerCase();
  let m = s.match(/(\d{4})[-/.](\d{1,2})(?!\d)/);
  if (m) { const mo = Number(m[2]); if (mo >= 1 && mo <= 12) return `${m[1]}-${pad2(mo)}`; }
  m = s.match(/(\d{1,2})[-/.](\d{4})/);
  if (m) { const mo = Number(m[1]); if (mo >= 1 && mo <= 12) return `${m[2]}-${pad2(mo)}`; }
  const en = s.match(/\b([a-z]{3,9})\.?\s*(\d{4})\b/);
  if (en && MONTHS[en[1]]) return `${en[2]}-${pad2(MONTHS[en[1]])}`;
  const ar = s.match(/([\u0600-\u06FF]+)\s*(\d{4})/);
  if (ar && AR_MONTHS[ar[1]]) return `${ar[2]}-${pad2(AR_MONTHS[ar[1]])}`;
  m = s.match(/(?:^|[^\d])(\d{4})(?!\d)/);
  if (m) return m[1];
  return '';
}

// The date range on an entry line, in either script, with the separator the CV used.
const RANGE_SEP = /\s*(?:–|—|-|−|to|until|till|إلى|الي|حتى|حتي)\s*/i;
export function parseRange(line) {
  const s = toAsciiDigits(clean(line));
  if (!/\d{4}/.test(s)) return null;
  const parts = s.split(RANGE_SEP);
  if (parts.length < 2) return null;
  const start = parseMonth(parts[0]);
  const endRaw = parts.slice(1).join(' ');
  const end = PRESENT.some(p => endRaw.toLowerCase().includes(p)) ? 'present' : parseMonth(endRaw);
  if (!start || !end) return null;
  // An Arabic line reaches the text layer with its two dates in the opposite order ("2022 – 2018" for what the
  // page prints as 2018–2022). A range that ends before it starts is that, not a job that ran backwards.
  if (end !== 'present' && start > end) return { start: end, end: start };
  return { start, end };
}

// A single-line entry prints its title and its dates on one line, and the tab between them can arrive as a space, so the
// title keeps the month and year unless they are taken out of it: "Marketing Specialist Feb 2021" is not a job title.
// A title taken off a date line keeps the month it was printed against: "مدير حساب 2 يناير 2011" leaves "يناير" behind
// once the year is gone, and "Marketing Specialist Feb 2021" leaves "Feb".
const MONTH_TAIL = /\s+(?:يناير|فبراير|مارس|أبريل|ابريل|إبريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?$/i;
const stripTrailingDate = (s) => clean(String(s || '')
  .replace(/[\s,|·–—-]*(?:\d{1,2}[./-]\d{4}|(?:[A-Za-z]{3,9}\.?\s*)?\d{4})\s*$/, '')
  .replace(/[\s,|·–—-]+$/, ''));

const bulletRe = /^\s*(?:[•·▪◦‣∙*+\-–—]|\u2022)\s*/;
const numberedRe = /^\s*\d{1,2}[.)]\s+/;
// The page footer prints between entries and arrives as a line of the text: "صفحة 1 من 4", "Page 1 of 4". Read as a
// header it opened a job whose title was the footer, so it is dropped wherever it lands.
const PAGE_NO = /(?:^|\s)(?:page|صفحة)\s*\d+\s*(?:of|من|\/)\s*\d+(?:\s|$)|^\s*\d+\s*\/\s*\d+\s*$/i;

const stripHeading = (s) => clean(s)
  .toLowerCase()
  .replace(/[’'`]/g, '')
  .replace(/\s*&\s*/g, ' and ')
  .replace(/[:：.،,؛;\-–—_*#|]+$/g, '')
  .replace(/^[•·▪◦‣∙*+\-–—\s]+/, '')
  .replace(/\s+/g, ' ')
  .trim();

function headingKind(text) {
  const k = stripHeading(text);
  if (!k || k.length > 42) return null;
  for (const [kind, names] of HEADINGS) if (names.includes(k)) return kind;
  // A heading whose words arrived in the wrong order (an extractor that mirrors a two-word Arabic heading) still names
  // the section: compare the words as a set before giving up on the line.
  const key = k.split(' ').sort().join(' ');
  for (const [kind, names] of HEADINGS) for (const n of names) if (n.split(' ').sort().join(' ') === key) return kind;
  // A CV that joins two sections on one line ("SKILLS & CERTIFICATIONS", "EDUCATION, TRAINING") names both of them.
  // When every part is a heading we already know, the line belongs to the first one; unrecognised, the whole section
  // used to be swallowed by the section above it.
  for (const sep of [' and ', ',', '/', ' · ']) {
    const parts = k.split(sep).map(p => p.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const kinds = parts.map(p => HEADINGS.find(([, names]) => names.includes(p)));
    if (kinds.every(Boolean)) return kinds[0][0];
  }
  return null;
}

// Some PDFs carry no readable text layer at all: a CV saved from an old Word or a legacy Arabic font keeps its
// glyphs in the Presentation Forms block (U+FB50-FDFF, U+FE70-FEFF) and hands over runs like "¢SƒG" beside them. Read
// as a CV that becomes two rows of symbols presented as a name and a job title. The share of Arabic characters sitting
// in those blocks is the measure: a modern export writes none of them, and a legacy one is mostly them.
export const UNREADABLE_PRESENTATION_SHARE = 0.3;
const PRESENTATION_FORM = /[\uFB50-\uFDFF\uFE70-\uFEFF]/u;
const ANY_ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/u;
export function textLayerUnreadable(lines) {
  const all = lines.map(l => l.text).join(' ');
  const arabic = [...all].filter(c => ANY_ARABIC.test(c));
  if (!arabic.length) return { unreadable: false, share: 0, arabic: 0 };
  const presented = arabic.filter(c => PRESENTATION_FORM.test(c)).length;
  const share = presented / arabic.length;
  return { unreadable: share > UNREADABLE_PRESENTATION_SHARE, share, arabic: arabic.length };
}

// ---------------------------------------------------------------- the parser

/**
 * @param {{text:string,size?:number}[]} rawLines
 * @param {{locale?:string}} [opts]
 * @returns {{
 *   locale:'ar'|'en', profile:object, fields:{path:string,label:string,value:any,source:string,confidence:number}[],
 *   skipped:{line:string,count:number}[], counts:{lines:number,fields:number,low:number}
 * }}
 */
export function parseCv(rawLines, opts = {}) {
  const lines = rawLines
    .map(l => ({ text: clean(l.text), size: l.size || 0, hole: Boolean(l.hole) }))
    .filter(l => l.text.length > 0);

  // Nothing is read out of a text layer that is not text: the sheet says so and stops, instead of offering rows of
  // symbols for the person to tick.
  const quality = textLayerUnreadable(lines);
  if (quality.unreadable) {
    return {
      locale: 'ar', garbled: true, quality, profile: null, fields: [], skipped: [],
      counts: { lines: lines.length, fields: 0, low: 0 },
    };
  }

  const all = lines.map(l => l.text).join(' ');
  const locale = opts.locale || (arabicCount(all) > latinCount(all) * 0.35 ? 'ar' : 'en');
  const L = (v) => ({ [locale]: v });
  const profile = {
    personal: {
      fullName: L(''), headline: L(''), email: '', phone: '', city: L(''), country: L(''),
      links: [{ id: 'li', url: '' }], birthDate: '', nationality: L(''), maritalStatus: '', militaryStatus: '',
      drivingLicense: L(''),
    },
    summary: L(''),
    experience: [], education: [], skills: [], languages: [], courses: [],
  };
  const fields = [];
  // A line the extractor had to read across a hole is a line a letter may have fallen out of. Anything taken from such
  // a line is marked, so the review sheet asks the person to check it instead of presenting it as what the file said.
  const holed = new Set(lines.filter(l => l.hole).map(l => l.text));
  let sectionHoled = false;
  const add = (path, label, value, source, confidence = 1) => {
    if (value === '' || value === null || value === undefined) return;
    const certain = sectionHoled || holed.has(source) ? Math.min(confidence, 0.6) : confidence;
    fields.push({ path, label, value, source, confidence: certain });
  };

  // A LinkedIn "Save to PDF" export is not a CV layout: a sidebar (Contact / Top Skills / Languages /
  // Certifications) prints before the name, experience prints company-then-title with a duration, and
  // education prints school-then-degree. Reading it as a CV put "Contact" in as the person's name.
  // It is rewritten into canonical CV lines first, then read by the same parser and review sheet.
  if (isLinkedInExport(lines)) {
    const canonical = linkedInToCvLines(lines);
    if (canonical.length) return { ...parseCv(canonical.map(text => ({ text })), { locale }), source: 'linkedin' };
  }

  // ---- 1. the contact block: everything above the first recognised section heading.
  const firstHeading = lines.findIndex(l => headingKind(l.text));
  const headEnd = firstHeading === -1 ? Math.min(lines.length, 14) : firstHeading;
  const head = lines.slice(0, headEnd);
  const headText = head.map(l => l.text);

  for (const text of headText) {
    if (!profile.personal.email) {
      const m = text.match(EMAIL);
      if (m) { profile.personal.email = m[0]; add('personal.email', 'email', m[0], text); }
    }
    if (!profile.personal.links[0].url) {
      const m = text.match(URL);
      if (m && !(m[0] === profile.personal.email)) {
        const url = m[0].replace(/[.,;•·]+$/, '');
        profile.personal.links[0].url = url; add('personal.link', 'link', url, text);
      }
    }
    if (!profile.personal.phone) {
      const candidate = text.replace(EMAIL, ' ').replace(URL, ' ');
      const m = candidate.match(PHONE);
      if (m) {
        const digits = m[0].replace(/\D/g, '');
        // a year range and a postal code are the two shapes that survive the digit test, so they are excluded by size
        if (digits.length >= 8 && digits.length <= 15) {
          const phone = m[0].trim().replace(/\s+/g, ' ');
          profile.personal.phone = phone; add('personal.phone', 'phone', phone, text);
        }
      }
    }
    const dob = text.match(/(?:born|birth|date of birth|الميلاد|مولود)[^\d]{0,12}(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{1,2}-\d{1,2})/i);
    if (dob && !profile.personal.birthDate) {
      profile.personal.birthDate = toIsoDate(dob[1]); add('personal.birthDate', 'birthDate', profile.personal.birthDate, text, 0.8);
    }
    const marital = matchWord(text, MARITAL);
    if (marital && !profile.personal.maritalStatus) { profile.personal.maritalStatus = marital; add('personal.maritalStatus', 'maritalStatus', marital, text, 0.9); }
    const mil = matchWord(text, MILITARY);
    if (mil && !profile.personal.militaryStatus) { profile.personal.militaryStatus = mil; add('personal.militaryStatus', 'militaryStatus', mil, text, 0.9); }
    const nat = text.match(/(?:nationality|الجنسية)\s*[:：]?\s*([^\s|•·,;]{2,20})/i);
    if (nat && !profile.personal.nationality[locale]) {
      const v = clean(nat[1]); profile.personal.nationality[locale] = v; add('personal.nationality', 'nationality', v, text, 0.8);
    }
  }

  // The name: the largest text in the header when the extractor reports font size, else the first line that is not a
  // contact line and reads like a name (2 to 5 words, no digits, no punctuation that belongs to an address).
  // "Curriculum Vitae" is the name of the document, not of the person. Taken as the name it also pushed the real
  // name down into the headline, so the CV printed a title where the person belongs.
  const DOC_TITLE = /^(?:curriculum\s+vitae|curriculum\s+vitæ|resume|resumé|cv|my\s+cv|السيرة\s+الذاتية|سيرة\s+ذاتية|السيره\s+الذاتيه)$/i;
  const contactOnly = (t) => EMAIL.test(t) || (URL.test(t) && t.length < 90) || /^[\d\s+().-]+$/.test(t);
  const nameCandidates = head.filter(l => !contactOnly(l.text) && !headingKind(l.text) && !DOC_TITLE.test(l.text.trim())
    && !/[0-9]/.test(l.text) && l.text.length <= 60 && l.text.split(' ').length <= 6);
  const sized = nameCandidates.filter(l => l.size > 0);
  const nameLine = (sized.length ? sized.reduce((a, b) => (b.size > a.size ? b : a)) : nameCandidates[0]) || null;
  if (nameLine) {
    profile.personal.fullName[locale] = nameLine.text;
    add('personal.fullName', 'name', nameLine.text, nameLine.text, sized.length ? 0.95 : 0.8);
    // The headline is the next non-contact line in the header, if there is one before the first section. A postal
    // address is not a headline: "100 Main Street - Dahlonega, GA 30533" sits right under the name on a real CV and
    // would otherwise become the job title the person has to delete on every import.
    const looksLikeAddress = (s) => /\d/.test(s) && (/,\s*\S/.test(s) || /\b\d{4,6}\b/.test(s) || /^\s*\d+\s+\S/.test(s));
    const idx = head.indexOf(nameLine);
    for (let i = idx + 1; i < head.length; i++) {
      const t = head[i].text;
      if (contactOnly(t) || headingKind(t) || t.length > 90 || looksLikeAddress(t)) continue;
      if (sized.length && head[i].size && head[i].size >= nameLine.size) continue;
      profile.personal.headline[locale] = t;
      // A guess (the next header line), so it starts unticked in the review like the city/country pair.
      add('personal.headline', 'headline', t, t, 0.65);
      break;
    }
    // City and country: the last "City, Country" pair in the header, which is where both scripts put it.
    for (const t of headText) {
      // The city and country usually share a line with the email and the phone ("... | Giza, Egypt"), so the contact
      // details come out of the line before it is read as an address.
      const stripped = clean(t.replace(EMAIL, ' ').replace(URL, ' ').replace(PHONE, ' ').replace(/[|•·]+/g, ' '));
      if (stripped.length < 4) continue;
      const pair = stripped.match(/([^\s|•·,;:：]{2,24})\s*[,،]\s*[•·|]?\s*([^\s|•·,;:：]{2,24})/);
      if (pair && !/\d/.test(pair[1] + pair[2])) {
        const city = clean(pair[1]); const country = clean(pair[2]);
        if (!profile.personal.city[locale]) { profile.personal.city[locale] = city; add('personal.city', 'city', city, t, 0.6); }
        if (!profile.personal.country[locale]) { profile.personal.country[locale] = country; add('personal.country', 'country', country, t, 0.6); }
        break;
      }
    }
  }

  // ---- 2. sections, in the order they appear.
  const sections = [];
  lines.forEach((l, i) => {
    const kind = headingKind(l.text);
    if (kind && !sections.some(s => s.kind === kind && s.start === i)) sections.push({ kind, start: i, head: l.text });
  });
  sections.forEach((s, i) => { s.end = i + 1 < sections.length ? sections[i + 1].start : lines.length; s.body = lines.slice(s.start + 1, s.end); });

  const skipped = [];
  const orgOnlyTitles = [];
  // A page footer is not content. Left in, "أحمد جمال صفحة 4 من 4" becomes a second course and a page number becomes
  // a job. The pattern is the one a printed page carries, in either language.
  const isFooter = (t) => /صفحة\s*\d+\s*من\s*\d+|page\s+\d+\s+(of|\/)\s*\d+/i.test(t);
  for (const s of sections) {
    const body = s.body.filter(l => l.text.length > 0 && !isFooter(l.text));
    sectionHoled = body.some(l => l.hole);
    if (!body.length) continue;
    if (s.kind === 'summary') {
      const text = joinLines(body.map(b => b.text));
      if (text) { profile.summary[locale] = text; add('summary', 'summary', text, body[0].text, 0.85); }
    } else if (s.kind === 'experience' || s.kind === 'education') {
      const parsed = s.kind === 'experience' ? parseExperience(body, locale) : parseEducation(body, locale);
      if (parsed.items.length) {
        (s.kind === 'experience' ? profile.experience : profile.education).push(...parsed.items);
        add(s.kind, s.kind, parsed.items.length, `${parsed.items.length} ${s.kind === 'experience' ? 'entries' : 'entries'}`, parsed.confidence);
      }
      if (parsed.orgOnly && parsed.orgOnly.length) orgOnlyTitles.push(...parsed.orgOnly);
      if (parsed.leftovers.length) skipped.push({ line: parsed.leftovers[0], count: parsed.leftovers.length });
    } else if (s.kind === 'skills') {
      const items = splitSkills(body.map(b => b.text));
      if (items.length) { profile.skills.push(...items.map(name => ({ id: `s${profile.skills.length}`, name: { und: name } }))); add('skills', 'skills', items, body[0].text, 0.85); }
    } else if (s.kind === 'languages') {
      const items = parseLanguages(body.map(b => b.text), locale);
      if (items.length) { profile.languages.push(...items); add('languages', 'languages', items.map(i => i.name[locale]), body[0].text, 0.85); }
    } else if (s.kind === 'courses') {
      const items = parseCourses(body, locale);
      if (items.length) { profile.courses.push(...items); add('courses', 'courses', items.length, body[0].text, 0.8); }
    } else if (s.kind === 'contact') {
      for (const l of body) {
        const em = l.text.match(EMAIL); if (em && !profile.personal.email) { profile.personal.email = em[0]; add('personal.email', 'email', em[0], l.text); }
        const ur = l.text.match(URL); if (ur && !profile.personal.links[0].url) { const url = ur[0].replace(/[.,;•·]+$/, ''); profile.personal.links[0].url = url; add('personal.link', 'link', url, l.text); }
        const ph = l.text.replace(EMAIL, ' ').replace(URL, ' ').match(PHONE);
        if (ph && !profile.personal.phone && ph[0].replace(/\D/g, '').length >= 8) { profile.personal.phone = ph[0].trim(); add('personal.phone', 'phone', profile.personal.phone, l.text); }
      }
    } else if (s.kind === 'personal') {
      // A "Personal details" block is a list of label: value lines; anything not already filled is offered here.
      for (const l of body) {
        const m = l.text.match(/^([^:：]{2,28})[:：]\s*(.+)$/);
        if (!m) { skipped.push({ line: l.text, count: 1 }); continue; }
        const label = stripHeading(m[1]); const value = clean(m[2]);
        const map = { nationality: 'nationality', 'الجنسية': 'nationality', 'date of birth': 'birthDate', 'تاريخ الميلاد': 'birthDate',
          'marital status': 'maritalStatus', 'الحالة الاجتماعية': 'maritalStatus', 'military status': 'militaryStatus', 'الخدمة العسكرية': 'militaryStatus',
          address: 'city', 'العنوان': 'city', city: 'city', 'المدينة': 'city', country: 'country', 'البلد': 'country',
          'driving licence': 'drivingLicense', 'driving license': 'drivingLicense', 'رخصة القيادة': 'drivingLicense' };
        const target = map[label];
        if (!target) { skipped.push({ line: l.text, count: 1 }); continue; }
        if (target === 'birthDate') { const iso = toIsoDate(value); if (iso && !profile.personal.birthDate) { profile.personal.birthDate = iso; add('personal.birthDate', 'birthDate', iso, l.text, 0.8); } continue; }
        if (target === 'maritalStatus') { const v = matchWord(value, MARITAL); if (v) { profile.personal.maritalStatus = v; add('personal.maritalStatus', 'maritalStatus', v, l.text, 0.8); } continue; }
        if (target === 'militaryStatus') { const v = matchWord(value, MILITARY); if (v) { profile.personal.militaryStatus = v; add('personal.militaryStatus', 'militaryStatus', v, l.text, 0.8); } continue; }
        if (profile.personal[target] && typeof profile.personal[target] === 'object') {
          if (!profile.personal[target][locale]) { profile.personal[target][locale] = value; add(`personal.${target}`, target, value, l.text, 0.8); }
        }
      }
    }
  }

  // One row per section, not one row per heading. A real CV prints EXPERIENCE, LEADERSHIP ACTIVITIES and VOLUNTEER
  // EXPERIENCE as three headings over one list of jobs; each heading added its own row showing the whole list, so
  // ticking all three added every job three times.
  const SECTION_PATHS = ['experience', 'education', 'skills', 'languages', 'courses'];
  const seenSection = new Map();
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    if (!SECTION_PATHS.includes(f.path)) continue;
    if (seenSection.has(f.path)) {
      const first = seenSection.get(f.path);
      first.confidence = Math.min(first.confidence, f.confidence);
      first.value = profile[f.path].length;
      fields.splice(i, 1);
      i--;
      continue;
    }
    seenSection.set(f.path, f);
    f.value = profile[f.path].length;
  }
  // A real CV sometimes prints an organisation where a job title belongs, with the dates beside it and no role
  // written at all ("Children's Hospitals    May 2020 - July 2020"). The import keeps what the file says; the sheet
  // says out loud that the line it read is an organisation, so the person can type the role instead of finding a
  // company name sitting where their job title should be.
  const expField = fields.find(f => f.path === 'experience');
  if (expField && orgOnlyTitles.length) {
    const names = orgOnlyTitles;
    // The row keeps its confidence, so it still arrives ticked: the entries are right, one of them is missing its
    // role. The sheet marks it for review instead of quietly dropping the section.
    expField.note = {
      ar: `بند بلا مسمى وظيفي: «${names.join('»، «')}» — الموجود في الملف اسم مؤسسة. اكتب المسمى الوظيفي بعد الإضافة أو اتركه كما هو.`,
      en: `No job title in the file for "${names.join('", "')}" — that is the organisation name. Add the role after importing, or leave it as it is.`,
    };
  }

  // A file that carries no name arrives as a CV with a nameless head, and the person finds out when the PDF has a blank
  // line where their name belongs. The sheet says it instead.
  const noName = !(profile.personal.fullName && String(profile.personal.fullName[locale] || '').trim());

  // Any header line that belonged to no section and was not the name or a contact detail is reported, not guessed at.
  const claimed = new Set([nameLine && nameLine.text]);
  for (const f of fields) if (f.source) claimed.add(f.source);
  for (const l of head) {
    if (claimed.has(l.text) || headingKind(l.text) || l.text.length < 3) continue;
    if (EMAIL.test(l.text) || URL.test(l.text) || /^[\d\s+().-]+$/.test(l.text)) continue;
    skipped.push({ line: l.text, count: 1 });
  }

  const low = fields.filter(f => f.confidence < 0.7).length;
  return { locale, source: 'cv', noName, profile, fields, skipped, counts: { lines: lines.length, fields: fields.length, low } };
}

// ---------------------------------------------------------------- LinkedIn "Save to PDF" export
// Sign-in with LinkedIn (OIDC) returns only the lite profile — id, name, picture, email — so it can
// never fill a CV. The file a member exports themselves (Profile -> More -> Save to PDF) carries the
// whole profile, and it is read on-device like every other import. See docs/LINKEDIN-AND-PRO.md.

export function isLinkedInExport(lines) {
  const texts = lines.map(l => clean(l.text).toLowerCase());
  const hasTopSkills = texts.includes('top skills');
  const hasContact = texts.includes('contact');
  const hasLinkedInUrl = texts.some(t => /linkedin\.com\/in\//.test(t));
  return hasTopSkills || (hasContact && hasLinkedInUrl);
}

const DURATION_LINE = /^\d+\s*(years?|yrs?|months?|mos?)(\s+\d+\s*(months?|mos?))?$/i;
const isLocationLine = (t) => t.length <= 45 && /,/.test(t) && !/[.!?]$/.test(t) && !/\d{4}/.test(t);

// "2022-01" cannot go on a canonical date line: the range splitter reads its hyphen as the range
// separator and the month is lost. Month names survive.
function linkedInRangeLine(range) {
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmt = (v) => { const m = String(v).match(/^(\d{4})-(\d{2})$/); return m ? `${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}` : v; };
  return `${fmt(range.start)} – ${range.end === 'present' ? 'Present' : fmt(range.end)}`;
}

function linkedInToCvLines(lines) {
  const texts = lines.map(l => l.text);
  // Sections in print order; lines before the first heading are the main header when the extractor
  // read the main column first.
  const heads = [];
  texts.forEach((t, i) => { const kind = headingKind(t); if (kind) heads.push({ kind, start: i }); });
  if (!heads.length) return [];
  const sections = heads.map((h, i) => ({
    kind: h.kind,
    body: texts.slice(h.start + 1, i + 1 < heads.length ? heads[i + 1].start : texts.length),
  }));
  const mainIdx = sections.findIndex(s => ['summary', 'experience', 'education'].includes(s.kind));
  const sidebar = mainIdx === -1 ? sections : sections.slice(0, mainIdx);
  const main = mainIdx === -1 ? [] : sections.slice(mainIdx);

  // The name/headline/location block: before the first heading, or the tail of the last sidebar
  // section (the sidebar prints first, so the main column's header lands inside it).
  let header = texts.slice(0, heads[0].start);
  if (!header.length && sidebar.length) {
    const last = sidebar[sidebar.length - 1];
    const take = last.body.length >= 3 && isLocationLine(last.body[last.body.length - 1]) ? 3 : 2;
    if (last.body.length > take) { header = last.body.slice(-take); last.body = last.body.slice(0, -take); }
  }
  const [name = '', headline = '', location = ''] = header;

  const contact = sidebar.filter(s => s.kind === 'contact').flatMap(s => s.body);
  const email = (contact.join(' ').match(EMAIL) || [''])[0];
  const url = ((contact.join(' ').match(URL) || [''])[0] || '').replace(/[.,;•·]+$/, '');
  const phoneMatch = contact.join(' ').replace(EMAIL, ' ').replace(URL, ' ').match(PHONE);
  const phone = phoneMatch && phoneMatch[0].replace(/\D/g, '').length >= 8 ? phoneMatch[0].trim() : '';

  const out = [];
  if (name) out.push(name);
  if (headline) out.push(headline);
  const contactLine = [email, phone, url, location].filter(Boolean).join(' | ');
  if (contactLine) out.push(contactLine);

  for (const s of main) {
    if (s.kind === 'summary') { out.push('Summary', ...s.body); }
    else if (s.kind === 'experience') { out.push('Experience', ...linkedInExperience(s.body)); }
    else if (s.kind === 'education') { out.push('Education', ...linkedInEducation(s.body)); }
  }
  const emit = (kind, title) => {
    const body = sidebar.filter(s => s.kind === kind).flatMap(s => s.body)
      .concat(main.filter(s => s.kind === kind).flatMap(s => s.body));
    if (body.length) out.push(title, ...body);
  };
  emit('skills', 'Skills');
  emit('languages', 'Languages');
  emit('courses', 'Certifications');
  return out.filter(Boolean);
}

// LinkedIn prints, per role: company (first role at that company only), an optional total-duration
// line, title, "Month YYYY - Month YYYY (duration)", location, then description lines. Canonical CV
// order is title, company, dates, location, bullets.
function linkedInExperience(body) {
  const dateIdx = body.map((t, i) => (parseRange(t) ? i : -1)).filter(i => i >= 0);
  if (!dateIdx.length) return body;
  const out = [];
  let company = '';
  dateIdx.forEach((di, n) => {
    const range = parseRange(body[di]);
    const beforeStart = n === 0 ? 0 : dateIdx[n - 1] + 1;
    const before = body.slice(beforeStart, di);
    // Lines after the previous role's dates: its location + description, then this role's header.
    // The header is the title, preceded by the company when the company changed (or a duration line).
    let prevTail = [];
    let headerLines = before;
    if (n > 0) {
      const durAt = before.findIndex(t => DURATION_LINE.test(t));
      if (durAt >= 1) { prevTail = before.slice(0, durAt - 1); headerLines = before.slice(durAt - 1); }
      else {
        // Title is last; a short non-sentence line before it is a new company, anything else is
        // the previous role's description.
        const titleAt = before.length - 1;
        const maybeCompany = before[titleAt - 1];
        const companyHere = maybeCompany && maybeCompany.length <= 45 && !/[.!?]$/.test(maybeCompany)
          && !bulletRe.test(maybeCompany) && maybeCompany !== company;
        const headerAt = companyHere ? titleAt - 1 : titleAt;
        prevTail = before.slice(0, headerAt);
        headerLines = before.slice(headerAt);
      }
      out.push(...descriptionLines(prevTail));
    }
    const cleaned = headerLines.filter(t => !DURATION_LINE.test(t));
    let title = '';
    if (cleaned.length >= 2) { company = cleaned[0]; title = cleaned[cleaned.length - 1]; }
    else if (cleaned.length === 1) { title = cleaned[0]; }
    // Dates first, with an en dash: the CV parser starts a new entry on a date line (a title line
    // after bullets would be read as a leftover), and a hyphen would split "2022-01" in two.
    out.push(linkedInRangeLine(range));
    if (title) out.push(title);
    if (company) out.push(company);
    if (n === dateIdx.length - 1) out.push(...descriptionLines(body.slice(di + 1)));
  });
  return out;
}

// After a role's dates LinkedIn prints the location, then the description. The location stays a
// plain line (the CV parser reads it as the entry location); description lines become bullets.
function descriptionLines(tail) {
  if (!tail.length) return [];
  const [first, ...rest] = tail;
  const lines = isLocationLine(first) ? [first, ...rest] : tail;
  return lines.map((t, i) => (i === 0 && isLocationLine(first) ? t : (bulletRe.test(t) ? t : `• ${t}`)));
}

// LinkedIn prints school first, then "Degree, Field · (YYYY - YYYY)". Canonical order is degree,
// school, dates.
function linkedInEducation(body) {
  const out = [];
  let pending = [];
  const flush = (range) => {
    if (!pending.length) return;
    const [school, ...rest] = pending;
    const degree = clean(rest.join(' ').replace(/·\s*\([^)]*\)\s*$/, '').replace(/\([^)]*\)\s*$/, ''));
    if (range) out.push(linkedInRangeLine(range));
    if (degree) out.push(degree);
    if (school) out.push(school);
    pending = [];
  };
  for (const t of body) {
    const range = parseRange(t);
    if (range && /\d{4}/.test(t) && (pending.length >= 1)) {
      // The degree may share the date line: "Bachelor of Commerce · (2012 - 2016)".
      const head = clean(t.split(RANGE_SEP)[0].replace(/[·(]\s*\d{4}\s*$/, '').replace(/[·(]\s*$/, ''));
      if (head && !/^\d{4}$/.test(head) && pending.length === 1) pending.push(head);
      flush(range);
    } else pending.push(t);
  }
  flush(null);
  return out;
}

// ---------------------------------------------------------------- section parsers

function joinLines(texts) {
  // A wrapped summary is joined with a space; a line that already ends a sentence keeps its stop.
  return clean(texts.join(' '));
}

function splitSkills(texts) {
  const out = [];
  for (const t of texts) {
    for (const part of t.split(/\s*[•·▪◦‣∙|,،;؛/]\s*|\s{2,}/)) {
      const v = clean(part).replace(/^[-–—*]\s*/, '');
      // A segment that ends in a colon is the label of a group ("Tools:", "Soft skills:"), not a skill. Reading it as
      // one added two skills that do not exist to every grouped skills line.
      if (/[:：]$/.test(v)) continue;
      if (v && v.length <= 40 && !/^\d+$/.test(v)) out.push(v);
    }
  }
  return [...new Set(out)];
}

function parseLanguages(texts, locale) {
  const out = [];
  for (const t of texts) {
    // Two languages can share a paragraph with nothing between them ("Arabic - NativeEnglish - Fluent"): a level word
    // followed directly by a capital letter is the boundary.
    const split = t.replace(/(Native|Fluent|Advanced|Intermediate|Basic)(?=[A-Z])/g, '$1 • ');
    for (const part of split.split(/\s*[•·▪◦‣∙|]\s*/)) {
      const v = clean(part);
      if (!v) continue;
      const level = matchWord(v, LEVELS);
      const name = clean(v.replace(/\([^)]*\)\s*$/, '').replace(/[:：–—-]\s*(native|fluent|advanced|intermediate|basic|full professional|professional working|limited working|mother tongue).*$/i, '')
        .replace(/(اللغة الأم|بطلاقة|طلاقة|متقدم|متوسط|مبتدئ|جيد جدا|جيد جدًا).*$/, '')
        .replace(/[:：–—-]\s*$/, ''));
      if (name && name.length <= 30) out.push({ id: `l${out.length}`, name: { [locale]: name }, level: level || '' });
    }
  }
  return out;
}

// A course entry is a name, a provider and a date, in any of the orders a CV prints them. The date is the anchor when
// there is one; a line that carries only a provider joins the entry above it instead of becoming an entry of its own.
function parseCourses(body, locale) {
  const out = [];
  let cur = null;
  const push = () => { if (cur && cur.name[locale]) out.push(cur); cur = null; };
  for (const l of body) {
    const t = clean(l.text);
    if (!t) continue;
    const range = parseRange(t);
    const date = range ? range.start : (parseMonth(t) && !/\d{1,2}[:/]\d{1,2}/.test(t) ? parseMonth(t) : '');
    const withoutDate = range
      ? clean(t.split(RANGE_SEP)[0])
      : clean(t.replace(/\b(?:19|20)\d{2}\b.*$/, ''));
    // The month word belongs to the date, not to the course: the render puts the month on the name's line and the year
    // on the next, so a trailing month left the course called "Negotiation Basics May".
    const MONTH_TAIL = /\s+(?:يناير|فبراير|مارس|أبريل|ابريل|إبريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?$/i;
    const name = clean(withoutDate.replace(bulletRe, '').replace(MONTH_TAIL, '').trim());
    if (cur && !date && (!name || cur.provider.und)) { push(); }
    if (!cur) cur = { id: `c${out.length}`, name: { [locale]: '' }, provider: { und: '' }, date: '' };
    if (!cur.name[locale] && name) { cur.name[locale] = name; cur.date = cur.date || date; continue; }
    if (!cur.provider.und && name) { cur.provider.und = name; cur.date = cur.date || date; continue; }
    if (date && !cur.date) { cur.date = date; continue; }
    push();
    cur = { id: `c${out.length}`, name: { [locale]: name || '' }, provider: { und: '' }, date };
  }
  push();
  return out;
}

// An entry is: a title line, optional company/location lines, then bullets. The date range is the anchor: it is the
// one part of an entry that has an unambiguous shape in both scripts. A block with no date range is kept as a title
// plus its bullets rather than dropped.
// A .docx keeps its list bullets as formatting, not as characters, so a description line arrives with no marker at
// all. Read as a title it becomes a job the person never had: a whole sentence as the job, the next line as the
// employer. Nothing in the file says "this is a bullet", so the text has to: prose ends in sentence punctuation, runs
// long, opens with the past participle or gerund a duty opens with, or carries several lower-case words in the middle
// the way a sentence does while a title and an organisation name do not.
const CONNECTOR = new Set(['of', 'the', 'and', 'for', 'at', 'in', 'on', 'to', 'by', 'with', 'a', 'an', 'de', 'da', 'du', 'la', 'le', 'el', 'al', 'y', 'e', 'bin', 'binti']);
function proseScore(t) {
  const words = t.split(/\s+/).filter(Boolean);
  const lower = words.slice(1).filter(w => {
    const bare = w.replace(/[^\p{L}&]/gu, '');
    return /^[a-z]/.test(bare) && !CONNECTOR.has(bare.toLowerCase());
  });
  let score = 0;
  if (/[.!?;؛]\s*$/.test(t)) score += 2;
  if (words.length >= 12) score += 2; else if (words.length >= 8) score += 1;
  if (lower.length >= 3) score += 2; else if (lower.length === 2 && words.length >= 6) score += 1;
  if (t.length >= 100) score += 1;
  if (words.length >= 4 && /^[A-Z][a-z]{2,}(?:ed|ing)\b/.test(t)) score += 2;
  return score;
}
const looksLikeProse = (t) => proseScore(t) >= 2;

// "Expected June 2027" is a date and nothing else. It is the graduation date of the education section, which Word
// sometimes lays out inside the experience column; read as an organisation it named the employer "Expected June 2027".
const DATE_WORDS = /\b(?:expected|expected graduation|graduation|graduated|anticipated|since|from|class of)\b/gi;
function loneDate(t) {
  if (!/\d{4}/.test(t)) return '';
  const rest = toAsciiDigits(clean(t)).replace(DATE_WORDS, ' ').replace(/[.,;|·–—-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/^(?:[A-Za-z]{3,9}\s+)?\d{4}$|^\d{1,2}[/.]\d{4}$|^\d{4}[/.]\d{1,2}$|^(?:[\u0600-\u06FF]+\s+)\d{4}$/.test(rest)) return '';
  return parseMonth(rest);
}

function parseExperience(body, locale) {
  const items = []; const leftovers = []; const orgOnly = []; let conf = 0.8;
  let cur = null;
  let titleFromDate = false;
  const push = () => {
    if (cur && (cur.title[locale] || cur.bullets.length)) {
      items.push(cur);
      // The title was printed on the date line and no employer followed it: the line the file gives is the
      // organisation ("Children's Hospitals    May 2020 - July 2020"), not the role.
      if (titleFromDate && !cur.company.und && cur.title[locale]) orgOnly.push(cur.title[locale]);
    }
    cur = null; titleFromDate = false;
  };
  const addBullet = (raw, continuation = false) => {
    if (!cur) { cur = blankExperience(locale); conf = Math.min(conf, 0.6); }
    const text = clean(raw);
    if (!text) return;
    // A sentence the extractor broke across two lines is one bullet, not two: the line above it stopped without
    // punctuation, so this line carries on rather than opening a new duty.
    const last = cur.bullets[cur.bullets.length - 1];
    if (continuation && last && !/[.!?;؛:]\s*$/.test(last.text[locale])) {
      last.text[locale] = clean(`${last.text[locale]} ${text}`);
      return;
    }
    cur.bullets.push({ id: `b${cur.bullets.length}`, text: { [locale]: text } });
  };
  // A line opens an entry when it is a plain header line and a date follows within the next few lines. Without that
  // look-ahead the tail of a wrapped bullet ("BI شهرية للإدارة العليا") opened a job of its own: nine jobs became
  // twenty-three, each one a fragment of the duty above it.
  const dateAhead = (i) => {
    for (let j = i + 1; j < Math.min(body.length, i + 4); j++) {
      const s = clean(body[j].text);
      if (!s) continue;
      // A bullet or a sentence above the date ends the header block: what follows belongs to a duty, not to this line.
      if (bulletRe.test(s) || numberedRe.test(s) || looksLikeProse(s)) return false;
      if (parseRange(s) || loneDate(s)) return true;
    }
    return false;
  };
  // The next line carrying both its own title and its dates ("مدير حساب 2 يناير 2011 – ديسمبر 2011") does not need a
  // title line above it, so a fragment sitting above it is the tail of the duty before it, not a job title.
  const nextSelfTitled = (i) => {
    const s = clean(body[i + 1] ? body[i + 1].text : '');
    if (!s || !parseRange(s)) return false;
    const tp = stripTrailingDate(clean(s.split(RANGE_SEP)[0] || ''));
    return Boolean(tp) && tp !== s && tp.split(/\s+/).length >= 2;
  };
  const wrappedTail = () => {
    const last = cur && cur.bullets[cur.bullets.length - 1];
    return Boolean(last) && !/[.!?;؛:]\s*$/.test(last.text[locale]);
  };
  let lastWasBullet = false;
  for (let i = 0; i < body.length; i++) {
    const t = clean(body[i].text);
    if (!t) continue;
    if (PAGE_NO.test(t)) continue;
    const isBullet = bulletRe.test(t) || numberedRe.test(t);
    if (isBullet) {
      addBullet(clean(t.replace(bulletRe, '').replace(numberedRe, '')));
      lastWasBullet = true;
      continue;
    }
    // Prose is checked before the date range: a duty that mentions a year ("Coordinated the 2017 -2018 Recruitment
    // Committee") is a sentence, not an entry with dates, and reading it as dates made "Coordinated" the job title.
    if (looksLikeProse(t)) {
      addBullet(t, true);
      lastWasBullet = true;
      continue;
    }
    const lone = loneDate(t);
    if (lone) {
      if (!cur) cur = blankExperience(locale);
      // A second date on the same entry replaces the first only while the entry still has no bullets under it: the
      // stray "Expected June 2027" above the real range must not become the employment dates.
      if (!cur.start || !cur.bullets.length) cur.start = lone;
      lastWasBullet = false;
      continue;
    }
    const range = parseRange(t);
    if (range) {
      // The date line may also carry the title ("Key Account Manager    Jan 2022 - Jun 2024"), which is how a
      // single-column PDF prints it.
      const withoutDates = clean(t.replace(new RegExp(`\\s*(?:${escapeRe(t.match(RANGE_SEP.source) ? t.split(RANGE_SEP)[0] : '')}).*$`), ''));
      const titlePart = clean(stripTrailingDate(clean(t.split(RANGE_SEP)[0] || '')).replace(MONTH_TAIL, ''));
      // A date line above the bullets refines the entry it sits under: a stray graduation date read a line earlier is
      // replaced by the real range, not turned into a second job.
      if (cur && cur.title[locale] && !cur.bullets.length) {
        cur.start = range.start; cur.end = range.end;
        if (titlePart && titlePart !== t && !cur.title[locale]) cur.title[locale] = titlePart;
      } else if (cur && !cur.start && !cur.title[locale]) {
        cur.start = range.start; cur.end = range.end;
        if (titlePart && titlePart !== t) cur.title[locale] = titlePart;
      } else if (cur && cur.title[locale] && !cur.start) {
        cur.start = range.start; cur.end = range.end;
      } else {
        push();
        cur = blankExperience(locale);
        cur.start = range.start; cur.end = range.end;
        if (titlePart && titlePart !== t) { cur.title[locale] = titlePart; titleFromDate = true; }
      }
      void withoutDates;
      lastWasBullet = false;
      continue;
    }
    // A line that is not prose, not a date and not marked as a bullet, arriving straight after a bullet, is the rest
    // of that bullet wrapped by the page.
    if (lastWasBullet && wrappedTail() && (!dateAhead(i) || nextSelfTitled(i))) { addBullet(t, true); continue; }
    lastWasBullet = false;
    // A non-bullet, non-date, non-prose line: title if the entry has none yet, else company, else location. An entry
    // whose title, employer and dates are all read is finished, so the next such line starts the next entry.
    // "Cairo, Egypt" under a finished entry is where the job was, not another job.
    if (cur && cur.title[locale] && cur.company.und && (cur.start || cur.bullets.length) && !isLocationLine(t)) { push(); }
    if (!cur) { cur = blankExperience(locale); }
    if (!cur.title[locale]) { cur.title[locale] = t; continue; }
    if (!cur.company.und) { cur.company.und = t; continue; }
    if (!cur.location[locale]) { cur.location[locale] = t; continue; }
    leftovers.push(t);
  }
  push();
  for (const it of items) if (!it.title[locale] || !it.start) conf = Math.min(conf, 0.6);
  return { items, leftovers, orgOnly, confidence: conf };
}

function blankExperience(locale) {
  return { id: '', title: { [locale]: '' }, company: { und: '' }, location: { [locale]: '' }, start: '', end: '', bullets: [] };
}

function parseEducation(body, locale) {
  const items = []; const leftovers = []; let conf = 0.8;
  let cur = null;
  const push = () => { if (cur && cur.degree[locale]) items.push(cur); else if (cur) leftovers.push(cur.degree[locale] || ''); cur = null; };
  for (const l of body) {
    const t = clean(l.text);
    if (!t) continue;
    const range = parseRange(t);
    if (range) {
      const head = stripTrailingDate(clean(t.split(RANGE_SEP)[0] || ''));
      if (cur && !cur.start) { cur.start = range.start; cur.end = range.end; if (head && head !== t && !cur.degree[locale]) cur.degree[locale] = head; }
      else { push(); cur = blankEducation(locale); cur.start = range.start; cur.end = range.end; if (head && head !== t) cur.degree[locale] = head; }
      continue;
    }
    if (!cur) cur = blankEducation(locale);
    if (!cur.degree[locale]) { cur.degree[locale] = t; continue; }
    if (!cur.school[locale]) { cur.school[locale] = t; continue; }
    if (!cur.grade[locale]) { cur.grade[locale] = t; continue; }
    leftovers.push(t);
  }
  push();
  for (const it of items) if (!it.school[locale]) conf = Math.min(conf, 0.65);
  return { items, leftovers, confidence: conf };
}

function blankEducation(locale) {
  return { id: '', degree: { [locale]: '' }, field: { [locale]: '' }, school: { [locale]: '' }, start: '', end: '', grade: { [locale]: '' } };
}

// ---------------------------------------------------------------- small helpers

function matchWord(text, table) {
  const s = clean(text).toLowerCase();
  for (const [key, words] of Object.entries(table)) for (const w of words) if (s.includes(w)) return key;
  return '';
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

export function toIsoDate(v) {
  const s = clean(v);
  let m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
  m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) {
    const a = Number(m[1]); const b = Number(m[2]);
    // 21/12/1996 is day-first outside the US; a first number above 12 settles it, and so does an Egyptian CV
    const dayFirst = a > 12 || b <= 12;
    const day = dayFirst ? a : b; const month = dayFirst ? b : a;
    return `${m[3]}-${pad2(month)}-${pad2(day)}`;
  }
  return '';
}
