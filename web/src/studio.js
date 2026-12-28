import { persistableDocument } from './document-state.js';
import {layoutRoute} from '../../contracts/layout-versions/route.mjs';
// Pure product logic for the six-template studio: which looks ship, what an ATS can and cannot read, how a CV is
// copied for another job or the other language, which imported fields start ticked, and the DOCX / JSON exports.
// No DOM and no network, so scripts/studio-check.mjs can prove every rule in Node.

// Six looks chosen for distinct jobs. The historical ats field describes family risk only; the UI uses
// atsTemplateRisk to include the selected variant and never promises a parser will read any template. The engine still knows the old twenty ids (the
// contracts registry is frozen); the picker offers these six and old documents are migrated to the nearest one.
export const SIX_TEMPLATES = [
  { id: 'clean-1', kind: 'ats', ats: 'safe', colour: '#1F3A5F',
    name: { ar: 'ATS — عمود واحد', en: 'ATS — one column' },
    note: { ar: 'اختيار أبسط للتقديم: عمود واحد وعناوين قياسية. الشكل أ يضع بيانات التواصل تحت الاسم.', en: 'Simpler application layout: one column and standard headings. Look A puts contact details below the name.' } },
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
    note: { ar: 'عناوين الأقسام في هامش جانبي، مريح في العربية والإنجليزية. قد تقرأ بعض أدوات استخراج النص العناوين بترتيب مختلف.', en: 'Section names in a side gutter, comfortable in Arabic and English. Some text extractors may place the headings before the content.' } },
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
const STANDARD_SECTIONS = ['summary', 'experience', 'education', 'skills', 'languages', 'courses'];
const STANDARD_TITLES = {
  en: ['Summary','Experience','Education','Skills','Languages','Courses'],
  ar: ['نبذة مهنية','الخبرة العملية','التعليم','المهارات','اللغات','الدورات التدريبية'],
};
const plainRuns = runs => (runs || []).map(run => run.text || '').join('');
const normalized = value => String(value ?? '').normalize('NFKC')
  .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ')
  .replace(/\p{Cf}|[\u064b-\u065f\u0670]/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// A layout recommendation, not an ATS score or certification. In version B the full contact line
// occupies a separate auto-width header cell in clean-1; a long line can split the name (even in EN).
export function atsTemplateRisk(cv, templateId = cv.templateId) {
  const route = layoutRoute(cv, 'web-local');
  if (route.status !== 'ok' || !SIX_TEMPLATES.some(t => t.id === templateId)) return 'unknown';
  if (templateId === 'creative-1' || templateId === 'organised-1') return 'complex';
  if (templateId === 'clean-1' && route.variant === 'b') return 'check';
  return 'simple';
}

/**
 * Preflight hints from the same resolved (visible) content the PDF renderer uses.
 * A PDF extraction check compares visible text samples, not the decisions of a third-party ATS.
 * Missing resolved content/actual extraction stays unknown; hidden text is never counted.
 */
export function atsCheck({ doc, cv, resolved = null, pageCount = 0, pdfText = null }) {
  const risk = atsTemplateRisk(cv);
  const out = [{ id:'template', level: risk === 'simple' ? 'ok' : risk === 'unknown' ? 'unknown' : 'warn', detail: risk }];
  out.push({ id:'pages', level: !pageCount ? 'unknown' : pageCount <= 2 ? 'ok' : 'warn', detail: pageCount ? String(pageCount) : '' });
  if (!resolved || !resolved.header || !Array.isArray(resolved.sections)) {
    for (const id of ['photo','contact','name','headings','order','dates','skills','textlayer']) out.push({id,level:'unknown'});
    return out;
  }
  const locale = resolved.locale === 'ar' ? 'ar' : 'en';
  const header = resolved.header;
  const contacts = (header.contacts || []).flatMap(c => c.runs || []);
  const emailOn = contacts.some(r => r.kind === 'email' && normalized(r.text));
  const phoneOn = contacts.some(r => r.kind === 'phone' && normalized(r.text));
  out.push({id:'photo',level:header.photo ? 'warn' : 'ok'});
  out.push({id:'contact',level:emailOn && phoneOn ? 'ok' : emailOn || phoneOn ? 'warn' : 'bad'});
  out.push({id:'name',level:normalized(plainRuns(header.name)) ? 'ok' : 'bad'});
  const nonStandard = resolved.sections.filter(s => {
    const i = STANDARD_SECTIONS.indexOf(s.kind);
    return i < 0 || normalized(s.title?.text) !== normalized(STANDARD_TITLES[locale][i]);
  });
  out.push({id:'headings',level:nonStandard.length ? 'warn' : 'ok',detail:nonStandard.map(s=>s.kind).join(',')});
  const order = resolved.sections.map(s=>s.kind).filter(k=>STANDARD_SECTIONS.includes(k));
  const canonical = STANDARD_SECTIONS.filter(k=>order.includes(k));
  out.push({id:'order',level:order.join()===canonical.join()?'ok':'warn'});
  const itemsOf = kind => resolved.sections.filter(s=>s.kind===kind).flatMap(s=>s.items||[]);
  const jobs = itemsOf('experience').filter(it=>(it.lines||[]).some(l=>l.role==='title' && normalized(plainRuns(l.runs))));
  const originals = new Map((doc?.profile?.experience || []).map(it=>[it.id,it]));
  const visible = path=>cv.fields?.[path]?.visible !== false;
  const dated = jobs.filter(it=>(it.lines||[]).some(l=>l.role==='date') && originals.get(it.id)?.start &&
    visible(`experience.${it.id}.start`) && visible(`experience.${it.id}.end`)).length;
  out.push({id:'dates',level:!jobs.length?'warn':dated===jobs.length?'ok':'warn',detail:`${dated}/${jobs.length}`});
  const skills = itemsOf('skills').flatMap(it=>it.lines||[]).filter(l=>l.role==='tag'&&normalized(plainRuns(l.runs)));
  out.push({id:'skills',level:skills.length>=5?'ok':'warn',detail:String(skills.length)});
  if (pdfText == null) out.push({id:'textlayer',level:'unknown'});
  else {
    const extracted = normalized(pdfText);
    // Include the complete visible name, contact text and content of every visible section. Compare
    // normalized whole phrases, retaining Arabic word order; warn for partial/non-logical extraction.
    // Distinct probes are checked once; this does not measure a parser's semantic interpretation.
    const samples = [...new Set([
      plainRuns(header.name), plainRuns(header.headline),
      ...(header.contacts||[]).map(c=>plainRuns(c.runs)),
      ...resolved.sections.flatMap(s=>[s.title?.text,...(s.items||[]).flatMap(it=>(it.lines||[]).map(l=>plainRuns(l.runs)))])
    ].map(normalized).filter(Boolean))];
    const hay = ' ' + extracted + ' ';
    const found = samples.filter(t=>hay.includes(' '+t+' ')).length;
    out.push({id:'textlayer',level:!extracted?'bad':!samples.length?'warn':found===samples.length?'ok':'warn',detail:`${found}/${samples.length}`});
  }
  return out;
}

// Keywords from a pasted job post: which of its meaningful words already appear in the CV, and which do not. A
// stopword list keeps "the/and/with" from drowning the signal; Arabic words are kept whole (no stemming claim).
const STOP = new Set(('the and with for you your our are will have has this that from who can all any per etc job work team role years year experience required skills ability strong good excellent including include responsibilities qualifications preferred plus using use used day days month months arabic english من في على إلى عن أن إن ما لا لم لن هو هي كان كانت يكون تكون هذا هذه ذلك التي الذي مع بعد قبل عند لدى بين غير كل أي كما قد لقد يتم تم كون ذات نفس نحو لدى عليه فيها منه بها له لها سنوات سنة خبرة عمل وظيفة مطلوب مهارات قدرة جيد ممتاز ضمن خلال بشكل').split(/\s+/));
export function keywordMatch(resolved, posting) {
  const locale = resolved.locale === 'ar' ? 'ar' : 'en';
  // Whole-token matching over the typed values only. Substring matching over the JSON claimed "excel" was
  // present inside "excellent" and "java" inside "javascript", and the photo's base64 could match anything;
  // ids and keys are not CV text either. A leading Arabic definite article is folded on both sides so
  // «المحاسبة» in the CV still answers «محاسبة» in the posting.
  const fold = (w) => (w.length > 4 && w.startsWith('ال') ? w.slice(2) : w);
  const tokensOf = (text) => (String(text || '').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]{2,}/gu) || []).map(fold);
  // Work only from resolved text in this version and language, not hidden profile data or image bytes.
  const typed = [
    plainRuns(resolved.header?.name), plainRuns(resolved.header?.headline),
    ...(resolved.header?.contacts || []).map(c=>plainRuns(c.runs)),
    ...(resolved.sections || []).flatMap(s=>(s.items||[]).flatMap(it=>(it.lines||[]).map(l=>plainRuns(l.runs))))
  ];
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
  if(copy.render!=null){
    const route=layoutRoute(copy,'web-local');
    copy.style={...copy.style,layoutVersion:route.status==='ok'?route.version:'choice-required'};
    if(route.status==='ok')copy.style.variant=route.variant;else delete copy.style.variant;
    delete copy.render;
  }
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
    const key = (e) => {
      const end = String(e.end || '').trim();
      if (!end) return '9999-99'; // current role / still studying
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
  return JSON.stringify({ app: 'cv-studio', kind: 'backup', version: 1, exportedAt: new Date().toISOString(), document: persistableDocument(doc) }, null, 2);
}
export function parseBackup(text) {
  const data = JSON.parse(text);
  const doc = data && data.document ? data.document : data;
  if (!doc || doc.schemaVersion !== 1 || !doc.profile || typeof doc.profile !== 'object' || Array.isArray(doc.profile)
    || !Array.isArray(doc.cvs) || !doc.cvs.length
    || doc.cvs.some(c => !c || typeof c !== 'object' || typeof c.id !== 'string' || !c.id)) {
    throw new Error('not a CVLineo-compatible backup');
  }
  return persistableDocument(doc);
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
/** Export only the selected, resolved CV. Never read the shared profile here: it contains hidden private fields. */
export function docxBytes(resolved) {
  if (!resolved?.header || !Array.isArray(resolved.sections)) throw new Error('A resolved CV is required');
  const rtl = resolved.dir === 'rtl';
  const paras = [];
  const para = (text, { bold = false, size = 22, heading = false } = {}) => {
    if (!String(text || '').trim()) return;
    paras.push(`<w:p><w:pPr>${rtl ? '<w:bidi/>' : ''}${heading ? '<w:spacing w:before="240" w:after="80"/>' : ''}</w:pPr>` +
      `<w:r><w:rPr>${rtl ? '<w:rtl/>' : ''}${bold || heading ? '<w:b/>' : ''}<w:sz w:val="${heading ? 26 : size}"/></w:rPr>` +
      `<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`);
  };
  const text = runs => (runs || []).map(r => r.text).join('').replace(/[\u2066-\u2069]/g, '');
  para(text(resolved.header.name), { bold: true, size: 36 });
  para(text(resolved.header.headline));
  // One contact line, joined exactly like the PDF's (the template joins with ' · '), so the same CV reads the same
  // in Word and in the exported PDF (Ahmed 2026-12-28).
  para(resolved.header.contacts.map(c => text(c.runs)).filter(Boolean).join(' · '));
  for (const section of resolved.sections) {
    para(text([section.title]), { heading: true });
    const tags = section.items.length && section.items.every(i => i.lines.length === 1 && i.lines[0].role === 'tag');
    if (tags) {
      const items = section.items.map(i=>i.lines[0]);
      const ungrouped = items.filter(i=>!i.group);
      para(ungrouped.map(i=>text(i.runs)).join(' · '));
      let group = null, names = [];
      const flush = () => { if (group != null) { para(group+':', {bold:true}); para(names.join(' · ')); } };
      for (const item of items.filter(i=>i.group)) {
        const label=text(item.group);
        if (label !== group) { flush(); group=label; names=[]; }
        names.push(text(item.runs));
      }
      flush();
    } else for (const item of section.items) for (const line of item.lines) {
      para((line.role==='bullet'?'• ':'')+text(line.runs), {bold:line.role==='title'});
    }
  }
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras.join('')}` +
    `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return zipStore([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/document.xml', documentXml],
  ]);
}
