// The site's front door. It carries no engine and no document: it says what the product does, and the only two actions
// on it open the editor. Every string is in the two tables below — Arabic in Modern Standard Arabic, English in full,
// never a mixed screen — and the product name comes from brand.js, so the name is one file. The Arabic pages print
// «سيرة» and the English pages print "Sira": the same word in the script of the page, never both at once.
import { APP_NAME, APP_NAME_AR, APP_VERSION } from './brand.js';

const TEXT = {
  ar: {
    brand: APP_NAME_AR,
    brandHome: `${APP_NAME_AR} — الصفحة الرئيسية`,
    title: `${APP_NAME_AR} — محرر سيرة ذاتية بالعربية والإنجليزية`,
    description: 'سيرة: محرر سيرة ذاتية مجاني بالعربية والإنجليزية. استيراد من PDF و Word مع مراجعة كل حقل، ستة قوالب منها قالب ATS بعمود واحد، وتصدير إلى PDF و Word. التحميل مجاني دون حساب، والحساب للمزامنة فقط.',
    kicker: '«سيرة» — من السيرة الذاتية نفسها',
    h1: 'سيرة ذاتية سليمة، بالعربية والإنجليزية',
    lede: 'استورد سيرتك من PDF أو Word، وراجع كل حقل، وشاهد الصفحة تتغيّر أمامك أثناء التحرير. ستة قوالب — منها قالب ATS بعمود واحد — وتصدير إلى PDF و Word ونسخة JSON احتياطية.',
    open: 'افتح المحرر',
    hero: 'ابدأ مجانًا دون حساب',
    importCta: 'لديّ سيرة قديمة — استوردها',
    quiet: 'التحميل مجاني. يعمل على جهازك، والحساب للمزامنة فقط — ليس شرطًا للبدء أو التحميل.',
    specimen: 'PDF · Word · ATS · عربي وإنجليزي · دون حساب',
    lang: 'English',
    langLabel: 'Switch to English',
    bandTitle: 'بياناتك تبقى معك',
    bandText: 'تُحفظ السيرة على جهازك، ويُقرأ الاستيراد داخل المتصفح. لا حساب إلزامي، ولا رفع إلى مكان آخر إلا إذا فعّلت المزامنة بنفسك.',
    privacy: 'الخصوصية',
    note: `v${APP_VERSION}`,
    features: [
      ['استيراد من PDF و Word', 'اقرأ سيرتك الموجودة، وراجع كل حقل قبل اعتماده، وصحّح ما قُرئ خطأً.'],
      ['ستة قوالب', 'ATS بعمود واحد، وكلاسيكي، وحديث، وتنفيذي، وإبداعي مع تحذير فرز، ومنظّم عربي وإنجليزي.'],
      ['نسخة لكل وظيفة', 'بيانات أساسية واحدة ونسخة لكل وظيفة، ونسختان عربية وإنجليزية مترابطتان.'],
      ['معاينة لحظية', 'تُرسم الصفحة بالمحرك نفسه الذي يُخرج ملف PDF، فما تراه هو ما يُرسل.'],
      ['العربية والإنجليزية', 'كل حقل بلغتين، وتُخرج السيرة باللغة التي تختارها، بأرقام عربية أو لاتينية.'],
      ['متتبع التقديم', 'الصق رابط الوظيفة، وسجّل أين قدّمت وإلى أين وصل الأمر.'],
      ['خطاب تقديم وتقييم', 'خطاب مبني على ما في سيرتك فعلًا، وتقييم يقول لك بدقة ما ينقص.'],
    ],
  },
  en: {
    brand: APP_NAME,
    brandHome: `${APP_NAME} — home`,
    title: `${APP_NAME} — a CV in Arabic and English`,
    description: 'Sira is a free CV editor in Arabic and English. Import from PDF or Word and review every field, choose from six templates including a one-column ATS look, and export to PDF and Word. Downloading is free with no account; an account is only for sync.',
    kicker: 'From the Arabic word for a life story',
    h1: 'A CV that comes out right, in Arabic and English',
    lede: 'Import your CV from PDF or Word, review every field, and watch the page change as you edit. Six templates — including a one-column ATS look — with export to PDF, Word and a JSON backup.',
    open: 'Open the editor',
    hero: 'Start free — no account',
    importCta: 'I have an old CV — import it',
    quiet: 'Downloading is free. It runs on your device, and an account is only for sync — never required to start or download.',
    specimen: 'PDF · Word · ATS · Arabic and English · No account needed',
    lang: 'العربية',
    langLabel: 'التبديل إلى العربية',
    bandTitle: 'Your data stays with you',
    bandText: 'The CV is stored on your device and the import is read in the browser. No account is required, and nothing leaves the machine unless you turn on sync yourself.',
    privacy: 'Privacy',
    note: `v${APP_VERSION}`,
    features: [
      ['Import from PDF and Word', 'Read the CV you already have, review every field before it lands, and fix what was read wrong.'],
      ['Six templates', 'One-column ATS, classic, modern, executive, creative with a screening warning, and an organised Arabic and English look.'],
      ['A version per job', 'One shared profile, a version for each job, and linked Arabic and English twins.'],
      ['Live preview', 'The page is drawn by the same engine that makes the PDF, so what you see is what you send.'],
      ['Arabic and English', 'Every field in both languages, printed in the one you choose, with either digit set.'],
      ['Applications tracker', 'Paste a job link, and record what you applied to and what came back.'],
      ['Cover letter and rating', 'A letter built from what your CV actually says, and a rating that names what is missing.'],
    ],
  },
};

// Blocked storage (private mode, cookies off) must not blank the front door:
// the language choice is a convenience, never a gate on reading the page.
const storedLang = () => { try { return localStorage.getItem('cv-studio.landing'); } catch { return null; } };
let lang = storedLang() || ((navigator.language || '').toLowerCase().startsWith('ar') ? 'ar' : 'en');
if (lang !== 'ar' && lang !== 'en') lang = 'en';
const t = () => TEXT[lang];

function paint() {
  const x = t();
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = x.title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', x.description);
  document.getElementById('brand-name').textContent = x.brand;
  document.getElementById('brand-link').setAttribute('aria-label', x.brandHome);
  document.getElementById('foot-brand').textContent = x.brand;
  for (const [id, key] of [['kicker', 'kicker'], ['h1', 'h1'], ['lede', 'lede'], ['open-top', 'open'], ['open-hero', 'hero'],
    ['open-import', 'importCta'], ['quiet', 'quiet'], ['specimen', 'specimen'],
    ['band-title', 'bandTitle'], ['band-text', 'bandText'], ['open-band', 'open'], ['foot-privacy', 'privacy'], ['foot-note', 'note']]) {
    const el = document.getElementById(id);
    if (el) el.textContent = x[key];
  }
  const langButton = document.getElementById('lang');
  langButton.textContent = x.lang;
  langButton.setAttribute('aria-label', x.langLabel);
  document.getElementById('features').replaceChildren(...x.features.map(([title, body]) =>
    Object.assign(document.createElement('article'), {
      className: 'card',
      innerHTML: `<h2></h2><p></p>`,
    })));
  // fill after creating, so text from the table is never parsed as markup
  document.querySelectorAll('#features .card').forEach((card, i) => {
    card.querySelector('h2').textContent = x.features[i][0];
    card.querySelector('p').textContent = x.features[i][1];
  });
}

document.getElementById('lang').addEventListener('click', () => {
  lang = lang === 'ar' ? 'en' : 'ar';
  // One language choice for the whole site: the editor reads cv-studio.ui,
  // so choosing English here must not open an Arabic editor.
  try { localStorage.setItem('cv-studio.landing', lang); localStorage.setItem('cv-studio.ui', lang); } catch { /* choice lasts for this visit only */ }
  paint();
});
paint();
