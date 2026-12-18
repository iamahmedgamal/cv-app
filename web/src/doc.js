// The document the editor holds: the same shape contracts/cv.schema.json describes, so the resolver and the template
// take it unchanged. Stored in the browser until sign-in exists, then mirrored to Firestore.
import { migrateTemplateId } from './studio.js';

export const SECTION_KINDS = ['summary', 'experience', 'education', 'skills', 'languages', 'courses'];

let counter = 0;
export const uid = (prefix) => `${prefix}${Date.now().toString(36).slice(-4)}${(counter++).toString(36)}`;

const lt = (ar = '', en = '') => ({ ar, en });

export function blankDoc() {
  const ar = typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('ar');
  return {
    schemaVersion: 1,
    profile: {
      personal: {
        fullName: lt('', ''),
        headline: lt('', ''),
        email: '',
        phone: '',
        city: lt('', ''),
        country: lt('', ''),
        links: [{ id: 'li', url: '' }],
        birthDate: '',
        nationality: lt('', ''),
        maritalStatus: '',
        militaryStatus: '',
        drivingLicense: lt('', ''),
      },
      summary: lt('', ''),
      experience: [{
        id: uid('e'), title: lt('', ''), company: { und: '' }, location: lt('', ''),
        start: '', end: '', bullets: [{ id: uid('b'), text: lt('', '') }],
      }],
      education: [{ id: uid('d'), degree: lt('', ''), field: lt('', ''), school: lt('', ''), start: '', end: '', grade: lt('', '') }],
      skills: [{ id: uid('s'), name: { und: '' } }],
      languages: [{ id: uid('l'), name: lt('', ''), level: '' }],
      courses: [{ id: uid('c'), name: lt('', ''), provider: { und: '' }, date: '' }],
    },
    applications: [],
    activeCvId: 'cv1',
    profileUpdatedAtMillis: 0,
    cvs: [{
      id: 'cv1',
      name: ar ? 'سيرتي' : 'My CV',
      locale: ar ? 'ar' : 'en',
      templateId: 'clean-1',
      preset: 'international',
      sections: SECTION_KINDS.map((kind, i) => ({ id: kind, kind, visible: true, order: i })),
      fields: {},
      style: { dateFormat: 'MMM YYYY', digits: ar ? 'arabic-indic' : 'latin', fontSizeScale: 1 },
    }],
  };
}

const KEY = 'cv-studio.document.v1';
// The account this device last synced with. Kept on the device only, never inside the document and never in a JSON
// backup, so the stamp cannot travel with the CV it protects. Without it, signing out and signing into another
// account on the same machine merged the document on screen into that account and uploaded it.
const OWNER_KEY = 'cv-studio.syncOwner.v1';

export function syncOwner() {
  try { return localStorage.getItem(OWNER_KEY) || ''; } catch { return ''; }
}

export function setSyncOwner(uid) {
  try {
    if (uid) localStorage.setItem(OWNER_KEY, uid);
    else localStorage.removeItem(OWNER_KEY);
  } catch { /* a full or blocked store: the stamp is best effort, the merge guard just stays unarmed */ }
}

// A stored document can predate a field, or come from somewhere that never had one (a corpus case, an import). Every
// CV gets the objects the editor and the resolver read, so a missing style block is a default, not a crash.
export function normalizeDoc(doc) {
  // A merge result carries the losing copies of every conflict it resolved (both profiles, both versions of a CV) so
  // the person can flip one. Spreading that result into the document stored those copies on the device and into every
  // JSON backup, where nothing ever cleared them: a second copy of the CV, kept for good, that nobody asked for.
  for (const key of ['conflict', 'cvConflicts', 'sectionConflicts', 'deleted']) delete doc[key];
  if (!Array.isArray(doc.applications)) doc.applications = [];
  for (const cv of doc.cvs) {
    cv.style = cv.style || {};
    cv.locale = cv.locale || 'en';
    cv.style.dateFormat = cv.style.dateFormat || 'MMM YYYY';
    // A document prints its own digit system, and the picker has to show the one that will print: a control reading
    // "0123456789" over a page of Arabic numerals is a lie the person cannot see through. A choice made in the
    // settings carries the digitsChosen mark and always wins; without the mark the language decides, which also
    // repairs documents saved under the old latin default.
    cv.style.digits = cv.style.digitsChosen ? (cv.style.digits || 'latin') : (cv.locale === 'ar' ? 'arabic-indic' : 'latin');
    if (typeof cv.style.fontSizeScale !== 'number') cv.style.fontSizeScale = 1;
    if (typeof cv.style.fitTarget !== 'number') cv.style.fitTarget = 1;
    cv.fields = cv.fields || {};
    cv.preset = cv.preset || 'international';
    cv.templateId = migrateTemplateId(cv.templateId || 'clean-1');
    if (typeof cv.updatedAtMillis !== 'number') cv.updatedAtMillis = 0;
    cv.name = cv.name || 'CV';
    if (!Array.isArray(cv.sections) || !cv.sections.length) {
      cv.sections = SECTION_KINDS.map((kind, i) => ({ id: kind, kind, visible: true, order: i }));
    }
    // The resolver hides a section whose `visible` is missing while the editor, ATS card and DOCX treat
    // missing as shown; settle it once here so every surface agrees on what prints.
    for (const s of cv.sections) if (typeof s.visible !== 'boolean') s.visible = true;
  }
  if (!doc.cvs.some(c => c.id === doc.activeCvId)) doc.activeCvId = doc.cvs[0].id;
  if (typeof doc.profileUpdatedAtMillis !== 'number') doc.profileUpdatedAtMillis = 0;
  return doc;
}

export function loadDoc() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blankDoc();
    const doc = JSON.parse(raw);
    if (!doc || doc.schemaVersion !== 1 || !doc.cvs || !doc.cvs.length) return blankDoc();
    return normalizeDoc(doc);
  } catch {
    return blankDoc();
  }
}

// Saving reports back instead of swallowing failure: the header shows "saved HH:MM" only when the write really
// landed, and a full/blocked store says so while there is still time to export a JSON backup.
let saveTimer = 0;
let onSaveState = null;
export function watchSaveState(cb) { onSaveState = cb; }
export function saveDoc(doc) {
  clearTimeout(saveTimer);
  if (onSaveState) onSaveState({ state: 'saving' });
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(doc));
      if (onSaveState) onSaveState({ state: 'saved', at: Date.now() });
    } catch (err) {
      if (onSaveState) onSaveState({ state: 'error', message: String(err && err.message || err) });
    }
  }, 250);
}
export function clearLocalDoc() {
  clearTimeout(saveTimer);
  try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}

// The tracker belongs to the person who wrote it: their applications name employers they wrote to. Importing a CV
// replaces the profile, so the live tracker would sit under the imported person's name. It is archived on the device
// (never synced, never in a JSON backup) against the version it belongs to, and comes back when that version is
// opened again.
const ARCHIVE_KEY = 'cv-studio.localArchives.v1';

function readArchives() {
  try { return JSON.parse(localStorage.getItem(ARCHIVE_KEY) || '{}') || {}; } catch { return {}; }
}

export function archiveLocal(id, data) {
  if (!id) return;
  try {
    const all = readArchives();
    all[id] = data;
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify(all));
  } catch { /* a full or blocked store: nothing is archived, and nothing is claimed to be */ }
}

export function localArchive(id) {
  if (!id) return null;
  return readArchives()[id] || null;
}

export function dropLocalArchive(id) {
  try {
    const all = readArchives();
    if (id in all) { delete all[id]; localStorage.setItem(ARCHIVE_KEY, JSON.stringify(all)); }
  } catch { /* nothing to drop */ }
}

// What counts as written: a string a person typed, in any language, anywhere in the profile. A photo is a data URL,
// not writing — counted as text it made an empty CV look filled, so the download opened on a blank page and the start
// card that tells the person what to do first was hidden.
export function profileHasText(profile) {
  const walk = (value, key) => {
    if (key === 'id' || key === 'photo') return false;
    if (typeof value === 'string') {
      if (/^data:[a-z]+\//i.test(value.trim())) return false;
      return Boolean(value.trim());
    }
    if (Array.isArray(value)) return value.some(v => walk(v));
    if (value && typeof value === 'object') return Object.entries(value).some(([k, v]) => walk(v, k));
    return false;
  };
  return walk(profile || {});
}

export function currentCv(doc, cvId) {
  return doc.cvs.find(c => c.id === cvId) || doc.cvs[0];
}
