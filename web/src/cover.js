import {isPaginationMarker,withoutPaginationLines} from './pagination-marker.js';
// A cover letter drafted from the CV and the job posting, on the device, with no model and no network.
//
// This is deliberately not "write me a letter": a letter that invents experience is worse than no letter, and a CV
// builder that claims things the CV does not contain is a liability for the person sending it. So the letter is
// assembled from facts that are already in the document, and it names the words the posting asks for that the CV can
// actually back up. What it cannot find, it says out loud in the review line, and the person writes that part.
//
// Everything here is a pure function of (document, posting text), which is why it can be measured in Node.

const STOP = new Set(`a an the and or but if then than that this these those to of in on at for with from by as is are was were be been being
we you they he she it our your their his her its i me my mine us them will would can could should must may might do does did done have has had
not no yes all any more most other some such only own same so too very just about into over under again further once here there when where why how
what which who whom whose while during before after above below up down out off between both each few many much every either neither
job role position work working experience years year team teams company companies candidate candidates applicant applicants application
apply applying please required requirements responsibilities responsibility skills skill ability able strong good great excellent
the and with for you your we our will are is be a an of to in on at as by or from this that it its
و في من على إلى عن مع أن إن كان كانت هذا هذه ذلك تلك التي الذي الذين ما لا لم لن هل ثم قد كل بعض غير بين عند حتى أو أي أيضا نحن هم هو هي
لدى خلال بعد قبل حول دون سوف يتم يمكن يجب علينا لديها لديه وظيفة وظائف شركة شركات فريق فرق خبرة سنوات سنة مهارات مهارة مسؤوليات متطلبات
مطلوب مطلوبة الرجاء يرجى لدينا نبحث عن مميزات مزايا القدرة قادر جيد جيدة ممتاز ممتازة العمل
يفضل تفضل نفضل يطلب تطلب نطلب يشترط تشترط لديه لديها خبره خبرة سنوات سنة عام أعوام عمل وظائف شاغر شاغرة
دوام كامل جزئي مؤهل مؤهلات بكالوريوس دبلوم شهادة يجيد تجيد إجادة اتقان إتقان معرفة خبرات مسؤول مسؤولة
المهام الواجبات المسؤوليات المؤهلات المتطلبات الشروط الراتب التأمين بدل بدلات مزاياها شركتنا مؤسستنا
للمتقدمين المتقدمين للتقديم التقديم السيرة الذاتية سيرتك سيرتنا الوظيفة الشاغرة`
  .split(/\s+/).filter(Boolean));

const norm = (s) => String(s || '').toLowerCase()
  .replace(/[\u064B-\u065F\u0670]/g, '')
  .replace(/[^\p{L}\p{N}\s+#.]/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const stripClitic = (w) => (/^[\u0621-\u064A]/.test(w) && w.length > 4 ? w.replace(/^(?:وال|بال|فال|كال|لل|و|ل|ب|ف|ك)(?=[\u0621-\u064A]{3,})/, '') : w);

export function keywords(text, limit = 40) {
  const counts = new Map();
  for (const raw of norm(text).split(' ')) {
    const w = stripClitic(raw.replace(/^[.]+|[.]+$/g, ''));
    if (w.length < 3 || STOP.has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, limit)
    .map(([w, n]) => ({ word: w, n }));
}

// What the CV can honestly claim: the words it contains, from skills, titles, summary and bullets.
export function cvVocabulary(profile, locale) {
  const parts = [];
  const push = (v) => { if (v) parts.push(typeof v === 'string' ? withoutPaginationLines(v) : Object.values(v).map(withoutPaginationLines).join(' ')); };
  push(profile.summary && profile.summary[locale]);
  for (const s of profile.skills || []) push(s.name && (s.name.und || s.name[locale]));
  for (const e of profile.experience || []) {
    push(e.title && e.title[locale]);
    push(e.company && e.company.und);
    for (const b of e.bullets || []) push(b.text && b.text[locale]);
  }
  for (const e of profile.education || []) { push(e.degree && e.degree[locale]); push(e.field && e.field[locale]); }
  for (const c of profile.courses || []) push(c.name && c.name[locale]);
  return new Set(norm(parts.join(' ')).split(' ').filter(Boolean));
}

// The posting words this CV can back up, and the ones it cannot. Both are useful: the first is the letter's spine, the
// second is what the person has to answer themselves.
export function matchPosting(profile, locale, posting) {
  const vocab = cvVocabulary(profile, locale);
  // The job title's own words are not evidence of anything: "account" and "manager" match because the posting and the
  // headline both name the job. What is worth naming is the rest — the tools, the methods, the domain.
  const headline = new Set(norm((profile.personal && profile.personal.headline && profile.personal.headline[locale]) || '').split(' '));
  const matched = []; const missing = [];
  for (const k of keywords(posting, 60)) {
    if (headline.has(k.word)) continue;
    // A token that lost letters to the prefix strip, or is too short to carry meaning, is not a term: it is left out
    // rather than printed, because a list of what the posting asks for cannot contain a fragment.
    const isTerm = k.word.length >= 4 && !STOP.has(k.word) && /[\u0621-\u064A]{4,}|[A-Za-z]{3,}/.test(k.word);
    if (!isTerm) continue;
    if (vocab.has(k.word)) { if (matched.length < 12) matched.push(k.word); }
    else if (missing.length < 12) missing.push(k.word);
  }
  return { matched, missing };
}

// Text that came out of a PDF's text layer can carry marks in the wrong place ("حساًيبا" for "حسابًا"). That is visible
// and fixable in the import review sheet, where the person sees it next to the line it came from. It is not acceptable in
// a letter that goes to an employer, so a field carrying harakat is never quoted: the letter falls back to the next
// achievement, and to no sentence at all rather than a broken one.
const HARAKAT = /[\u064B-\u065F\u0670\u06D6-\u06ED]/;
export function quotable(s) {
  const text = String(s || '');
  if (!text.trim() || isPaginationMarker(text)) return false;
  if (HARAKAT.test(text)) return false;
  if (/(^|\s)[\u064B-\u065F\u0670]/.test(text)) return false;
  // A single Arabic letter standing as its own word is a word the extractor split ("تجا ز" for "تجاوز"), not a word.
  // (a lone conjunction "و" or "ف" is legitimate; any other single letter is a split word)
  if (/(^|\s)[\u0621-\u064A](\s|$)/.test(text.replace(/(^|\s)[وف](\s|$)/g, '$1$2'))) return false;
  return true;
}

// A bullet that carries a number is the strongest sentence a CV has; the letter quotes it rather than paraphrasing it
// into something the person cannot defend.
export function strongestBullet(profile, locale) {
  const bullets = [];
  for (const e of profile.experience || []) for (const b of e.bullets || []) {
    const t = withoutPaginationLines(b.text && b.text[locale]);
    if (t && t.trim() && quotable(t)) {
      const clean = t.trim();
      const last = clean.split(/\s+/).pop() || '';
      const prev = clean.split(/\s+/).slice(-2, -1)[0] || '';
      // A bullet that ends on a Latin product name ("... خلال C# و .NET") is a fragment in Arabic: prefer one that ends
      // on a word or a number, and let the Latin-ending one win only when there is nothing else.
      const score = (/\d/.test(clean) ? 2 : 1) - (/^[.A-Za-z]/.test(last) ? 2 : 0) - (/^(خلال|باستخدام|using|with)$/i.test(prev) ? 1 : 0);
      bullets.push({ text: clean, score, title: (e.title && e.title[locale]) || '' });
    }
  }
  bullets.sort((a, b) => b.score - a.score || b.text.length - a.text.length);
  return bullets[0] || null;
}

// The role the letter names is the CV's headline, not the first job title: a job title can carry the dates it was
// printed beside ("مدير حساب يناير 2022"), and a letter that opens with that reads as a machine wrote it.
const firstRole = (profile, locale) => {
  const headline = withoutPaginationLines(profile.personal && profile.personal.headline && profile.personal.headline[locale]);
  if (headline && headline.trim()) return headline.trim();
  const e = (profile.experience || [])[0];
  const t = withoutPaginationLines(e && e.title ? (e.title[locale] || '') : '');
  return t.replace(/\s*(?:\d{4}.*|(?:[A-Za-z]{3,9}\.?\s*)?\d{4})\s*$/, '').trim();
};

/**
 * @param {{profile:any, locale:'ar'|'en', posting:string, role?:string, company?:string, name?:string}} input
 * @returns {{text:string, matched:string[], missing:string[], hasPosting:boolean}}
 */
export function buildCoverLetter(input) {
  const { profile, locale, posting } = input;
  const ar = locale === 'ar';
  const name = withoutPaginationLines(input.name || (profile.personal.fullName && profile.personal.fullName[locale]) || '');
  const role = (input.role || '').trim() || firstRole(profile, locale);
  const company = (input.company || '').trim();
  // `missing` is returned for the screen only. It never enters the letter: a letter that lists what the person cannot do
  // argues against the interview it is asking for.
  const { matched, missing } = posting && posting.trim() ? matchPosting(profile, locale, posting) : { matched: [], missing: [] };
  const bullet = strongestBullet(profile, locale);
  const rawSummary = withoutPaginationLines((profile.summary && profile.summary[locale]) || '');
  const summary = quotable(rawSummary) ? tidySummary(rawSummary) : '';

  const lines = [];
  if (ar) {
    lines.push('السلام عليكم ورحمة الله وبركاته،');
    lines.push('');
    lines.push(role && company
      ? `أتقدّم لوظيفة ${role} في ${company}، وأرفق سيرتي الذاتية لهذا الغرض.`
      : role
        ? `أتقدّم لوظيفة ${role}، وأرفق سيرتي الذاتية لهذا الغرض.`
        : 'أتقدّم لهذه الوظيفة، وأرفق سيرتي الذاتية لهذا الغرض.');
    if (summary) lines.push('', summary);
    if (matched.length) {
      lines.push('', `من متطلبات الإعلان ${listWords(matched.slice(0, 5).map(printWord), 'ar')}، وكلها موجودة في خبرتي العملية كما هو موضّح في السيرة.`);
    }
    if (bullet) lines.push('', `ومن أمثلة ما أنجزته: ${sentence(cutTrailingClause(attachConjunction(bullet.text)))}`);
    lines.push('', 'أشكركم على وقتكم، وأنا على استعداد لأي استفسار.', '', name || '');
  } else {
    lines.push('Dear Hiring Manager,');
    lines.push('');
    lines.push(role && company
      ? `I am applying for the ${role} role at ${company}, and my CV is attached.`
      : role
        ? `I am applying for the ${role} role, and my CV is attached.`
        : 'I am applying for this role, and my CV is attached.');
    if (summary) lines.push('', summary);
    if (matched.length) {
      lines.push('', `The posting asks for ${listWords(matched.slice(0, 5).map(printWord), 'en')}, and that is the work my CV describes.`);
    }
    if (bullet) lines.push('', `One example: ${sentence(cutTrailingClause(attachConjunction(bullet.text)))}`);
    lines.push('', 'Thank you for your time.', '', name || '');
  }
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), matched, missing, hasPosting: Boolean(posting && posting.trim()) };
}

// Words that are abbreviations, not words: they are printed in capitals wherever they appear, in either language,
// because "sql" inside an Arabic sentence reads like raw data.
const ACRONYMS = new Set(['sql', 'crm', 'api', 'bi', 'html', 'css', 'js', 'seo', 'sap', 'erp', 'aws', 'gcp', 'ui', 'ux', 'hr', 'pm', 'qa', 'etl', 'c++', 'c#', 'excel']);
const printWord = (w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w);

// "و .NET" is not how anyone writes it: the conjunction attaches to the Latin word it joins.
const attachConjunction = (t) => String(t).replace(/(^|\s)و\s+(?=[.A-Za-z])/g, '$1و');

// "خفض معدل فقدان العملاء بنسبة 12% خلال C# و.NET" ends on a technology name bolted on by a preposition. Cutting the
// clause leaves a sentence the person could have written ("... بنسبة 12%.") and adds nothing that is not in the CV.
const cutTrailingClause = (t) => {
  const m = String(t).match(/^(.*?)\s+(?:من خلال|باستخدام|خلال|using|with)\s+[.A-Za-z][\w.#+ ]*$/i);
  return m && m[1].trim().length > 20 ? m[1].trim() : t;
};

// A summary that came from a bad import can end mid-sentence ("... باستخدام C++ .CRM SQL"). A letter must not repeat
// that: a trailing fragment with no stop is dropped, so the paragraph ends where a sentence ends.
function tidySummary(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (/[.!؟]$/.test(s)) return s;
  // the last sentence stop, and anything after it that is too short to be a sentence, goes
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf('؟'), s.lastIndexOf('!'));
  if (last > 20 && s.length - last < 30) return s.slice(0, last).replace(/[\s,،]+$/, '');
  return s;
}

function sentence(text) {
  const t = String(text || '').trim().replace(/[\s,،;؛]+$/, '');
  return /[.!؟]$/.test(t) ? t : `${t}.`;
}

function listWords(words, locale) {
  if (words.length <= 1) return words[0] || '';
  if (locale === 'ar') {
    // Arabic attaches the conjunction to the word it joins: "إدارة والمبيعات والعملاء", never "و العملاء".
    return words.map((w, i) => (i ? `و${w}` : w)).join(' ');
  }
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

// New reviewed draft path: exact visible CV facts only, with user-selected
// sections. Keyword overlap is not proof of proficiency or an ATS score.
export function reviewedCoverFacts(profile,locale,posting){
 const name=withoutPaginationLines(profile.personal?.fullName?.[locale]??''),headline=withoutPaginationLines(profile.personal?.headline?.[locale]??''),summary=withoutPaginationLines(profile.summary?.[locale]??'');
 const example=strongestBullet(profile,locale)?.text??'';
 const vocab=cvVocabulary(profile,locale),terms=[...new Set(norm(posting).split(' ').map(w=>w.replace(/^\.+|\.+$/g,'')).filter(w=>w&&(w.length>=3||ACRONYMS.has(w))&&!STOP.has(w)))];
 return {name,headline,summary,example,matched:terms.filter(w=>vocab.has(w)).slice(0,12).map(printWord),missing:terms.filter(w=>!vocab.has(w)).slice(0,12).map(printWord)};
}
export function buildReviewedCoverLetter({facts,locale,role='',company='',includeSummary=true,includeExample=true,includeMatches=true}){
 const ar=locale==='ar',r=role.trim()||facts.headline,c=company.trim(),lines=[ar?'السلام عليكم ورحمة الله وبركاته،':'Dear Hiring Manager,',''];
 lines.push(ar?(r?(c?'أتقدّم لوظيفة '+r+' في '+c+'، وأرفق سيرتي الذاتية.':'أتقدّم لوظيفة '+r+'، وأرفق سيرتي الذاتية.'):'أتقدّم لهذه الوظيفة، وأرفق سيرتي الذاتية.'):(r?(c?'I am applying for the '+r+' role at '+c+', and my CV is attached.':'I am applying for the '+r+' role, and my CV is attached.'):'I am applying for this role, and my CV is attached.'));
 const summary=withoutPaginationLines(facts.summary).trim(),example=withoutPaginationLines(facts.example).trim();
 if(includeSummary&&summary)lines.push('',summary);
 if(includeExample&&example)lines.push('',ar?'ومن الأمثلة الواردة في سيرتي:':'One example from my CV:',example);
 if(includeMatches&&facts.matched.length)lines.push('',ar?'من الكلمات الواردة في الإعلان والمذكورة في سيرتي: '+facts.matched.slice(0,5).join('، ')+'.':'Terms in the posting that also appear in my CV: '+facts.matched.slice(0,5).join(', ')+'.');
 lines.push('',ar?'شكرًا لوقتكم، وأتطلع إلى مناقشة طلبي.':'Thank you for your time. I look forward to discussing my application.','',facts.name.trim());
 return lines.join('\n').trim();
}
