// The site's front door. It carries no engine and no document: it says what the product does, and the only two actions
// on it open the editor. Every string is in the two tables below, and the product name comes from brand.js, so a real
// name is one line.
import { APP_NAME } from './brand.js';

const TEXT = {
  ar: {
    title: `${APP_NAME} — سيرة ذاتية عربي وإنجليزي`,
    h1: 'سيرة ذاتية تطلع صح — عربي وإنجليزي',
    lede: 'استورد سيرتك من PDF أو Word، عدّل كل حقل، وشوف الصفحة بتتغيّر قدامك. عشرين قالبًا، وتصدير PDF من نفس المحرك اللي شايفه على الشاشة.',
    open: 'افتح المحرر',
    hero: 'ابدأ من غير حساب',
    quiet: 'بيشتغل على جهازك. مفيش رفع ولا تسجيل.',
    lang: 'English',
    bandTitle: 'بياناتك تفضل معاك',
    bandText: 'السيرة بتتحفظ على جهازك، والاستيراد بيتقرأ في المتصفح. مفيش حساب إجباري، ومفيش رفع لمكان تاني إلا لو فعّلت المزامنة بنفسك.',
    privacy: 'الخصوصية',
    note: 'نسخة محلية، لسه مش منشورة',
    features: [
      ['استيراد من PDF وWord', 'اقرأ سيرتك الموجودة، راجع كل حقل قبل ما يتضاف، وصحّح اللي اتقري غلط.'],
      ['عشرين قالبًا', 'قوالب مبنية على الأكثر استخدامًا عند أصحاب العمل، بتبديل فوري بينها.'],
      ['معاينة لحظية', 'الصفحة بتترسم بنفس المحرك اللي بيطلع الـ PDF، فاللي شايفه هو اللي بيتبعت.'],
      ['عربي وإنجليزي', 'كل حقل بلغتين، والسيرة تطلع باللي تختاره، بأرقام عربية أو لاتينية.'],
      ['متتبع الوظائف', 'الصق رابط الوظيفة، وسجّل مين اتقدّم وإيه اللي حصل بعده.'],
      ['خطاب تقديم وتقييم', 'خطاب مبني على اللي في سيرتك فعلًا، وتقييم يقول لك بالظبط ناقص إيه.'],
    ],
  },
  en: {
    title: `${APP_NAME} — a CV in Arabic and English`,
    h1: 'A CV that comes out right — in Arabic and English',
    lede: 'Import your CV from PDF or Word, edit any field, and watch the page change as you type. Twenty templates, and a PDF exported by the same engine you are looking at.',
    open: 'Open the editor',
    hero: 'Start without an account',
    quiet: 'Runs on your device. Nothing uploaded, nothing to sign up for.',
    lang: 'العربية',
    bandTitle: 'Your data stays with you',
    bandText: 'The CV is stored on your device and the import is read in the browser. No account is required, and nothing leaves the machine unless you turn on sync yourself.',
    privacy: 'Privacy',
    note: 'local build, not published yet',
    features: [
      ['Import from PDF and Word', 'Read the CV you already have, review every field before it lands, and fix what was read wrong.'],
      ['Twenty templates', 'Looks built on what employers read most, switched instantly.'],
      ['Live preview', 'The page is drawn by the same engine that makes the PDF, so what you see is what you send.'],
      ['Arabic and English', 'Every field in both languages, printed in the one you choose, with either digit set.'],
      ['Applications tracker', 'Paste a job link, and record what you applied to and what came back.'],
      ['Cover letter and rating', 'A letter built from what your CV actually says, and a rating that names what is missing.'],
    ],
  },
};

let lang = (localStorage.getItem('cv-studio.landing') || (navigator.language || '').toLowerCase().startsWith('ar') ? 'ar' : 'en');
const t = () => TEXT[lang];

function paint() {
  const x = t();
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = x.title;
  document.getElementById('brand-name').textContent = APP_NAME;
  document.getElementById('foot-brand').textContent = APP_NAME;
  for (const [id, key] of [['h1', 'h1'], ['lede', 'lede'], ['open-top', 'open'], ['open-hero', 'hero'], ['quiet', 'quiet'],
    ['band-title', 'bandTitle'], ['band-text', 'bandText'], ['open-band', 'open'], ['foot-privacy', 'privacy'], ['foot-note', 'note']]) {
    const el = document.getElementById(id);
    if (el) el.textContent = x[key];
  }
  document.getElementById('lang').textContent = x.lang;
  document.getElementById('features').replaceChildren(...x.features.map(([title, body]) =>
    Object.assign(document.createElement('article'), {
      className: 'card',
      innerHTML: `<h3></h3><p></p>`,
    })));
  // fill after creating, so text from the table is never parsed as markup
  document.querySelectorAll('#features .card').forEach((card, i) => {
    card.querySelector('h3').textContent = x.features[i][0];
    card.querySelector('p').textContent = x.features[i][1];
  });
}

document.getElementById('lang').addEventListener('click', () => {
  lang = lang === 'ar' ? 'en' : 'ar';
  localStorage.setItem('cv-studio.landing', lang);
  paint();
});
paint();
