// Pure product logic for the six-template studio: which looks ship, what an ATS can and cannot read, how a CV is
// copied for another job or the other language, which imported fields start ticked, and the DOCX / JSON exports.
// No DOM and no network, so scripts/studio-check.mjs can prove every rule in Node.

// Six looks, chosen for distinct jobs, not twenty near-duplicates. `ats` is honest about reading order: a single
// column with standard headings parses cleanly; a panel or a heading gutter can scramble the order some parsers
// extract, so those two carry a warning instead of a promise. The engine still knows the old twenty ids (the
// contracts registry is frozen); the picker offers these six and old documents are migrated to the nearest one.
export const SIX_TEMPLATES = [
  { id: 'clean-1', kind: 'ats', ats: 'safe', colour: '#1F3A5F',
    name: { ar: 'ATS — عمود واحد', en: 'ATS — one column' },
    note: { ar: 'الأأمن لأنظمة الفرز: عمود واحد وعناوين قياسية.', en: 'Safest for screening systems: one column, standard headings.' } },
  { id: 'classic-1', kind: 'classic', ats: 'safe', colour: '#6E1F2A',
    name: { ar: 'كلاسيكي', en: 'Classic' },
    note: { ar: 'ترويسة في المنتصف، مناسب للأكاديمي والحكومي.', en: 'Centred masthead, suited to academic and government roles.' } },
  { id: 'minimal-1', kind: 'modern', ats: 'safe', colour: '#2F5D50',
    name: { ar: 'حديث هادئ', en: 'Modern minimal' },
    note: { ar: 'مساحات واسعة وعمود واحد، يقرأ جيدًا على الشاشة والورق.', en: 'Generous spacing, one column, calm on screen and paper.' } },
  { id: 'executive-1', kind: 'executive', ats: 'safe', colour: '#8A6D3B',
    name: { ar: 'تنفيذي', en: 'Executive' },
    note: { ar: 'اسم أكبر وحضور أثقل للمناصب القيادية.', en: 'A larger name and heavier presence for leadership roles.' } },
  { id: 'creative-1', kind: 'creative', ats: 'warn', colour: '#5B2333',
    name: { ar: 'إبداعي', en: 'Creative' },
    note: { ar: 'لوحة علوية ملوّنة. جميل للعين، لكن بعض أنظمة الفرز تقرأ ترتيبه خطأ — أرسل نسخة ATS عند التقديم عبر بوابة.', en: 'A coloured header panel. Good to look at, but some parsers read its order wrong — send the ATS version through portals.' } },
  { id: 'organised-1', kind: 'bilingual', ats: 'caution', colour: '#14494A',
    name: { ar: 'منظّم عربي/إنجليزي', en: 'Organised AR/EN' },
    note: { ar: 'عناوين الأقسام في هامش جانبي، مريح في العربية والإنجليزية. أغلب الأنظمة تقرؤه، وبعضها يقدّم العناوين على المحتوى.', en: 'Section names in a side gutter, comfortable in Arabic and English. Most systems read it; a few pull the headings before the content.' } },
];

const LEGACY = {
  'sidebar-1': 'organised-1', 'sidebarcolour-1': 'organised-1', 'band-1': 'creative-1', 'bandcolour-1': 'creative-1',
  'timeline-1': 'minimal-1', 'tabular-1': 'clean-1', 'compact-1': 'clean-1', 'institutional-1': 'classic-1',
  'boldheaders-1': 'executive-1', 'twotone-1': 'creative-1', 'magazine-1': 'executive-1', 'cards-1': 'minimal-1',
  'marker-1': 'creative-1', 'framed-1': 'classic-1',
};
export const migrateTemplateId = (id) =>
  SIX_TEMPLATES.some(t => t.id === id) ? id : (LEGACY[id] || 'clean-1');
export const templateMeta = (id) => SIX_TEMPLATES.find(t => t.id === migrateTemplateId(id));

// ---------------------------------------------------------------- ATS check
const txt = (v, locale) => (v && typeof v === 'object' ? (v[locale] || v.und || v.en || v.ar || '') : (v || '')).trim();
const STANDARD_SECTIONS = ['summary', 'experience', 'education', 'skills', 'languages', 'courses'];

/**
 * What a screening system will meet, as named checks rather than a score. `pageCount` is the real rendered count
 * (0 = not rendered yet, reported as unknown instead of guessed).
 * @returns {{id:string, level:'ok'|'warn'|'bad'|'unknown', detail?:string}[]}
 */
export function atsCheck({ doc, cv, pageCount = 0, pdfText = null }) {
  const locale = cv.locale === 'ar' ? 'ar' : 'en';
  const P = doc.profile || {};
  const personal = P.personal || {};
  const out = [];
  const meta = templateMeta(cv.templateId);
  out.push({ id: 'template', level: meta.ats === 'safe' ? 'ok' : meta.ats === 'caution' ? 'warn' : 'bad', detail: meta.id });
  // Visibility mirrors the resolver: an explicit field toggle wins, otherwise the preset decides (the
  // service-worker preset prints the photo by default), and email/phone print unless explicitly hidden.
  const fieldVisible = (path, dflt) => {
    const f = cv.fields && cv.fields[path];
    return f && typeof f.visible === 'boolean' ? f.visible : dflt;
  };
  const photoOn = fieldVisible('personal.photo', cv.preset === 'service-worker') && !!personal.photo;
  out.push({ id: 'photo', level: photoOn ? 'warn' : 'ok' });
  const emailOn = fieldVisible('personal.email', true) && txt(personal.email);
  const phoneOn = fieldVisible('personal.phone', true) && txt(personal.phone);
  out.push({ id: 'contact', level: emailOn && phoneOn ? 'ok' : (emailOn || phoneOn ? 'warn' : 'bad') });
  out.push({ id: 'name', level: txt(personal.fullName, locale) ? 'ok' : 'bad' });
  // Printed order is the sections' `order`, not their array position: a restored or synced document can
  // carry the array in any order, and the resolver sorts before printing.
  const visible = [...(cv.sections || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .filter(s => s.visible !== false).map(s => s.kind);
  const nonStandard = visible.filter(k => !STANDARD_SECTIONS.includes(k));
  out.push({ id: 'headings', level: nonStandard.length ? 'warn' : 'ok', detail: nonStandard.join(',') });
  const order = visible.filter(k => STANDARD_SECTIONS.includes(k));
  const canonical = STANDARD_SECTIONS.filter(k => order.includes(k));
  out.push({ id: 'order', level: order.join() === canonical.join() ? 'ok' : 'warn' });
  out.push({ id: 'pages', level: !pageCount ? 'unknown' : pageCount <= 2 ? 'ok' : 'warn', detail: pageCount ? String(pageCount) : '' });
  const jobs = (P.experience || []).filter(e => txt(e.title, locale));
  const dated = jobs.filter(e => e.start).length;
  out.push({ id: 'dates', level: !jobs.length ? 'bad' : dated === jobs.length ? 'ok' : 'warn', detail: `${dated}/${jobs.length}` });
  const skills = (P.skills || []).filter(s => txt(s.name, locale));
  out.push({ id: 'skills', level: skills.length >= 5 ? 'ok' : skills.length ? 'warn' : 'bad', detail: String(skills.length) });
  // Measured, not asserted: `pdfText` is the text extracted back out of the actual exported PDF bytes
  // (null = no export measured yet, reported unknown). A text layer that extracts empty is a picture,
  // and one that extracts without the name or email will not answer an ATS search for either. Arabic
  // extraction can return visual word order, so any name token or the email/phone digits count.
  if (pdfText == null) {
    out.push({ id: 'textlayer', level: 'unknown' });
  } else {
    const extracted = String(pdfText).replace(/\s+/g, ' ').trim();
    const hay = extracted.toLowerCase();
    const digits = extracted.replace(/\D/g, '');
    const nameTokens = txt(personal.fullName, locale).toLowerCase().split(/\s+/).filter(w => w.length > 1);
    const email = txt(personal.email).toLowerCase();
    const phoneDigits = txt(personal.phone).replace(/\D/g, '');
    const identifiable = (email && hay.includes(email))
      || nameTokens.some(w => hay.includes(w))
      || (phoneDigits.length >= 7 && digits.includes(phoneDigits.slice(-9)));
    out.push({
      id: 'textlayer',
      level: !extracted ? 'bad' : identifiable ? 'ok' : 'warn',
      detail: `${extracted.length}`,
    });
  }
  return out;
}

// Keywords from a pasted job post: which of its meaningful words already appear in the CV, and which do not. A
// stopword list keeps "the/and/with" from drowning the signal; Arabic words are kept whole (no stemming claim).
const STOP = new Set(('the and with for you your our are will have has this that from who can all any per etc job work team role years year experience required skills ability strong good excellent including include responsibilities qualifications preferred plus using use used day days month months arabic english من في على إلى عن أن إن ما لا لم لن هو هي كان كانت يكون تكون هذا هذه ذلك التي الذي مع بعد قبل عند لدى بين غير كل أي كما قد لقد يتم تم كون ذات نفس نحو لدى عليه فيها منه بها له لها سنوات سنة خبرة عمل وظيفة مطلوب مهارات قدرة جيد ممتاز ضمن خلال بشكل').split(/\s+/));
export function keywordMatch(doc, cv, posting) {
  const locale = cv.locale === 'ar' ? 'ar' : 'en';
  // Whole-token matching over the typed values only. Substring matching over the JSON claimed "excel" was
  // present inside "excellent" and "java" inside "javascript", and the photo's base64 could match anything;
  // ids and keys are not CV text either. A leading Arabic definite article is folded on both sides so
  // «المحاسبة» in the CV still answers «محاسبة» in the posting.
  const fold = (w) => (w.length > 4 && w.startsWith('ال') ? w.slice(2) : w);
  const tokensOf = (text) => (String(text || '').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]{2,}/gu) || []).map(fold);
  const typed = [];
  // A catalogue value is not a word the CV says: marital status "single" matched a posting that said "single" and the
  // person was told their CV carries a keyword it never prints.
  const CATALOGUE = new Set(['maritalStatus', 'militaryStatus', 'birthDate', 'drivingLicense']);
  const walk = (v, key) => {
    if (key === 'id' || key === 'photo' || CATALOGUE.has(key)) return;
    if (typeof v === 'string') typed.push(v);
    else if (Array.isArray(v)) v.forEach(x => walk(x));
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, k));
  };
  walk(doc.profile || {});
  const hay = new Set(typed.flatMap(tokensOf));
  const words = [...new Set(String(posting || '').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]{2,}/gu) || [])]
    .filter(w => !STOP.has(w) && !/^\d+$/.test(w));
  const matched = words.filter(w => hay.has(fold(w)));
  const missing = words.filter(w => !hay.has(fold(w)));
  return { total: words.length, matched, missing, locale };
}

// ---------------------------------------------------------------- versions
const clone = (v) => JSON.parse(JSON.stringify(v));
let seq = 0;
const newId = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

// A copy for a specific job: same shared profile, its own template/sections/name, linked back to its source so the
// pair can be found again. Editing the profile edits every version (one source of truth); the version owns how it
// prints. That split is stated in the UI, not hidden.
// A version keeps the profile it was written from. Importing replaces the live profile with the file's own, so the
// version that was open before the import would otherwise render the imported person's name and jobs — the work it
// held gone even though the version is still on the list. These two keep each version's profile with it.
export function snapshotProfile(doc, id) {
  const cv = doc.cvs.find(c => c.id === id);
  if (cv && doc.profile) cv.profile = clone(doc.profile);
  return cv || null;
}

// Every version without a profile of its own belongs to the person whose profile is live. Before that live profile is
// replaced — by an import, or by switching to a version that belongs to someone else — they all take a copy, otherwise
// they follow the new person and print their name.
export function archiveLiveVersions(doc) {
  let n = 0;
  for (const c of doc.cvs || []) {
    if (!c.profile && doc.profile) { c.profile = clone(doc.profile); n++; }
  }
  return n;
}

// Opening a version: same person means nothing to swap. A version that carries a profile of its own belongs to someone
// else, so the live person is archived onto their versions and that person is brought forward.
export function switchCvProfile(doc, fromId, toId) {
  const to = doc.cvs.find(c => c.id === toId);
  if (!to) return false;
  if (!to.profile) {
    const from = doc.cvs.find(c => c.id === fromId);
    if (from && !from.profile) return false;
    return false;
  }
  archiveLiveVersions(doc);
  const next = to.profile;
  delete to.profile;
  doc.profile = clone(next);
  return true;
}

// The editor never sits on a version while showing another person's profile. If the active version went away, land on
// one of the live person's own; if the active version is someone else's, bring that person forward.
export function ensureActiveProfile(doc) {
  const active = (doc.cvs || []).find(c => c.id === doc.activeCvId);
  if (active && active.profile) {
    archiveLiveVersions(doc);
    const next = active.profile;
    delete active.profile;
    doc.profile = clone(next);
    return active.id;
  }
  if (active) return active.id;
  const live = (doc.cvs || []).find(c => !c.profile);
  if (live) { doc.activeCvId = live.id; return live.id; }
  const first = (doc.cvs || [])[0];
  if (!first) return '';
  if (first.profile) { doc.profile = clone(first.profile); delete first.profile; }
  doc.activeCvId = first.id;
  return first.id;
}

export function duplicateCv(doc, sourceId, name) {
  const src = doc.cvs.find(c => c.id === sourceId) || doc.cvs[0];
  const copy = clone(src);
  copy.id = newId('cv');
  copy.name = name || `${src.name} — نسخة`;
  copy.sourceCvId = src.id;
  copy.updatedAtMillis = Date.now();
  doc.cvs.push(copy);
  return copy;
}

// The other-language twin: same everything, locale flipped, pair-linked both ways. Fields stay editable per
// language in the shared profile, so the twin never overwrites the original's text.
export function languageTwin(doc, sourceId) {
  const src = doc.cvs.find(c => c.id === sourceId) || doc.cvs[0];
  const other = src.locale === 'ar' ? 'en' : 'ar';
  const existing = doc.cvs.find(c => c.id !== src.id && c.locale === other && (c.pairCvId === src.id || src.pairCvId === c.id));
  if (existing) return existing;
  const copy = clone(src);
  copy.id = newId('cv');
  copy.locale = other;
  copy.name = other === 'ar' ? `${src.name} — عربي` : `${src.name} — English`;
  copy.pairCvId = src.id;
  copy.updatedAtMillis = Date.now();
  src.pairCvId = copy.id;
  doc.cvs.push(copy);
  return copy;
}

export function deleteCv(doc, id) {
  if (doc.cvs.length <= 1) return false;
  const i = doc.cvs.findIndex(c => c.id === id);
  if (i < 0) return false;
  doc.cvs.splice(i, 1);
  for (const c of doc.cvs) { if (c.pairCvId === id) delete c.pairCvId; if (c.sourceCvId === id) delete c.sourceCvId; }
  if (doc.activeCvId === id) doc.activeCvId = doc.cvs[0].id;
  // A deletion made while signed out has to survive the next merge: without this the account's copy came back the
  // moment the person signed in, and the version they deleted was on the list again.
  if (!Array.isArray(doc.deletedCvIds)) doc.deletedCvIds = [];
  doc.deletedCvIds = doc.deletedCvIds.filter(d => d && d.id !== id).concat([{ id, at: Date.now() }]);
  return true;
}

// ---------------------------------------------------------------- import review
// Fields the parser is unsure about start unticked. Pre-ticking them (the old behaviour) meant one press of
// "apply" wrote guesses into the CV; now the confident fields are one press and the guesses are a deliberate act.
export const importStartsTicked = (field) => (field.confidence ?? 1) >= 0.7;

// An uploaded old CV arrives in whatever order its author left it. Arranging is mechanical, not
// rewriting: dated entries newest first (an open-ended "present" job first), undated entries keep
// their relative order after the dated ones, and skills/languages/courses lose exact duplicates.
// Nothing is invented, reworded or dropped beyond a duplicate — this is the local parser's tidy-up,
// done on the device; no AI service is called and the file never leaves the browser.
export function arrangeImportedSection(kind, items) {
  const list = [...(items || [])];
  if (kind === 'experience' || kind === 'education') {
    // A role that runs to today has no end date to sort by, and "present" is not a date: read as one it produced an
    // empty key, and the newest job on the CV was sorted to the bottom of the list under four older ones. The screen
    // promises newest first, so an open-ended role is the largest key there is, in either language.
    const OPEN = /^(?:present|now|current|date|till now|until now|الآن|الان|حاليًا|حاليا|حتى الآن|حتي الان|حتي الآن|تاريخ الحاضر)$/i;
    const key = (e) => {
      const end = String(e.end || '').trim();
      if (!end || OPEN.test(end)) return '9999-99'; // current role / still studying
      const m = end.match(/(\d{4})(?:-(\d{1,2}))?/);
      return m ? `${m[1]}-${(m[2] || '12').padStart(2, '0')}` : '';
    };
    return list
      .map((item, i) => ({ item, i, k: key(item) }))
      .sort((a, b) => (a.k && b.k ? b.k.localeCompare(a.k) || a.i - b.i : a.k ? -1 : b.k ? 1 : a.i - b.i))
      .map(x => x.item);
  }
  const nameOf = (item) => {
    const v = item && item.name;
    const s = v && typeof v === 'object' ? (v.und || v.ar || v.en || '') : (v || '');
    return String(s).trim().toLowerCase().replace(/\s+/g, ' ');
  };
  const seen = new Set();
  return list.filter(item => {
    const k = nameOf(item);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Applying an imported section merges instead of replacing: what is already written stays, imported
// entries that are not already there are added, and exact duplicates (same title/company/start for a
// job, same degree/school/start for education, same name for skills/languages/courses) are skipped.
// Replacing the whole list meant ticking one imported section silently deleted entries the file did
// not mention; a merge can be undone entry by entry, a replacement cannot.
export function mergeImportedSection(kind, existing, imported) {
  // One value per row, not every language glued together: an imported row may carry only the language it was read
  // in, and comparing "العربية|Arabic" with "العربية" is how the same language arrived twice.
  const vals = (v) => {
    if (v == null) return [];
    const one = (x) => String(x == null ? '' : x).trim().toLowerCase().replace(/\s+/g, ' ');
    if (typeof v === 'object') return [v.und, v.ar, v.en].map(one).filter(Boolean);
    return one(v) ? [one(v)] : [];
  };
  const same = (a, b) => {
    const va = vals(a);
    return vals(b).some(y => va.includes(y));
  };
  // A degree read out of a PDF often carries its field ("بكالوريوس تجارة | محاسبة") where the row on this device
  // says only the degree, so one containing the other is the same degree.
  const sameDegree = (a, b) => {
    if (same(a, b)) return true;
    const vb = vals(b);
    return vals(a).some(x => vb.some(y => x.length > 3 && y.length > 3 && (x.includes(y) || y.includes(x))));
  };
  const isDuplicate = (item, kept) => {
    if (!item || typeof item !== 'object') return false;
    if (kind === 'experience') {
      return kept.some(k => same(item.title, k.title) && same(item.company, k.company)
        && vals(item.start).join('') === vals(k.start).join(''));
    }
    if (kind === 'education') return kept.some(k => same(item.school, k.school) && sameDegree(item.degree, k.degree));
    return kept.some(k => same(item.name, k.name));
  };
  const kept = [];
  for (const item of [...(existing || []), ...(imported || [])]) {
    // An entry with no identifying text at all (a blank row the editor added) is kept, not merged away.
    const blank = !vals(item && item.name).length && !(item && (item.title || item.degree));
    if (!blank && isDuplicate(item, kept)) continue;
    kept.push(item);
  }
  // Dated sections re-sort newest first; name lists keep the person's own order (existing first),
  // and blank editor rows survive — arrangeImportedSection would drop nameless entries.
  return (kind === 'experience' || kind === 'education') ? arrangeImportedSection(kind, kept) : kept;
}

// ---------------------------------------------------------------- exports
export function jsonBackup(doc) {
  return JSON.stringify({ app: 'cv-studio', kind: 'backup', version: 1, exportedAt: new Date().toISOString(), document: doc }, null, 2);
}
export function parseBackup(text) {
  const data = JSON.parse(text);
  const doc = data && data.document ? data.document : data;
  if (!doc || doc.schemaVersion !== 1 || !doc.profile || typeof doc.profile !== 'object' || Array.isArray(doc.profile)
    || !Array.isArray(doc.cvs) || !doc.cvs.length
    || doc.cvs.some(c => !c || typeof c !== 'object' || typeof c.id !== 'string' || !c.id)) {
    throw new Error('not a CV Studio backup');
  }
  return doc;
}

// A real .docx with no library: a stored (uncompressed) zip holding the three parts Word needs. The text is the
// resolved plain content in reading order — one column, standard headings — so it is also the most ATS-friendly
// file the app hands out.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipStore(files) {
  const enc = new TextEncoder();
  const chunks = []; const central = []; let offset = 0;
  for (const [name, text] of files) {
    const data = enc.encode(text); const nameB = enc.encode(name); const crc = crc32(data);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(8, 0, true);
    head.setUint32(14, crc, true); head.setUint32(18, data.length, true); head.setUint32(22, data.length, true);
    head.setUint16(26, nameB.length, true);
    chunks.push(new Uint8Array(head.buffer), nameB, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
    cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameB.length, true); cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cenSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let at = 0; for (const c of all) { out.set(c, at); at += c.length; }
  return out;
}
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const HEADINGS = {
  ar: { summary: 'الملخص', experience: 'الخبرة', education: 'التعليم', skills: 'المهارات', languages: 'اللغات', courses: 'الدورات' },
  en: { summary: 'Summary', experience: 'Experience', education: 'Education', skills: 'Skills', languages: 'Languages', courses: 'Courses' },
};
export function docxBytes(doc, cv) {
  const locale = cv.locale === 'ar' ? 'ar' : 'en';
  const rtl = locale === 'ar';
  const style = (cv && cv.style) || {};
  // Same rule as the PDF: the language decides the digits unless the person chose a set in the settings.
  const localDigits = locale === 'ar' && !(style.digitsChosen && style.digits === 'latin');
  // A version keeps the profile it was written from. Printing the live profile instead put the imported person's name
  // on a Word file made from an older version, and the file looked right until it was read.
  const P = (cv && cv.profile) || doc.profile || {}; const personal = P.personal || {};
  const paras = [];
  const para = (text, { bold = false, size = 22, heading = false } = {}) => {
    if (!String(text || '').trim()) return;
    // One w:rPr per run: OOXML allows at most one, and the Arabic path used to emit two (rtl in its own),
    // which strict Word builds repair or refuse.
    paras.push(`<w:p><w:pPr>${rtl ? '<w:bidi/>' : ''}${heading ? '<w:spacing w:before="240" w:after="80"/>' : ''}</w:pPr>` +
      `<w:r><w:rPr>${rtl ? '<w:rtl/>' : ''}${bold || heading ? '<w:b/>' : ''}<w:sz w:val="${heading ? 26 : size}"/></w:rPr>` +
      `<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`);
  };
  para(txt(personal.fullName, locale), { bold: true, size: 36 });
  para(txt(personal.headline, locale));
  para([personal.email, personal.phone, txt(personal.city, locale), txt(personal.country, locale),
    ...((personal.links || []).map(l => l.url).filter(Boolean))].filter(Boolean).join(' | '));
  const MONTHS = {
    ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  };
  const LEVELS = {
    ar: { native: 'اللغة الأم', fluent: 'بطلاقة', advanced: 'متقدم', intermediate: 'متوسط', basic: 'أساسي', expert: 'خبير' },
    en: { native: 'Native', fluent: 'Fluent', advanced: 'Advanced', intermediate: 'Intermediate', basic: 'Basic', expert: 'Expert' },
  };
  const OPEN = /^(?:present|now|current|till now|until now|to date|date|الآن|الان|حاليًا|حاليا|حتى الآن|حتي الان|حتي الآن|تاريخ الحاضر)$/i;
  const arDigits = (v) => String(v).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
  // A date is printed in the language of the document, never as a stored machine value: "2019-01" is not a date a
  // person reads, and a Latin "present" has no place in an Arabic CV.
  const fmtDate = (v) => {
    const s = String(v ?? '').trim();
    if (!s) return '';
    if (OPEN.test(s)) return locale === 'ar' ? 'حتى الآن' : 'Present';
    const ym = /^(\d{4})-(\d{1,2})$/.exec(s);
    if (ym) { const name = MONTHS[locale][Number(ym[2]) - 1]; if (name) return localDigits ? arDigits(`${name} ${ym[1]}`) : `${name} ${ym[1]}`; }
    return localDigits ? arDigits(s) : s;
  };
  const SEP = locale === 'ar' ? '، ' : ', ';
  // A heading that opens nothing is a blank section in a file a recruiter reads: it is printed only when it has a line.
  const section = (heading, lines) => {
    const body = (lines || []).filter((l) => String(typeof l === 'string' ? l : (l && l.text) || '').trim());
    if (!body.length) return;
    para(heading, { heading: true });
    for (const line of body) {
      if (typeof line === 'string') para(line);
      else para(line.text, { bold: Boolean(line.bold) });
    }
  };
  const visible = (cv.sections || []).filter(s => s.visible !== false).sort((a, b) => a.order - b.order).map(s => s.kind);
  for (const kind of visible) {
    if (kind === 'summary') section(HEADINGS[locale].summary, [txt(P.summary, locale)]);
    if (kind === 'experience') {
      const lines = [];
      for (const e of P.experience || []) {
        lines.push({ text: [txt(e.title, locale), txt(e.company, locale), txt(e.location, locale)].filter(Boolean).join(' — '), bold: true });
        lines.push([fmtDate(e.start), fmtDate(e.end)].filter(Boolean).join(' – '));
        for (const b of e.bullets || []) {
          const t = txt(b.text, locale);
          if (String(t || '').trim()) lines.push(`• ${t}`);
        }
      }
      section(HEADINGS[locale].experience, lines);
    }
    if (kind === 'education') {
      const lines = [];
      for (const e of P.education || []) {
        lines.push({ text: [txt(e.degree, locale), txt(e.field, locale), txt(e.school, locale)].filter(Boolean).join(' — '), bold: true });
        lines.push([[fmtDate(e.start), fmtDate(e.end)].filter(Boolean).join(' – '), txt(e.grade, locale)].filter(Boolean).join(' | '));
      }
      section(HEADINGS[locale].education, lines);
    }
    if (kind === 'skills') section(HEADINGS[locale].skills, [(P.skills || []).map(s => txt(s.name, locale)).filter(Boolean).join(SEP)]);
    if (kind === 'languages') {
      const levels = LEVELS[locale];
      section(HEADINGS[locale].languages, [(P.languages || []).map(l => [txt(l.name, locale), levels[String(l.level || '').toLowerCase()] || l.level].filter(Boolean).join(': ')).filter(Boolean).join(' | ')]);
    }
    if (kind === 'courses') section(HEADINGS[locale].courses, (P.courses || []).map(c => [txt(c.name, locale), txt(c.provider, locale), fmtDate(c.date)].filter(Boolean).join(' — ')));
  }
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras.join('')}` +
    `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`;
  return zipStore([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/document.xml', documentXml],
  ]);
}
