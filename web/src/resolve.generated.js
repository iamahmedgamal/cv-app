// GENERATED FILE - do not edit. Source: contracts/reference/resolve.mjs
// source sha256 7c49a13cebda94fc2b752855b9ad56a004c5eead3be7b2a9219fc0ed778e18e9
// Regenerate: node scripts/make-web-resolver.mjs
// Reference resolver. This file defines the SEMANTICS of the contract. Kotlin (lane B) and TypeScript (lane C)
// implementations must produce identical resolved JSON for every corpus case. Do not "improve" it without a version bump.
import localesJson from '../../contracts/locales.json';
import tokensJson from '../../contracts/tokens.json';
import catalog_ar from '../../contracts/i18n/ar.json';
import catalog_en from '../../contracts/i18n/en.json';
const LOCALES = localesJson.locales;
const TPL = tokensJson.templates.items;
const catalogs = {
  'ar': catalog_ar,
  'en': catalog_en,
};
function catalog(l) { return Object.prototype.hasOwnProperty.call(catalogs, l) ? catalogs[l] : null; }
const SENSITIVE = ['photo', 'birthDate', 'nationality', 'maritalStatus', 'militaryStatus', 'address', 'drivingLicense'];
// Preset defaults for personal.* visibility. Any key not listed = hidden (sensitive) . 'fields' in the CV always wins.
export const PRESETS = {
  'fresh-graduate': { photo: false, birthDate: false, militaryStatus: true, drivingLicense: false },
  'experienced': { photo: false },
  'service-worker': { photo: true, birthDate: true, maritalStatus: true, militaryStatus: true, nationality: true, drivingLicense: true },
  'international': {},
  'no-personal-data': {},
  'custom': {}
};
const DIGITS = { 'arabic-indic': '٠١٢٣٤٥٦٧٨٩', 'eastern-arabic-indic': '۰۱۲۳۴۵۶۷۸۹' };
const RTL_RE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LATIN_RE = /[A-Za-z]/;
const LAT = String.raw`\(?\.?[A-Za-z][A-Za-z0-9+#.\-\/&]*\)?`;
const NUM = String.raw`\d+(?:[.,]\d+)?%?`;
// v1.0.4: a term (a Latin phrase may end in a number range) is a Latin phrase (Latin words and numbers joined by spaces, optional parentheses), or a number, or a number range/ratio (3.5/4.0, 2022-2024)
const TERM_RE = new RegExp(`${LAT}(?: (?:${LAT}|${NUM}(?:[\\/\\-\\u2013]${NUM})?))*|${NUM}(?:[\\/\\-\\u2013]${NUM})?`, 'g');

function localeInfo(code) { return LOCALES.find(l => l.code === code) || null; }
function dirOf(text, fallback) {
  const rtl = (text.match(new RegExp(RTL_RE.source, 'g')) || []).length;
  const lat = (text.match(new RegExp(LATIN_RE.source, 'g')) || []).length;
  if (!rtl && !lat) return fallback;
  return rtl >= lat ? 'rtl' : 'ltr';
}
// One digit system per document: every digit set the app can meet - ASCII, Arabic-Indic or Eastern Arabic-Indic -
// becomes the document's own set, so a numeral typed in the other system cannot sit beside the rest in a second one.
// An identifier is not a numeral: phone, email and URL runs are built without this call, so a phone number stays
// dialable whatever the document's digit system is.
function toDigits(s, digits) {
  const target = !digits || digits === 'latin' ? '0123456789' : (DIGITS[digits] || '0123456789');
  return s.replace(/[0-9\u0660-\u0669\u06F0-\u06F9]/g, c => {
    if (c >= '0' && c <= '9') return target[c.charCodeAt(0) - 0x30];
    if (c >= '\u0660' && c <= '\u0669') return target[c.charCodeAt(0) - 0x0660];
    return target[c.charCodeAt(0) - 0x06F0];
  });
}
// Split a text into runs. In an RTL locale, Latin/technical terms and numbers become isolated LTR runs.
export function runsOf(text, locDir, digits, kind = 'text') {
  if (locDir !== 'rtl') return [{ text: toDigits(text, digits), dir: dirOf(text, locDir), kind }];
  const runs = []; let last = 0; let m;
  TERM_RE.lastIndex = 0;
  while ((m = TERM_RE.exec(text))) {
    // v1.0.1: trailing sentence punctuation belongs to the RTL text, not to the Latin term ("CRM." -> "CRM" + ".")
    const term = m[0].replace(/[.\-\/&]+$/, '');
    if (!term) { TERM_RE.lastIndex = m.index + 1; continue; }
    // A numeral inside the RTL text takes the document's digit system too, or a page ends up with two systems
    if (m.index > last) runs.push({ text: toDigits(text.slice(last, m.index), digits), dir: 'rtl', kind });
    const isNum = /^\d/.test(term);
    runs.push({ text: isNum ? toDigits(term, digits) : term, dir: 'ltr', kind: isNum ? 'number' : 'latin-term', isolate: true });
    last = m.index + term.length;
    TERM_RE.lastIndex = last;
  }
  if (last < text.length) runs.push({ text: toDigits(text.slice(last), digits), dir: 'rtl', kind });
  return runs.filter(r => r.text.length);
}
const one = (text, dir, kind, isolate) => ({ text, dir, kind, ...(isolate ? { isolate: true } : {}) });
// v1.0.42: a date that contains RTL letters (Arabic month names, the "present" label) is one isolated RTL run, so it reads right to left; digits-only and Latin dates stay LTR.
const dateRun = s => one(s, dirOf(s, 'ltr'), 'date', true);
const MONTHS_OK = typeof Intl !== 'undefined';
function fmtYM(ym, fmt, locale, digits, T) {
  const [y, m] = ym.split('-');
  let s;
  if (fmt === 'YYYY' || !m) s = y;
  else if (fmt === 'MMM YYYY') s = `${T('date.mmm.' + (+m))} ${y}`;
  else s = `${m}/${y}`;
  return toDigits(s, digits);
}

export function resolve(doc, cvId, opts = {}) {
  const asOf = opts.asOf || '2026-12-04';
  const cv = doc.cvs.find(c => c.id === cvId);
  if (!cv) throw new Error('unknown cv ' + cvId);
  const P = doc.profile;
  const warnings = [];
  const loc = localeInfo(cv.locale);
  if (!loc) warnings.push({ code: 'unknown_locale', path: 'cv.locale' });
  const L = cv.locale; const D = loc ? loc.dir : 'ltr';
  let cat = catalog(L);
  if (!cat) { warnings.push({ code: 'missing_catalog', path: 'i18n.' + L }); cat = catalog('en'); }
  const T = k => (cat[k] ?? catalog('en')[k] ?? k);
  // The look's accent comes from the template registry, never from the engine: the registry carries one colour per
  // look (colour for the first, colourB for the second), and the chosen variant picks which one the page starts on.
  const reg = TPL[cv.templateId] || {};
  const variant = (cv.style && cv.style.variant) || 'b';
  const style = { margins: 'normal', dateFormat: 'MMM YYYY', digits: (loc && loc.digits) || 'latin', photoShape: 'round', fontSizeScale: 1, variant, accent: ((variant === 'b' ? (reg.colourB || reg.colour) : reg.colour)) || '#141414', ...(cv.style || {}) };
  const digits = style.digits;
  const preset = PRESETS[cv.preset || 'custom'] || {};
  const fields = cv.fields || {};
  const visible = (p, dflt) => (fields[p] && typeof fields[p].visible === 'boolean') ? fields[p].visible : dflt;
  const display = (p, dflt) => (fields[p] && fields[p].display) || dflt;
  const text = (lt, p) => {
    const o = cv.overrides && cv.overrides[p];
    const src = o || lt;
    if (!src) return null;
    let v = src[L] ?? src.und ?? null;
    if (Object.values(src).every(x => x == null || String(x).trim() === '')) return null; // all-empty = absent, no warning
    // Text the user wrote in the other language must never vanish from the page (Ahmed 2026-12-28): a CV whose locale
    // is English printed blank because only the Arabic half was filled. This is the same fallback the editor's ATS and
    // completeness checks already use (web/src/studio.js `txt`), so the page and the checks agree. TEMPORARY: the final
    // shape (warn / a version per language / always both) is Muse's call.
    if (v == null || String(v).trim() === '') {
      const other = src[L === 'ar' ? 'en' : 'ar'];
      if (other != null && String(other).trim() !== '') v = other;
    }
    if (v == null || String(v).trim() === '') { warnings.push({ code: 'missing_text', path: p }); return null; }
    return v;
  };
  const pr = P.personal;
  // ---- header
  const name = text(pr.fullName, 'personal.fullName');
  const head = text(pr.headline, 'personal.headline');
  const contacts = [];
  if (pr.email && visible('personal.email', true)) contacts.push({ runs: [one(pr.email, 'ltr', 'email', true)] });
  if (pr.phone && visible('personal.phone', true)) contacts.push({ runs: [one(pr.phone, 'ltr', 'phone', true)] });
  const city = pr.city && visible('personal.city', true) ? text(pr.city, 'personal.city') : null;
  const country = pr.country && visible('personal.country', true) ? text(pr.country, 'personal.country') : null;
  const where = [city, country].filter(Boolean).join(L === 'ar' || L === 'fa' || L === 'ur' ? '، ' : ', ');
  if (where) contacts.push({ runs: runsOf(where, D, digits) });
  // An empty link is not a contact. It used to be pushed as a blank run, which the template joined, so the contact
  // line ended with a separator hanging on nothing (Ahmed 2026-12-28, frame: pdf contact line).
  for (const l of (pr.links || [])) if (l && String(l.url || '').trim() && visible(`personal.links.${l.id}`, true)) contacts.push({ runs: [one(l.url, 'ltr', 'url', true)] });
  const showPhoto = visible('personal.photo', preset.photo === true) && pr.photo;
  const header = { name: runsOf(name || '', D, digits, 'name'), contacts, photo: showPhoto ? pr.photo : null };
  if (head) header.headline = runsOf(head, D, digits);
  if (!name || contacts.length === 0) warnings.push({ code: 'min_content', path: 'header' });
  // ---- personal details (sensitive, opt in)
  const sections = [];
  const pl = [];
  const addP = (key, label, value) => { if (value) pl.push({ role: 'meta', runs: [one(label + ': ', D, 'label'), ...runsOf(value, D, digits)] }); };
  const pv = k => visible('personal.' + k, preset[k] === true);
  if (pr.birthDate && pv('birthDate')) {
    const mode = display('personal.birthDate', 'date');
    const [y, m, d] = pr.birthDate.split('-').map(Number); const [ay, am, ad] = asOf.split('-').map(Number);
    const age = ay - y - ((am < m || (am === m && ad < d)) ? 1 : 0);
    const val = mode === 'age' ? String(age) : mode === 'year' ? String(y) : `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    pl.push({ role: 'meta', runs: [one(T(mode === 'age' ? 'label.age' : 'label.birthDate') + ': ', D, 'label'), one(toDigits(val, digits), 'ltr', 'number', true)] });
  }
  if (pr.nationality && pv('nationality')) addP('n', T('label.nationality'), text(pr.nationality, 'personal.nationality'));
  if (pr.maritalStatus && pv('maritalStatus')) addP('m', T('label.marital'), T('marital.' + pr.maritalStatus));
  if (pr.militaryStatus && pv('militaryStatus')) addP('s', T('label.military'), T('military.' + pr.militaryStatus));
  if (pr.drivingLicense && pv('drivingLicense')) addP('d', T('label.drivingLicense'), text(pr.drivingLicense, 'personal.drivingLicense'));
  if (pl.length) sections.push({ id: 'personal', kind: 'personal', title: one(T('section.personal'), D, 'label'), items: [{ id: 'personal', lines: pl }] });
  // ---- sections
  const range = (s, e, showStart = true, showEnd = true) => {
    if ((!s && !e) || (!showStart && !showEnd)) return null;
    // Each endpoint is private independently. Never reconstruct a hidden endpoint or imply Present
    // merely because the user chose not to show their end date. Preserve the ordinary range unchanged.
    if (!showEnd) return s ? dateRun(fmtYM(s, style.dateFormat, L, digits, T)) : null;
    if (!showStart) return dateRun(e ? fmtYM(e, style.dateFormat, L, digits, T) : T('label.present'));
    const a = s ? fmtYM(s, style.dateFormat, L, digits, T) : '';
    const b = e ? fmtYM(e, style.dateFormat, L, digits, T) : T('label.present');
    return dateRun(`${a} – ${b}`);
  };
  const ordered = [...cv.sections].sort((a, b) => a.order - b.order);
  for (const sv of ordered) {
    if (!sv.visible) continue;
    const kind = sv.kind;
    const title = sv.titleOverride ? (sv.titleOverride[L] ?? sv.titleOverride.und) : T('section.' + (kind === 'custom' ? 'summary' : kind));
    const tr = one(title || sv.id, dirOf(title || sv.id, D), 'label');
    let rawItems = [];
    if (kind === 'summary') { const s = text(P.summary, 'summary'); if (s) rawItems = [{ id: 'summary', _lines: [{ role: 'body', runs: runsOf(s, D, digits) }] }]; }
    else {
      const arr = kind === 'custom' ? (P.custom && P.custom[sv.id]) || [] : (P[kind] || []);
      const pick = sv.itemIds ? sv.itemIds.map(id => arr.find(i => i.id === id)).filter(Boolean) : arr;
      for (const it of pick) {
        if (!visible(`${kind}.${it.id}`, true)) continue;
        const f = n => visible(`${kind}.${it.id}.${n}`, true);
        const t = (n) => f(n) && it[n] ? text(it[n], `${kind}.${it.id}.${n}`) : null;
        const lines = [];
        const R = (s, role) => lines.push({ role, runs: runsOf(s, D, digits) });
        if (kind === 'experience') {
          const ti = t('title'); if (ti) R(ti, 'title');
          const co = [t('company'), t('location')].filter(Boolean).join(' | '); if (co) R(co, 'subtitle');
          if (f('start') || f('end')) { const d = range(it.start, it.end, f('start'), f('end')); if (d) lines.push({ role: 'date', runs: [d] }); }
          for (const b of (it.bullets || [])) { if (!visible(`${kind}.${it.id}.bullets.${b.id}`, true)) continue; const bt = text(b.text, `${kind}.${it.id}.bullets.${b.id}`); if (bt) R(bt, 'bullet'); }
        } else if (kind === 'education') {
          const ti = [t('degree'), t('field')].filter(Boolean).join(' | '); if (ti) R(ti, 'title');
          const sc = [t('school'), t('location')].filter(Boolean).join(' | '); if (sc) R(sc, 'subtitle');
          if (f('start') || f('end')) { const d = range(it.start, it.end, f('start'), f('end')); if (d) lines.push({ role: 'date', runs: [d] }); }
          const g = t('grade'); if (g) R(T('edu.grade') + ': ' + g, 'body'); const dt = t('details'); if (dt) R(dt, 'body');
        } else if (kind === 'skills') {
          const n = t('name'); if (n) { R(n, 'tag'); const gr = it.group ? t('group') : null; if (gr) lines[lines.length - 1].group = runsOf(gr, D, digits); } // v1.0.44: optional skill group label on the tag line
        } else if (kind === 'languages') {
          const n = t('name'); const mode = display(`languages.${it.id}.level`, 'label');
          const lv = mode === 'hidden' || !f('level') ? null : (mode === 'cefr' && it.cefr ? T('cefr.' + it.cefr) : it.level ? T('level.' + it.level) : null);
          if (n) lines.push({ role: 'title', runs: [...runsOf(n, D, digits), ...(lv ? [one(' – ', D, 'text'), one(lv, D, 'label')] : [])] });
        } else if (kind === 'custom') {
          const h = t('heading'); if (h) R(h, 'title'); const bd = t('body'); if (bd) R(bd, 'body');
        } else {
          const n = t('name'); if (n) R(n, 'title');
          const sub = [t('issuer'), t('provider')].filter(Boolean).join(' | '); if (sub) R(sub, 'subtitle');
          const dt = it.date && f('date') ? fmtYM(it.date, style.dateFormat, L, digits, T) : null; if (dt) lines.push({ role: 'date', runs: [dateRun(dt)] });
          const ds = t('description') || t('details'); if (ds) R(ds, 'body');
        }
        if (lines.length) rawItems.push({ id: it.id, _lines: lines });
      }
    }
    if (!rawItems.length) { warnings.push({ code: 'empty_section_dropped', path: sv.id }); continue; }
    sections.push({ id: sv.id, kind, title: tr, items: rawItems.map(i => ({ id: i.id, lines: i._lines })) });
  }
  // v1.0.43: footer words for the page counter ("Page 2 of 3"). The template prints it only on CVs of 2 or more pages; digits follow style.digits.
  const footer = { page: T('label.page'), of: T('label.pageOf'), digitChars: toDigits('0123456789', digits) };
  return { schemaVersion: 1, locale: L, dir: D, page: cv.page || 'A4', templateId: cv.templateId, style, header, sections, footer, warnings };
}
// Logical lines a PDF extractor must return (in this order, as logical Unicode, not visual order).
// The PDF text layer carries the unmarked form: the renderer drops combining marks in its projection
// (engine-pdf/web/project.mjs) because this compiler draws a base+mark cluster as two glyphs that no extractor
// reassembles, so a marked word arrives broken and duplicated. The model keeps the marks; these lines state what the
// delivered text layer holds, which is what the contract checks. See template-spec.md, "Harakat in the PDF text layer".
const stripMarks = s => s.replace(/[\u064B-\u065F\u0670]/g, '');
export function expectedLines(r) {
  const j = runs => runs.map(x => x.text).join('');
  const out = [j(r.header.name)];
  if (r.header.headline) out.push(j(r.header.headline));
  out.push(...r.header.contacts.map(c => j(c.runs)));
  for (const s of r.sections) {
    out.push(j([s.title]));
    const tags = s.items.length > 0 && s.items.every(i => i.lines.length === 1 && i.lines[0].role === 'tag');
    if (tags) {
      const gl = it => (it.lines[0].group ? j(it.lines[0].group) : null);
      const ungrouped = s.items.filter(it => !gl(it));
      // Per run, not per label: each label line opens a group that runs until the next label line, so a label that
      // comes back later opens a second group and prints again (template-spec.md, skill group order). Merging by label
      // was the resolver disagreeing with the spec and with the template; no shipped case repeated a label, which is
      // why it survived. Case 12 pins it: A, B, A.
      const groups = [];
      for (const it of s.items) { const g = gl(it); if (!g) continue; if (!groups.length || groups[groups.length - 1].label !== g) groups.push({ label: g, items: [] }); groups[groups.length - 1].items.push(it); }
      if (ungrouped.length) out.push(ungrouped.map(it => j(it.lines[0].runs)).join('  ·  '));
      for (const g of groups) { out.push(g.label + ':'); out.push(g.items.map(it => j(it.lines[0].runs)).join('  ·  ')); }
    } else for (const i of s.items) for (const l of i.lines) out.push(j(l.runs));
  }
  return out.map(stripMarks);
}
