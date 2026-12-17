// How good is this CV, concretely?
//
// Not a score out of nothing: every point comes off for a named reason, and every reason says what to do about it. The
// rules are the ones a recruiter or an ATS actually applies to a first read — is there a way to contact the person, is
// there a summary, does each job say what was achieved rather than what was done, are the dates complete, is anything
// measured, does the CV exist in the language the job is advertised in.
//
// Pure: (document, cv, pageCount) in, findings out. No DOM, so it can be measured in Node against the corpus.

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const text = (v, locale) => (v && typeof v === 'object' ? (v[locale] || v.und || v.en || v.ar || '') : (v || '')).trim();
// What the printed page carries: the version's own language, or a value that has no language. Falling back to the other
// language rated an Arabic CV as named when its name was only written in English, and the page went out without one.
const printed = (v, locale) => (v && typeof v === 'object' ? (v[locale] || v.und || '') : (v || '')).trim();
const words = (s) => s.split(/\s+/).filter(Boolean).length;
const hasNumber = (s) => /\d/.test(s);

// A bullet that opens with a verb reads as an achievement; one that opens with a noun reads as a job description.
const EN_VERBS = new Set(`managed led built cut grew increased reduced launched delivered designed implemented created
negotiated owned ran drove improved achieved exceeded developed maintained supported trained hired wrote analysed analyzed
automated migrated integrated tested shipped planned coordinated organised organized handled resolved closed sold secured
generated saved scaled simplified standardised standardized introduced established founded expanded negotiated presented
reported supervised mentored`.split(/\s+/));

function startsWithVerb(s) {
  const first = s.replace(/^[^\p{L}]+/u, '').split(/\s+/)[0] || '';
  return EN_VERBS.has(first.toLowerCase());
}

const monthIndex = (v) => {
  const m = String(v || '').match(/^(\d{4})(?:-(\d{2}))?/);
  return m ? Number(m[1]) * 12 + (m[2] ? Number(m[2]) - 1 : 0) : null;
};

/**
 * @param {{doc:any, cv:any, pageCount?:number}} input
 * @returns {{score:number, findings:{id:string,severity:'high'|'medium'|'low',points:number,detail?:string}[]}}
 */
export function rateCv({ doc, cv, pageCount = 1 }) {
  const locale = cv.locale === 'ar' ? 'ar' : 'en';
  const P = doc.profile || {};
  const personal = P.personal || {};
  const findings = [];
  const add = (id, severity, points, detail) => findings.push({ id, severity, points, detail });

  // ---- contact: without these the CV cannot be answered
  if (!text(personal.email) && !text(personal.phone)) add('contact_none', 'high', 30);
  else if (!text(personal.email)) add('contact_no_email', 'high', 12);
  else if (!text(personal.phone)) add('contact_no_phone', 'medium', 6);
  if (!printed(personal.fullName, locale)) add('no_name', 'high', 20);
  if (!printed(personal.headline, locale)) add('no_headline', 'medium', 6);
  if (!text(personal.city, locale) && !text(personal.country, locale)) add('no_location', 'low', 3);

  // ---- summary
  const summary = text(P.summary, locale);
  const sw = words(summary);
  if (!summary) add('summary_missing', 'high', 12);
  else if (sw < 25) add('summary_short', 'medium', 6, `${sw}`);
  else if (sw > 110) add('summary_long', 'medium', 5, `${sw}`);

  // ---- experience
  const jobs = Array.isArray(P.experience) ? P.experience.filter(e => text(e.title, locale) || (e.bullets || []).length) : [];
  if (!jobs.length) add('experience_missing', 'high', 18);
  const bullets = [];
  for (const j of jobs) {
    for (const b of j.bullets || []) { const t = text(b.text, locale); if (t) bullets.push(t); }
    if (!j.start) add('job_no_start', 'medium', 5, text(j.title, locale));
    if (!j.end) add('job_no_end', 'medium', 3, text(j.title, locale));
    if ((j.bullets || []).filter(b => text(b.text, locale)).length < 2) add('job_few_bullets', 'medium', 4, text(j.title, locale));
    if (!text(j.company, locale) && !(j.company && j.company.und)) add('job_no_company', 'low', 3, text(j.title, locale));
  }
  const measured = bullets.filter(hasNumber).length;
  if (bullets.length && measured === 0) add('no_numbers', 'high', 12);
  else if (bullets.length && measured / bullets.length < 0.3) add('few_numbers', 'medium', 6, `${measured}/${bullets.length}`);
  if (locale === 'en' && bullets.length) {
    const verbs = bullets.filter(startsWithVerb).length;
    if (verbs / bullets.length < 0.5) add('weak_bullets', 'medium', 6, `${verbs}/${bullets.length}`);
  }

  // ---- skills, languages, education
  const skills = (P.skills || []).filter(s => text(s.name, locale));
  if (skills.length < 5) add('few_skills', skills.length ? 'medium' : 'high', skills.length ? 5 : 10, `${skills.length}`);
  const langs = (P.languages || []).filter(l => text(l.name, locale));
  if (!langs.length) add('no_languages', 'medium', 5);
  else if (langs.some(l => !l.level)) add('language_no_level', 'low', 2);
  if (!(P.education || []).filter(e => text(e.degree, locale)).length) add('no_education', 'medium', 6);

  // ---- dates: a gap between jobs is the question an interviewer asks first
  const spans = jobs
    .map(j => ({ start: monthIndex(j.start), end: j.end && /present|الآن|الان/i.test(String(j.end)) ? Infinity : monthIndex(j.end), title: text(j.title, locale) }))
    .filter(s => s.start !== null)
    .sort((a, b) => a.start - b.start);
  for (let i = 1; i < spans.length; i++) {
    const prevEnd = spans[i - 1].end;
    if (prevEnd !== null && prevEnd !== Infinity && spans[i].start - prevEnd > 12) {
      add('gap', 'medium', 5, `${Math.round((spans[i].start - prevEnd) / 12)}`);
      break;
    }
  }

  // ---- length
  if (pageCount > 2) add('too_long', 'medium', 6, `${pageCount}`);
  if (pageCount > 4) findings[findings.length - 1].severity = 'high';

  // ---- one language only
  const other = locale === 'ar' ? 'en' : 'ar';
  const otherHas = Boolean(text(personal.fullName, other) || text(P.summary, other));
  if (!otherHas) add('one_language', 'low', 2, other);

  const score = Math.max(0, Math.min(100, 100 - findings.reduce((n, f) => n + f.points, 0)));
  const order = { high: 0, medium: 1, low: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || b.points - a.points);
  return { score, findings };
}

export function grade(score) {
  if (score >= 90) return 'excellent';
  if (score >= 75) return 'good';
  if (score >= 55) return 'fair';
  return 'weak';
}
