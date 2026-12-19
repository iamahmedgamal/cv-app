// The web editor. One document, one resolver, one engine: the editor writes the same document the Android app holds,
// resolve.generated.js turns it into the resolved document the template prints, and engine.js compiles that to the
// PDF shown in the preview and handed to the user on download.
import { APP_NAME, APP_VERSION } from './brand.js';
import { loadDoc, saveDoc, blankDoc, currentCv, SECTION_KINDS, uid, watchSaveState, clearLocalDoc, normalizeDoc, syncOwner, setSyncOwner, profileHasText, archiveLocal, localArchive, dropLocalArchive } from './doc.js';
import { SIX_TEMPLATES, templateMeta, atsCheck, keywordMatch, duplicateCv, languageTwin, deleteCv, importStartsTicked, arrangeImportedSection, mergeImportedSection, jsonBackup, parseBackup, docxBytes, snapshotProfile, switchCvProfile, archiveLiveVersions, ensureActiveProfile } from './studio.js';
import { resolve } from './resolve.generated.js';
import { preview, pdf, warmUp } from './engine.js';
import { watchAuth, signIn, signOutNow, loadRemote, saveRemote, watchRemote, finishRedirect, deleteAccountData, currentStamps, currentBases } from './firebase.js';
import { mergeOnSignIn, signInPlan, pdfFileName, shouldAdoptRemote, noticeStillApplies, mergeCvByStamps } from './shape.js';
import { parseCv } from './import/parse.js';
import { docxLines } from './import/docxtext.js';
import { mountTracker } from './tracker.js';
import { mountCover } from './coverview.js';
import { rateCv, grade } from './rate.js';
import { UI, WORDS, TEMPLATE_LABELS, RATE_TEXT } from './ui.js';
// The worker is emitted as its own asset, so the editor still loads before anyone imports a CV. It is the patched copy
// in vendor/pdfjs, not the package's own: upstream drops the letter of any glyph whose ToUnicode mapping ends in a
// directional isolate, which is every standalone Arabic waw in our exports. vendor/pdfjs/apply.mjs holds the fix and
// the measurements; the build fails rather than ship a worker without it.
import pdfWorkerUrl from '../vendor/pdfjs/pdf.worker.min.mjs?url';

const TEMPLATES = SIX_TEMPLATES;
const PRESETS = ['international', 'experienced', 'fresh-graduate', 'service-worker', 'no-personal-data', 'custom'];

// The ids are the engine's names, not a person's. A picker that reads "sidebarcolour-1" asks the user to learn the
// registry; these labels say what the look is.

const templateLabel = (id) => templateMeta(id).name[uiLang] || templateMeta(id).name.en;



// The document stores ids, not words: a section kind, a marital status, a language level, a CV type. They are printed
// through these tables, so a screen is never half Arabic and half English. A value with no entry prints as it is.

const word = (group, value) => ((WORDS[uiLang] || WORDS.en)[group] || {})[value] || value;

const doc = loadDoc();
let cvId = doc.activeCvId || doc.cvs[0].id;
// The landing page asks for a language before the editor exists. It wrote its own key, so picking English there opened
// an Arabic editor; the choice is one choice now.
let uiLang = (localStorage.getItem('cv-studio.ui')
  || localStorage.getItem('cv-studio.landing')
  || (currentCv(doc, cvId).locale === 'ar' ? 'ar' : 'en'));
let lastPdf = null;
let lastPdfText = null; // text extracted back out of the last exported PDF; null = not measured yet
let lastPages = 0;
let lastLevel = 0;
let user = null;
let syncState = 'local';
let remoteTimer = 0;
let adopting = false;
let view = 'editor';
let localSave = { state: 'saved', at: 0 };
let syncConflict = null;
// Signing in must never push this device's CV into an account on its own. When the account is empty and this device
// already holds a CV, the person chooses: upload it, or keep it on the device. 'pending' waits for that answer,
// 'device' means the account is signed in but this CV stays here until they say otherwise.
let uploadChoice = null;
let stopWatch = null;
// The stamp of every field this device holds, per document. A snapshot is resolved field by field against these, so a
// field another device changed and this one never touched is taken as it is, and a field this device changed is not
// overwritten by a copy that never saw it.
let stampState = new Map();
let jobPosting = '';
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
const cvIsEmpty = () => !profileHasText(doc.profile);

// Only a profile edit moves the profile stamp: a template or section change on this device must not make
// its (possibly stale) profile look newer than a real profile edit made on another device at sign-in merge.
function touch(profileChanged = true) {
  lastPdfText = null; // any edit makes the last measured export stale; ATS must not claim it for the new text
  if (profileChanged) doc.profileUpdatedAtMillis = Date.now();
  cv().updatedAtMillis = Date.now();
  saveDoc(doc);
  paintExports();
  schedulePreview();
  if (user && !adopting) queueRemote();
}

// ---------------------------------------------------------------- sync
function queueRemote() {
  clearTimeout(remoteTimer);
  if (!user) return;
  // Nothing is uploaded while the person has not chosen, or while they chose to keep this CV on the device.
  if (uploadChoice !== 'uploaded') return;
  const uid = user.uid;
  syncState = 'saving';
  paintSync();
  remoteTimer = setTimeout(async () => {
    try {
      const saved = await saveRemote(uid, doc);
      if (saved && saved.stamps) for (const [id, st] of saved.stamps) stampState.set(id, st);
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
  const time = localSave.at ? new Date(localSave.at).toLocaleTimeString(uiLang === 'ar' ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  const localLabel = localSave.state === 'error'
    ? (uiLang === 'ar' ? 'الحفظ على الجهاز فشل — صدّر نسخة JSON' : 'local save failed — export a JSON backup')
    : localSave.state === 'saving' ? (uiLang === 'ar' ? 'بيحفظ على الجهاز…' : 'saving on device…')
    : (uiLang === 'ar' ? `محفوظ على الجهاز${time ? ' ' + time : ''}` : `saved on device${time ? ' ' + time : ''}`);
  const who = user && user.email ? ` · ${user.email}` : '';
  const syncLabel = !user ? (uiLang === 'ar' ? 'بدون حساب — المزامنة اختيارية' : 'no account — sync is optional')
    : uploadChoice === 'pending' ? (uiLang === 'ar' ? `داخل بحسابك${who} — اختر مصير سيرتك` : `signed in${who} — choose what happens to this CV`)
    : uploadChoice === 'device' ? (uiLang === 'ar' ? `سيرتك على الجهاز — غير مرفوعة إلى الحساب${who}` : `on this device — not uploaded${who}`)
    : syncState === 'synced' ? (uiLang === 'ar' ? `متزامن مع حسابك${who}` : `synced to your account${who}`)
    : syncState === 'error' ? (uiLang === 'ar' ? 'المزامنة فشلت، والنسخة المحلية محفوظة' : 'sync failed, local copy is safe')
    : (uiLang === 'ar' ? 'بيزامن…' : 'syncing…');
  el.textContent = `${localLabel} · ${syncLabel}`;
  el.dataset.kind = (localSave.state === 'error' || syncState === 'error') ? 'error' : (user && syncState === 'synced') ? 'ok' : '';
  const btn = document.getElementById('account');
  if (btn) btn.textContent = user ? (uiLang === 'ar' ? 'تسجيل الخروج' : 'Sign out') : (uiLang === 'ar' ? 'تسجيل الدخول للمزامنة' : 'Sign in to sync');
  paintConflict();
  paintChoice();
}

// The upload choice: shown once, when a signed-in account is empty and this device already holds a CV.
function paintChoice() {
  const box = document.getElementById('sync-choice');
  if (!box) return;
  box.hidden = !user || uploadChoice === 'uploaded' || uploadChoice === null;
  if (box.hidden) return;
  const ar = uiLang === 'ar';
  const who = user && user.email ? user.email : '';
  const upload = h('button', { class: 'primary', type: 'button', onclick: async () => {
    uploadChoice = 'uploaded';
    syncState = 'saving'; paintSync(); paintChoice();
    try { await saveRemote(user.uid, doc); syncState = 'synced'; startWatch(user.uid); }
    catch (err) { syncState = 'error'; console.warn('upload failed', err.message); }
    paintSync(); paintChoice();
  } }, ar ? 'ارفع سيرتي لحسابي' : 'Upload my CV to my account');
  const keep = h('button', { class: 'ghost', type: 'button', onclick: () => { uploadChoice = 'device'; paintSync(); paintChoice(); } },
    ar ? 'احتفظ بها على الجهاز' : 'Keep it on this device');
  if (uploadChoice === 'pending') {
    box.replaceChildren(
      h('strong', {}, ar ? 'دخلت بحسابك' : 'You are signed in'),
      h('span', {}, ar
        ? `الحساب (${who}) فارغ، والسيرة على هذا الجهاز تحمل عملًا مكتوبًا. لن أرفعها من تلقاء نفسي — اختر:`
        : `The account (${who}) is empty and this device already holds a CV. Nothing is uploaded until you choose:`),
      upload, keep);
  } else {
    box.replaceChildren(
      h('strong', {}, ar ? 'سيرتك على الجهاز' : 'Your CV is on this device'),
      h('span', {}, ar
        ? `غير مرفوعة إلى الحساب (${who}). يمكنك رفعها في أي وقت، وعندها فقط ستتزامن.`
        : `Not uploaded to ${who}. You can upload it at any time, and only then does it sync.`),
      upload);
  }
}

function startWatch(uid) {
  if (stopWatch) { stopWatch(); stopWatch = null; }
  stopWatch = watchRemote(uid, (remote, stamps) => {
    if (!user || adopting || !remote || remote.deleted) return;
    const merged = mergeByStamps(doc, remote, stamps);
    // The echo of our own save comes back looking like a conflict whenever the two copies differ in the field that was
    // just written. If adopting would change nothing on this screen, there is no conflict to report - reporting one
    // left a banner saying "we kept the other copy" over a page that already showed ours, and it never left.
    const same = JSON.stringify([merged.profile, merged.cvs]) === JSON.stringify([doc.profile, doc.cvs]);
    if (same) { syncConflict = null; paintSync(); return; }
    syncConflict = (merged.conflict || (merged.cvConflicts && merged.cvConflicts.length))
      ? { profile: merged.conflict || null, cvs: merged.cvConflicts || [], at: Date.now() } : null;
    adoptRemote(merged);
    stampState = new Map(stamps || []);
    saveDoc(doc);
    syncState = 'synced';
    // A field this device won still has to reach the account, or the other device never sees it. queueRemote is the
    // existing debounced save; it writes only the fields that differ from what this device last wrote.
    if (merged.needsPush) queueRemote();
    paintSync();
  });
}

// Two copies of the account document, resolved field by field with the stamps the account carries. A field this device
// changed is kept; a field the other device changed is taken; a field both changed takes the later stamp. The losing
// copies are still reported for the ones that genuinely collided, so the person can flip them.
function mergeByStamps(local, remote, stamps) {
  const bases = currentBases();
  const remoteById = new Map(((remote && remote.cvs) || []).map(c => [c.id, c]));
  // A CV this device deleted must not come back through a snapshot that still holds it: the account's copy is older
  // than the deletion, and dropping it here is what keeps the version off the list — and out of the saved document.
  for (const d of (local && local.deletedCvIds) || []) {
    const held = remoteById.get(d.id);
    if (held && (held.updatedAtMillis || 0) <= (d.at || 0)) remoteById.delete(d.id);
  }
  for (const d of (remote && remote.deletedCvIds) || []) {
    const held = remoteById.get(d.id);
    if (held && (held.updatedAtMillis || 0) <= (d.at || 0)) remoteById.delete(d.id);
  }
  const localById = new Map(((local && local.cvs) || []).map(c => [c.id, c]));
  const cvs = [];
  const cvConflicts = [];
  let needsPush = false;
  for (const [id, r] of remoteById) {
    const l = localById.get(id);
    if (!l) { cvs.push(r); continue; }
    const res = mergeCvByStamps(l, stampState.get(id) || {}, r, (stamps && stamps.get(id)) || {}, bases.get(id) || null);
    cvs.push({ ...r, ...res.value });
    if (res.conflicts.length) cvConflicts.push({ id, name: res.value.name || r.name || id, fields: res.conflicts, localCv: l, remoteCv: r });
    if (JSON.stringify(res.value) !== JSON.stringify(r)) needsPush = true;
  }
  const deletedHere = new Set(((local && local.deletedCvIds) || []).map(d => d && d.id));
  for (const [id, l] of localById) if (!remoteById.has(id) && !deletedHere.has(id)) cvs.push(l);
  // The profile: same rule, section by section.
  const localProfile = (local && local.profile) || null;
  const remoteProfile = (remote && remote.profile) || null;
  let profile = remoteProfile || localProfile;
  let profileSections = [];
  if (localProfile && remoteProfile) {
    const res = mergeCvByStamps(localProfile, stampState.get('__profile__') || {}, remoteProfile, (stamps && stamps.get('__profile__')) || {}, bases.get('__profile__') || null);
    profile = res.value;
    profileSections = res.conflicts;
    if (JSON.stringify(res.value) !== JSON.stringify(remoteProfile)) needsPush = true;
  }
  return {
    profile,
    profileUpdatedAtMillis: Math.max((local && local.profileUpdatedAtMillis) || 0, (remote && remote.profileUpdatedAtMillis) || 0),
    cvs,
    deletedCvIds: (remote && remote.deletedCvIds) || (local && local.deletedCvIds) || [],
    conflict: profileSections.length ? { kept: 'remote', localProfile, remoteProfile, sections: profileSections.map(key => ({ key, local: localProfile[key] ?? null, remote: remoteProfile[key] ?? null })) } : null,
    cvConflicts,
    needsPush,
  };
}

function paintConflict() {
  const box = document.getElementById('sync-conflict');
  if (!box) return;
  // A notice that outlives the difference it describes tells the person the opposite of what the page shows. Once the
  // document has been edited since the merge, it goes.
  if (syncConflict && !noticeStillApplies(syncConflict, doc)) syncConflict = null;
  const profile = syncConflict && syncConflict.profile;
  const cvs = (syncConflict && syncConflict.cvs) || [];
  box.hidden = !profile && !cvs.length;
  if (box.hidden) return;
  const ar = uiLang === 'ar';
  const sectionName = (k) => ({ personal: ar ? 'البيانات الشخصية' : 'personal details', summary: t('summary'),
    experience: t('experience'), education: t('education'), skills: t('skills'),
    languages: t('languages'), courses: t('courses') }[k] || k);
  // Rebuilding the banner under the keyboard throws the focus away mid-sentence: every save repainted it, so tabbing to
  // "use the other copy" lost the focus before the key press landed. Same conflict, same banner.
  const signature = JSON.stringify([profile ? [profile.kept, (profile.sections || []).map(x => x.key)] : null, cvs.map(c => c.id)]);
  if (box.contains(document.activeElement) && box.dataset.signature === signature) return;
  box.dataset.signature = signature;
  const kids = [h('strong', {}, ar ? 'تعارض مزامنة' : 'Sync conflict')];
  if (profile) {
    kids.push(h('span', {}, ar
      ? `بيانات الحساب وبيانات هذا الجهاز مختلفتان. احتفظنا بـ${profile.kept === 'local' ? 'نسخة هذا الجهاز لأنها الأحدث' : 'نسخة الحساب لأنها الأحدث'}، ويمكنك تبديل كل قسم على حدة:`
      : `Your account and this device differ. We kept the ${profile.kept === 'local' ? 'device copy because it is newer' : 'account copy because it is newer'}; flip any section on its own:`));
    for (const sec of profile.sections || []) {
      kids.push(h('button', { class: 'ghost', type: 'button', onclick: () => {
        const other = profile.kept === 'local' ? sec.remote : sec.local;
        if (other == null) delete doc.profile[sec.key]; else doc.profile[sec.key] = other;
        profile.sections = profile.sections.filter(x => x.key !== sec.key);
        if (!profile.sections.length) syncConflict.profile = null;
        touch(); rerender(); paintSync();
      } }, ar ? `${sectionName(sec.key)}: استخدم النسخة الأخرى` : `${sectionName(sec.key)}: use the other copy`));
    }
    kids.push(h('button', { class: 'ghost', type: 'button', onclick: () => {
      doc.profile = profile.kept === 'local' ? profile.remoteProfile : profile.localProfile;
      syncConflict.profile = null; touch(); rerender(); paintSync();
    } }, ar ? 'استخدم النسخة الأخرى كلها' : 'Use the other copy entirely'));
  }
  for (const c of cvs) {
    kids.push(h('span', {}, ar
      ? `نسخة «${c.name}» اتعدّلت على جهازين. احتفظنا بـ${c.kept === 'local' ? 'نسخة هذا الجهاز' : 'نسخة الحساب'} لأنها الأحدث.`
      : `Version "${c.name}" was edited on two devices. We kept the ${c.kept === 'local' ? 'device' : 'account'} copy because it is newer.`));
    kids.push(h('button', { class: 'ghost', type: 'button', onclick: () => {
      const other = c.kept === 'local' ? c.remoteCv : c.localCv;
      const i = doc.cvs.findIndex(x => x.id === c.id);
      if (i >= 0) doc.cvs[i] = { ...other, updatedAtMillis: Date.now() };
      syncConflict.cvs = syncConflict.cvs.filter(x => x.id !== c.id);
      // A flipped copy can belong to another person: the editor must not stay on it while showing the live profile.
      cvId = ensureActiveProfile(doc) || cvId;
      doc.activeCvId = cvId;
      touch(false); rerender(); schedulePreview(); paintSync();
    } }, ar ? `«${c.name}»: استخدم النسخة الأخرى` : `"${c.name}": use the other copy`));
  }
  kids.push(h('button', { class: 'ghost', type: 'button', onclick: () => { syncConflict = null; paintSync(); } },
    ar ? 'حسنًا، أبقِها كما هي' : 'Keep it this way'));
  box.replaceChildren(...kids);
}

function adoptRemote(remote, { keepLocalApps = true } = {}) {
  adopting = true;
  // The tracker and the cover letter belong to whoever wrote them: adopting another account's copy must not carry the
  // previous person's job list along with it.
  const apps = keepLocalApps ? (doc.applications || []) : [];
  // Only the document's own fields: the merge result also carries the losing copies of the conflicts it resolved, and
  // those are for the banner to show, not for the document to store.
  const normalized = normalizeDoc({
    schemaVersion: 1,
    applications: apps,
    activeCvId: cvId,
    profile: remote.profile || doc.profile,
    profileUpdatedAtMillis: remote.profileUpdatedAtMillis ?? doc.profileUpdatedAtMillis ?? 0,
    deletedCvIds: remote.deletedCvIds || doc.deletedCvIds || [],
    cvs: remote.cvs || [],
  });
  for (const k of Object.keys(doc)) delete doc[k];
  Object.assign(doc, normalized);
  if (!doc.cvs.some(c => c.id === cvId)) cvId = doc.cvs[0].id;
  doc.activeCvId = cvId;
  cvId = ensureActiveProfile(doc) || cvId;
  doc.activeCvId = cvId;
  saveDoc(doc);
  adopting = false;
  rerender();
  schedulePreview();
}

async function initAuth() {
  watchAuth(async (u) => {
    user = u;
    if (!u) {
      if (stopWatch) { stopWatch(); stopWatch = null; }
      uploadChoice = null;
      syncState = 'local'; paintSync(); return;
    }
    syncState = 'saving'; paintSync();
    try {
      const remote = await loadRemote(u.uid);
      if (remote && remote.deleted) {
        // A deletion that was cut short: resume the idempotent wipe and land signed out with nothing
        // left, instead of uploading this device's copy over the marker.
        await deleteAccountData(u);
        user = null; syncState = 'local';
        clearLocalDoc(); Object.assign(doc, blankDoc()); cvId = doc.cvs[0].id; syncConflict = null;
        uploadChoice = null;
        saveDoc(doc); rerender(); schedulePreview();
        setStatus(uiLang === 'ar' ? 'اكتمل حذف الحساب والبيانات' : 'Account and data deletion completed', 'ok');
        paintSync(); return;
      }
      const plan = signInPlan({ ownerUid: syncOwner(), uid: u.uid, local: doc, remote });
      if (plan.foreign) {
        // This device last synced a different account. The document on screen belongs to that person: it is not
        // merged into this account and not uploaded. The account's own copy is adopted, or the account starts empty.
        if (plan.action === 'adopt') {
          adoptRemote(remote, { keepLocalApps: false });
        } else {
          clearLocalDoc();
          Object.assign(doc, blankDoc());
          cvId = doc.cvs[0].id;
          syncConflict = null;
          saveDoc(doc); rerender(); schedulePreview();
        }
        setSyncOwner(u.uid);
        uploadChoice = 'uploaded';
        await saveRemote(u.uid, doc);
        saveDoc(doc);
        syncState = 'synced';
        startWatch(u.uid);
        setStatus(uiLang === 'ar'
          ? 'الجهاز ده كان متزامنًا مع حساب آخر، فلم تُرفع سيرته إلى حسابك. فُتحت نسخة حسابك.'
          : 'This device was synced with another account, so that CV was not uploaded here. Your account\'s copy is open.', 'warn');
        paintSync(); return;
      }
      if (remote && remote.cvs && remote.cvs.length) {
        // Signing in merges rather than replaces: a CV written here while signed out must not vanish because the account
        // already held one, and an older copy on the account must not overwrite a newer edit made on this device.
        const merged = mergeOnSignIn(doc, remote);
        stampState = currentStamps();
        syncConflict = (merged.conflict || (merged.cvConflicts && merged.cvConflicts.length))
          ? { profile: merged.conflict || null, cvs: merged.cvConflicts || [] } : null;
        adoptRemote(merged);
        uploadChoice = 'uploaded';
        await saveRemote(u.uid, doc);
        saveDoc(doc);
        syncState = 'synced';
        setSyncOwner(u.uid);
        startWatch(u.uid);
      } else if (!cvIsEmpty()) {
        // The account is empty and this device already holds a CV. Uploading it here is how a demo document ends up
        // in someone's real account, so the person chooses first and nothing is written until they do.
        uploadChoice = 'pending';
        syncState = 'synced';
      } else {
        uploadChoice = 'uploaded';
        await saveRemote(u.uid, doc);
        syncState = 'synced';
        setSyncOwner(u.uid);
        startWatch(u.uid);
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
    if (err && err.code === 'popup-blocked') {
      setStatus(uiLang === 'ar'
        ? 'المتصفح منع نافذة تسجيل الدخول. اسمح بالنوافذ المنبثقة لهذا الموقع، وبعدها اضغط «دخول للمزامنة» تاني.'
        : 'The browser blocked the sign-in window. Allow pop-ups for this site, then press sign in again.', 'error');
      return;
    }
    if (err && err.code === 'auth/popup-closed-by-user') {
      setStatus(uiLang === 'ar' ? 'اتقفلت نافذة تسجيل الدخول قبل ما تخلص.' : 'The sign-in window closed before it finished.', 'warn');
      return;
    }
    setStatus(String((err && err.message) || err), 'error');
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
  const sel = h('select', { class: 'field-input' }, [1, 2, 9].map(n => h('option', { value: String(n), selected: Number(c.style.fitTarget || 1) === n }, n === 9 ? (uiLang === 'ar' ? 'دون ضغط' : 'no squeezing') : n === 1 ? (uiLang === 'ar' ? 'صفحة واحدة' : 'one page') : (uiLang === 'ar' ? 'صفحتين' : 'two pages'))));
  sel.addEventListener('change', () => { c.style.fitTarget = Number(sel.value); touch(false); schedulePreview(); });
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

// A dropped file can be anything: a PDF, a .docx, a folder. The browser's own words for a file it cannot decode
// ("The source image could not be decoded.") name neither the field nor the fix, and arrive in English inside an
// Arabic page. So the type is checked first and the message says what the field needs.
const PHOTO_NOT_IMAGE = {
  ar: 'خانة الصورة تحتاج ملف صورة (JPG أو PNG أو WebP)؛ هذا الملف ليس صورة.',
  en: 'The photo field needs an image file (JPG, PNG or WebP); this file is not an image.',
};
const PHOTO_UNREADABLE = {
  ar: 'تعذّرت قراءة هذه الصورة — جرّب صورة بصيغة JPG أو PNG.',
  en: 'This image could not be read — try a JPG or PNG.',
};

function photoField(personal) {
  const current = personal.photo;
  const isData = typeof current === 'string' && current.startsWith('data:image/');
  const input = h('input', { type: 'file', accept: 'image/*', class: 'file-input' });
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    if (!/^image\//.test(file.type || '')) {
      setStatus(PHOTO_NOT_IMAGE[uiLang] || PHOTO_NOT_IMAGE.en, 'error');
      input.value = '';
      return;
    }
    try {
      personal.photo = await shrink(file);
      touch();
      rerender();
    } catch (err) {
      setStatus(PHOTO_UNREADABLE[uiLang] || PHOTO_UNREADABLE.en, 'error');
      input.value = '';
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
  const meta = templateMeta(c.templateId);
  return h('div', { class: 'field' },
    h('span', { class: 'field-label' }, uiLang === 'ar' ? 'القالب — ٦ قوالب مختارة' : 'Template — six chosen looks'),
    h('div', { class: 'tpl-grid' }, TEMPLATES.map(tpl => {
      const on = c.templateId === tpl.id;
      return h('button', { class: `tpl${on ? ' on' : ''}`, title: tpl.note[uiLang] || tpl.note.en, onclick: () => { c.templateId = tpl.id; touch(false); rerender(); } },
        h('span', { class: 'dot', style: `background:${tpl.colour}` }),
        h('span', { class: 'tpl-name' }, tpl.name[uiLang] || tpl.name.en),
        h('span', { class: `ats-badge ${tpl.ats}` }, tpl.ats === 'safe' ? 'ATS ✓' : tpl.ats === 'caution' ? 'ATS !' : 'ATS ✕'));
    })),
    h('div', { class: 'variant-row' },
      h('span', { class: 'field-label' }, uiLang === 'ar' ? 'الشكل' : 'Look'),
      ...[['a', uiLang === 'ar' ? 'أ — الأساسي' : 'A — original'], ['b', uiLang === 'ar' ? 'ب — التاني' : 'B — second']].map(([v, label]) => {
        const on = (c.style.variant || 'b') === v;
        return h('button', { class: `variant${on ? ' on' : ''}`, onclick: () => { c.style.variant = v; touch(false); rerender(); schedulePreview(); } }, label);
      })),
    h('p', { class: `tpl-note${meta.ats !== 'safe' ? ' warn' : ''}` }, meta.note[uiLang] || meta.note.en));
}

// A native prompt()/confirm() is not a dialog this app controls: some browsers suppress it, and the button then does
// nothing at all and says nothing, which reads as a broken button. This draws the question in the page instead.
function askInPage({ className = 'ask-overlay', title, message, label, value = '', okText, onOk }) {
  const ar = uiLang === 'ar';
  const wrap = h('div', { class: className });
  const input = label ? h('input', { class: 'field-input', value }) : null;
  const ok = h('button', { class: 'primary', type: 'button' }, okText || (ar ? 'موافق' : 'OK'));
  const cancel = h('button', { class: 'ghost', type: 'button' }, ar ? 'إلغاء' : 'Cancel');
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); if (e.key === 'Enter' && input) { const v = input.value; close(); onOk(v); } };
  ok.addEventListener('click', () => { const v = input ? input.value : null; close(); onOk(v); });
  cancel.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  wrap.append(h('div', { class: 'ask-card' },
    h('strong', {}, title),
    message ? h('p', { class: 'ask-message' }, message) : null,
    input ? h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input) : null,
    h('div', { class: 'ask-actions' }, ok, cancel)));
  document.body.append(wrap);
  if (input) { input.focus(); input.select(); }
  return wrap;
}

function versionsCard() {
  const ar = uiLang === 'ar';
  return h('section', { class: 'card versions-card' },
    h('h2', {}, ar ? 'نسخ السيرة' : 'CV versions'),
    h('p', { class: 'import-hint' }, ar
      ? 'بياناتك الأساسية واحدة، ولكل نسخة قالبها ولغتها وترتيب أقسامها — نسخة لكل وظيفة دون إعادة الكتابة.'
      : 'One shared profile; each version owns its template, language and section order — a version per job without retyping.'),
    h('div', { class: 'version-list' }, doc.cvs.map(v =>
      h('button', { class: `version-chip${v.id === cvId ? ' on' : ''}`, onclick: () => { switchCvProfile(doc, cvId, v.id); const kept = localArchive(v.id); if (kept && (!doc.applications || !doc.applications.length)) doc.applications = kept.applications || []; cvId = v.id; doc.activeCvId = v.id; saveDoc(doc); rerender(); schedulePreview(); } },
        h('span', {}, v.name), h('span', { class: 'version-meta' }, `${v.locale === 'ar' ? 'عربي' : 'English'} · ${templateLabel(v.templateId)}`)))),
    h('div', { class: 'version-actions' },
      h('button', { class: 'ghost', onclick: () => {
        askInPage({
          className: 'ask-overlay version-ask',
          title: ar ? 'نسخة جديدة' : 'New version',
          label: ar ? 'اسم النسخة (الوظيفة أو الشركة):' : 'Version name (job or company):',
          okText: ar ? 'إنشاء' : 'Create',
          onOk: (name) => {
            const copy = duplicateCv(doc, cvId, String(name || '').trim() || undefined);
            cvId = copy.id; doc.activeCvId = copy.id; touch(false); rerender(); schedulePreview();
          },
        });
      } }, ar ? '+ نسخة لوظيفة' : '+ Copy for a job'),
      h('button', { class: 'ghost', onclick: () => {
        const twin = languageTwin(doc, cvId);
        cvId = twin.id; doc.activeCvId = twin.id; touch(false); rerender(); schedulePreview();
      } }, ar ? 'النسخة الإنجليزية/العربية' : 'Arabic/English twin'),
      doc.cvs.length > 1 ? h('button', { class: 'ghost danger danger-quiet version-delete', onclick: () => {
        askInPage({
          className: 'ask-overlay version-ask',
          title: ar ? `حذف نسخة «${cv().name}»؟` : `Delete version "${cv().name}"?`,
          message: ar ? 'البيانات الأساسية تفضل.' : 'The shared profile stays.',
          okText: ar ? 'حذف' : 'Delete',
          onOk: () => {
            dropLocalArchive(cvId); deleteCv(doc, cvId); cvId = ensureActiveProfile(doc) || doc.activeCvId; doc.activeCvId = cvId; touch(false); rerender(); schedulePreview();
          },
        });
      } }, ar ? 'حذف هذه النسخة' : 'Delete this version') : null));
}

const ATS_TEXT = {
  ar: { title: 'فحص ATS — ما تراه أنظمة الفرز', template: 'ترتيب قراءة القالب', photo: 'الصورة (كثير من الأنظمة تتجاهلها، وبعض الجهات ترفضها)', contact: 'البريد والهاتف كنص في متن السيرة', name: 'الاسم كنص قابل للبحث', headings: 'عناوين أقسام قياسية', order: 'ترتيب أقسام متوقع', pages: 'عدد الصفحات (صفحة أو صفحتان)', dates: 'تواريخ الخبرة مكتملة', skills: 'مهارات مذكورة صراحة', textlayer: 'نص PDF قابل للنسخ والبحث — ليس صورة', ok: 'سليم', warn: 'انتبه', bad: 'مشكلة', unknown: 'يُقاس بعد تحميل PDF',
    job: 'الصق إعلان الوظيفة لمطابقة الكلمات المفتاحية', matched: 'موجودة في سيرتك', missing: 'غير موجودة — أضف ما ينطبق عليك فعلًا فقط' },
  en: { title: 'ATS check — what screening systems see', template: 'Template reading order', photo: 'Photo (many systems ignore it, some employers reject it)', contact: 'Email and phone as body text', name: 'Name as searchable text', headings: 'Standard section headings', order: 'Expected section order', pages: 'Page count (one or two)', dates: 'Experience dates complete', skills: 'Skills named explicitly', textlayer: 'PDF text is copyable and searchable — not an image', ok: 'OK', warn: 'Check', bad: 'Problem', unknown: 'measured after PDF download',
    job: 'Paste the job post to match keywords', matched: 'in your CV', missing: 'not in your CV — add only what truly applies to you' },
};
function atsCard() {
  const ar = uiLang === 'ar';
  const T = ATS_TEXT[uiLang] || ATS_TEXT.en;
  const checks = atsCheck({ doc, cv: cv(), pageCount: lastPages, pdfText: lastPdfText });
  const kw = jobPosting.trim() ? keywordMatch(doc, cv(), jobPosting) : null;
  const okCount = checks.filter(c => c.level === 'ok').length;
  const shown = checks.filter(c => c.level !== 'ok');
  const area = h('textarea', { class: 'field-input cover-posting', placeholder: T.job, dir: 'auto' });
  area.value = jobPosting;
  area.addEventListener('change', () => { jobPosting = area.value; rerender(); });
  return h('section', { class: 'card ats-card', id: 'ats-card' },
    h('h2', {}, T.title),
    h('p', { class: 'check-summary' }, ar ? `سليم ${okCount} من ${checks.length}` : `${okCount} of ${checks.length} OK`),
    shown.length ? h('ul', { class: 'ats-list' }, shown.map(c =>
      h('li', { class: `ats-item ${c.level}` },
        h('span', { class: 'ats-mark' }, c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : c.level === 'bad' ? '✕' : '?'),
        h('span', {}, T[c.id] || c.id),
        h('span', { class: 'ats-state' }, `${T[c.level]}${c.detail && c.id !== 'template' ? ' · ' + c.detail : ''}`)))) : null,
    area,
    kw ? h('p', { class: 'import-hint' }, `${kw.matched.length}/${kw.total} ${T.matched}: ${kw.matched.slice(0, 24).join('، ') || '—'}`) : null,
    kw && kw.missing.length ? h('p', { class: 'import-hint warn-text' }, `${T.missing}: ${kw.missing.slice(0, 24).join('، ')}`) : null);
}

function accountCard() {
  const ar = uiLang === 'ar';
  return h('section', { class: 'card' },
    h('h2', {}, ar ? 'الحساب والمزامنة' : 'Account and sync'),
    h('p', { class: 'import-hint' }, user
      ? (ar ? `مسجّل بـ${user.email || ''}. السيرة تتزامن، ولو مسحت التطبيق ورجعت تلاقيها.` : `Signed in as ${user.email || ''}. Your CV syncs, so reinstalling finds it again.`)
      : (ar ? 'يمكنك الكتابة والتنزيل بصيغة PDF وWord دون حساب. الحساب للمزامنة فقط: إذا غيّرت جهازك أو حذفت التطبيق وجدت سيرتك.' : 'Write and download PDF and Word with no account. An account is only for sync: change phones or reinstall and your CV is there.')),
    h('div', { class: 'version-actions' },
      h('button', { class: 'ghost', onclick: accountClick }, user ? (ar ? 'تسجيل الخروج' : 'Sign out') : (ar ? 'تسجيل الدخول باستخدام Google للمزامنة' : 'Sign in with Google to sync')),
      h('details', { class: 'danger-zone' },
        h('summary', {}, ar ? 'إجراءات الحذف' : 'Deletion actions'),
        h('div', { class: 'danger-zone-body' },
      user ? h('button', { class: 'ghost danger danger-quiet', onclick: deleteAccountClick }, ar ? 'حذف الحساب وكل البيانات' : 'Delete account and all data') : null,
      h('button', { class: 'ghost danger danger-quiet', onclick: () => {
        askInPage({
          className: 'ask-overlay danger-ask',
          title: ar ? 'مسح كل البيانات من هذا الجهاز؟' : 'Erase everything on this device?',
          okText: ar ? 'امسح' : 'Erase',
          onOk: async () => {
            // Device-only means device-only: sign out first and never queue the blank document for sync,
            // or "erase this device" would wipe the account copy on every other device too.
            clearTimeout(remoteTimer);
            if (user) { try { await signOutNow(); } catch { /* still erase locally */ } user = null; syncState = 'local'; }
            clearLocalDoc(); Object.assign(doc, blankDoc()); cvId = doc.cvs[0].id; syncConflict = null;
            saveDoc(doc); rerender(); schedulePreview(); paintSync();
          },
        });
      } }, ar ? 'مسح بيانات هذا الجهاز' : 'Erase this device')))));
}

async function deleteAccountClick() {
  const ar = uiLang === 'ar';
  if (!user) return;
  if (!navigator.onLine) {
    setStatus(ar ? 'الحذف محتاج اتصال بالإنترنت — جرّب تاني وانت متصل' : 'Deletion needs a connection — try again while online', 'error');
    return;
  }
  const names = doc.cvs.map(c => c.name).filter(Boolean).join('، ');
  askInPage({
    className: 'ask-overlay danger-ask',
    title: ar ? 'حذف الحساب نهائيًا' : 'Delete the account for good',
    message: ar
      ? `الذي سيُحذف: ${doc.cvs.length} نسخة (${names}) وبياناتك الشخصية. لا يمكن التراجع.`
      : `This removes ${doc.cvs.length} version(s) (${names}) and your profile. This cannot be undone.`,
    okText: ar ? 'احذف' : 'Delete',
    onOk: () => deleteAccountNow(),
  });
}

async function deleteAccountNow() {
  const ar = uiLang === 'ar';
  clearTimeout(remoteTimer);
  try {
    await deleteAccountData(user);
    user = null; syncState = 'local';
    clearLocalDoc(); Object.assign(doc, blankDoc()); cvId = doc.cvs[0].id;
    setStatus(ar ? 'اتحذف الحساب والبيانات' : 'Account and data deleted', 'ok');
    rerender(); schedulePreview(); paintSync();
  } catch (err) {
    if (err.dataWiped) {
      // Data is gone, the auth account is not: say exactly that, clear this device so nothing syncs
      // back, and signing in again resumes and finishes the deletion.
      try { await signOutNow(); } catch { /* already gone or unreachable */ }
      user = null; syncState = 'local';
      clearLocalDoc(); Object.assign(doc, blankDoc()); cvId = doc.cvs[0].id;
      setStatus(ar
        ? 'بياناتك اتمسحت من السحابة، لكن حساب الدخول نفسه ما اتمسحش لسه. سجّل دخول تاني وهيكمل الحذف لوحده.'
        : 'Your data is erased from the cloud, but the sign-in account itself is not deleted yet. Sign in again and the deletion finishes itself.', 'error');
      rerender(); schedulePreview(); paintSync();
      return;
    }
    setStatus((ar ? 'الحذف ما كملش: ' : 'Deletion did not finish: ') + String(err.message || err), 'error');
  }
}

// Every link the CV prints is a link the person can change. The editor showed the first one only, so a second link
// brought in by a restore or a sync was printed in the PDF and in Word with no way to fix or remove it.
function linkRows(personal) {
  personal.links = Array.isArray(personal.links) && personal.links.length ? personal.links : [{ id: 'li', url: '' }];
  const rows = personal.links.map((link, i) => h('div', { class: 'link-row' },
    strRow(i === 0 ? t('link') : t('link') + ' ' + (i + 1), link, 'url', { placeholder: 'linkedin.com/in/…' }),
    personal.links.length > 1
      ? h('button', { class: 'ghost small', type: 'button', onclick: () => { personal.links.splice(i, 1); touch(); rerender(); } }, '×')
      : null));
  return h('div', { class: 'link-list' }, rows,
    h('button', { class: 'add small', type: 'button', onclick: () => { personal.links.push({ id: uid('ln'), url: '' }); touch(); rerender(); } },
      `+ ${t('link')}`));
}

function selectRow(label, obj, key, options, group, onPick) {
  const sel = h('select', { class: 'field-input' },
    options.map(o => h('option', { value: o.value, selected: (obj[key] ?? '') === o.value },
      group && o.value ? word(group, o.value) : o.label)));
  // onPick runs before the rerender, so a choice is recorded before the screen is rebuilt from the document.
  sel.addEventListener('change', () => { obj[key] = sel.value; if (onPick) onPick(sel.value); touch(); rerender(); });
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
      touch(false); schedulePreview();
    });
    return h('label', { class: 'toggle' }, box, h('span', {}, label));
  };

  const bulletList = (entry) => h('div', { class: 'bullets' },
    entry.bullets.map((b, bi) => h('div', { class: 'bullet-row' },
      ltRow('', b, 'text', { multiline: true }),
      h('button', { class: 'ghost', onclick: () => { entry.bullets.splice(bi, 1); touch(); rerender(); } }, '×'))),
    h('button', { class: 'add small', onclick: () => { entry.bullets.push({ id: uid('b'), text: { ar: '', en: '' } }); touch(); rerender(); } }, `+ ${t('add')}`));

  return [
    versionsCard(),
    h('section', { class: 'card personal-card' },
      h('h2', {}, t('personal')),
      ltRow(t('name'), personal, 'fullName'),
      ltRow(t('headline'), personal, 'headline'),
      strRow(t('email'), personal, 'email', { type: 'email' }),
      strRow(t('phone'), personal, 'phone', { type: 'tel' }),
      ltRow(t('city'), personal, 'city'),
      ltRow(t('country'), personal, 'country'),
      linkRows(personal),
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
      h('p', { class: 'import-hint warn-text' }, uiLang === 'ar'
        ? 'الصورة اختيارية ومعطّلة افتراضيًا: أنظمة ATS تتجاهلها، وبعض جهات التوظيف تفضّل سيرة دون صورة.'
        : 'The photo is optional and off by default: ATS systems ignore it, and some employers prefer no photo.'),
      h('div', { class: 'toggles' },
        fieldToggle('personal.photo', t('photo'), false),
        fieldToggle('personal.birthDate', t('birthDate'), false),
        fieldToggle('personal.nationality', t('nationality'), false),
        fieldToggle('personal.maritalStatus', t('maritalStatus'), false),
        fieldToggle('personal.militaryStatus', t('militaryStatus'), true),
        fieldToggle('personal.drivingLicense', t('drivingLicense'), false))),

    h('section', { class: 'card' }, h('h2', {}, t('summary')), ltRow('', P, 'summary', { multiline: true }),
      h('p', { class: 'import-hint' }, uiLang === 'ar'
        ? 'مثال بصياغة بشرية: «محاسب بخبرة في إقفال الشهر والتقارير الضريبية، أعمل بدقة وألتزم بالمواعيد.» — اكتب ما ينطبق عليك، دون أرقام مخترعة.'
        : 'A human example: "Accountant experienced in month-end closing and tax reporting, accurate and deadline-driven." Write what is true of you, with no invented numbers.')),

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
      h('p', { class: 'import-hint' }, uiLang === 'ar'
        ? 'مثال: «تابعت فواتير العملاء وقلّلت التأخير في التحصيل» — فعل ونتيجة حقيقية، والرقم لو عندك رقم صحيح بس.'
        : 'Example: "Followed up client invoices and reduced collection delays" — a verb and a real result; add a number only if it is a true one.'),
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
        box.addEventListener('change', () => { s.visible = box.checked; touch(false); schedulePreview(); });
        return h('li', {},
          box, h('span', { class: 'section-name' }, word('section', s.kind)),
          h('button', { class: 'ghost', onclick: () => { s.order -= 1.5; normalizeOrders(); touch(false); rerender(); } }, '↑'),
          h('button', { class: 'ghost', onclick: () => { s.order += 1.5; normalizeOrders(); touch(false); rerender(); } }, '↓'));
      }))),

    h('section', { class: 'card' },
      h('h2', {}, t('settings')),
      templatePicker(),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('cvName')),
        bindString(h('input', { class: 'field-input', placeholder: t('cvName') }), c, 'name')),
      selectRow(t('preset'), c, 'preset', PRESETS.map(p => ({ value: p, label: p })), 'preset'),
      // Switching the language moves the default digits with it, unless the person picked a set themselves.
      selectRow(t('locale'), c, 'locale', [
        { value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }, { value: 'fr', label: 'Français' },
        { value: 'de', label: 'Deutsch' }, { value: 'es', label: 'Español' }, { value: 'tr', label: 'Türkçe' }],
      undefined, (picked) => { if (!c.style.digitsChosen) c.style.digits = picked === 'ar' ? 'arabic-indic' : 'latin'; }),
      // Picking a digit set is a decision, and a decision outranks the language default for good: the flag travels
      // with the document so the export never quietly puts the other numerals back.
      (() => {
        // The picker shows the digits the page will print. Without a choice the language decides, and the value is
        // written into the document here so the control and the page can never disagree - imports included. Picking
        // a set marks it as chosen before the screen rebuilds, so the default can never overwrite the decision.
        if (!c.style.digitsChosen) c.style.digits = c.locale === 'ar' ? 'arabic-indic' : 'latin';
        return selectRow(t('digits'), c.style, 'digits', [
          { value: 'latin', label: '0123456789' }, { value: 'arabic-indic', label: '٠١٢٣٤٥٦٧٨٩' }], undefined, () => { c.style.digitsChosen = true; });
      })(),
      fitRow(uiLang === 'ar' ? 'تثبيت عدد الصفحات' : 'Fit to pages'),
      selectRow(t('dateFormat'), c.style, 'dateFormat', [
        { value: 'MMM YYYY', label: 'Jan 2024' }, { value: 'MM/YYYY', label: '01/2024' }, { value: 'YYYY', label: '2024' }], 'dateFormat'),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('fontScale')),
        (() => {
          const r = h('input', { type: 'range', min: '0.85', max: '1.15', step: '0.05', value: String(c.style.fontSizeScale ?? 1) });
          r.addEventListener('input', () => { c.style.fontSizeScale = Number(r.value); touch(false); });
          return r;
        })())),
    ratingCard(),
    atsCard(),
    accountCard(),
  ];
}

function normalizeOrders() {
  cv().sections.sort((a, b) => a.order - b.order).forEach((s, i) => { s.order = i; });
}

// ---------------------------------------------------------------- rating
// The score is a summary of named findings, never a number on its own: each line says what is wrong and what to do.


function ratingCard() {
  const card = h('section', { class: 'card rating-card', id: 'rating-card' });
  paintRating(card);
  return card;
}

function paintRating(card) {
  if (!card) return;
  // No score before there is something to score. A brand-new visitor used to be met with "0/100 Weak" and thirteen
  // notes before typing a character, which tells them the program thinks they are bad at a CV they have not written.
  // The rating appears once there is a name and at least one job, which is the least a CV needs to be a CV.
  const name = (doc.profile && doc.profile.personal && doc.profile.personal.fullName) || {};
  const hasName = String(name[cv().locale] || name.ar || name.en || '').trim().length > 0;
  const hasExperience = ((doc.profile && doc.profile.experience) || []).length > 0;
  if (!hasName || !hasExperience) {
    card.replaceChildren(
      h('div', { class: 'rating-head' },
        h('div', { class: 'rating-grade' },
          h('strong', {}, t('rateEmptyTitle')),
          h('span', {}, t('rateEmptyHint')))));
    return;
  }
  const { score, findings } = rateCv({ doc, cv: cv(), pageCount: lastPages || 1 });
  const words = { excellent: ['ممتازة', 'Excellent'], good: ['جيدة', 'Good'], fair: ['مقبولة', 'Fair'], weak: ['ضعيفة', 'Weak'] }[grade(score)];
  const top = findings.slice(0, 3);
  card.replaceChildren(
    h('div', { class: 'rating-head' },
      h('div', { class: 'rating-score' }, String(score), h('span', {}, '/100')),
      h('div', { class: 'rating-grade' },
        h('strong', {}, uiLang === 'ar' ? words[0] : words[1]),
        h('span', {}, uiLang === 'ar' ? `قائمة النواقص · ${findings.length} · ${pagesLabel(lastPages || 1)}` : `What is missing · ${findings.length} · ${pagesLabel(lastPages || 1)}`))),
    top.length
      ? h('ul', { class: 'rating-list' }, top.map(f => h('li', { class: `rating-item ${f.severity}` },
        h('span', { class: 'rating-dot' }),
        h('span', {}, (RATE_TEXT[uiLang] || RATE_TEXT.en)[f.id] || f.id))))
      : h('p', { class: 'import-hint' }, uiLang === 'ar' ? 'لا توجد ملاحظات. السيرة كاملة من ناحية الشكل والمحتوى.' : 'No notes. Nothing structural is missing.'),
    findings.length > top.length
      ? h('p', { class: 'check-summary' }, uiLang === 'ar' ? `و${findings.length - top.length} ملاحظة أخرى — عالج الأهم أولًا.` : `And ${findings.length - top.length} more — fix the most important first.`)
      : null);
}

function refreshRating() {
  paintRating(document.getElementById('rating-card'));
  const ats = document.getElementById('ats-card');
  if (ats && document.activeElement?.tagName !== 'TEXTAREA') ats.replaceWith(atsCard());
}

// The ATS card is not repainted while the cursor is in a text field, so a repaint cannot take the caret away
// mid-word. The price was a measured PDF line still claiming to be valid after the text changed; leaving the
// field is the moment to bring the card up to date, without needing a full rerender.
document.addEventListener('focusout', (e) => {
  if (!e.target || e.target.tagName !== 'TEXTAREA') return;
  setTimeout(() => {
    if (document.activeElement?.tagName !== 'TEXTAREA') refreshRating();
  }, 0);
});


// Export availability follows the content, not the engine: Word and the JSON
// backup never needed the preview render, yet only the PDF button was ever
// enabled/disabled, so an empty CV could still download a blank Word file.
function paintExports() {
  const empty = cvIsEmpty();
  // The JSON backup carries the tracker and the letter too: a person whose
  // profile is still blank but who has tracked applications, a letter, a
  // photo, or a version carrying its own saved profile must be able to back
  // them up. Only the printed files wait for CV text.
  const hasPhoto = !!(doc.profile.personal && doc.profile.personal.photo)
    || doc.cvs.some(c => c.profile && c.profile.personal && c.profile.personal.photo);
  const hasBackupContent = !empty || hasPhoto || (doc.applications || []).length > 0
    || !!(doc.cover && String(doc.cover.text || '').trim())
    || Object.keys(doc.localArchives || {}).length > 0
    || doc.cvs.some(c => c.profile && typedStrings(c.profile).length > 0);
  for (const id of ['download', 'download-docx', 'download-json']) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    const blocked = id === 'download-json' ? !hasBackupContent : empty;
    if (blocked) { btn.setAttribute('disabled', ''); btn.title = uiLang === 'ar' ? 'اكتب اسمك أولًا، ثم يُتاح التحميل' : 'Write your name first, then downloading opens'; }
    else { btn.removeAttribute('disabled'); btn.removeAttribute('title'); }
  }
}

// ---------------------------------------------------------------- preview
let previewTimer = 0;
let rendering = false;
let pending = false;

function fitLabel({ pages, level, reached, natural }) {
  const base = pagesLabel(pages);
  if (!level) return base;
  if (reached) return `${base} · ${uiLang === 'ar' ? 'مضغوط لمستوى' : 'fit level'} ${level}`;
  return `${base} · ${uiLang === 'ar' ? `لا يمكن أن تنزل تحت ${natural}` : `cannot fit under ${natural}`}`;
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
    ? `النص الذي كتبته موجود في حقول ${name(other)}، ولذلك تظهر الصفحة فارغة.`
    : `Your text is in the ${name(other)} fields, so the page comes out blank.`;
  const btn = box.querySelector('button');
  btn.textContent = uiLang === 'ar' ? `حوّل السيرة لـ${name(other)}` : `Switch this CV to ${name(other)}`;
  btn.onclick = () => { cv().locale = other; touch(false); rerender(); };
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
    const nameHint = document.getElementById('name-hint');
    if (nameHint) {
      // The hint is about the page, so it reads the page's language only: a CV printing in Arabic with a name written
      // in English has no name on it, and the fallback to the other language hid exactly that case.
      const fn = (doc.profile.personal && doc.profile.personal.fullName) || {};
      nameHint.hidden = empty || Boolean(String(fn[cv().locale] || '').trim());
    }
    paintLangHint(resolved, empty);
    setStatus(empty ? '' : fitLabel({ pages, level, reached, natural }), empty ? '' : (reached ? 'ok' : 'warn'));
    paintExports();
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
    lastPdf = await pdf(resolve(doc, cv().id), { level: lastLevel });
    // Measure the export instead of asserting it: pull the text back out of the bytes just produced
    // so the ATS card reports what a screening system would actually extract.
    try {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      const { pdfLines } = await import('./import/pdftext.js');
      const lines = await pdfLines(pdfjs, new Uint8Array(lastPdf));
      lastPdfText = lines.map(l => l.text).join('\n');
    } catch { lastPdfText = null; }
    refreshRating();
    const name = pdfFileName(cv().name);
    const url = URL.createObjectURL(new Blob([lastPdf], { type: 'application/pdf' }));
    const a = h('a', { href: url, download: `${name}.pdf` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    setStatus(`${pagesLabel(lastPages)} · ${Math.round(lastPdf.length / 1024)} KB`, 'ok');
  } catch (err) {
    setStatus(String(err.message || err), 'error');
  } finally {
    paintExports();
  }
}

function saveBlob(bytes, type, ext) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = h('a', { href: url, download: `${pdfFileName(cv().name)}.${ext}` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
}
function downloadDocx() {
  try { saveBlob(docxBytes(doc, cv()), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'); }
  catch (err) { setStatus(String(err.message || err), 'error'); }
}
function downloadJson() { saveBlob(jsonBackup(doc), 'application/json', 'json'); }
// A restore or a "start over" while a sign-in is still settling would write over a document the sync is about to
// replace, and the next sign-in uploads whatever landed. Both are refused with a sentence until the sync is done.
function syncBusy() {
  return Boolean(user) && syncState === 'saving';
}

function openBackup() {
  const input = h('input', { type: 'file', accept: '.json,application/json', class: 'file-input' });
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    if (syncBusy()) {
      setStatus(uiLang === 'ar'
        ? 'المزامنة لسه شغالة — استنى ثانية وبعدها استرجع.'
        : 'The sync is still running — wait a moment, then restore.', 'warn');
      return;
    }
    try {
      const restored = normalizeDoc(parseBackup(await file.text()));
      for (const k of Object.keys(doc)) delete doc[k];
      Object.assign(doc, restored);
      cvId = doc.activeCvId || doc.cvs[0].id;
      touch(); rerender(); schedulePreview();
      setStatus(uiLang === 'ar' ? 'استرجعت النسخة الاحتياطية' : 'Backup restored', 'ok');
    } catch (err) { setStatus(String(err.message || err), 'error'); }
  });
  input.click();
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

function importValue(f, parsed) {
  // A section row names its entries, not just their count: ticking "3 entries" blind, sight unseen, is
  // how a misread job title lands in the CV. Applying a section merges into that list (existing
  // entries stay, duplicates are skipped), and the review shows what would be added.
  const titles = (items, pick) => (items || []).map(pick).filter(Boolean).join(' · ');
  const lt = (v) => (v && typeof v === 'object' ? (v[parsed?.locale] || v.ar || v.en || v.und || '') : (v || ''));
  if (f.path === 'experience') return titles(parsed?.profile?.experience, e => [lt(e.title), lt(e.company)].filter(Boolean).join(' — ')) || `${f.value}`;
  if (f.path === 'education') return titles(parsed?.profile?.education, e => [lt(e.degree), lt(e.school)].filter(Boolean).join(' — ')) || `${f.value}`;
  if (f.path === 'courses') return titles(parsed?.profile?.courses, c => lt(c.name)) || `${f.value}`;
  if (f.path === 'skills' || f.path === 'languages') return (Array.isArray(f.value) ? f.value.join(' · ') : String(f.value));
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
  const hint = h('p', { class: 'import-hint' }, t('importHint') + ' ' + (uiLang === 'ar'
    ? 'القراءة والترتيب يحدثان على جهازك: الملف لا يخرج منه، وتُرتَّب الخبرة والتعليم من الأحدث أولًا. الأقسام المستوردة تندمج مع ما كتبته — لا يُحذف شيء، ويُلغى المكرر.'
    : 'Reading and arranging happen on your device: the file never leaves it, and experience and education are ordered newest first. Imported sections merge with what you already wrote — nothing is deleted, duplicates are skipped.'));
  const applyBtn = h('button', { class: 'primary', disabled: true, id: 'import-apply' }, t('importApply'));
  // LinkedIn sign-in cannot fill a CV: OIDC returns only name/email/picture, and the full profile
  // is not a self-serve API. The member's own export (Profile -> More -> Save to PDF) carries
  // everything, so that is the path offered here, read on-device through the same review sheet.
  const linkedInBox = h('div', { class: 'linkedin-import' },
    h('strong', {}, uiLang === 'ar' ? 'استورد من LinkedIn (PDF)' : 'Import from LinkedIn (PDF)'),
    h('p', { class: 'import-hint' }, uiLang === 'ar'
      ? 'افتح ملفك على LinkedIn ← More (المزيد) ← Save to PDF، ثم ارفع الملف هنا. تسجيل الدخول بـLinkedIn يمنحنا الاسم والإيميل فقط، فالملف هو ما يحمل خبرتك وتعليمك ومهاراتك — وستُراجع كل حقل قبل إضافته.'
      : 'Open your LinkedIn profile -> More -> Save to PDF, then upload that file here. Signing in with LinkedIn only gives us your name and email, so this file is what carries your experience, education and skills — and you review every field before it is added.'),
    h('button', { class: 'ghost', type: 'button', id: 'import-linkedin', onclick: () => input.click() },
      uiLang === 'ar' ? 'اختر ملف LinkedIn PDF' : 'Choose the LinkedIn PDF'));
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' },
    h('h2', {}, t('importTitle')),
    hint,
    linkedInBox,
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
      if (parsed.garbled) {
        review.replaceChildren(h('p', { class: 'import-hint', id: 'import-unreadable' }, uiLang === 'ar'
          ? 'نص هذا الملف غير مقروء — جرّب تصديره مرة أخرى، أو ارفع صورة أوضح.'
          : 'This file\'s text cannot be read — try exporting it again, or upload a clearer image.'));
        return;
      }
      if (!parsed.fields.length) { review.replaceChildren(h('p', { class: 'import-hint' }, t('importNothing'))); return; }
      // A field this device already holds text for is the person's own writing: the imported value starts
      // unticked, so one press of apply cannot replace the name or the summary they typed.
      const written = (f) => {
        const loc = parsed.locale;
        const has = (v) => Boolean(String(v == null ? '' : v).trim());
        if (f.path === 'summary') return has(doc.profile.summary && doc.profile.summary[loc]);
        if (f.path === 'personal.fullName') {
          return has(doc.profile.personal && doc.profile.personal.fullName && doc.profile.personal.fullName[loc]);
        }
        return false;
      };
      const startsTicked = (f) => importStartsTicked(f) && !written(f);
      const uncertain = parsed.fields.filter(f => !startsTicked(f)).length;
      const boxes = [];
      const bulk = (mode) => () => {
        chosen.clear();
        parsed.fields.forEach((f, i) => {
          const on = mode === 'all' || (mode === 'confident' && startsTicked(f));
          boxes[i].checked = on;
          if (on) chosen.add(f);
        });
        applyBtn.disabled = !chosen.size;
      };
      review.replaceChildren(...[
        parsed.source === 'linkedin' ? h('p', { class: 'import-hint', id: 'import-linkedin-note' },
          uiLang === 'ar' ? 'ده ملف LinkedIn — راجع الخبرة والتعليم والمهارات قبل ما تضيفهم.' : 'This is a LinkedIn export — check the experience, education and skills before adding them.') : null,
        h('p', { class: 'import-hint' }, t('importFound')),
        // A file with no name arrives as a CV with a blank line where the name belongs. The sheet says it here, where
        // the person can still type it, instead of leaving them to find it on the PDF.
        parsed.noName ? h('p', { class: 'import-hint warn-text', id: 'import-no-name' }, uiLang === 'ar'
          ? 'هذا الملف لا يحمل اسمًا — اكتبه في البيانات الشخصية بعد الإضافة، وإلا طُبعت السيرة بلا اسم.'
          : 'This file carries no name — write it in Personal details after adding, or the CV prints without one.') : null,
        parsed.fields.some(f => f.path === 'personal.fullName' && String(f.value || '').trim()) ? null
          : h('p', { class: 'import-hint warn-text', id: 'import-no-name' }, uiLang === 'ar'
            ? 'لم نجد الاسم في الملف. اكتبه بعد الاستيراد من البيانات الشخصية، وسيظهر في أعلى المعاينة.'
            : 'No name was found in the file. Write it after importing, in Personal details, and it will head the preview.'),
        // A line the extractor read across a hole may be missing a letter, so the sheet says so once at the top and
        // marks each affected row, rather than letting the person add a mangled value as if the file had said it.
        uncertain ? h('p', { class: 'import-hint', id: 'import-check-note' },
          uiLang === 'ar' ? `${uncertain} حقل غير مؤكد وتُرِك دون تعليم — علّم عليه بنفسك إن كان صحيحًا.` : `${uncertain} uncertain field(s) left unticked — tick them yourself if they are right.`) : null,
        h('div', { class: 'version-actions' },
          h('button', { class: 'ghost', type: 'button', onclick: bulk('confident') }, uiLang === 'ar' ? 'المؤكد بس' : 'Confident only'),
          h('button', { class: 'ghost', type: 'button', onclick: bulk('all') }, uiLang === 'ar' ? 'الكل' : 'All'),
          h('button', { class: 'ghost', type: 'button', onclick: bulk('none') }, uiLang === 'ar' ? 'لا شيء' : 'None')),
        ...parsed.fields.map((f) => {
          const box = h('input', { type: 'checkbox', checked: startsTicked(f) });
          boxes.push(box);
          box.addEventListener('change', () => { if (box.checked) chosen.add(f); else chosen.delete(f); applyBtn.disabled = !chosen.size; });
          if (startsTicked(f)) chosen.add(f);
          // A note is the sheet saying "look at this row": it earns the review badge without un-ticking the row, so
          // an import that is right except for one missing word is not thrown away by the next press of apply.
          const low = f.confidence < 0.7 || Boolean(f.note);
          return h('label', { class: `rev-row${low ? ' low' : ''}` },
            box,
            h('span', { class: 'rev-body' },
              h('span', { class: 'rev-label' }, importLabel(f), low ? h('span', { class: 'badge' }, t('importReview')) : null),
              // dir=auto, not the CV's language: a phone number and an email read left to right even inside an
              // Arabic sheet, and forcing the sheet's direction on them displays "+20 100 123 4567" backwards.
              h('span', { class: 'rev-value', dir: 'auto' }, importValue(f, parsed)),
              f.note ? h('span', { class: 'rev-note', dir: 'auto' }, typeof f.note === 'string' ? f.note : (f.note[uiLang] || f.note.en)) : null,
              // Section rows carry a synthetic "N entries" source, not a line from the file; only real
              // source lines are shown as provenance.
              f.source && !SECTION_PATHS.includes(f.path) && f.source !== importValue(f, parsed) ? h('span', { class: 'rev-source', dir: 'auto' }, `${t('importSource')}: ${f.source.length > 90 ? `${f.source.slice(0, 88)}…` : f.source}`) : null));
        }),
        parsed.skipped.length ? h('p', { class: 'import-hint' }, `${parsed.skipped.length} ${t('importSkipped')}: ${parsed.skipped.slice(0, 3).map(s => s.line).join(' · ')}`) : null,
      ].filter(Boolean));
      applyBtn.disabled = !chosen.size;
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

// An import produces a CV; it does not edit the one that happens to be open. A field the file does not carry has to stay
// empty, or the new CV inherits a stranger's summary and jobs: a real PDF imported into an open CV came out carrying the
// previous CV's employer and link, and a DOCX imported after it carried the previous CV's name. The CV that was open is
// kept in the document as a second CV rather than thrown away.
// "My CV" twice is a choice nobody can make. The imported version takes the name the file gave, or
// «سيرة مستوردة» when it gave none, and a number when that name is already on the list.
function uniqueVersionName(name, existing) {
  const base = String(name || '').trim() || (uiLang === 'ar' ? 'سيرة مستوردة' : 'Imported CV');
  const taken = new Set((existing || []).map(c => String(c.name || '').trim()));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 100; i++) {
    const candidate = `${base} (${i})`;
    if (!taken.has(candidate)) return candidate;
  }
  return base;
}

function applyImport(parsed, chosen) {
  const loc = parsed.locale;
  // The version open before the import keeps the profile it was written from: the import is about to replace the
  // live profile with the file's, and a version that renders the new person's name is not a copy of anything.
  // Every version of the person open before the import keeps that person: the open one, a second one, a language twin.
  // Archiving only the open version left the others following the imported profile and printing its name.
  if (!cvIsEmpty()) archiveLiveVersions(doc);
  const previous = cvIsEmpty() ? null : { ...cv(), id: uid('v'), profile: JSON.parse(JSON.stringify(doc.profile)) };
  // The jobs already written down belong to the CV that was open, not to the one being imported.
  if (previous && Array.isArray(doc.applications) && doc.applications.length) {
    // Against the version that was open, which stays in the document under its own id.
    archiveLocal(cvId, { applications: doc.applications });
  }
  const fresh = blankDoc();
  const nextCv = fresh.cvs[0];
  // The import adds a version; it does not replace the list. Reusing the open version's id and keeping only a copy of it
  // silently dropped the person's other versions (a second CV, a language twin) from the document.
  nextCv.id = uid('cv');
  nextCv.locale = loc;
  // Two versions with the same name are two buttons the person cannot tell apart, and the wrong one gets edited. The
  // imported CV is named after the person the file named, or «سيرة مستوردة», and never twice the same.
  // Only a name the person actually ticked names the version: a name left
  // unticked (or absent from the file) falls back to «سيرة مستوردة», never ''.
  const nameField = chosen.find(f => f.path === 'personal.fullName');
  nextCv.name = uniqueVersionName(nameField ? String(nameField.value || '').trim() : '', doc.cvs);
  doc.profile = fresh.profile;
  if (previous) doc.applications = [];
  doc.cvs = [nextCv, ...doc.cvs];
  doc.activeCvId = nextCv.id;
  cvId = nextCv.id;
  const P = doc.profile;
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
      const imported = arrangeImportedSection(p, parsed.profile[p] || []);
      P[p] = mergeImportedSection(p, P[p] || [], imported).map((item, i) => ({
        ...item,
        id: item.id || `${p[0]}${Date.now().toString(36)}${i}`,
        ...(item.bullets ? { bullets: item.bullets.map((b, bi) => ({ ...b, id: b.id || `b${Date.now().toString(36)}${bi}` })) } : {}),
      }));
      n++;
    }
  }
  touch();
  rerender();
  schedulePreview();
  return n;
}

// "Start over" while signed in would sync the blank document over the cloud copy on every device.
// That needs its own explicit confirmation naming the cloud, separate from the local clear confirm:
// cancelling it leaves everything untouched, and only the explicit yes lets the blank sync.
function resetClick() {
  if (syncBusy()) {
    setStatus(uiLang === 'ar'
      ? 'المزامنة لسه شغالة — استنى ثانية وبعدها ابدأ من جديد.'
      : 'The sync is still running — wait a moment, then start over.', 'warn');
    return;
  }
  const startOver = () => {
    const fresh = blankDoc();
    Object.assign(doc, fresh);
    cvId = doc.cvs[0].id;
    syncConflict = null;
    touch(); rerender(); schedulePreview();
  };
  askInPage({
    className: 'ask-overlay danger-ask',
    title: t('confirmReset'),
    okText: uiLang === 'ar' ? 'ابدأ من جديد' : 'Start over',
    onOk: () => {
      if (!user) { startOver(); return; }
      askInPage({
        className: 'ask-overlay danger-ask',
        title: uiLang === 'ar' ? 'النسخة السحابية كمان؟' : 'The cloud copy too?',
        message: uiLang === 'ar'
          ? 'أنت مسجّل الدخول: البدء من جديد يمحو سيرتك من السحابة أيضًا، وستجد كل أجهزتك فارغة.'
          : 'You are signed in: starting over also erases your CV from the cloud, and every device will find it empty.',
        okText: uiLang === 'ar' ? 'امسح الكل' : 'Erase both',
        onOk: startOver,
      });
    },
  });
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
      // The editor is a page, not a fragment: a screen reader needs one heading to land on before the fields.
      h('h1', { class: 'sr-only' }, uiLang === 'ar' ? 'محرر السيرة الذاتية' : 'CV editor'),
      h('div', { class: 'brand-line' },
        h('div', { class: 'brand' }, h('span', { class: 'mark' }, APP_NAME), h('span', { class: 'tag' }, `v${APP_VERSION}`)),
        h('span', { id: 'sync', class: 'sync' }, '')),
      // The toolbar carries only the main path: import, then the two free
      // downloads named free on the buttons themselves. Account, language,
      // the other views and backup/restore sit behind one More menu, and
      // the destructive reset is last, separated and quiet inside it.
      h('div', { class: 'actions' },
        h('button', { id: 'import', class: 'ghost', onclick: openImport }, t('importCv')),
        h('button', { id: 'download', class: 'primary download-free', disabled: true, onclick: download }, t('download')),
        h('button', { id: 'download-docx', class: 'ghost download-free', disabled: true, onclick: downloadDocx }, uiLang === 'ar' ? 'حمّل Word مجانًا' : 'Download Word free'),
        // The Word file is plain text on purpose (an ATS reads it), but a person who downloads it and finds a black
        // file must have been told before, not after: the difference is stated under the button.
        h('p', { class: 'download-note' }, uiLang === 'ar' ? 'Word نصّي بسيط تقرأه أنظمة التوظيف · PDF للتصميم' : 'Plain-text Word for ATS systems · PDF for the design'),
        h('details', { class: 'more-actions' },
          h('summary', {}, uiLang === 'ar' ? 'المزيد' : 'More'),
          h('div', { class: 'more-menu' },
            h('button', { id: 'account', class: 'ghost', onclick: accountClick }, uiLang === 'ar' ? 'تسجيل الدخول باستخدام Google' : 'Sign in'),
            // Rebuild the whole shell, not just the editor: rerendering the editor alone left
            // the top bar, tabs and download buttons in the previous language — a mixed screen.
            h('button', { class: 'ghost', onclick: () => {
              uiLang = uiLang === 'ar' ? 'en' : 'ar';
              try { localStorage.setItem('cv-studio.ui', uiLang); } catch { /* choice lasts for this visit only */ }
              shell(); showView(view); paintSync(); paintExports(); schedulePreview();
            } }, uiLang === 'ar' ? 'English' : 'العربية'),
            h('button', { id: 'nav-apps', class: 'ghost', onclick: () => showView(view === 'apps' ? 'editor' : 'apps') }, t('navApps')),
            h('button', { id: 'nav-cover', class: 'ghost', onclick: () => showView(view === 'cover' ? 'editor' : 'cover') }, t('navCover')),
            h('span', { class: 'more-sep', 'aria-hidden': 'true' }),
            h('button', { id: 'download-json', class: 'ghost', disabled: true, onclick: downloadJson }, uiLang === 'ar' ? 'نسخة JSON احتياطية' : 'JSON backup'),
            h('button', { id: 'restore-json', class: 'ghost', onclick: openBackup }, uiLang === 'ar' ? 'استرجاع نسخة احتياطية' : 'Restore a backup'),
            h('span', { class: 'more-sep', 'aria-hidden': 'true' }),
            h('button', { class: 'ghost danger danger-quiet', onclick: resetClick }, t('reset')))))),
    h('div', { id: 'sync-conflict', class: 'conflict-banner', hidden: true, role: 'status', 'aria-live': 'polite' }),
    h('div', { id: 'sync-choice', class: 'conflict-banner', hidden: true }),
    h('main', { class: 'layout' },
      // Two tabs, one stop in the tab order: arrows move between them, as a tablist does everywhere else. Two separate
      // stops made the keyboard walk through a tab that does nothing before reaching the panel it names.
      h('div', { class: 'tabs', role: 'tablist' },
        h('button', { class: 'tab active', 'data-panel': 'editor', role: 'tab', 'aria-selected': 'true', tabindex: '0', onclick: (e) => showPanel(e, 'editor'), onkeydown: (e) => tabKeys(e) }, t('edit')),
        h('button', { class: 'tab', 'data-panel': 'preview', role: 'tab', 'aria-selected': 'false', tabindex: '-1', onclick: (e) => showPanel(e, 'preview'), onkeydown: (e) => tabKeys(e) }, t('preview'))),
      h('section', { id: 'editor', class: 'panel editor-panel' }),
      h('aside', { class: 'panel preview-panel' },
        h('div', { class: 'preview-head' }, h('span', { id: 'status' }, t('rendering'))),
        h('div', { id: 'empty-hint', class: 'empty-hint', hidden: true },
          h('strong', {}, t('empty')),
          h('span', {}, uiLang === 'ar'
            ? 'لا يوجد شيء مكتوب بعد. ابدأ بالبيانات الشخصية من تبويب «تحرير»، وستتحدث المعاينة تلقائيًا.'
            : 'Nothing written yet. Start with your personal details in the Edit tab; the preview updates by itself.')),
        h('div', { id: 'name-hint', class: 'empty-hint', hidden: true },
          h('strong', {}, uiLang === 'ar' ? 'الاسم غير مكتوب بعد' : 'No name written yet'),
          h('span', {}, uiLang === 'ar'
            ? 'تظهر المعاينة من دون اسم في أعلاها. اكتب الاسم في البيانات الشخصية ليتصدر السيرة.'
            : 'The preview has no name at its head. Write the name in Personal details so it heads the CV.')),
        h('div', { id: 'lang-hint', class: 'empty-hint', hidden: true },
          h('strong', {}, ''),
          h('span', {}, ''),
          // Named from the start: it is a real button even before the hint that fills its label is shown.
          h('button', { class: 'ghost', type: 'button' }, uiLang === 'ar' ? 'استخدم اللغة الأخرى' : 'Use the other language')),
        h('div', { id: 'pages', class: 'pages', title: t('preview') }))),
    // The tracker and the letter are siblings of the editor layout, not children of it: hiding the layout must not
    // hide them.
    h('main', { id: 'tracker', class: 'tracker-view', hidden: true }),
    h('main', { id: 'cover', class: 'tracker-view', hidden: true }));
  rerender();
  // The More menu is a disclosure, not a trap: choosing an action or pressing
  // Escape closes it instead of leaving it covering the editor.
  const more = app.querySelector('.more-actions');
  if (more) {
    more.querySelectorAll('.more-menu button').forEach(b =>
      b.addEventListener('click', () => { more.removeAttribute('open'); }));
    more.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { more.removeAttribute('open'); more.querySelector('summary')?.focus(); }
    });
  }
}

// One outside-click closer for the More menu, registered once: shell()
// rebuilds on language toggle and must not stack a handler per rebuild.
document.addEventListener('click', (e) => {
  const more = document.querySelector('.more-actions[open]');
  if (more && !more.contains(e.target)) more.removeAttribute('open');
});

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
  const tabs = [...document.querySelectorAll('.tab')];
  for (const b of tabs) {
    const on = b.dataset.panel === name;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    // Only the selected tab is in the tab order; the others are reached with the arrow keys.
    b.setAttribute('tabindex', on ? '0' : '-1');
  }
  if (e && e.type === 'keydown') {
    const active = tabs.find(b => b.dataset.panel === name);
    if (active) active.focus();
  }
}

// Left/Right (and Home/End) walk the tablist, whichever way the page reads.
function tabKeys(e) {
  const tabs = [...document.querySelectorAll('.tab')];
  const i = tabs.indexOf(e.currentTarget);
  if (i < 0) return;
  const rtl = document.documentElement.dir === 'rtl' || (document.body && document.body.dir === 'rtl');
  const step = rtl ? -1 : 1;
  let next = -1;
  if (e.key === 'ArrowRight') next = (i + step + tabs.length) % tabs.length;
  else if (e.key === 'ArrowLeft') next = (i - step + tabs.length) % tabs.length;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = tabs.length - 1;
  if (next < 0) return;
  e.preventDefault();
  showPanel(e, tabs[next].dataset.panel);
}

watchSaveState((st) => { localSave = st; paintSync(); });
shell();
paintSync();
paintExports();
warmUp().then(() => schedulePreview()).catch(err => setStatus(`engine: ${err.message}`, 'error'));
// A redirect that never comes back must not leave the page without its auth state: the check gets six seconds,
// and the app starts either way.
Promise.race([
  finishRedirect().catch(err => { setStatus(String(err.message || err), 'error'); return null; }),
  new Promise(resolve => setTimeout(() => resolve(null), 6000)),
]).finally(initAuth);

