// The document the editor holds: the same shape contracts/cv.schema.json describes, so the resolver and the template
// take it unchanged. Stored in the browser until sign-in exists, then mirrored to Firestore.
import { migrateTemplateId } from './studio.js';
import { persistableDocument, replaceDocument } from './document-state.js';
import { layoutRoute, templateIds } from '../../contracts/layout-versions/route.mjs';

export const SECTION_KINDS = ['summary', 'experience', 'education', 'skills', 'languages', 'courses'];

let counter = 0;
export const uid = (prefix) => `${prefix}${Date.now().toString(36).slice(-4)}${(counter++).toString(36)}`;

const lt = (ar = '', en = '') => ({ ar, en });

export function blankDoc(lang) {
  const ar = lang === 'ar' || (lang !== 'en' && typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('ar'));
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
      style: { dateFormat: 'MMM YYYY', digits: 'latin', fontSizeScale: 1, layoutVersion: 'web-legacy', variant: 'b' },
    }],
  };
}

const KEY = 'cv-studio.document.v1';
let knownRaw; // exact persisted version read/committed by this editor; undefined only before initialization
export async function withLocalDocumentLock(action) {
  const locks=globalThis.navigator?.locks;
  // No fallback on lock acquisition failure: double execution would be unsafe. Unsupported browsers use CAS checks.
  return locks?.request ? locks.request(KEY,{mode:'exclusive'},action) : action();
}

// A stored document can predate a field, or come from somewhere that never had one (a corpus case, an import). Every
// CV gets the objects the editor and the resolver read, so a missing style block is a default, not a crash.
export function normalizeDoc(doc) {
  if (!doc || !Array.isArray(doc.cvs) || !doc.cvs.length || !doc.profile || typeof doc.profile !== 'object' || Array.isArray(doc.profile)) throw new Error('invalid CV document');
  replaceDocument(doc,doc); // discard transient sync diagnostics / unknown root keys, retaining supported local drafts
  const profile = doc.profile;
  if (!profile.personal || typeof profile.personal !== 'object' || Array.isArray(profile.personal)) profile.personal = {};
  if (!Array.isArray(profile.personal.links) || !profile.personal.links.length) profile.personal.links = [{ id: uid('l'), url: '' }];
  if (!profile.summary || typeof profile.summary !== 'object') profile.summary = {};
  for (const kind of ['experience', 'education', 'skills', 'languages', 'courses', 'certifications', 'projects', 'awards', 'references']) {
    if (!Array.isArray(profile[kind])) profile[kind] = [];
  }
  for (const experience of profile.experience) if (!Array.isArray(experience.bullets)) experience.bullets = [];
  if (!Array.isArray(doc.applications)) doc.applications = [];
  for (const cv of doc.cvs) {
    cv.style = cv.style || {};
    cv.style.dateFormat = cv.style.dateFormat || 'MMM YYYY';
    cv.style.digits = cv.style.digits || 'latin';
    if (typeof cv.style.fontSizeScale !== 'number') cv.style.fontSizeScale = 1;
    if (typeof cv.style.fitTarget !== 'number') cv.style.fitTarget = 1;
    cv.fields = cv.fields || {};
    cv.preset = cv.preset || 'international';
    cv.locale = cv.locale || 'en';
    if(!templateIds.has(cv.templateId)&&cv.render==null&&!cv.style.layoutVersion)cv.templateId=migrateTemplateId(cv.templateId || 'clean-1');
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

export function loadDoc(lang) {
  try {
    const raw = localStorage.getItem(KEY);
    knownRaw=raw;
    if (!raw) return blankDoc(lang);
    const doc = JSON.parse(raw);
    if (!doc || doc.schemaVersion !== 1 || !doc.cvs || !doc.cvs.length) return blankDoc(lang);
    const oldKeys=Object.keys(doc);
    const cleaned=normalizeDoc(doc);
    let tagged=false;
    // Existing local views retain the last website renderer (or their saved explicit snapshot).
    // Restores/sync use a separate origin-unknown entry point and never call this path directly.
    for(const cv of cleaned.cvs) if(cv.style.layoutVersion==null) {
      const route=layoutRoute(cv,'web-local');
      if(route.status==='ok'){cv.style.layoutVersion=route.version;cv.style.variant=route.variant;tagged=true;}
    }
    if(tagged||oldKeys.some(k=>!Object.prototype.hasOwnProperty.call(cleaned,k))){
      try{if(localStorage.getItem(KEY)!==raw)throw Error("Local copy changed in another tab");const value=JSON.stringify(persistableDocument(cleaned));localStorage.setItem(KEY,value);knownRaw=value;}
      catch(err){loadRepairError=String(err?.message||err);}
    }
    return cleaned;
  } catch {
    return blankDoc(lang);
  }
}

// Saving reports back instead of swallowing failure: the header shows "saved HH:MM" only when the write really
// landed, and a full/blocked store says so while there is still time to export a JSON backup.
let saveTimer = 0;
let pendingDoc = null;
let onSaveState = null;
let loadRepairError = null;
export function watchSaveState(cb) {
  onSaveState=cb;
  if(loadRepairError&&cb){cb({state:'error',message:loadRepairError});loadRepairError=null;}
}
// Flush the latest pending document synchronously at pagehide/visibilitychange. localStorage is
// synchronous, so the last keystroke survives navigation before the debounce expires.
export function flushPendingDoc() {
  clearTimeout(saveTimer);
  if (pendingDoc === null) return true;
  try {
    const actual=localStorage.getItem(KEY);
    if(knownRaw!==undefined&&actual!==knownRaw)throw Error("Local copy changed in another tab; export your pending edits and reload");
    const value=JSON.stringify(persistableDocument(pendingDoc));
    localStorage.setItem(KEY,value);knownRaw=value;
    pendingDoc = null;
    if (onSaveState) onSaveState({ state: 'saved', at: Date.now() });
    return true;
  } catch (err) {
    if (onSaveState) onSaveState({ state: 'error', message: String(err && err.message || err) });
    return false;
  }
}
/** Before opening a restore picker, durably flush earlier local edits and capture exact previous bytes. */
export function localDocumentCurrent() {
  try {return pendingDoc===null&&(knownRaw===undefined||localStorage.getItem(KEY)===knownRaw);}
  catch{return false;}
}
export function beginLocalRestore() {
  if(!flushPendingDoc())return {ok:false,reason:'storage_failed'};
  try {
    const raw=localStorage.getItem(KEY);
    if(knownRaw!==undefined&&raw!==knownRaw)return {ok:false,reason:"stale"};
    if(raw!==null) {
      const previous=JSON.parse(raw);
      if(previous?.schemaVersion!==1||!Array.isArray(previous.cvs))return {ok:false,reason:'storage_failed'};
    }
    return {ok:true,raw};
  } catch { return {ok:false,reason:'storage_failed'}; }
}
/** Same-tab, one-key atomic replacement. A changed key/pending edit cannot be overwritten by a stale picker.
 * localStorage setItem throws without changing the previous value. No restored state is queued on failure.
 * Cross-tab read/compare/write is not a distributed lock; an active editor on another tab is a release caveat. */
export function commitLocalRestore(next,base) {
  if(!base?.ok||pendingDoc!==null)return {ok:false,reason:'stale'};
  let raw;
  try {
    if(localStorage.getItem(KEY)!==base.raw)return {ok:false,reason:'stale'};
    raw=JSON.stringify(persistableDocument(next));
    localStorage.setItem(KEY,raw);knownRaw=raw;
  } catch(err) {
    if(onSaveState)onSaveState({state:'error',message:'Restore storage failed'});
    return {ok:false,reason:'storage_failed'};
  }
  clearTimeout(saveTimer);pendingDoc=null;
  if(onSaveState)onSaveState({state:'saved',at:Date.now()});
  return {ok:true};
}
export function saveDoc(doc) {
  clearTimeout(saveTimer);
  pendingDoc = doc;
  if (onSaveState) onSaveState({ state: 'saving' });
  saveTimer = setTimeout(()=>{void withLocalDocumentLock(flushPendingDoc).catch(()=>{if(onSaveState)onSaveState({state:"error",message:"Local document lock unavailable"});});}, 250);
}
export function clearLocalDoc() {
  clearTimeout(saveTimer);
  pendingDoc = null;
  try { const actual=localStorage.getItem(KEY);if(knownRaw!==undefined&&actual!==knownRaw)throw Error("Local copy changed in another tab");localStorage.removeItem(KEY);knownRaw=null;return true; }
  catch(err){ if(onSaveState)onSaveState({state:'error',message:String(err?.message||err)});return false; }
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPendingDoc);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingDoc();
  });
}

export function currentCv(doc, cvId) {
  return doc.cvs.find(c => c.id === cvId) || doc.cvs[0];
}
