// The web editor. One document, one resolver, one engine: the editor writes the same document the Android app holds,
// resolve.generated.js turns it into the resolved document the template prints, and engine.js compiles that to the
// PDF shown in the preview and handed to the user on download.
import tokensJson from '../../contracts/tokens.json';
import { APP_NAME } from './brand.js';
import { loadDoc, saveDoc, blankDoc, currentCv, SECTION_KINDS, uid } from './doc.js';
import { resolve } from './resolve.generated.js';
import { preview, pdf, warmUp } from './engine.js';
import { watchAuth, signIn, signOutNow, loadRemote, saveRemote, finishRedirect, OWNER_EMAIL } from './firebase.js';
import { mergeOnSignIn, pdfFileName } from './shape.js';
import { parseCv } from './import/parse.js';
import { docxLines } from './import/docxtext.js';
import { mountTracker } from './tracker.js';
import { mountCover } from './coverview.js';
import { rateCv, grade } from './rate.js';
// The worker is emitted as its own asset, so the editor still loads before anyone imports a CV.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

const TEMPLATES = Object.entries(tokensJson.templates.items).map(([id, t]) => ({ id, colour: t.colour || '#141414', family: t.family }));
const PRESETS = ['international', 'experienced', 'fresh-graduate', 'service-worker', 'no-personal-data', 'custom'];

// The ids are the engine's names, not a person's. A picker that reads "sidebarcolour-1" asks the user to learn the
// registry; these labels say what the look is.
const TEMPLATE_LABELS = {
  en: {
    band: 'Band', bandcolour: 'Band colour', boldheaders: 'Bold headers', cards: 'Cards', classic: 'Classic',
    clean: 'Clean', compact: 'Compact', creative: 'Creative', executive: 'Executive', framed: 'Framed',
    institutional: 'Institutional', magazine: 'Magazine', marker: 'Marker', minimal: 'Minimal', organised: 'Organised',
    sidebar: 'Sidebar', sidebarcolour: 'Sidebar colour', tabular: 'Tabular', timeline: 'Timeline', twotone: 'Two tone',
  },
  ar: {
    band: 'شريط', bandcolour: 'شريط ملوّن', boldheaders: 'عناوين عريضة', cards: 'كروت', classic: 'كلاسيكي',
    clean: 'نظيف', compact: 'مضغوط', creative: 'إبداعي', executive: 'تنفيذي', framed: 'مؤطّر',
    institutional: 'مؤسسي', magazine: 'مجلة', marker: 'ماركر', minimal: 'بسيط', organised: 'منظّم',
    sidebar: 'شريط جانبي', sidebarcolour: 'شريط جانبي ملوّن', tabular: 'جدولي', timeline: 'خط زمني', twotone: 'لونين',
  },
};
const templateLabel = (id) => (TEMPLATE_LABELS[uiLang] || TEMPLATE_LABELS.en)[id.replace(/-\d+$/, '')] || id.replace(/-\d+$/, '').replace(/^./, c => c.toUpperCase());

const UI = {
  ar: {
    dir: 'rtl', edit: 'تحرير', preview: 'معاينة', download: 'نزّل PDF', personal: 'البيانات الشخصية', summary: 'الملخص',
    experience: 'الخبرة', education: 'التعليم', skills: 'المهارات', languages: 'اللغات', courses: 'الدورات',
    sections: 'ترتيب الأقسام وإظهارها', settings: 'إعدادات السيرة', name: 'الاسم', headline: 'المسمى الوظيفي',
    cvName: 'اسم السيرة (اسم الملف)', photo: 'الصورة', language: 'اللغة',
    email: 'البريد', phone: 'الهاتف', city: 'المدينة', country: 'البلد', link: 'رابط (LinkedIn مثلًا)',
    birthDate: 'تاريخ الميلاد', nationality: 'الجنسية', maritalStatus: 'الحالة الاجتماعية', militaryStatus: 'الخدمة العسكرية',
    drivingLicense: 'رخصة القيادة', title: 'المسمى', company: 'الشركة', location: 'المكان', start: 'من', end: 'إلى',
    bullets: 'المهام والإنجازات', degree: 'الدرجة', field: 'التخصص', school: 'الجامعة', grade: 'التقدير',
    skillName: 'المهارة', level: 'المستوى', courseName: 'الدورة', provider: 'الجهة', date: 'التاريخ',
    add: 'إضافة', remove: 'حذف', template: 'القالب', preset: 'نوع السيرة', locale: 'لغة السيرة', digits: 'الأرقام',
    dateFormat: 'صيغة التاريخ', fontScale: 'حجم الخط', show: 'إظهار', hide: 'إخفاء', up: 'أعلى', down: 'أسفل',
    rendering: 'بيجهّز المعاينة…', pages: 'صفحة', empty: 'لسه فاضي', ready: 'المعاينة جاهزة',
    arField: 'عربي', enField: 'English', newCv: 'سيرة جديدة', reset: 'ابدأ من جديد', confirmReset: 'هتمسح كل حاجة مكتوبة. متأكد؟',
    importCv: 'استيراد سيرة', importTitle: 'استيراد سيرة موجودة', importHint: 'اختار ملف PDF أو Word، أو اسحب الملف هنا. الملف بيتقرا على جهازك ومش بيتبعت لأي مكان.',
    importPick: 'اختار ملف', importReading: 'بيقرا الملف…', importNothing: 'مفيش حاجة اتقريت من الملف ده. جرّب ملف تاني أو اكتب السيرة بنفسك.',
    importFound: 'لقينا كذا حقل. شيل علامة أي حقل مش صح قبل ما نضيفه.', importReview: 'راجعه', importApply: 'ضيف للسيرة',
    importCancel: 'إلغاء', importDone: 'اتضافت للسيرة', importSource: 'من السطر', importReplace: 'هيستبدل القسم الحالي',
    importSkipped: 'أسطر مش عرفناها', importNoText: 'الملف ده صور مش نص، فمش بنقدر نقراه.',
    applications: 'وظائف قدّمت عليها', navApps: 'وظائفي', appHint: 'الصق رابط الوظيفة وهنقرا منه الشركة والوظيفة، وبعدها تسجّل إيه اللي حصل.',
    appPaste: 'الصق رابط الوظيفة هنا', appAdd: 'أضف', appRole: 'الوظيفة', appCompany: 'الشركة', appOpen: 'افتح الرابط',
    appTotal: 'وظيفة', status_applied: 'اتقدّمت', status_interview: 'مقابلة', status_offer: 'عرض', status_rejected: 'مرفوض',
    appAskRole: 'اكتب اسم الوظيفة', appAskCompany: 'اكتب اسم الشركة', appNeeds: 'الرابط مفيهوش اسم الوظيفة — اكتبه هنا',
    appCheck: 'اتقري من الرابط — راجعه',
    navCover: 'خطاب التقديم', coverTitle: 'خطاب التقديم', coverHint: 'الصق إعلان الوظيفة، والخطاب هيتكتب من اللي في سيرتك فعلًا. مش بنخترع خبرة مش موجودة.',
    coverPosting: 'إعلان الوظيفة', coverPaste: 'الصق نص الإعلان هنا', coverGenerate: 'اكتب الخطاب', coverCopy: 'انسخ',
    coverLetter: 'الخطاب (تقدر تعدّله)', coverMatched: 'كلام الإعلان اللي سيرتك بتغطيه:', coverMissing: 'كلام الإعلان اللي سيرتك مش بتغطيه:',
    coverNoMatch: 'مفيش كلمات مشتركة بين الإعلان والسيرة — اكتب الفقرة اللي بتوصل خبرتك بالوظيفة بنفسك.',
    coverHonest: 'الخطاب مبني على حقائق في سيرتك. راجعه قبل ما تبعته، وضيف اللي الإعلان بيطلبه ومش في السيرة.',
    coverWords: 'كلمة', coverCopied: 'اتنسخ', coverSelect: 'اتحدد — اضغط Ctrl+C',
  },
  en: {
    dir: 'ltr', edit: 'Edit', preview: 'Preview', download: 'Download PDF', personal: 'Personal details', summary: 'Summary',
    experience: 'Experience', education: 'Education', skills: 'Skills', languages: 'Languages', courses: 'Courses',
    sections: 'Section order and visibility', settings: 'CV settings', name: 'Name', headline: 'Headline',
    cvName: 'CV name (file name)', photo: 'Photo', language: 'Language',
    email: 'Email', phone: 'Phone', city: 'City', country: 'Country', link: 'Link (LinkedIn etc.)',
    birthDate: 'Date of birth', nationality: 'Nationality', maritalStatus: 'Marital status', militaryStatus: 'Military service',
    drivingLicense: 'Driving licence', title: 'Title', company: 'Company', location: 'Location', start: 'From', end: 'To',
    bullets: 'Responsibilities and results', degree: 'Degree', field: 'Field', school: 'School', grade: 'Grade',
    skillName: 'Skill', level: 'Level', courseName: 'Course', provider: 'Provider', date: 'Date',
    add: 'Add', remove: 'Remove', template: 'Template', preset: 'CV type', locale: 'CV language', digits: 'Digits',
    dateFormat: 'Date format', fontScale: 'Text size', show: 'Show', hide: 'Hide', up: 'Up', down: 'Down',
    rendering: 'Rendering the preview…', pages: 'pages', empty: 'Nothing yet', ready: 'Preview ready',
    arField: 'عربي', enField: 'English', newCv: 'New CV', reset: 'Start over', confirmReset: 'This clears everything you typed. Sure?',
    importCv: 'Import a CV', importTitle: 'Import an existing CV', importHint: 'Choose a PDF or Word file, or drop it here. The file is read on your device and is never uploaded.',
    importPick: 'Choose a file', importReading: 'Reading the file…', importNothing: 'Nothing could be read from that file. Try another file, or type the CV yourself.',
    importFound: 'Found these fields. Untick anything that is wrong before adding it.', importReview: 'check', importApply: 'Add to my CV',
    importCancel: 'Cancel', importDone: 'added to your CV', importSource: 'from', importReplace: 'replaces the current section',
    importSkipped: 'lines we could not place', importNoText: 'That file is images, not text, so it cannot be read.',
    applications: 'Applications', navApps: 'Applications', appHint: 'Paste a job link: the company and the role are read from it, then you record what came back.',
    appPaste: 'Paste a job link', appAdd: 'Add', appRole: 'Role', appCompany: 'Company', appOpen: 'Open link',
    appTotal: 'applications', status_applied: 'Applied', status_interview: 'Interview', status_offer: 'Offer', status_rejected: 'Rejected',
    appAskRole: 'Type the role', appAskCompany: 'Type the company', appNeeds: 'this link does not name the job — type it here',
    appCheck: 'read from the link — check it',
    navCover: 'Cover letter', coverTitle: 'Cover letter', coverHint: 'Paste the job posting and the letter is built from what your CV actually says. It never invents experience.',
    coverPosting: 'Job posting', coverPaste: 'Paste the posting here', coverGenerate: 'Write the letter', coverCopy: 'Copy',
    coverLetter: 'The letter (edit it)', coverMatched: 'The posting asks for, and your CV covers:', coverMissing: 'The posting asks for, and your CV does not cover:',
    coverNoMatch: 'No words in common between the posting and the CV — write the paragraph that connects your experience to this job.',
    coverHonest: 'Built from facts in your CV. Read it before sending, and add what the posting asks for that the CV does not cover.',
    coverWords: 'words', coverCopied: 'copied', coverSelect: 'selected — press Ctrl+C',
  },
};

// The document stores ids, not words: a section kind, a marital status, a language level, a CV type. They are printed
// through these tables, so a screen is never half Arabic and half English. A value with no entry prints as it is.
const WORDS = {
  ar: {
    section: { personal: 'البيانات الشخصية', summary: 'الملخص', experience: 'الخبرة', education: 'التعليم', skills: 'المهارات', languages: 'اللغات', courses: 'الدورات' },
    maritalStatus: { single: 'أعزب', married: 'متزوج', divorced: 'مطلق', widowed: 'أرمل' },
    militaryStatus: { completed: 'أدى الخدمة', postponed: 'مؤجل', exempt: 'معفى' },
    level: { native: 'اللغة الأم', fluent: 'بطلاقة', advanced: 'متقدم', intermediate: 'متوسط', basic: 'مبتدئ' },
    preset: { international: 'قالب دولي', experienced: 'ذو خبرة', 'fresh-graduate': 'حديث التخرج', 'service-worker': 'عامل خدمة', 'no-personal-data': 'من غير بيانات شخصية', custom: 'مخصص' },
    dateFormat: { 'MMM YYYY': 'يناير 2024', 'MM/YYYY': '٠١/٢٠٢٤', YYYY: '٢٠٢٤' },
  },
  en: {
    section: { personal: 'Personal details', summary: 'Summary', experience: 'Experience', education: 'Education', skills: 'Skills', languages: 'Languages', courses: 'Courses' },
    maritalStatus: { single: 'Single', married: 'Married', divorced: 'Divorced', widowed: 'Widowed' },
    militaryStatus: { completed: 'Completed', postponed: 'Postponed', exempt: 'Exempt' },
    level: { native: 'Native', fluent: 'Fluent', advanced: 'Advanced', intermediate: 'Intermediate', basic: 'Basic' },
    preset: { international: 'International', experienced: 'Experienced', 'fresh-graduate': 'Fresh graduate', 'service-worker': 'Service worker', 'no-personal-data': 'No personal data', custom: 'Custom' },
    dateFormat: { 'MMM YYYY': 'Jan 2024', 'MM/YYYY': '01/2024', YYYY: '2024' },
  },
};
const word = (group, value) => ((WORDS[uiLang] || WORDS.en)[group] || {})[value] || value;

const doc = loadDoc();
const cvId = doc.cvs[0].id;
let uiLang = (localStorage.getItem('cv-studio.ui') || (currentCv(doc, cvId).locale === 'ar' ? 'ar' : 'en'));
let lastPdf = null;
let lastPages = 0;
let lastLevel = 0;
let user = null;
let syncState = 'local';
let remoteTimer = 0;
let adopting = false;
let view = 'editor';
const t = (k) => (UI[uiLang] && UI[uiLang][k]) || UI.en[k] || k;

// ---------------------------------------------------------------- tiny DOM helper
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(4)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

const cv = () => currentCv(doc, cvId);

// Every string a person actually typed, with the ids left out: a blank CV has none, and a CV with one typed word is not
// blank even when its entry was made with the add button.
function typedStrings(value, key) {
  if (key === 'id') return [];
  if (typeof value === 'string') return value.trim() ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(v => typedStrings(v));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => typedStrings(v, k));
  return [];
}
const cvIsEmpty = () => typedStrings(doc.profile).length === 0;

function touch() {
  saveDoc(doc);
  schedulePreview();
  if (user && !adopting) queueRemote();
}

// ---------------------------------------------------------------- sync
function queueRemote() {
  clearTimeout(remoteTimer);
  syncState = 'saving';
  paintSync();
  remoteTimer = setTimeout(async () => {
    try {
      await saveRemote(user.uid, doc);
      syncState = 'synced';
    } catch (err) {
      syncState = 'error';
      console.warn('sync failed', err.message);
    }
    paintSync();
  }, 1200);
}

function paintSync() {
  const el = document.getElementById('sync');
  if (!el) return;
  const label = {
    local: uiLang === 'ar' ? 'على الجهاز' : 'on this device',
    saving: uiLang === 'ar' ? 'بيحفظ…' : 'saving…',
    synced: uiLang === 'ar' ? 'متزامن' : 'synced',
    error: uiLang === 'ar' ? 'المزامنة وقعت' : 'sync failed',
  }[syncState] || '';
  el.textContent = label;
  el.dataset.kind = syncState === 'error' ? 'error' : syncState === 'synced' ? 'ok' : '';
  const btn = document.getElementById('account');
  if (btn) btn.textContent = user ? (uiLang === 'ar' ? 'خروج' : 'Sign out') : (uiLang === 'ar' ? 'دخول بـGoogle' : 'Sign in');
}

function adoptRemote(remote) {
  adopting = true;
  const normalized = { ...remote, cvs: remote.cvs || [] };
  for (const k of Object.keys(doc)) delete doc[k];
  Object.assign(doc, normalized);
  saveDoc(doc);
  adopting = false;
  rerender();
  schedulePreview();
}

async function initAuth() {
  watchAuth(async (u) => {
    if (u && u.email !== OWNER_EMAIL) {
      setStatus(uiLang === 'ar' ? `البناء ده بيدخل ${OWNER_EMAIL} بس` : `this build signs in ${OWNER_EMAIL} only`, 'error');
      await signOutNow();
      return;
    }
    user = u;
    if (!u) { syncState = 'local'; paintSync(); return; }
    syncState = 'saving'; paintSync();
    try {
      const remote = await loadRemote(u.uid);
      if (remote && remote.cvs && remote.cvs.length) {
        // Signing in merges rather than replaces: a CV written here while signed out must not vanish because the account
        // already held one, and an older copy on the account must not overwrite a newer edit made on this device.
        adoptRemote(mergeOnSignIn(doc, remote));
        await saveRemote(u.uid, doc);
        saveDoc(doc);
        syncState = 'synced';
      } else {
        await saveRemote(u.uid, doc);
        syncState = 'synced';
      }
    } catch (err) {
      syncState = 'error';
      console.warn('load failed', err.message);
    }
    paintSync();
  });
}

async function accountClick() {
  try {
    if (user) { await signOutNow(); return; }
    await signIn();
  } catch (err) {
    setStatus(String(err.message || err), 'error');
  }
}

// ---------------------------------------------------------------- field binding
// A one-line input scrolls its own text sideways when the value is longer than the box, so a mixed "مدير حساب Key
// Account Manager" shows its tail and hides its head. A single-row textarea that grows to fit the text wraps instead,
// and the person sees the whole value they typed.
function autoGrow(el) {
  if (!el || el.tagName !== 'TEXTAREA') return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

function growField(tag, props) {
  if (tag !== 'textarea') return h(tag, props);
  const el = h('textarea', { ...props, rows: 1, class: `${props.class} grow` });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } });
  requestAnimationFrame(() => autoGrow(el));
  return el;
}

function bindString(input, obj, key) {
  input.value = obj[key] ?? '';
  input.addEventListener('input', () => { obj[key] = input.value; autoGrow(input); touch(); });
  autoGrow(input);
  return input;
}

function bindLt(input, obj, key, lang) {
  obj[key] = obj[key] || {};
  input.value = obj[key][lang] ?? '';
  input.addEventListener('input', () => { obj[key][lang] = input.value; autoGrow(input); touch(); });
  autoGrow(input);
  return input;
}

// A localized field: two inputs, Arabic and English, side by side. The document stores both and the resolver picks
// the one the CV's language asks for, so switching the CV to Arabic never loses the English text.
function ltRow(label, obj, key, { multiline = false, showUnd = false } = {}) {
  const make = (lang) => {
    const el = growField('textarea', { class: 'field-input', rows: multiline ? 3 : 1, dir: lang === 'ar' ? 'rtl' : 'ltr', placeholder: lang === 'ar' ? t('arField') : t('enField') });
    return bindLt(el, obj, key, lang);
  };
  // The CV's own language leads: an English CV puts the English box first, so the box under the cursor is the one the
  // page prints. The other language stays beside it, and switching the CV language never loses either text.
  const order = cv().locale === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  return h('label', { class: 'field' },
    h('span', { class: 'field-label' }, label),
    h('div', { class: 'pair' }, ...order.map(make)),
    showUnd ? null : null);
}

function strRow(label, obj, key, { type = 'text', placeholder = '' } = {}) {
  // A typed text field grows with its value; a date, a month or an email keeps the browser's own control.
  const el = type === 'text'
    ? growField('textarea', { class: 'field-input', dir: 'auto', placeholder })
    : h('input', { class: 'field-input', type, placeholder, dir: type === 'email' || type === 'tel' ? 'ltr' : null });
  return h('label', { class: 'field' },
    h('span', { class: 'field-label' }, label),
    bindString(el, obj, key));
}

function fitRow(label) {
  const c = cv();
  const sel = h('select', { class: 'field-input' }, [1, 2, 9].map(n => h('option', { value: String(n), selected: Number(c.style.fitTarget || 1) === n }, n === 9 ? (uiLang === 'ar' ? 'من غير ضغط' : 'no squeezing') : n === 1 ? (uiLang === 'ar' ? 'صفحة واحدة' : 'one page') : (uiLang === 'ar' ? 'صفحتين' : 'two pages'))));
  sel.addEventListener('change', () => { c.style.fitTarget = Number(sel.value); touch(); schedulePreview(); });
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), sel);
}

// A photo the browser can actually print: the file is shrunk to 512 px and re-encoded, so the document stays small
// enough to sync and the template gets an image it can place, not a multi-megabyte upload.
async function shrink(file, max = 512) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

function photoField(personal) {
  const current = personal.photo;
  const isData = typeof current === 'string' && current.startsWith('data:image/');
  const input = h('input', { type: 'file', accept: 'image/*', class: 'file-input' });
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      personal.photo = await shrink(file);
      touch();
      rerender();
    } catch (err) {
      setStatus(String(err.message || err), 'error');
    }
  });
  return h('div', { class: 'field' },
    h('span', { class: 'field-label' }, t('photo')),
    h('div', { class: 'photo-row' },
      isData ? h('img', { class: 'photo-thumb', src: current, alt: '' }) : null,
      input,
      isData ? h('button', { class: 'ghost', onclick: () => { delete personal.photo; touch(); rerender(); } }, t('remove')) : null));
}

function templatePicker() {
  const c = cv();
  return h('div', { class: 'field' },
    h('span', { class: 'field-label' }, t('template')),
    h('div', { class: 'tpl-grid' }, TEMPLATES.map(tpl => {
      const on = c.templateId === tpl.id;
      const btn = h('button', { class: `tpl${on ? ' on' : ''}`, title: tpl.id, onclick: () => { c.templateId = tpl.id; touch(); rerender(); } },
        h('span', { class: 'dot', style: `background:${tpl.colour}` }),
        h('span', { class: 'tpl-name' }, templateLabel(tpl.id)));
      return btn;
    })));
}

function selectRow(label, obj, key, options, group) {
  const sel = h('select', { class: 'field-input' },
    options.map(o => h('option', { value: o.value, selected: (obj[key] ?? '') === o.value },
      group && o.value ? word(group, o.value) : o.label)));
  sel.addEventListener('change', () => { obj[key] = sel.value; touch(); rerender(); });
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), sel);
}

// ---------------------------------------------------------------- repeatable groups
function group(title, items, factory, blank) {
  return h('section', { class: 'card' },
    h('h2', {}, title),
    items.map((item, i) => h('div', { class: 'entry' },
      h('div', { class: 'entry-head' },
        h('span', { class: 'entry-index' }, String(i + 1)),
        h('button', { class: 'ghost', onclick: () => { items.splice(i, 1); touch(); rerender(); } }, t('remove'))),
      factory(item, i))),
    h('button', { class: 'add', onclick: () => { items.push(blank()); touch(); rerender(); } }, `+ ${t('add')}`));
}

// ---------------------------------------------------------------- editor
function editor() {
  const d = doc;
  const c = cv();
  const P = d.profile;
  const personal = P.personal;
  const fieldToggle = (path, label, dflt) => {
    c.fields = c.fields || {};
    const cur = c.fields[path] && typeof c.fields[path].visible === 'boolean' ? c.fields[path].visible : dflt;
    const box = h('input', { type: 'checkbox', checked: cur });
    box.addEventListener('change', () => {
      c.fields[path] = { ...(c.fields[path] || {}), visible: box.checked };
      touch(); schedulePreview();
    });
    return h('label', { class: 'toggle' }, box, h('span', {}, label));
  };

  const bulletList = (entry) => h('div', { class: 'bullets' },
    entry.bullets.map((b, bi) => h('div', { class: 'bullet-row' },
      ltRow('', b, 'text', { multiline: true }),
      h('button', { class: 'ghost', onclick: () => { entry.bullets.splice(bi, 1); touch(); rerender(); } }, '×'))),
    h('button', { class: 'add small', onclick: () => { entry.bullets.push({ id: uid('b'), text: { ar: '', en: '' } }); touch(); rerender(); } }, `+ ${t('add')}`));

  return [
    ratingCard(),
    h('section', { class: 'card' },
      h('h2', {}, t('personal')),
      ltRow(t('name'), personal, 'fullName'),
      ltRow(t('headline'), personal, 'headline'),
      strRow(t('email'), personal, 'email', { type: 'email' }),
      strRow(t('phone'), personal, 'phone', { type: 'tel' }),
      ltRow(t('city'), personal, 'city'),
      ltRow(t('country'), personal, 'country'),
      strRow(t('link'), personal.links[0], 'url', { placeholder: 'linkedin.com/in/…' }),
      strRow(t('birthDate'), personal, 'birthDate', { type: 'date' }),
      ltRow(t('nationality'), personal, 'nationality'),
      selectRow(t('maritalStatus'), personal, 'maritalStatus', [
        { value: '', label: '—' }, { value: 'single', label: 'single' }, { value: 'married', label: 'married' },
        { value: 'divorced', label: 'divorced' }, { value: 'widowed', label: 'widowed' }], 'maritalStatus'),
      selectRow(t('militaryStatus'), personal, 'militaryStatus', [
        { value: '', label: '—' }, { value: 'completed', label: 'completed' }, { value: 'postponed', label: 'postponed' },
        { value: 'exempt', label: 'exempt' }], 'militaryStatus'),
      ltRow(t('drivingLicense'), personal, 'drivingLicense'),
      photoField(personal),
      h('div', { class: 'toggles' },
        fieldToggle('personal.photo', t('photo'), false),
        fieldToggle('personal.birthDate', t('birthDate'), false),
        fieldToggle('personal.nationality', t('nationality'), false),
        fieldToggle('personal.maritalStatus', t('maritalStatus'), false),
        fieldToggle('personal.militaryStatus', t('militaryStatus'), true),
        fieldToggle('personal.drivingLicense', t('drivingLicense'), false))),

    h('section', { class: 'card' }, h('h2', {}, t('summary')), ltRow('', P, 'summary', { multiline: true })),

    group(t('experience'), P.experience, (e) => [
      ltRow(t('title'), e, 'title'),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('company')),
        bindLt(h('input', { class: 'field-input' }), e, 'company', 'und')),
      ltRow(t('location'), e, 'location'),
      h('div', { class: 'pair' },
        strRow(t('start'), e, 'start', { type: 'month' }),
        strRow(t('end'), e, 'end', { type: 'month' })),
      h('span', { class: 'field-label' }, t('bullets')),
      bulletList(e),
    ], () => ({ id: uid('e'), title: { ar: '', en: '' }, company: { und: '' }, location: { ar: '', en: '' }, start: '', end: '', bullets: [{ id: uid('b'), text: { ar: '', en: '' } }] })),

    group(t('education'), P.education, (e) => [
      ltRow(t('degree'), e, 'degree'),
      ltRow(t('field'), e, 'field'),
      ltRow(t('school'), e, 'school'),
      h('div', { class: 'pair' },
        strRow(t('start'), e, 'start', { type: 'month' }),
        strRow(t('end'), e, 'end', { type: 'month' })),
      ltRow(t('grade'), e, 'grade'),
    ], () => ({ id: uid('d'), degree: { ar: '', en: '' }, field: { ar: '', en: '' }, school: { ar: '', en: '' }, start: '', end: '', grade: { ar: '', en: '' } })),

    group(t('skills'), P.skills, (s) => [
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('skillName')),
        bindLt(h('input', { class: 'field-input' }), s, 'name', 'und')),
    ], () => ({ id: uid('s'), name: { und: '' } })),

    group(t('languages'), P.languages, (l) => [
      ltRow(t('language'), l, 'name'),
      selectRow(t('level'), l, 'level', [
        { value: '', label: '—' }, { value: 'native', label: 'native' }, { value: 'fluent', label: 'fluent' },
        { value: 'advanced', label: 'advanced' }, { value: 'intermediate', label: 'intermediate' },
        { value: 'basic', label: 'basic' }], 'level'),
    ], () => ({ id: uid('l'), name: { ar: '', en: '' }, level: '' })),

    group(t('courses'), P.courses, (c2) => [
      ltRow(t('courseName'), c2, 'name'),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('provider')),
        bindLt(h('input', { class: 'field-input' }), c2, 'provider', 'und')),
      strRow(t('date'), c2, 'date', { type: 'month' }),
    ], () => ({ id: uid('c'), name: { ar: '', en: '' }, provider: { und: '' }, date: '' })),

    h('section', { class: 'card' },
      h('h2', {}, t('sections')),
      h('ul', { class: 'section-list' }, c.sections.slice().sort((a, b) => a.order - b.order).map((s) => {
        const box = h('input', { type: 'checkbox', checked: s.visible !== false });
        box.addEventListener('change', () => { s.visible = box.checked; touch(); schedulePreview(); });
        return h('li', {},
          box, h('span', { class: 'section-name' }, word('section', s.kind)),
          h('button', { class: 'ghost', onclick: () => { s.order -= 1.5; normalizeOrders(); touch(); rerender(); } }, '↑'),
          h('button', { class: 'ghost', onclick: () => { s.order += 1.5; normalizeOrders(); touch(); rerender(); } }, '↓'));
      }))),

    h('section', { class: 'card' },
      h('h2', {}, t('settings')),
      templatePicker(),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('cvName')),
        bindString(h('input', { class: 'field-input', placeholder: t('cvName') }), c, 'name')),
      selectRow(t('preset'), c, 'preset', PRESETS.map(p => ({ value: p, label: p })), 'preset'),
      selectRow(t('locale'), c, 'locale', [
        { value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }, { value: 'fr', label: 'Français' },
        { value: 'de', label: 'Deutsch' }, { value: 'es', label: 'Español' }, { value: 'tr', label: 'Türkçe' }]),
      selectRow(t('digits'), c.style, 'digits', [
        { value: 'latin', label: '0123456789' }, { value: 'arabic-indic', label: '٠١٢٣٤٥٦٧٨٩' }]),
      fitRow(uiLang === 'ar' ? 'تثبيت عدد الصفحات' : 'Fit to pages'),
      selectRow(t('dateFormat'), c.style, 'dateFormat', [
        { value: 'MMM YYYY', label: 'Jan 2024' }, { value: 'MM/YYYY', label: '01/2024' }, { value: 'YYYY', label: '2024' }], 'dateFormat'),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('fontScale')),
        (() => {
          const r = h('input', { type: 'range', min: '0.85', max: '1.15', step: '0.05', value: String(c.style.fontSizeScale ?? 1) });
          r.addEventListener('input', () => { c.style.fontSizeScale = Number(r.value); touch(); });
          return r;
        })())),
  ];
}

function normalizeOrders() {
  cv().sections.sort((a, b) => a.order - b.order).forEach((s, i) => { s.order = i; });
}

// ---------------------------------------------------------------- rating
// The score is a summary of named findings, never a number on its own: each line says what is wrong and what to do.
const RATE_TEXT = {
  ar: {
    contact_none: 'لا يوجد بريد إلكتروني ولا رقم هاتف، فلا يمكن لأحد أن يتواصل معك. أضِف وسيلة تواصل واحدة على الأقل.',
    contact_no_email: 'لا يوجد بريد إلكتروني. أضِف بريدًا تتابعه.',
    contact_no_phone: 'لا يوجد رقم هاتف. أضِف رقمًا يمكن الاتصال به.',
    no_name: 'الاسم غير مكتوب. اكتبه كما في أوراقك الرسمية.',
    no_headline: 'لا يوجد مسمّى وظيفي تحت الاسم. أضِف مسمّاك في سطر واحد.',
    no_location: 'لا توجد مدينة ولا بلد. أضِف المدينة والبلد.',
    summary_missing: 'لا يوجد ملخص. اكتب ثلاثة أسطر تلخّص خبرتك وأقوى ما أنجزته.',
    summary_short: 'الملخص قصير جدًا. وسّعه إلى نحو ثلاثة أسطر.',
    summary_long: 'الملخص طويل. اختصره في أهم ثلاث نقاط.',
    experience_missing: 'لا توجد خبرة مكتوبة. أضِف وظيفة واحدة على الأقل بتواريخها.',
    job_no_start: 'إحدى الوظائف بلا تاريخ بداية. أضِف تاريخ البدء.',
    job_no_end: 'إحدى الوظائف بلا تاريخ نهاية. أضِف تاريخ الانتهاء أو اكتب «حتى الآن».',
    job_few_bullets: 'إحدى الوظائف بأقل من نقطتي إنجاز. أضِف ما أنجزته فيها.',
    job_no_company: 'إحدى الوظائف بلا اسم جهة العمل. اكتب اسم الشركة.',
    no_numbers: 'لا يوجد رقم واحد في الإنجازات. أضِف نسبة أو مبلغًا أو عددًا إلى نقطة واحدة على الأقل.',
    few_numbers: 'قليل من الإنجازات يحمل رقمًا. أضِف رقمًا إلى نقطة أو نقطتين.',
    weak_bullets: 'نقاط كثيرة تبدأ باسم لا بفعل. ابدأ كل نقطة بفعل مثل «أدرت» أو «خفّضت».',
    few_skills: 'المهارات أقل من خمس. أضِف المهارات التي تستخدمها فعلًا.',
    no_languages: 'لا توجد لغات. أضِف اللغات ومستوى كل لغة.',
    language_no_level: 'لغة بلا مستوى. حدّد مستواك فيها.',
    no_education: 'لا يوجد تعليم. أضِف مؤهلك الدراسي.',
    gap: 'فجوة أكثر من سنة بين وظيفتين. أضِف ما كنت تفعله فيها.',
    too_long: 'السيرة أطول من اللازم. اختصرها إلى صفحتين.',
    one_language: 'السيرة بلغة واحدة. املأ حقول اللغة الأخرى إن كنت ستتقدّم بها.',
  },
  en: {
    contact_none: 'There is no email and no phone, so nobody can reach you. Add one way to get in touch.',
    contact_no_email: 'There is no email address. Add one you actually read.',
    contact_no_phone: 'There is no phone number. Add one that can be called.',
    no_name: 'The name is missing. Write it as it appears on your official papers.',
    no_headline: 'There is no job title under the name. Add it in one line.',
    no_location: 'There is no city or country. Add both.',
    summary_missing: 'There is no summary. Write three lines on your experience and your strongest result.',
    summary_short: 'The summary is very short. Bring it to about three lines.',
    summary_long: 'The summary is long. Cut it to the three points that matter.',
    experience_missing: 'There is no experience. Add at least one job with its dates.',
    job_no_start: 'One job has no start date. Add it.',
    job_no_end: 'One job has no end date. Add it, or write "present".',
    job_few_bullets: 'One job has fewer than two achievement lines. Add what you got done there.',
    job_no_company: 'One job has no employer. Write the company name.',
    no_numbers: 'Not one number appears in the achievements. Add a percentage, an amount or a count to at least one line.',
    few_numbers: 'Few achievement lines carry a number. Add one to a line or two.',
    weak_bullets: 'Many lines open with a noun instead of a verb. Open each with a verb such as "managed" or "cut".',
    few_skills: 'There are fewer than five skills. Add the ones you actually use.',
    no_languages: 'There are no languages. Add them, with a level for each.',
    language_no_level: 'One language has no level. Set it.',
    no_education: 'There is no education. Add your degree.',
    gap: 'There is a gap of more than a year between two jobs. Say what you did in it.',
    too_long: 'The CV is longer than it needs to be. Cut it to two pages.',
    one_language: 'The CV exists in one language only. Fill the other fields if you will apply with it.',
  },
};

function ratingCard() {
  const card = h('section', { class: 'card rating-card', id: 'rating-card' });
  paintRating(card);
  return card;
}

function paintRating(card) {
  if (!card) return;
  const { score, findings } = rateCv({ doc, cv: cv(), pageCount: lastPages || 1 });
  const words = { excellent: ['ممتازة', 'Excellent'], good: ['جيدة', 'Good'], fair: ['مقبولة', 'Fair'], weak: ['ضعيفة', 'Weak'] }[grade(score)];
  const top = findings.slice(0, 4);
  card.replaceChildren(
    h('div', { class: 'rating-head' },
      h('div', { class: 'rating-score' }, String(score), h('span', {}, '/100')),
      h('div', { class: 'rating-grade' },
        h('strong', {}, uiLang === 'ar' ? words[0] : words[1]),
        h('span', {}, uiLang === 'ar' ? `تقييم السيرة · ${findings.length} ملاحظة` : `CV rating · ${findings.length} notes`))),
    top.length
      ? h('ul', { class: 'rating-list' }, top.map(f => h('li', { class: `rating-item ${f.severity}` },
        h('span', { class: 'rating-dot' }),
        h('span', {}, (RATE_TEXT[uiLang] || RATE_TEXT.en)[f.id] || f.id))))
      : h('p', { class: 'import-hint' }, uiLang === 'ar' ? 'مفيش ملاحظات. السيرة كاملة من ناحية الشكل والمحتوى.' : 'No notes. Nothing structural is missing.'));
}

function refreshRating() {
  paintRating(document.getElementById('rating-card'));
}


// ---------------------------------------------------------------- preview
let previewTimer = 0;
let rendering = false;
let pending = false;

function fitLabel({ pages, level, reached, natural }) {
  const base = pagesLabel(pages);
  if (!level) return base;
  if (reached) return `${base} · ${uiLang === 'ar' ? 'مضغوط لمستوى' : 'fit level'} ${level}`;
  return `${base} · ${uiLang === 'ar' ? `مش ممكن تنزل تحت ${natural}` : `cannot fit under ${natural}`}`;
}

function pagesLabel(n) {
  if (uiLang === 'ar') return `${n} ${n === 1 ? 'صفحة' : 'صفحات'}`;
  return `${n} ${n === 1 ? 'page' : 'pages'}`;
}

function setStatus(text, kind = '') {
  const el = document.getElementById('status');
  if (el) { el.textContent = text; el.dataset.kind = kind; }
}

// A CV prints in one language. When the fields for that language are empty but the other language holds the text, the
// page comes out blank with nothing to explain it, so the editor says why and offers the switch in one click.
const blankResolved = (r) => !(r.header && r.header.name && r.header.name[0] && r.header.name[0].text) && (r.sections || []).length === 0;

function langMismatch() {
  const c = cv();
  const other = c.locale === 'ar' ? 'en' : 'ar';
  const probe = { ...doc, cvs: doc.cvs.map(x => (x.id === c.id ? { ...x, locale: other } : x)) };
  try { return blankResolved(resolve(probe, c.id)) ? null : other; } catch (err) { return null; }
}

function paintLangHint(resolved, empty) {
  const box = document.getElementById('lang-hint');
  if (!box) return;
  const other = empty || !blankResolved(resolved) ? null : langMismatch();
  box.hidden = !other;
  if (!other) return;
  const cur = cv().locale;
  const name = (l) => (l === 'ar' ? 'العربية' : 'English');
  box.querySelector('strong').textContent = uiLang === 'ar'
    ? `السيرة دي متظبطة على ${name(cur)} وحقول ${name(cur)} فاضية.`
    : `This CV prints in ${name(cur)}, and its ${name(cur)} fields are empty.`;
  box.querySelector('span').textContent = uiLang === 'ar'
    ? `النص اللي كتبته موجود في حقول ${name(other)}، عشان كده الصفحة بتطلع فاضية.`
    : `Your text is in the ${name(other)} fields, so the page comes out blank.`;
  const btn = box.querySelector('button');
  btn.textContent = uiLang === 'ar' ? `حوّل السيرة لـ${name(other)}` : `Switch this CV to ${name(other)}`;
  btn.onclick = () => { cv().locale = other; saveDoc(doc); rerender(); schedulePreview(); };
}

function schedulePreview() {
  clearTimeout(previewTimer);
  setStatus(t('rendering'));
  previewTimer = setTimeout(doRender, 450);
}

async function doRender() {
  if (rendering) { pending = true; return; }
  rendering = true;
  try {
    const resolved = resolve(doc, cv().id);
    const host = document.getElementById('pages');
    const { pages, level, reached, natural } = await preview(resolved, host, { target: cv().style.fitTarget || 1 });
    lastPages = pages;
    lastLevel = level;
    // An empty CV has nothing to report: no page count to claim and no PDF worth downloading. The note under the status
    // is the only thing that should speak until there is a word on the page.
    const empty = cvIsEmpty();
    const hint = document.getElementById('empty-hint');
    if (hint) hint.hidden = !empty;
    paintLangHint(resolved, empty);
    setStatus(empty ? '' : fitLabel({ pages, level, reached, natural }), empty ? '' : (reached ? 'ok' : 'warn'));
    const btn = document.getElementById('download');
    if (btn) { if (empty) btn.setAttribute('disabled', ''); else btn.removeAttribute('disabled'); }
    refreshRating();
  } catch (err) {
    setStatus(String(err.message || err), 'error');
  } finally {
    rendering = false;
    if (pending) { pending = false; schedulePreview(); }
  }
}

async function download() {
  const btn = document.getElementById('download');
  btn?.setAttribute('disabled', '');
  setStatus(t('rendering'));
  try {
    lastPdf = await pdf(resolve(doc, cv().id), { level: 0 });
    const name = pdfFileName(cv().name);
    const url = URL.createObjectURL(new Blob([lastPdf], { type: 'application/pdf' }));
    const a = h('a', { href: url, download: `${name}.pdf` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    setStatus(`${pagesLabel(lastPages)} · ${Math.round(lastPdf.length / 1024)} KB`, 'ok');
  } catch (err) {
    setStatus(String(err.message || err), 'error');
  } finally {
    btn?.removeAttribute('disabled');
  }
}

// ---------------------------------------------------------------- import
// An import is a suggestion, not a decision. Every value the parser found is shown with the line it came from, and
// nothing reaches the document until the person presses the button, because a CV that quietly arrives half wrong costs
// more time than typing it.
const SECTION_PATHS = ['experience', 'education', 'skills', 'languages', 'courses'];

function importLabel(f) {
  const section = { experience: 'experience', education: 'education', skills: 'skills', languages: 'languages', courses: 'courses' }[f.path];
  if (section) return word('section', section);
  return { 'personal.fullName': t('name'), 'personal.headline': t('headline'), 'personal.email': t('email'), 'personal.phone': t('phone'),
    'personal.city': t('city'), 'personal.country': t('country'), 'personal.link': t('link'), 'personal.birthDate': t('birthDate'),
    'personal.nationality': t('nationality'), 'personal.maritalStatus': t('maritalStatus'), 'personal.militaryStatus': t('militaryStatus'),
    summary: t('summary') }[f.path] || f.label;
}

function importValue(f) {
  if (f.path === 'experience') return (f.value ? `${f.value} ${word('section', 'experience')}` : '');
  if (f.path === 'education') return (f.value ? `${f.value} ${word('section', 'education')}` : '');
  if (f.path === 'skills' || f.path === 'languages' || f.path === 'courses') return (Array.isArray(f.value) ? f.value.join(' · ') : String(f.value));
  return String(f.value);
}

async function readFileLines(file) {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.docx')) return docxLines(await file.arrayBuffer());
  if (name.endsWith('.txt')) return (await file.text()).split(/\r?\n/).map(text => ({ text, size: 0 }));
  if (name.endsWith('.pdf')) {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const { pdfLines } = await import('./import/pdftext.js');
    return pdfLines(pdfjs, new Uint8Array(await file.arrayBuffer()));
  }
  throw new Error(uiLang === 'ar' ? 'الملف لازم يكون PDF أو Word' : 'the file has to be a PDF or Word document');
}

function openImport() {
  const chosen = new Set();
  let parsed = null;
  const input = h('input', { type: 'file', accept: '.pdf,.docx,.txt,application/pdf', class: 'file-input', id: 'import-file', dir: 'ltr' });
  const review = h('div', { class: 'review', id: 'import-review' });
  const hint = h('p', { class: 'import-hint' }, t('importHint'));
  const applyBtn = h('button', { class: 'primary', disabled: true, id: 'import-apply' }, t('importApply'));
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' },
    h('h2', {}, t('importTitle')),
    hint,
    input,
    review,
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'ghost', onclick: () => modal.remove() }, t('importCancel')),
      applyBtn));
  const modal = h('div', { class: 'modal', id: 'import-modal' }, sheet);
  document.body.append(modal);

  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    review.replaceChildren(h('p', { class: 'import-hint' }, t('importReading')));
    applyBtn.disabled = true;
    chosen.clear();
    try {
      const lines = await readFileLines(file);
      if (!lines.length) { review.replaceChildren(h('p', { class: 'import-hint' }, t('importNoText'))); return; }
      parsed = parseCv(lines);
      if (!parsed.fields.length) { review.replaceChildren(h('p', { class: 'import-hint' }, t('importNothing'))); return; }
      review.replaceChildren(
        h('p', { class: 'import-hint' }, t('importFound')),
        ...parsed.fields.map((f) => {
          const box = h('input', { type: 'checkbox', checked: true });
          box.addEventListener('change', () => { if (box.checked) chosen.add(f); else chosen.delete(f); applyBtn.disabled = !chosen.size; });
          chosen.add(f);
          const low = f.confidence < 0.7;
          return h('label', { class: `rev-row${low ? ' low' : ''}` },
            box,
            h('span', { class: 'rev-body' },
              h('span', { class: 'rev-label' }, importLabel(f), low ? h('span', { class: 'badge' }, t('importReview')) : null),
              // dir=auto, not the CV's language: a phone number and an email read left to right even inside an
              // Arabic sheet, and forcing the sheet's direction on them displays "+20 100 123 4567" backwards.
              h('span', { class: 'rev-value', dir: 'auto' }, importValue(f)),
              f.source && f.source !== importValue(f) ? h('span', { class: 'rev-source', dir: 'auto' }, `${t('importSource')}: ${f.source.length > 90 ? `${f.source.slice(0, 88)}…` : f.source}`) : null));
        }),
        parsed.skipped.length ? h('p', { class: 'import-hint' }, `${parsed.skipped.length} ${t('importSkipped')}: ${parsed.skipped.slice(0, 3).map(s => s.line).join(' · ')}`) : null);
      applyBtn.disabled = false;
    } catch (err) {
      review.replaceChildren(h('p', { class: 'import-hint' }, String(err.message || err)));
    }
  });

  applyBtn.addEventListener('click', () => {
    if (!parsed || !chosen.size) return;
    const added = applyImport(parsed, [...chosen]);
    modal.remove();
    setStatus(`${added} ${t('importDone')}`, 'ok');
  });
}

// Writes the chosen values into the document. A section replaces its list outright (there is no honest way to merge two
// lists of jobs), and a CV that was empty takes the imported language so its page is not blank after the import.
function applyImport(parsed, chosen) {
  const loc = parsed.locale;
  const P = doc.profile;
  const wasEmpty = cvIsEmpty();
  let n = 0;
  for (const f of chosen) {
    const p = f.path;
    if (p === 'personal.link') {
      P.personal.links = [{ id: (P.personal.links && P.personal.links[0] && P.personal.links[0].id) || 'li', url: f.value }];
      n++;
    } else if (p.startsWith('personal.')) {
      const k = p.slice('personal.'.length);
      if (P.personal[k] && typeof P.personal[k] === 'object') P.personal[k] = { ...P.personal[k], [loc]: f.value };
      else P.personal[k] = f.value;
      n++;
    } else if (p === 'summary') {
      P.summary = { ...P.summary, [loc]: f.value };
      n++;
    } else if (SECTION_PATHS.includes(p)) {
      P[p] = (parsed.profile[p] || []).map((item, i) => ({
        ...item,
        id: item.id || `${p[0]}${Date.now().toString(36)}${i}`,
        ...(item.bullets ? { bullets: item.bullets.map((b, bi) => ({ ...b, id: b.id || `b${Date.now().toString(36)}${bi}` })) } : {}),
      }));
      n++;
    }
  }
  if (wasEmpty && cv().locale !== loc) cv().locale = loc;
  touch();
  rerender();
  schedulePreview();
  return n;
}

// ---------------------------------------------------------------- shell
function rerender() {
  const host = document.getElementById('editor');
  host.replaceChildren(...editor());
  document.documentElement.lang = uiLang;
  document.documentElement.dir = UI[uiLang].dir;
}

function shell() {
  const app = document.getElementById('app');
  app.replaceChildren(
    h('header', { class: 'topbar' },
      h('div', { class: 'brand-line' },
        h('div', { class: 'brand' }, h('span', { class: 'mark' }, APP_NAME), h('span', { class: 'tag' }, 'v0.1.0-local')),
        h('span', { id: 'sync', class: 'sync' }, '')),
      h('div', { class: 'actions' },
        h('button', { id: 'account', class: 'ghost', onclick: accountClick }, uiLang === 'ar' ? 'دخول بـGoogle' : 'Sign in'),
        h('button', { class: 'ghost', onclick: () => { uiLang = uiLang === 'ar' ? 'en' : 'ar'; localStorage.setItem('cv-studio.ui', uiLang); rerender(); paintSync(); } }, uiLang === 'ar' ? 'English' : 'العربية'),
        h('button', { id: 'nav-apps', class: 'ghost', onclick: () => showView(view === 'apps' ? 'editor' : 'apps') }, t('navApps')),
        h('button', { id: 'nav-cover', class: 'ghost', onclick: () => showView(view === 'cover' ? 'editor' : 'cover') }, t('navCover')),
        h('button', { id: 'import', class: 'ghost', onclick: openImport }, t('importCv')),
        h('button', { id: 'download', class: 'primary', disabled: true, onclick: download }, t('download')),
        h('button', { class: 'ghost', onclick: () => { if (confirm(t('confirmReset'))) { const fresh = blankDoc(); Object.assign(doc, fresh); touch(); rerender(); } } }, t('reset')))),
    h('main', { class: 'layout' },
      h('div', { class: 'tabs' },
        h('button', { class: 'tab active', 'data-panel': 'editor', onclick: (e) => showPanel(e, 'editor') }, t('edit')),
        h('button', { class: 'tab', 'data-panel': 'preview', onclick: (e) => showPanel(e, 'preview') }, t('preview'))),
      h('section', { id: 'editor', class: 'panel editor-panel' }),
      h('aside', { class: 'panel preview-panel' },
        h('div', { class: 'preview-head' }, h('span', { id: 'status' }, t('rendering'))),
        h('div', { id: 'empty-hint', class: 'empty-hint', hidden: true },
          h('strong', {}, t('empty')),
          h('span', {}, uiLang === 'ar'
            ? 'لسه مفيش حاجة مكتوبة. ابدأ بالبيانات الشخصية من تبويب «تحرير»، والمعاينة هتتحدّث لوحدها.'
            : 'Nothing written yet. Start with your personal details in the Edit tab; the preview updates by itself.')),
        h('div', { id: 'lang-hint', class: 'empty-hint', hidden: true },
          h('strong', {}, ''),
          h('span', {}, ''),
          h('button', { class: 'ghost', type: 'button' }, '')),
        h('div', { id: 'pages', class: 'pages', title: t('preview') }))),
    // The tracker and the letter are siblings of the editor layout, not children of it: hiding the layout must not
    // hide them.
    h('main', { id: 'tracker', class: 'tracker-view', hidden: true }),
    h('main', { id: 'cover', class: 'tracker-view', hidden: true }));
  rerender();
}

// Two views in one page: the CV, and the list of jobs it went to. The tracker is not a second app, it is the same
// document's other half, so switching is a swap of what the page shows and nothing reloads.
function showView(name) {
  view = name;
  const layout = document.querySelector('.layout');
  const tracker = document.getElementById('tracker');
  const cover = document.getElementById('cover');
  if (!layout || !tracker || !cover) return;
  layout.hidden = name !== 'editor';
  tracker.hidden = name !== 'apps';
  cover.hidden = name !== 'cover';
  document.getElementById('nav-apps')?.classList.toggle('on', name === 'apps');
  document.getElementById('nav-cover')?.classList.toggle('on', name === 'cover');
  const persist = () => { saveDoc(doc); if (user && !adopting) queueRemote(); };
  if (name === 'apps') mountTracker(tracker, { doc, t, uiLang, onChange: persist });
  if (name === 'cover') mountCover(cover, { doc, cv: cv(), t, uiLang, onChange: persist });
}

function showPanel(e, name) {
  const root = document.querySelector('.layout');
  root.dataset.panel = name;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.panel === name));
}

shell();
warmUp().then(() => schedulePreview()).catch(err => setStatus(`engine: ${err.message}`, 'error'));
finishRedirect().catch(err => setStatus(String(err.message || err), 'error')).finally(initAuth);

