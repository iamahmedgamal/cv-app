import {LOCAL_VOICE_REVIEW_ENABLED} from './local-voice.js';
import {createLocalVoicePanel} from './local-voice-panel.js';
import {createAiStudioCard} from './ai-panel.js';
import {createParityCard} from './parity-panel.js';
import {thumbnailSpec} from './template-thumbnails.js';
import {createLocalPacket,openLocalPacket} from './local-packet.js';
import {reviewText} from './local-coach.js';
// The web editor. One document, one resolver, one engine: the editor writes the same document the Android app holds,
// resolve.generated.js turns it into the resolved document the template prints, and engine.js compiles that to the
// PDF shown in the preview and handed to the user on download.
import { APP_NAME, APP_VERSION, displayBrand } from './brand.js';
import { onboardingDestination } from './onboarding-gate.js';
import { loadDoc, saveDoc, blankDoc, currentCv, SECTION_KINDS, uid, watchSaveState, clearLocalDoc, normalizeDoc, beginLocalRestore, commitLocalRestore, withLocalDocumentLock, flushPendingDoc, localDocumentCurrent } from './doc.js';
import { SIX_TEMPLATES, templateMeta, atsCheck, atsTemplateRisk, keywordMatch, duplicateCv, languageTwin, deleteCv, importStartsTicked, arrangeImportedSection, mergeImportedSection, jsonBackup, parseBackup, docxBytes } from './studio.js';
import { resolve, PRESETS as PRESET_DEFAULTS } from './resolve.generated.js';
import { resolveVersioned, markAmbiguousLayouts, releaseSnapshotForEdit } from './layout-resolve.js';
import { layoutRoute } from '../../contracts/layout-versions/route.mjs';
import { preview, pdf, warmUp } from './engine.js';
import { authConfiguration, watchAuth, signIn, signOutNow, loadRemote, saveRemote, watchRemote, finishRedirect, deleteAccountData } from './firebase.js';
import { persistableDocument, replaceDocument, remoteDocument, survivingCvs, canClearAccountLocal } from './document-state.js';
import { mergeOnSignIn, pdfFileName, hasNewRemoteChanges } from './shape.js';
import { parseCv } from './import/parse.js';
import { applyCvImport, SECTION_PATHS } from './import/apply.js';
import { docxLines } from './import/docxtext.js';
import { mountTracker } from './tracker.js';
import { mountCover } from './coverview.js';
import {createProductCoverClient} from './product-cover-client.js';
import {productCoverTransport} from './product-cover-config.js';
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

const templateLabel = (id) => TEMPLATES.some(t=>t.id===id)?(templateMeta(id).name[uiLang]||templateMeta(id).name.en):(TEMPLATE_LABELS[uiLang]?.[id]||id);



// The document stores ids, not words: a section kind, a marital status, a language level, a CV type. They are printed
// through these tables, so a screen is never half Arabic and half English. A value with no entry prints as it is.

const word = (group, value) => ((WORDS[uiLang] || WORDS.en)[group] || {})[value] || value;

const browserPreference = (() => { try { return localStorage.getItem('cv-studio.ui'); } catch { return null; } })();
const requestedLang = new URLSearchParams(location.search).get('lang');
const initialLang = requestedLang || browserPreference;
const doc = loadDoc(initialLang);
let cvId = doc.activeCvId || doc.cvs[0].id;
let uiLang = ['ar', 'en'].includes(initialLang) ? initialLang : (currentCv(doc, cvId).locale === 'ar' ? 'ar' : 'en');
function persistUiLang() { try { localStorage.setItem('cv-studio.ui', uiLang); } catch { /* private browsing can block storage */ } }
if (requestedLang === 'ar' || requestedLang === 'en') persistUiLang();
let lastPdf = null;
let lastPdfText = null; // text extracted back out of the last exported PDF; null = not measured yet
let lastPages = 0;
// Set when the user starts a version from the other language: the text is a draft to translate, and the note has to
// outlive the preview render that rewrites the status line (Muse, 2026-12-28).
let draftNotice = null;
let lastLevel = 0;
let previewRevision = 0, renderedRevision = -1;
let downloading = false;
let user = null;
let syncState = 'local';
let remoteTimer = 0;
let authEpoch = 0;
let remoteSaveTail = Promise.resolve();
let adopting = false;
let view = 'editor';
let localSave = { state: 'saved', at: 0 };
let syncConflict = null;
const explicitRemoteDeletes=new Set();
// Signing in must never push this device's CV into an account on its own. When the account is empty and this device
// already holds a CV, the person chooses: upload it, or keep it on the device. 'pending' waits for that answer,
// 'device' means the account is signed in but this CV stays here until they say otherwise.
let uploadChoice = null;
let pendingRemote = null;
let authReady = false;
let authWaiting = false;
let authGateError = false;
let deletionInProgress = false;
let deletionGateError = false;
let localOwnerError = false;
let lastGateMode = null;
let didWarmEngine = false;
const linkedAccount = () => { try { return localStorage.getItem('cv-studio.linked-account'); } catch { return null; } };
const rememberAccount = uid => { try { localStorage.setItem('cv-studio.linked-account', uid); } catch { /* local only */ } };
// Separate local privacy boundary from upload consent. Neither local marker authenticates a user.
const localOwner = () => {try{return localStorage.getItem('cv-studio.local-owner')||linkedAccount();}catch{return linkedAccount();}};
const bindLocalOwner = uid => {try{localStorage.setItem('cv-studio.local-owner',uid);return localStorage.getItem('cv-studio.local-owner')===uid;}catch{return false;}};
const forgetAccount = () => {try{localStorage.removeItem('cv-studio.linked-account');localStorage.removeItem('cv-studio.local-owner');}catch{ /* save status handles inaccessible storage */ }};
let stopWatch = null;
let jobPosting = '';
let localVoicePanel=null;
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
const cvIsEmpty = () => typedStrings(doc.profile).length === 0;
const hasLocalWork = () => !cvIsEmpty() || !!doc.applications?.length || !!typedStrings(doc.cover||{}).length || doc.cvs.length>1 || doc.cvs.some(c=>c.updatedAtMillis>0);

// Only a profile edit moves the profile stamp: a template or section change on this device must not make
// its (possibly stale) profile look newer than a real profile edit made on another device at sign-in merge.
function touch(profileChanged = true) {
  draftNotice = null;
  lastPdfText = null; // any edit makes the last measured export stale; ATS must not claim it for the new text
  if (profileChanged) doc.profileUpdatedAtMillis = Date.now();
  cv().updatedAtMillis = Date.now();
  saveDoc(doc);
  schedulePreview();
  if (user && !adopting) queueRemote();
}

// ---------------------------------------------------------------- sync
async function saveCurrentToAccount(uid,epoch) {
  const sent={uid,epoch};
  // A stale local editor must not bypass its failed durable save by uploading the stale document.
  const snapshot=await withLocalDocumentLock(()=>{
    if(epoch!==authEpoch||user?.uid!==uid||!flushPendingDoc()||!localDocumentCurrent())return null;
    return structuredClone(persistableDocument(doc));
  });
  if(!snapshot||epoch!==authEpoch||user?.uid!==uid){if(epoch===authEpoch&&user?.uid===uid){syncState='error';paintSync();}return false;}
  const deletes=[...explicitRemoteDeletes];
  const result=await saveRemote(uid,snapshot,deletes);
  if(epoch===authEpoch&&user?.uid===uid){for(const id of deletes)explicitRemoteDeletes.delete(id);}
  const outcome=survivingCvs(doc,snapshot,result?.dropped,sent,{uid:user?.uid,epoch:authEpoch});
  if(!outcome.current)return false;
  if(outcome.changed){
    doc.cvs=outcome.cvs;
    if(!doc.cvs.length){const blank=blankDoc(uiLang).cvs[0];blank.id=uidForNewCv();doc.cvs=[blank];}
    if(!doc.cvs.some(c=>c.id===cvId))cvId=doc.cvs[0].id;
    doc.activeCvId=cvId;saveDoc(doc);rerender();showView(view);schedulePreview();
  }
  return true;
}
function uidForNewCv(){return uid('cv');}
function clearDeletedLocal(accountUid){
  if(!canClearAccountLocal(accountUid,localOwner(),user))return true;
  if(!clearLocalDoc())return false;
  forgetAccount();replaceDocument(doc,blankDoc(uiLang));cvId=doc.cvs[0].id;
  syncConflict=null;pendingRemote=null;uploadChoice=null;rerender();showView(view);schedulePreview();
  return true;
}

function queueRemote() {
  clearTimeout(remoteTimer);
  if (!user) return;
  // Nothing is uploaded while the person has not chosen, or while they chose to keep this CV on the device.
  if (uploadChoice !== 'uploaded'||syncState==='conflict') return;
  const uid = user.uid;
  syncState = 'saving';
  paintSync();
  const epoch = authEpoch;
  remoteTimer = setTimeout(() => {
    // Preserve order for two writes that outlast the debounce, and never apply an earlier account's
    // completion to a newly signed-in account.
    remoteSaveTail = remoteSaveTail.catch(() => {}).then(async () => {
      if (epoch !== authEpoch || user?.uid !== uid || uploadChoice !== 'uploaded') return;
      try {
        if (await saveCurrentToAccount(uid,epoch)) syncState = 'synced';
      } catch (err) {
        if (epoch === authEpoch && user?.uid === uid) syncState = err.code==='cv-sync-conflict'?'conflict':'error';
        console.warn('sync failed', err.message);
      }
      paintSync();
    });
  }, 1200);
}

let guestLocalMode = true;

function workspaceAllowed() {
  if (guestLocalMode) return true;
  return authConfiguration.ready && onboardingDestination({ready:authReady, uid:user?.uid, linkedUid:localOwner(), hasLocalWork:hasLocalWork(), deletionPending:deletionInProgress, ownerStorageFailed:localOwnerError}) === 'workspace';
}

// The real Firebase observer, not URL parameters or local flags, controls this outer gate.
function paintAuthGate() {
  const app=document.getElementById('app'), gate=document.getElementById('onboarding');
  if (!app || !gate) return;
  const ar=uiLang==='ar';
  const mode=guestLocalMode?'workspace':onboardingDestination({ready:authReady,uid:user?.uid,linkedUid:localOwner(),hasLocalWork:hasLocalWork(),deletionPending:deletionInProgress,ownerStorageFailed:localOwnerError});
  const open=guestLocalMode||(authConfiguration.ready && mode==='workspace');
  app.hidden=!open; app.inert=!open; gate.hidden=open;
  if(!open&&lastGateMode==='workspace'){
    localVoicePanel?.suspend();
    clearTimeout(previewTimer);previewRevision++;lastPdf=null;lastPdfText=null;
    document.getElementById('pages')?.replaceChildren();
  }
  lastGateMode=mode;
  if (open) {
    if(!didWarmEngine){didWarmEngine=true;warmUp().then(()=>schedulePreview()).catch(()=>setStatus(ar?'تعذّر تحميل المعاينة.':'Preview engine unavailable.','error'));}
    return;
  }
  // Close old editor overlays on account changes; never show a prior account's document.
  document.querySelectorAll('.modal').forEach(el=>el.remove());
  const copy=(en,a)=>ar?a:en;
  const desc=!authConfiguration.ready?copy('Start writing your CV for free on this device — no account needed.','ابدأ كتابة سيرتك الذاتية مجانًا على هذا الجهاز — بدون الحاجة لحساب.'):
    mode==='checking'?copy('Checking your account…','بنتحقق من حسابك…'):
    mode==='different-owner'?copy('This device has drafts linked to another account. Sign out and use the original account. No drafts have been removed or uploaded.','الجهاز عليه مسودات مرتبطة بحساب تاني. سجّل الخروج وادخل بالحساب الأصلي. ما مسحناش ولا رفعنا أي مسودة.'):
    mode==='deletion'?copy(deletionGateError?'Deletion needs a retry. Sign out and sign in again; no new CV will sync until then.':'Account deletion is being checked. Your workspace remains locked until it finishes.',deletionGateError?'الحذف محتاج محاولة تانية. سجّل الخروج وادخل من جديد، ومش هنزامن أي سيرة جديدة لحد ما الحذف يكتمل.':'بنتحقق من حذف الحساب. مساحة العمل هتفضل مقفولة لحد ما العملية تخلص.'):
    mode==='guest-migration'?copy('This device has earlier drafts. Choose to keep them locally with this account; upload is a separate choice.','الجهاز عليه مسودات سابقة. اختار تحتفظ بيها محليًا مع الحساب ده، والرفع لحسابك اختيار منفصل.'):
    mode==='owner-storage-error'?copy('We could not save the local account boundary. Your drafts are unchanged. Allow browser storage and retry.','ما قدرناش نحفظ ارتباط البيانات المحلية بالحساب. مسوداتك زي ما هي. اسمح بالتخزين في المتصفح وحاول تاني.'):
    copy('Sign in to sync across devices, or start immediately for free on this device.','سجّل الدخول للمزامنة بين أجهزتك، أو ابدأ مجانًا فوراً على هذا الجهاز بدون حساب.');
  gate.replaceChildren(h('div',{class:'onboarding-wrap'},
    h('div',{class:'onboarding-brand'},h('img',{src:'./brand/mark-forest.svg',alt:''}),h('span',{dir:'ltr'},'CVLineo')),
    h('button',{class:'ghost onboarding-language',type:'button',onclick:()=>{uiLang=ar?'en':'ar';persistUiLang();paintChrome();paintAuthGate();}},ar?'English':'العربية'),
    h('h1',{},copy('Your own CV workspace','مساحة سيرتك الذاتية')),
    h('p',{role:'status','aria-live':'polite'},desc),
    authConfiguration.target==='staging'?h('p',{role:'status'},copy('Test environment. Use fictional CVs only.','نسخة اختبار. استخدم بيانات سير ذاتية تجريبية فقط.')):null,
    authConfiguration.ready&&mode==='guest-migration'?h('button',{class:'primary',type:'button',onclick:()=>{
      const uid=user?.uid;if(!uid)return;
      if(!bindLocalOwner(uid)){localOwnerError=true;paintAuthGate();return;}
      void handleAuth(user);
    }},copy('Keep these drafts on this device','احتفظ بالمسودات على الجهاز ده')):null,
    !authConfiguration.ready||mode==='checking'||(mode==='deletion'&&!deletionGateError)?null:
      h('button',{class:'primary',type:'button',disabled:authWaiting,onclick:async()=>{
        if(authWaiting)return;authWaiting=true;authGateError=false;paintAuthGate();
        try { if(mode==='sign-in') await signIn(); else await signOutNow(); }
        catch { authGateError=true; }
        finally { authWaiting=false;paintAuthGate(); }
      }},mode!=='sign-in'?copy('Sign out','تسجيل الخروج'):copy('Continue with Google','المتابعة باستخدام Google')),
    mode==='sign-in'||!authConfiguration.ready?h('button',{class:'secondary',type:'button',style:'margin-top:8px',onclick:()=>{guestLocalMode=true;paintAuthGate();rerender();schedulePreview();}},copy('Start free without an account','ابدأ مجانًا بدون حساب')):null,
    authGateError?h('p',{role:'alert'},copy('Sign-in did not finish. Check your connection and try again. Existing drafts are unchanged.','تسجيل الدخول ما اكتملش. راجع الاتصال وحاول تاني. مسوداتك القديمة زي ما هي.')):null,
    ['sign-in','guest-migration','owner-storage-error'].includes(mode)&&hasLocalWork()?h('section',{class:'onboarding-recovery'},h('h2',{},copy('Previous local drafts','مسوداتك المحلية السابقة')),
      h('p',{},copy('Keep a private backup before signing in. Nothing is uploaded; restore it later only by choice.','نزّل نسخة احتياطية خاصة قبل تسجيل الدخول. مش هنرفع أي بيانات؛ تقدر تسترجعها بعدين باختيارك.')),
      h('button',{class:'secondary',type:'button',onclick:menuCommand(downloadJson)},copy('Export recovery backup','تصدير نسخة للاسترجاع'))):null));
}

function paintSync() {
  paintAuthGate();
  const el = document.getElementById('sync');
  if (!el) return;
  const time = localSave.at ? new Date(localSave.at).toLocaleTimeString(uiLang === 'ar' ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  const localLabel = localSave.state === 'error'
    ? (uiLang === 'ar' ? 'الحفظ على الجهاز فشل — صدّر نسخة JSON' : 'local save failed — export a JSON backup')
    : localSave.state === 'saving' ? (uiLang === 'ar' ? 'بيحفظ على الجهاز…' : 'saving on device…')
    : (uiLang === 'ar' ? `محفوظ على الجهاز${time ? ' ' + time : ''}` : `saved on device${time ? ' ' + time : ''}`);
  const who = user && user.email ? ` · ${user.email}` : '';
  const syncLabel = !user ? (uiLang === 'ar' ? 'يعمل مجاناً على جهازك (سجّل الدخول للمزامنة)' : 'free on device (sign in to sync)')
    : syncState === 'conflict' ? (uiLang==='ar'?'تعارض: نسخة الجهاز والحساب محفوظتان. صدّر نسخة احتياطية قبل المراجعة.':'Conflict: both copies preserved. Export a backup before review.')
    : uploadChoice === 'pending' ? (uiLang === 'ar' ? `داخل بحسابك${who} — اختر مصير سيرتك` : `signed in${who} — choose what happens to this CV`)
    : uploadChoice === 'device' ? (uiLang === 'ar' ? `سيرتك على الجهاز — غير مرفوعة إلى الحساب${who}` : `on this device — not uploaded${who}`)
    : syncState === 'synced' ? (uiLang === 'ar' ? `متزامن مع حسابك${who}` : `synced to your account${who}`)
    : syncState === 'error' ? (uiLang === 'ar' ? 'المزامنة فشلت، والنسخة المحلية محفوظة' : 'sync failed, local copy is safe')
    : (uiLang === 'ar' ? 'بيزامن…' : 'syncing…');
  el.textContent = `${authConfiguration.target==='staging'?(uiLang==='ar'?'اختبار فقط · ':'Test only · '):''}${localLabel} · ${syncLabel}`;
  el.dataset.kind = (localSave.state === 'error' || syncState === 'error' || syncState==='conflict') ? 'error' : (user && syncState === 'synced') ? 'ok' : '';
  const btn = document.getElementById('account');
  if (btn) btn.textContent = user ? (uiLang === 'ar' ? 'خروج' : 'Sign out') : (uiLang === 'ar' ? 'دخول للمزامنة' : 'Sign in to sync');
  paintConflict();
  paintChoice();
}

// The upload choice: shown once, when a signed-in account is empty and this device already holds a CV.
function paintChoice() {
  const box = document.getElementById('sync-choice');
  if (!box) return;
  box.hidden = !user || (uploadChoice === 'uploaded' && syncState!=='conflict') || (uploadChoice === null && syncState!=='conflict');
  if (box.hidden) return;
  const ar = uiLang === 'ar';
  const who = user && user.email ? user.email : '';
  if(syncState==='conflict'){
    box.replaceChildren(
      h('strong',{},ar?'المزامنة موقوفة لحماية النسختين':'Sync paused to protect both copies'),
      h('span',{},ar?'اتغيرت بيانات الحساب أو الجهاز. مفيش نسخة اتكتبت فوق التانية. احتفظ بنسخة JSON محلية قبل أي مراجعة أو استرجاع.':'Account or device data changed. Neither copy was overwritten. Keep a private JSON backup before review or restore.'),
      h('button',{class:'ghost',type:'button',onclick:downloadJson},ar?'نزّل نسخة الجهاز':'Download device backup')
    );return;
  }

  const upload = h('button', { class: 'primary', type: 'button', onclick: async () => {
    const uid = user?.uid;
    const epoch = authEpoch;
    if (!uid) return;
    uploadChoice = 'uploaded';
    syncState = 'saving'; paintSync(); paintChoice();
    try {
      if (pendingRemote) {
        const merged = mergeOnSignIn(doc, pendingRemote);
        if(merged.conflict||merged.cvConflicts?.length){
          uploadChoice='device';syncState='conflict';paintSync();return;
        }
        adoptRemote(merged);
        pendingRemote = null;
      }
      if(!await saveCurrentToAccount(uid,epoch))return;
      rememberAccount(uid);
      syncState = 'synced'; startWatch(uid);
    }
    catch (err) { if(epoch===authEpoch&&user?.uid===uid) syncState=err.code==='cv-sync-conflict'?'conflict':'error'; console.warn('upload failed', err.message); }
    paintSync(); paintChoice();
  } }, pendingRemote ? (ar ? 'ادمج بياناتي مع الحساب' : 'Merge with my account') : (ar ? 'ارفع سيرتي لحسابي' : 'Upload my CV to my account'));
  const keep = h('button', { class: 'ghost', type: 'button', onclick: () => { uploadChoice = 'device'; paintSync(); paintChoice(); } },
    ar ? 'احتفظ بها على الجهاز' : 'Keep it on this device');
  if (uploadChoice === 'pending') {
    box.replaceChildren(
      h('strong', {}, ar ? 'دخلت بحسابك' : 'You are signed in'),
      h('span', {}, pendingRemote
        ? (ar ? 'هذا الجهاز يحتوي على سيرة موجودة مسبقًا، والحساب يحتوي على بيانات أخرى. اختر الدمج صراحة أو إبقاء السيرة على الجهاز؛ لن تُرفع تلقائيًا.' : 'This device already has a CV and the account contains another copy. Choose to merge deliberately or keep this CV on the device; it is not uploaded automatically.')
        : (ar ? `الحساب (${who}) فارغ، والسيرة على هذا الجهاز تحمل عملًا مكتوبًا. لن أرفعها من تلقاء نفسي — اختر:`
            : `The account (${who}) is empty and this device already holds a CV. Nothing is uploaded until you choose:`)),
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
  stopWatch=watchRemote(uid,(remote,context)=>{
    if(user?.uid!==uid||uploadChoice!=='uploaded'||adopting||!remote)return;
    if(remote.deleted){
      clearTimeout(remoteTimer);deletionInProgress=true;deletionGateError=true;
      syncState='error';paintAuthGate();paintSync();return;
    }
    if(!localDocumentCurrent()||!context?.canAdopt(doc,[...explicitRemoteDeletes]))return;
    // A server-confirmed empty account after tombstones is not permission to re-create those CVs.
    const blank=blankDoc(uiLang);
    if(!remote.profile)remote={...remote,profile:blank.profile};
    if(!remote.cvs?.length){blank.cvs[0].id=uidForNewCv();remote={...remote,cvs:blank.cvs};}
    adoptRemote(remote);
    if(!flushPendingDoc()){syncState='error';paintSync();return;}
    context.accept();syncState='synced';paintSync();
  });
}

function paintConflict() {
  const box = document.getElementById('sync-conflict');
  if (!box) return;
  const profile = syncConflict && syncConflict.profile;
  const cvs = (syncConflict && syncConflict.cvs) || [];
  box.hidden = !profile && !cvs.length;
  if (box.hidden) return;
  const ar = uiLang === 'ar';
  const sectionName = (k) => ({ personal: ar ? 'البيانات الشخصية' : 'personal details', summary: t('summary'),
    experience: t('experience'), education: t('education'), skills: t('skills'),
    languages: t('languages'), courses: t('courses') }[k] || k);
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
      touch(false); rerender(); schedulePreview(); paintSync();
    } }, ar ? `«${c.name}»: استخدم النسخة الأخرى` : `"${c.name}": use the other copy`));
  }
  kids.push(h('button', { class: 'ghost', type: 'button', onclick: () => { syncConflict = null; paintSync(); } },
    ar ? 'حسنًا، أبقِها كما هي' : 'Keep it this way'));
  box.replaceChildren(...kids);
}

function adoptRemote(remote) {
  adopting = true;
  const normalized = markAmbiguousLayouts(normalizeDoc(remoteDocument(doc,{...remote,cvs:remote.cvs||[]},cvId)));
  replaceDocument(doc,normalized);
  if (!doc.cvs.some(c => c.id === cvId)) cvId = doc.cvs[0].id;
  doc.activeCvId = cvId;
  saveDoc(doc);
  adopting = false;
  rerender();
  schedulePreview();
}

function initAuth() {
  watchAuth(handleAuth);
  window.addEventListener('online',()=>{
    if(!user||syncState!=='error'||deletionInProgress)return;
    if(uploadChoice==='uploaded')queueRemote();
    else if(uploadChoice===null)void handleAuth(user);
  });
}
async function handleAuth(u) {
    const epoch = ++authEpoch;
    clearTimeout(remoteTimer);
    if (stopWatch) { stopWatch(); stopWatch = null; }
    uploadChoice = null;
    pendingRemote = null;
    syncConflict = null;
    explicitRemoteDeletes.clear();
    remoteSaveTail = Promise.resolve();
    user = u;
    authReady = true; deletionInProgress = false; deletionGateError=false; authGateError = false; localOwnerError=false;
    if(u?.uid && !hasLocalWork() && localOwner()!==u.uid) localOwnerError=!bindLocalOwner(u.uid);
    paintAuthGate();
    if (!u) {
      if (stopWatch) { stopWatch(); stopWatch = null; }
      uploadChoice = null;
      syncState = 'local'; paintSync(); return;
    }
    if (!workspaceAllowed()) { syncState='local';paintSync();return; }
    syncState = 'saving'; paintSync();
    try {
      const remote = await loadRemote(u.uid);
      if (epoch !== authEpoch || user?.uid !== u.uid) return;
      if (remote && remote.deleted) {
        deletionInProgress=true;paintAuthGate();
        // A deletion that was cut short: resume the idempotent wipe and land signed out with nothing
        // left, instead of uploading this device's copy over the marker.
        await deleteAccountData(u);
        if(user&&user.uid!==u.uid)return;
        const localCleared=clearDeletedLocal(u.uid);
        user=null;deletionInProgress=false;syncState='local';uploadChoice=null;
        setStatus(localCleared?(uiLang==='ar'?'اكتمل حذف الحساب والبيانات':'Account and data deletion completed'):(uiLang==='ar'?'تم حذف الحساب، لكن تعذّر مسح النسخة المحلية.':'Account deleted, but local storage could not be erased.'),localCleared?'ok':'error');
        paintSync(); return;
      }
      if (remote && (remote.profile || remote.cvs?.length) && hasLocalWork() && linkedAccount() !== u.uid) {
        pendingRemote = remote;
        uploadChoice = 'pending';
        syncState = 'local'; paintSync(); return;
      }
      if (remote && (remote.profile || remote.cvs?.length)) {
        // Signing in merges rather than replaces: a CV written here while signed out must not vanish because the account
        // already held one, and an older copy on the account must not overwrite a newer edit made on this device.
        const fresh=blankDoc(uiLang);
        if(!hasLocalWork()&&!remote.cvs?.length){fresh.cvs[0].id=uidForNewCv();}
        const merged=hasLocalWork()?mergeOnSignIn(doc,remote):{...remote,profile:remote.profile||fresh.profile,cvs:remote.cvs?.length?remote.cvs:fresh.cvs};
        if(merged.conflict||merged.cvConflicts?.length){pendingRemote=remote;uploadChoice='device';syncState='conflict';paintSync();return;}
        adoptRemote(merged);
        uploadChoice = 'uploaded';
        if(!await saveCurrentToAccount(u.uid,epoch))return;
        saveDoc(doc);
        rememberAccount(u.uid);
        syncState = 'synced';
        startWatch(u.uid);
      } else if (hasLocalWork()) {
        // The account is empty and this device already holds a CV. Uploading it here is how a demo document ends up
        // in someone's real account, so the person chooses first and nothing is written until they do.
        uploadChoice = 'pending';
        syncState = 'synced';
      } else {
        uploadChoice = 'uploaded';
        if(!await saveCurrentToAccount(u.uid,epoch))return;
        rememberAccount(u.uid);
        syncState = 'synced';
        startWatch(u.uid);
      }
    } catch (err) {
      if (epoch !== authEpoch) return;
      syncState = err.code==='cv-sync-conflict'?'conflict':'error';
      if(deletionInProgress)deletionGateError=true;
      console.warn('load failed', err.message);
    }
    paintSync();
}

async function accountClick() {
  try {
    if (user) { await signOutNow(); setStatus(uiLang==='ar'?'تم تسجيل الخروج؛ نسختك المحلية على هذا الجهاز. لمسحها استخدم «مسح بيانات هذا الجهاز».':'Signed out; your local copy remains on this device. Use “Erase this device” to remove it.','ok'); return; }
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
  const rows = props.rows || 1;
  const el = h('textarea', { ...props, rows, class: `${props.class} grow${rows > 1 ? ' multiline' : ''}` });
  if (rows === 1) el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); el.blur(); } });
  requestAnimationFrame(() => autoGrow(el));
  return el;
}

function bindString(input, obj, key, profileChanged = true) {
  input.value = obj[key] ?? '';
  input.addEventListener('input', () => { obj[key] = input.value; autoGrow(input); touch(profileChanged); });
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
    const languageLabel = lang === 'ar' ? 'العربية' : 'English';
    el.setAttribute('aria-label', [label || t('summary'), languageLabel].join(' — '));
    return h('label', { class: 'field-language', lang }, h('span', { class: 'field-language-tag' }, languageLabel), bindLt(el, obj, key, lang));
  };
  // The CV's own language leads: an English CV puts the English box first, so the box under the cursor is the one the
  // page prints. The other language stays beside it, and switching the CV language never loses either text.
  const order = cv().locale === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  return h('div', { class: 'field', role: 'group', 'aria-label': label || t('summary') },
    label ? h('span', { class: 'field-label' }, label) : null,
    h('div', { class: 'pair localized-pair' }, ...order.map(make)));
}

// No draft or microphone survives account/version rerender, hidden page,
 // navigation or mobile preview. Only explicitly confirmed text enters CV.
document.addEventListener('visibilitychange',()=>{if(document.hidden)localVoicePanel?.suspend()});
window.addEventListener('pagehide',()=>localVoicePanel?.suspend());
function voiceSummaryPanel(){
 const guard=locale=>workspaceAllowed()&&view==='editor'&&['ar','en'].includes(locale)?{owner:user?.uid??null,epoch:authEpoch,cvId,locale,original:String(doc.profile.summary?.[locale]??'')}:null;
 localVoicePanel=createLocalVoicePanel({h,uiLang,enabled:LOCAL_VOICE_REVIEW_ENABLED&&authConfiguration.target==='staging',getContext:guard,commit:(expected,text)=>{
  const current=guard(expected.locale);
  if(!current||Object.keys(expected).some(k=>expected[k]!==current[k]))return false;
  doc.profile.summary=doc.profile.summary||{};doc.profile.summary[expected.locale]=text;touch();rerender();
  const panel=document.getElementById('local-voice-panel');if(panel){panel.open=true;localVoicePanel?.announceApplied();panel.querySelector('summary').focus()}
  return true;
 }});
 return localVoicePanel.panel;
}

// Review exactly one selected shared-profile field. The preview is local;
 // changes are explicit and go through the same existing save/re-render path.
function localCoachCard(){
 const ar=uiLang==='ar',say=(a,b)=>ar?a:b,targets=[];
 const add=(obj,key,locale,kind,label)=>{if(!obj)return;targets.push({obj,key,locale,kind,label,get:()=>String(obj[key]?.[locale]??'')})};
 for(const lang of ['ar','en']){
  const suffix=lang==='ar'?' · العربية':' · English';
  add(doc.profile.personal,'headline',lang,'headline',say('العنوان المهني','Headline')+suffix);
  add(doc.profile,'summary',lang,'summary',say('النبذة','Summary')+suffix);
  for(const [i,e] of doc.profile.experience.entries()){
   add(e,'title',lang,'headline',say('المسمى الوظيفي','Job title')+' '+(i+1)+suffix);
   for(const [j,b] of (e.bullets||[]).entries())add(b,'text',lang,'experience',say('نقطة خبرة','Experience bullet')+' '+(i+1)+'.'+(j+1)+suffix);
  }
 }
 for(const [i,item] of doc.profile.skills.entries())add(item,'name','und','skill',say('مهارة','Skill')+' '+(i+1));
 const select=h('select',{id:'local-coach-field',class:'field-input','aria-label':say('النص المراد مراجعته','Field to review')},targets.map((x,i)=>h('option',{value:String(i)},x.label)));
 const panel=h('details',{id:'local-coach',class:'card'},h('summary',{},h('strong',{},say('مساعد الصياغة على الجهاز','On-device writing coach'))),h('p',{class:'import-hint'},say('مراجعة بقواعد ثابتة، مش ذكاء اصطناعي. مفيش إرسال للنص أو استهلاك رصيد. التعديلات المؤكدة تُحفظ بالطريقة المعتادة. خدمة الذكاء الاصطناعي غير متاحة حاليًا. تقدر تلصق نص الكلام بعد مراجعته؛ تحويل الصوت لسيرة غير متاح.','Rules-based review, not AI. No text is sent and no credits are used. Confirmed edits save normally. Online AI is not available yet. You can paste a reviewed transcript; Voice-to-CV is unavailable.')),h('label',{class:'field'},h('span',{class:'field-label'},say('اختار نص من ملفك','Choose a field from your profile')),select));
 const result=h('div',{id:'local-coach-result','aria-live':'polite'}),review=h('button',{type:'button',class:'secondary',id:'local-coach-review'},say('راجع النص','Review text'));
 select.addEventListener('change',()=>result.replaceChildren());
 review.onclick=()=>{
  if(!workspaceAllowed()||!panel.isConnected)return;
  const target=targets[Number(select.value)],original=target.get(),owner=user?.uid,epoch=authEpoch,version=cvId;
  const r=reviewText(target.kind,original,target.locale==='und'?uiLang:target.locale);
  result.replaceChildren(h('ul',{},r.findings.map(x=>h('li',{},x))));
  if(!r.ok||!r.changed)return;
  const preview=h('textarea',{class:'field-input',id:'local-coach-preview',readonly:true,rows:3,dir:'auto','aria-label':say('النص المقترح','Proposed text'),value:r.suggestion});
  const apply=h('button',{type:'button',class:'primary',id:'local-coach-apply'},say('استخدم الاقتراح','Apply suggestion'));
  apply.onclick=()=>{
   if(!workspaceAllowed()||!panel.isConnected||owner!==user?.uid||epoch!==authEpoch||version!==cvId||target.get()!==original){result.textContent=say('النص أو الحساب اتغيّر. راجع من جديد.','Text or account changed. Review again.');return;}
   target.obj[target.key][target.locale]=r.suggestion;touch();rerender();
   const opened=document.getElementById('local-coach');if(opened){opened.open=true;opened.querySelector('#local-coach-result').textContent=say('تم حفظ تعديل المسافات في الملف المشترك.','Whitespace edit saved to your shared profile.');opened.querySelector('summary').focus();}
  };
  result.append(h('p',{},say('النص الأصلي','Original text')),h('p',{dir:'auto'},original),h('label',{class:'field'},h('span',{class:'field-label'},say('اقتراح قابل للمراجعة','Reviewable suggestion')),preview),apply);
 };
 panel.append(review,result);return panel;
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
  sel.addEventListener('change', () => { if(!releaseSnapshotForEdit(c)){rerender();return;} c.style.fitTarget = Number(sel.value); touch(false); schedulePreview(); });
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

function photoField(personal) {
  const current = personal.photo;
  const isData = typeof current === 'string' && current.startsWith('data:image/');
  const input = h('input', { type: 'file', accept: 'image/*', class: 'file-input' });
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      personal.photo = await shrink(file);
      touch();
      rerender();
    } catch (err) {
      setStatus(String(err.message || err), 'error');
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
  const route=layoutRoute(c,'web-local');
  const ar=uiLang==='ar';
  function changeLayout(version) {
    if(c.render&&!window.confirm(ar?'سيُعاد حساب تصميم هذه النسخة، مع الاحتفاظ بنص السيرة. هل تريد المتابعة؟':'Recalculate this CV’s layout while keeping its text?')) return;
    if(route.status==='ok'&&route.version===version) return;
    c.style.layoutVersion=version;
    c.style.variant=version==='native-legacy'?'a':(c.style.variant||'b');
    delete c.render;
    touch(false);rerender();schedulePreview();
  }
  const layouts=[['native-legacy',ar?'تصميم التطبيق السابق':'Previous Android layout'],['web-legacy',ar?'تصميم الموقع السابق':'Previous website layout'],['ats-v3',ar?'تصميم CVLineo الجديد (تجريبي)':'New CVLineo layout (test)']];
  return h('div', { class: 'field' },
    h('span', { class: 'field-label' }, uiLang === 'ar' ? 'القالب — ٦ قوالب مختارة' : 'Template — six chosen looks'),
    h('div',{class:'variant-row'},h('span',{class:'field-label'},ar?'إصدار التصميم':'Layout version'),
      ...layouts.map(([id,label])=>h('button',{type:'button',class:'variant'+(route.status==='ok'&&route.version===id?' on':''),'aria-pressed':String(route.status==='ok'&&route.version===id),'data-layout-version':id,onclick:()=>changeLayout(id)},label))),
    route.status==='choice-required'?h('p',{class:'import-hint warn-text',role:'alert'},ar?'اختر التصميم الأصلي لهذه النسخة قبل تصديرها.':'Choose the original layout of this CV before export.'):null,
    !TEMPLATES.some(t=>t.id===c.templateId)?h('p',{class:'import-hint'},(ar?'القالب السابق المحفوظ: ':'Saved previous template: ')+templateLabel(c.templateId)):null,
    h('p',{class:'template-sample-note'},ar?'معاينات فعلية من المحرك، بسيرة تجريبية بنفس لغة وإصدار وشكل السيرة المختار. معاينة ملفك الشخصي تُعرض في قسم المستند.':'Actual engine-generated sample CVs in the selected document language, layout and look. Your own CV is shown in Document preview.'),
    h('div', { class: 'tpl-grid' }, TEMPLATES.map(tpl => {
      const on = c.templateId === tpl.id;
      const sample=thumbnailSpec(tpl.id,route,c.locale);
      const risk = atsTemplateRisk(c, tpl.id);
      const badge = (ar ? {simple:'ترتيب بسيط',check:'راجع الترويسة',complex:'تصميم مركّب',unknown:'اختر الإصدار'} : {simple:'Simple layout',check:'Check header',complex:'Complex layout',unknown:'Choose version'})[risk];
      return h('button', { class: `tpl${on ? ' on' : ''}`, type:'button','data-template-id':tpl.id,'aria-pressed': String(on), title: tpl.note[uiLang] || tpl.note.en, onclick: () => { if(c.templateId===tpl.id)return; if(c.render&&!window.confirm(ar?'هل تريد تغيير تصميم النسخة المحفوظة؟':'Change the saved CV layout?'))return; if(!releaseSnapshotForEdit(c)){delete c.render;c.style.layoutVersion='choice-required';delete c.style.variant;} c.templateId = tpl.id; touch(false); rerender(); document.querySelector('.tpl[data-template-id="'+tpl.id+'"]')?.focus({preventScroll:true}); } },
        h('span', { class: 'template-sample-frame','aria-hidden':'true' },sample?h('span',{class:'template-thumbnail',style:`--atlas:url("${new URL(sample.url,document.baseURI).href}");--tile-x:${sample.x};--tile-y:${sample.y}`}):h('span',{class:'template-unavailable'})),
        h('span', { class: 'tpl-name' }, tpl.name[uiLang] || tpl.name.en),
        h('span', { class: `ats-badge ${risk === 'simple' ? 'safe' : 'caution'}` }, badge));
    })),
    h('div', { class: 'variant-row' },
      h('span', { class: 'field-label' }, uiLang === 'ar' ? 'الشكل' : 'Look'),
      ...[['a', uiLang === 'ar' ? 'أ — الأساسي' : 'A — original'], ['b', uiLang === 'ar' ? 'ب — التاني' : 'B — second']].map(([v, label]) => {
        const on = route.status==='ok'&&route.variant===v;
        return h('button', { class: `variant${on ? ' on' : ''}`,type:'button','aria-pressed':String(on),'data-layout-variant':v, disabled:route.status!=='ok'||(route.version==='native-legacy'&&v==='b'),onclick: () => { if(route.variant===v)return;if(c.render&&!window.confirm(ar?'هل تريد تغيير تصميم النسخة المحفوظة؟':'Change the saved CV layout?'))return;if(!releaseSnapshotForEdit(c))return;c.style.variant=v;touch(false); rerender(); schedulePreview(); } }, label);
      })),
    h('p', { class: `tpl-note${atsTemplateRisk(c) !== 'simple' ? ' warn' : ''}` }, meta.note[uiLang] || meta.note.en),
    atsTemplateRisk(c)==='check' ? h('p',{class:'import-hint warn-text'}, ar ? 'بيانات التواصل الطويلة ممكن تفصل الاسم في الشكل ب. الشكل أ أبسط للتقديم.' : 'Long contact details can split the name in Look B. Look A is simpler for applications.') : null);
}

// One row per CV. Two versions linked by pairCvId are the same CV in two languages, so they share a row.
function versionRows() {
  const rows = [];
  const seen = new Set();
  for (const v of doc.cvs) {
    if (seen.has(v.id)) continue;
    seen.add(v.id);
    const partner = v.pairCvId ? doc.cvs.find(x => x.id === v.pairCvId) : null;
    if (partner) seen.add(partner.id);
    rows.push({ primary: v, pair: partner || null });
  }
  return rows;
}

function versionsCard() {
  const ar = uiLang === 'ar';
  return h('section', { class: 'card versions-card' },
    h('h2', {}, ar ? 'نسخ السيرة' : 'CV versions'),
    h('p', { class: 'import-hint' }, ar
      ? 'بياناتك الأساسية واحدة، ولكل نسخة قالبها ولغتها وترتيب أقسامها — نسخة لكل وظيفة دون إعادة الكتابة.'
      : 'One shared profile; each version owns its template, language and section order — a version per job without retyping.'),
    // A pair linked by pairCvId is one CV in two languages: one row, a chip per language (Muse Phase 2).
    h('div', { class: 'version-list' }, versionRows().map(({ primary, pair }) =>
      h('div', { class: 'version-row' },
        h('span', { class: 'version-name' }, primary.name),
        h('div', { class: 'version-langs' }, [primary, pair].filter(Boolean).map(v =>
          h('button', { class: `version-chip${v.id === cvId ? ' on' : ''}`, onclick: () => { cvId = v.id; doc.activeCvId = v.id; saveDoc(doc); rerender(); schedulePreview(); } },
            h('span', {}, v.locale === 'ar' ? (ar ? 'العربية' : 'Arabic') : (ar ? 'الإنجليزية' : 'English')),
            h('span', { class: 'version-meta' }, templateLabel(v.templateId)))))))),
    h('div', { class: 'version-actions' },
      h('button', { class: 'ghost', onclick: () => {
        const name = prompt(ar ? 'اسم النسخة (الوظيفة أو الشركة):' : 'Version name (job or company):', '');
        if (name === null) return;
        const copy = duplicateCv(doc, cvId, name.trim() || undefined);
        cvId = copy.id; doc.activeCvId = copy.id; touch(false); rerender(); schedulePreview();
      } }, ar ? '+ نسخة لوظيفة' : '+ Copy for a job'),
      h('button', { class: 'ghost', onclick: () => {
        const twin = languageTwin(doc, cvId);
        cvId = twin.id; doc.activeCvId = twin.id; touch(false); rerender(); schedulePreview();
      } }, ar ? 'النسخة الإنجليزية/العربية' : 'Arabic/English twin'),
      doc.cvs.length > 1 ? h('button', { class: 'ghost danger', onclick: () => {
        if (!confirm(ar ? `حذف نسخة «${cv().name}»؟ البيانات الأساسية تفضل.` : `Delete version "${cv().name}"? The shared profile stays.`)) return;
        if(user&&uploadChoice==='uploaded')explicitRemoteDeletes.add(cvId);
        deleteCv(doc, cvId); cvId = doc.activeCvId; touch(false); rerender(); schedulePreview();
      } }, ar ? 'حذف هذه النسخة' : 'Delete this version') : null));
}

const ATS_TEXT = {
  ar: { title: 'مراجعة قبل التقديم — بدون ضمان ATS', template: 'بساطة تصميم القالب', photo: 'الصورة (كثير من الأنظمة تتجاهلها، وبعض الجهات ترفضها)', contact: 'البريد والهاتف كنص في متن السيرة', name: 'الاسم موجود في النسخة المعروضة', headings: 'عناوين الأقسام المعروضة', order: 'ترتيب الأقسام في النسخة', pages: 'عدد الصفحات (حسب احتياج الوظيفة)', dates: 'تواريخ الخبرات المعروضة', skills: 'المهارات المعروضة', textlayer: 'عينات النص الظاهر في PDF (الموجودة/الإجمالي)', ok: 'تمام', warn: 'انتبه', bad: 'مشكلة', unknown: 'لم يُقَس',
    job: 'الصق إعلان الوظيفة لمطابقة الكلمات المفتاحية', matched: 'موجودة في سيرتك', missing: 'غير موجودة — أضف ما ينطبق عليك فعلًا فقط' },
  en: { title: 'Application preflight — no ATS guarantee', template: 'Layout simplicity', photo: 'Photo (many systems ignore it, some employers reject it)', contact: 'Email and phone as body text', name: 'Name in the visible CV', headings: 'Displayed section headings', order: 'Order of displayed sections', pages: 'Page count (role-dependent)', dates: 'Dates of displayed experience', skills: 'Displayed skills', textlayer: 'Visible PDF text samples (found/total)', ok: 'OK', warn: 'Check', bad: 'Problem', unknown: 'Not measured',
    job: 'Paste the job post to match keywords', matched: 'in your CV', missing: 'not in your CV — add only what truly applies to you' },
};
function atsCard() {
  const ar = uiLang === 'ar';
  const T = ATS_TEXT[uiLang] || ATS_TEXT.en;
  let resolved=null;
  try { resolved=resolveVersioned(doc,cvId,'web-local'); } catch { /* unresolved layout: no content claim */ }
  const checks = atsCheck({ doc, cv: cv(), resolved, pageCount: renderedRevision===previewRevision?lastPages:0, pdfText: lastPdfText });
  const kw = jobPosting.trim() && resolved ? keywordMatch(resolved, jobPosting) : null;
  const area = h('textarea', { class: 'field-input cover-posting', placeholder: T.job, dir: 'auto' });
  area.value = jobPosting;
  area.addEventListener('change', () => { jobPosting = area.value; rerender(); });
  return h('section', { class: 'card ats-card', id: 'ats-card' },
    h('h2', {}, T.title),
    h('p',{class:'import-hint'},ar?'دي مراجعة للنص والترتيب، مش تقييم من نظام توظيف. لو النص العربي اتقرا بترتيب مختلف، جرّب Word أو النص العادي.':'These are text and layout checks, not a hiring-system score. If Arabic extracts out of order, try Word or plain text.'),
    h('ul', { class: 'ats-list' }, checks.map(c =>
      h('li', { class: `ats-item ${c.level}` },
        h('span', { class: 'ats-mark' }, c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : c.level === 'bad' ? '✕' : '?'),
        h('span', {}, T[c.id] || c.id),
        h('span', { class: 'ats-state' }, `${T[c.level]}${c.detail && c.id !== 'template' ? ' · ' + c.detail : ''}`)))),
    area,
    kw ? h('p', { class: 'import-hint' }, `${kw.matched.length}/${kw.total} ${T.matched}: ${kw.matched.slice(0, 24).join('، ') || '—'}`) : null,
    kw && kw.missing.length ? h('p', { class: 'import-hint warn-text' }, `${T.missing}: ${kw.missing.slice(0, 24).join('، ')}`) : null);
}

function accountCard() {
  const ar = uiLang === 'ar';
  return h('section', { class: 'card' },
    h('h2', {}, ar ? 'الحساب والمزامنة' : 'Account and sync'),
    h('p', { class: 'import-hint' }, user
      ? (uploadChoice==='uploaded'&&syncState==='synced' ? (ar ? `مسجّل بـ${user.email || ''}. النسخة متزامنة.` : `Signed in as ${user.email || ''}. Your CV is synced.`) : (ar ? 'مسجّل الدخول، لكن المزامنة لم تكتمل أو لم تُفعّل بعد.' : 'Signed in, but sync is not complete or enabled yet.'))
      : (ar ? 'يمكنك الكتابة والتنزيل بصيغة PDF وWord دون حساب. الحساب للمزامنة فقط: إذا غيّرت جهازك أو حذفت التطبيق وجدت سيرتك.' : 'Write and download PDF and Word with no account. An account is only for sync: change phones or reinstall and your CV is there.')),
    h('div', { class: 'version-actions' },
      h('button', { class: 'ghost', onclick: accountClick }, user ? (ar ? 'تسجيل الخروج' : 'Sign out') : (ar ? 'دخول بـGoogle للمزامنة' : 'Sign in with Google to sync')),
      user ? h('button', { class: 'ghost danger', onclick: deleteAccountClick }, ar ? 'حذف الحساب وكل البيانات' : 'Delete account and all data') : null,
      h('button', { class: 'ghost danger', onclick: async () => {
        if (!confirm(ar ? 'مسح كل البيانات من هذا الجهاز؟' : 'Erase everything on this device?')) return;
        // Device-only means device-only: sign out first and never queue the blank document for sync,
        // or "erase this device" would wipe the account copy on every other device too.
        clearTimeout(remoteTimer);
        if(user){
          const accountUid=user.uid;
          try{await signOutNow();}catch(err){setStatus(ar?'تعذّر تسجيل الخروج. لم تُمسح بيانات الجهاز.':'Could not sign out. Device data was not erased.','error');return;}
          if(user&&user.uid!==accountUid)return;
        }
        user=null;deletionInProgress=false;syncState='local';uploadChoice=null;syncConflict=null;pendingRemote=null;
        if(!clearLocalDoc()){setStatus(ar?'تعذّر مسح تخزين الجهاز. بياناتك لم تُمسح.':'Could not erase browser storage. Device data was not erased.','error');paintSync();return;}
        forgetAccount();
        replaceDocument(doc,blankDoc(uiLang));cvId=doc.cvs[0].id;
        rerender();showView(view);schedulePreview();paintSync();
      } }, ar ? 'مسح بيانات هذا الجهاز' : 'Erase this device')));
}

async function deleteAccountClick() {
  const ar = uiLang === 'ar';
  if (!user) return;
  if (!navigator.onLine) {
    setStatus(ar ? 'الحذف محتاج اتصال بالإنترنت — جرّب تاني وانت متصل' : 'Deletion needs a connection — try again while online', 'error');
    return;
  }
  const names = doc.cvs.map(c => c.name).filter(Boolean).join('، ');
  if (!confirm(ar
    ? `حذف حسابك وكل سيرك من السحابة نهائيًا؟ الذي سيُحذف: ${doc.cvs.length} نسخة (${names}) وبياناتك الشخصية. لا يمكن التراجع.`
    : `Permanently delete your account and every synced CV? This removes ${doc.cvs.length} version(s) (${names}) and your profile. This cannot be undone.`)) return;
  clearTimeout(remoteTimer);
  const deletingUser=user;
  deletionInProgress=true;deletionGateError=false;paintAuthGate();
  try {
    await deleteAccountData(deletingUser);
    if(user&&user.uid!==deletingUser.uid)return;
    deletionInProgress=false;
    const localCleared=clearDeletedLocal(deletingUser.uid);
    user=null;syncState='local';uploadChoice=null;
    setStatus(localCleared?(ar?'اتحذف الحساب والبيانات':'Account and data deleted'):(ar?'تم حذف الحساب، لكن تعذّر مسح النسخة المحلية.':'Account deleted, but local storage could not be erased.'),localCleared?'ok':'error');
    paintSync();
  } catch (err) {
    if(user?.uid===deletingUser.uid){deletionGateError=true;paintAuthGate();}
    if (err.dataWiped) {
      // Data is gone, the auth account is not: say exactly that, clear this device so nothing syncs
      // back, and signing in again resumes and finishes the deletion.
      if(user&&user.uid!==deletingUser.uid)return;
      try { if(user)await signOutNow(); } catch { /* already gone or unreachable */ }
      if(user&&user.uid!==deletingUser.uid)return;
      const localCleared=clearDeletedLocal(deletingUser.uid);
      user=null;syncState='local';uploadChoice=null;
      setStatus(ar
        ? 'بياناتك اتمسحت من السحابة، لكن حساب الدخول نفسه ما اتمسحش لسه. سجّل دخول تاني وهيكمل الحذف لوحده.'
        : 'Your data is erased from the cloud, but the sign-in account itself is not deleted yet. Sign in again and the deletion finishes itself.', 'error');
      if(!localCleared)setStatus(ar?'تم حذف بيانات السحابة، لكن تعذّر مسح النسخة المحلية.':'Cloud data erased, but local storage could not be erased.','error');
      paintSync();
      return;
    }
    setStatus((ar ? 'الحذف ما كملش: ' : 'Deletion did not finish: ') + String(err.message || err), 'error');
  }
}

function selectRow(label, obj, key, options, group, profileChanged = true) {
  const sel = h('select', { class: 'field-input' },
    options.map(o => h('option', { value: o.value, selected: (obj[key] ?? '') === o.value },
      group && o.value ? word(group, o.value) : o.label)));
  sel.addEventListener('change', () => { const c=cv();if(((obj===c&&['locale','page'].includes(key))||(obj===c.style&&['margins','dateFormat','digits','photoShape'].includes(key)))&&!releaseSnapshotForEdit(c)){rerender();return;} obj[key]=sel.value; touch(profileChanged); rerender(); });
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), sel);
}

// ---------------------------------------------------------------- repeatable groups
function group(title, items, factory, blank, kind, extra) {
  return h('section', { class: 'card', id: kind ? 'section-' + kind : null },
    h('h2', {}, title),
    items.map((item, i) => h('div', { class: 'entry' },
      h('div', { class: 'entry-head' },
        h('span', { class: 'entry-index' }, String(i + 1)),
        h('button', { class: 'ghost', onclick: () => { items.splice(i, 1); touch(); rerender(); } }, t('remove'))),
      factory(item, i), extra ? extra(item, i) : null)),
    h('button', { class: 'add', onclick: () => { items.push(blank()); touch(); rerender(); } }, `+ ${t('add')}`));
}

// ---------------------------------------------------------------- editor
function editor() {
  const d = doc;
  const c = cv();
  const P = d.profile;
  c.page = c.page || 'A4';
  c.style.margins = c.style.margins || 'normal';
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

  const ar = uiLang === 'ar';
  const visibility = (kind, item, fields) => h('details', { class: 'visibility-options' },
    h('summary', {}, ar ? 'خيارات الظهور في هذه النسخة' : 'Visibility for this version'),
    h('div', { class:'toggles' }, fieldToggle(`${kind}.${item.id}`, ar ? 'إظهار هذا العنصر' : 'Show this item', true),
      ...fields.map(([key, label]) => fieldToggle(`${kind}.${item.id}.${key}`, label, true)),
      ['experience','education'].includes(kind) ? ['start','end'].map(k=>fieldToggle(`${kind}.${item.id}.${k}`,t(k),true)) : null));
  const defaultPersonal = key => PRESET_DEFAULTS[c.preset]?.[key] === true;
  const bulletList = (entry) => h('div', { class: 'bullets' },
    entry.bullets.map((b, bi) => h('div', { class: 'bullet-row' },
      h('div', { class:'bullet-content' }, ltRow(t('bullets'), b, 'text', { multiline: true }), fieldToggle(`experience.${entry.id}.bullets.${b.id}`, ar ? 'إظهار هذه النقطة' : 'Show this bullet', true)),
      h('button', { class: 'ghost', 'aria-label': t('remove'), onclick: () => { entry.bullets.splice(bi, 1); touch(); rerender(); } }, '×'))),
    h('button', { class: 'add small', onclick: () => { entry.bullets.push({ id: uid('b'), text: { ar: '', en: '' } }); touch(); rerender(); } }, `+ ${t('add')}`));

  const optional = {
    certifications: [ar ? 'الشهادات' : 'Certifications', 'issuer'],
    projects: [ar ? 'المشروعات' : 'Projects', 'description'],
    awards: [ar ? 'الجوائز' : 'Awards', 'issuer'],
  };
  const optionalGroups = Object.entries(optional).filter(([kind])=>c.sections.some(x=>x.kind===kind)).map(([kind,[label]])=>{
    P[kind] = P[kind] || [];
    return group(label, P[kind], item => [
      ltRow(t('name'),item,'name'),
      kind !== 'projects' ? ltRow(ar ? 'الجهة المانحة' : 'Issuer',item,'issuer') : null,
      kind !== 'projects' ? strRow(t('date'),item,'date',{type:'month'}) : null,
      kind === 'projects' ? ltRow(ar ? 'الوصف' : 'Description',item,'description',{multiline:true}) : kind === 'awards' ? ltRow(ar ? 'التفاصيل' : 'Details',item,'details',{multiline:true}) : null,
    ],()=>({id:uid(kind[0]),name:{ar:'',en:''}}),kind,item=>visibility(kind,item,[
      ['name',t('name')],...(kind !== 'projects' ? [['issuer',ar?'الجهة المانحة':'Issuer'],['date',t('date')]] : []),
      ...(kind==='projects'?[['description',ar?'الوصف':'Description']]:kind==='awards'?[['details',ar?'التفاصيل':'Details']]:[])
    ]));
  });
  const stepHeader = h('div',{ class:'work-intro' },
    h('p',{class:'work-kicker'},ar?'مساحة عمل سيرتك':'Your CV workspace'),
    h('h1',{dir:'auto'},c.name),
    h('p',{class:'work-note'}, ar?'حرّر بياناتك باللغة المناسبة، ثم اختر ما يظهر في هذه النسخة.':'Write in the language you need, then choose what this version displays.'),
    h('nav',{class:'step-nav','aria-label':ar?'أقسام المحرر':'Editor sections'},
      ...[['section-personal',ar?'البيانات':'Details'],['section-ai',ar?'الذكاء AI':'AI Studio'],['section-experience',ar?'الخبرة':'Experience'],['section-design',ar?'التصميم':'Design'],['section-tools',ar?'الأدوات':'Tools'],['rating-card',ar?'المراجعة':'Review']].map(([id,label]) =>
      h('button',{type:'button',onclick:()=>document.getElementById(id)?.scrollIntoView({block:'start'})},label))));
  return [
    stepHeader,
    versionsCard(),
    createAiStudioCard({
      h, doc, cv: c, uiLang,
      onApplySummary: (loc, text) => {
        if (!releaseSnapshotForEdit(c)) return;
        doc.profile.summary = doc.profile.summary || {};
        doc.profile.summary[loc] = text;
        touch(); rerender(); schedulePreview();
      },
      onApplyBullet: (ei, bi, loc, text) => {
        if (!releaseSnapshotForEdit(c)) return;
        const b = doc.profile.experience?.[ei]?.bullets?.[bi];
        if (!b) return;
        b.text = b.text || {};
        b.text[loc] = text;
        touch(); rerender(); schedulePreview();
      },
    }),
    localCoachCard(),
    h('section', { class: 'card personal-card', id:'section-personal' },
      h('h2', {}, t('personal')),
      ltRow(t('name'), personal, 'fullName'),
      ltRow(t('headline'), personal, 'headline'),
      strRow(t('email'), personal, 'email', { type: 'email' }),
      strRow(t('phone'), personal, 'phone', { type: 'tel' }),
      ltRow(t('city'), personal, 'city'),
      ltRow(t('country'), personal, 'country'),
      ...(personal.links || []).map((link,i)=>h('div',{class:'link-row'},
        strRow(t('link')+' '+(i+1), link, 'url', { placeholder:'linkedin.com/in/…' }),
        fieldToggle(`personal.links.${link.id}`, ar?'إظهار الرابط':'Show link', true),
        h('button',{class:'ghost',type:'button',onclick:()=>{personal.links.splice(i,1);touch();rerender();}},t('remove')))),
      h('button',{class:'add small',type:'button',onclick:()=>{personal.links.push({id:uid('l'),url:''});touch();rerender();}},ar?'+ إضافة رابط':'+ Add link'),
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
      h('details',{class:'visibility-options'}, h('summary',{},ar?'ما الذي يظهر في هذه النسخة؟':'What appears in this version?'),
      h('div', { class: 'toggles' },
        ...[['email',t('email')],['phone',t('phone')],['city',t('city')],['country',t('country')]].map(([key,label])=>fieldToggle('personal.'+key,label,true)),
        ...[['photo',t('photo')],['birthDate',t('birthDate')],['nationality',t('nationality')],['maritalStatus',t('maritalStatus')],['militaryStatus',t('militaryStatus')],['drivingLicense',t('drivingLicense')]].map(([key,label])=>fieldToggle('personal.'+key,label,defaultPersonal(key)))))),

    h('section', { class: 'card', id:'section-summary' }, h('h2', {}, t('summary')), ltRow('', P, 'summary', { multiline: true }),
      voiceSummaryPanel(),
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
    ], () => ({ id: uid('e'), title: { ar: '', en: '' }, company: { und: '' }, location: { ar: '', en: '' }, start: '', end: '', bullets: [{ id: uid('b'), text: { ar: '', en: '' } }] }), 'experience', e=>visibility('experience',e,[['title',t('title')],['company',t('company')],['location',t('location')]])),

    group(t('education'), P.education, (e) => [
      ltRow(t('degree'), e, 'degree'),
      ltRow(t('field'), e, 'field'),
      ltRow(t('school'), e, 'school'),
      h('div', { class: 'pair' },
        strRow(t('start'), e, 'start', { type: 'month' }),
        strRow(t('end'), e, 'end', { type: 'month' })),
      ltRow(t('grade'), e, 'grade'),
      ltRow(t('location'),e,'location'),
      ltRow(ar?'التفاصيل':'Details',e,'details',{multiline:true}),
    ], () => ({ id: uid('d'), degree: { ar: '', en: '' }, field: { ar: '', en: '' }, school: { ar: '', en: '' }, start: '', end: '', grade: { ar: '', en: '' } }), 'education',e=>visibility('education',e,[['degree',t('degree')],['field',t('field')],['school',t('school')],['location',t('location')],['grade',t('grade')],['details',ar?'التفاصيل':'Details']])),

    group(t('skills'), P.skills, (s) => [
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('skillName')),
        bindLt(h('input', { class: 'field-input' }), s, 'name', 'und')),
      ltRow(ar?'مجموعة المهارة':'Skill group',s,'group'),
    ], () => ({ id: uid('s'), name: { und: '' } }), 'skills',s=>visibility('skills',s,[['name',t('skillName')],['group',ar?'مجموعة المهارة':'Skill group']])),

    group(t('languages'), P.languages, (l) => [
      ltRow(t('language'), l, 'name'),
      selectRow(t('level'), l, 'level', [
        { value: '', label: '—' }, { value: 'native', label: 'native' }, { value: 'fluent', label: 'fluent' },
        { value: 'advanced', label: 'advanced' }, { value: 'intermediate', label: 'intermediate' },
        { value: 'basic', label: 'basic' }], 'level'),
      selectRow('CEFR',l,'cefr',[{value:'',label:'—'},...['A1','A2','B1','B2','C1','C2'].map(v=>({value:v,label:v}))]),
      (()=>{const path=`languages.${l.id}.level`;const select=h('select',{class:'field-input'},[['label',ar?'وصف المستوى':'Level label'],['cefr','CEFR'],['hidden',ar?'دون مستوى':'No level']].map(([value,label])=>h('option',{value,selected:(c.fields[path]?.display||'label')===value},label)));select.addEventListener('change',()=>{c.fields[path]={...(c.fields[path]||{}),display:select.value};touch(false);});return h('label',{class:'field'},h('span',{class:'field-label'},ar?'عرض المستوى':'Printed level'),select);})(),
    ], () => ({ id: uid('l'), name: { ar: '', en: '' }, level: '' }), 'languages',l=>visibility('languages',l,[['name',t('language')],['level',t('level')]])),

    group(t('courses'), P.courses, (c2) => [
      ltRow(t('courseName'), c2, 'name'),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('provider')),
        bindLt(h('input', { class: 'field-input' }), c2, 'provider', 'und')),
      strRow(t('date'), c2, 'date', { type: 'month' }),
    ], () => ({ id: uid('c'), name: { ar: '', en: '' }, provider: { und: '' }, date: '' }), 'courses',c2=>visibility('courses',c2,[['name',t('courseName')],['provider',t('provider')],['date',t('date')]])),
    ...optionalGroups,
    h('section', { class: 'card', id:'section-sections' },
      h('h2', {}, t('sections')),
      h('div',{class:'optional-sections'},...Object.entries(optional).filter(([kind])=>!c.sections.some(x=>x.kind===kind)).map(([kind,[label]])=>
        h('button',{class:'add small',type:'button',onclick:()=>{c.sections.push({id:kind,kind,visible:true,order:c.sections.length});P[kind]=P[kind]||[];touch(false);rerender();}},'+ '+label))),
      h('ul', { class: 'section-list' }, c.sections.slice().sort((a, b) => a.order - b.order).map((s) => {
        const box = h('input', { type: 'checkbox', checked: s.visible !== false });
        box.addEventListener('change', () => { s.visible = box.checked; touch(false); schedulePreview(); });
        return h('li', {},
          h('label',{class:'section-check'},box,h('span', { class: 'section-name' }, optional[s.kind]?.[0] || word('section', s.kind))),
          h('button', { class: 'ghost', onclick: () => { s.order -= 1.5; normalizeOrders(); touch(false); rerender(); } }, '↑'),
          h('button', { class: 'ghost', onclick: () => { s.order += 1.5; normalizeOrders(); touch(false); rerender(); } }, '↓'));
      }))),

    h('section', { class: 'card', id:'section-design' },
      h('h2', {}, t('settings')),
      templatePicker(),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('cvName')),
        bindString(h('input', { class: 'field-input', placeholder: t('cvName') }), c, 'name', false)),
      selectRow(t('preset'), c, 'preset', PRESETS.map(p => ({ value: p, label: p })), 'preset', false),
      selectRow(t('locale'), c, 'locale', [
        { value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }, { value: 'fr', label: 'Français' },
        { value: 'de', label: 'Deutsch' }, { value: 'es', label: 'Español' }, { value: 'tr', label: 'Türkçe' }], undefined, false),
      selectRow(t('digits'), c.style, 'digits', [
        { value: 'latin', label: '0123456789' }, { value: 'arabic-indic', label: '٠١٢٣٤٥٦٧٨٩' }], undefined, false),
      selectRow(ar?'حجم الورق':'Paper size',c,'page',[{value:'A4',label:'A4'},{value:'Letter',label:'Letter'}],undefined,false),
      selectRow(ar?'هوامش الصفحة':'Page margins',c.style,'margins',[{value:'compact',label:ar?'مدمجة':'Compact'},{value:'normal',label:ar?'عادية':'Normal'},{value:'relaxed',label:ar?'واسعة':'Relaxed'}],undefined,false),
      selectRow(ar?'شكل الصورة':'Photo shape',c.style,'photoShape',[{value:'round',label:ar?'دائرية':'Round'},{value:'square',label:ar?'مربعة':'Square'}],undefined,false),
      fitRow(uiLang === 'ar' ? 'تثبيت عدد الصفحات' : 'Fit to pages'),
      selectRow(t('dateFormat'), c.style, 'dateFormat', [
        { value: 'MMM YYYY', label: 'Jan 2024' }, { value: 'MM/YYYY', label: '01/2024' }, { value: 'YYYY', label: '2024' }], 'dateFormat', false),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('fontScale')),
        (() => {
          const r = h('input', { type: 'range', min: '0.85', max: '1.15', step: '0.05', value: String(c.style.fontSizeScale ?? 1) });
          r.addEventListener('input', () => { if(!releaseSnapshotForEdit(c)){rerender();return;} c.style.fontSizeScale = Number(r.value); touch(false); });
          return r;
        })())),
    createParityCard({
      h, doc, cv: c, uiLang,
      onStyleChange: () => {
        if (!releaseSnapshotForEdit(c)) return;
        touch(false); schedulePreview();
      },
      onRestoreDoc: (snapDoc) => {
        const fresh = normalizeDoc(snapDoc);
        replaceDocument(doc, fresh);
        cvId = doc.cvs[0].id;
        touch(); rerender(); schedulePreview();
      },
      onImportJsonResume: (patch) => {
        if (!releaseSnapshotForEdit(c)) return;
        if (patch.personal) Object.assign(doc.profile.personal, patch.personal);
        if (patch.summary) doc.profile.summary = { ...(doc.profile.summary || {}), ...patch.summary };
        if (patch.experience?.length) doc.profile.experience = patch.experience;
        if (patch.education?.length) doc.profile.education = patch.education;
        if (patch.skills?.length) doc.profile.skills = patch.skills;
        if (patch.languages?.length) doc.profile.languages = patch.languages;
        touch(); rerender(); schedulePreview();
      },
    }),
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
  const { score, findings } = rateCv({ doc, cv: cv(), pageCount: cvIsEmpty() ? 0 : (lastPages || 1) });
  const words = { excellent: ['ممتازة', 'Excellent'], good: ['جيدة', 'Good'], fair: ['مقبولة', 'Fair'], weak: ['ضعيفة', 'Weak'] }[grade(score)];
  const top = findings;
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
      : h('p', { class: 'import-hint' }, uiLang === 'ar' ? 'لا توجد ملاحظات. السيرة كاملة من ناحية الشكل والمحتوى.' : 'No notes. Nothing structural is missing.'));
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

// Muse's Phase 1 (Ahmed 2026-12-28): switching the version language must never leave the user staring at nothing.
// When this version's own language was never written and the other language holds the text, the editor says so and
// offers both ways forward: look at the other version, or start this one from it as a draft to translate.
// The resolver's fallback keeps the text on the page meanwhile, so nothing the user wrote disappears.
const blankResolved = (r) => !(r.header && r.header.name && r.header.name[0] && r.header.name[0].text) && (r.sections || []).length === 0;

function langMismatch() {
  const c = cv();
  const other = c.locale === 'ar' ? 'en' : 'ar';
  const probe = { ...doc, cvs: doc.cvs.map(x => (x.id === c.id ? { ...x, locale: other } : x)) };
  try { return blankResolved(resolve(probe, c.id)) ? null : other; } catch (err) { return null; }
}

// Every localized field in the profile, so a version's own language can be read and written directly.
function localizedFieldRefs(p) {
  const refs = [];
  const add = (obj, key) => { if (obj && typeof obj === 'object' && !Array.isArray(obj)) refs.push({ obj, key }); };
  const per = p.personal || {};
  for (const k of ['fullName', 'headline', 'city', 'country', 'nationality', 'drivingLicense']) add(per, k);
  add(p, 'summary');
  for (const e of p.experience || []) { add(e, 'title'); add(e, 'location'); for (const b of e.bullets || []) add(b, 'text'); }
  for (const e of p.education || []) { add(e, 'degree'); add(e, 'field'); add(e, 'school'); add(e, 'grade'); }
  for (const l of p.languages || []) add(l, 'name');
  for (const c of p.courses || []) add(c, 'name');
  return refs;
}
function languageHasText(p, lang) {
  return localizedFieldRefs(p).some(({ obj, key }) => {
    const v = obj[key];
    return v && typeof v === 'object' && String(v[lang] ?? '').trim() !== '';
  });
}
// Copy the other language into the empty slots of this one: a draft to edit, never a silent translation.
function copyLanguageInto(p, from, to) {
  let n = 0;
  for (const { obj, key } of localizedFieldRefs(p)) {
    const v = obj[key];
    if (!v || typeof v !== 'object') continue;
    if (String(v[to] ?? '').trim() !== '') continue;
    if (String(v[from] ?? '').trim() === '') continue;
    v[to] = v[from];
    n++;
  }
  return n;
}

// Text the user wrote in the other language, which this version does not hold. It prints as it is (Muse's decision,
// 2026-12-28), and the editor says so before the download instead of after it. Download is never blocked, nothing is
// removed, nothing is hidden.
function missingInThisLanguage() {
  const cur = cv().locale === 'ar' ? 'ar' : 'en';
  const other = cur === 'ar' ? 'en' : 'ar';
  const out = [];
  for (const { obj, key } of localizedFieldRefs(doc.profile)) {
    const v = obj[key];
    if (!v || typeof v !== 'object') continue;
    if (String(v[cur] ?? '').trim() === '' && String(v[other] ?? '').trim() !== '') out.push(other);
  }
  return out;
}

function paintExportNote(empty) {
  const box = document.getElementById('export-note');
  if (!box) return;
  // The language state above already says everything when this version was never written; two boxes would repeat it.
  const langBox = document.getElementById('lang-hint');
  const missing = empty || (langBox && !langBox.hidden) ? [] : missingInThisLanguage();
  box.hidden = missing.length === 0;
  if (!missing.length) return;
  const cur = cv().locale === 'ar' ? 'ar' : 'en';
  const other = cur === 'ar' ? 'en' : 'ar';
  const name = (l) => (uiLang === 'ar' ? (l === 'ar' ? 'العربية' : 'الإنجليزية') : (l === 'ar' ? 'Arabic' : 'English'));
  const [strong, span, reviewBtn, downloadBtn] = box.querySelectorAll('strong, span, button');
  strong.textContent = uiLang === 'ar'
    ? `توجد نصوص ${name(other)} في النسخة ${name(cur)}.`
    : `There is ${name(other)} text in the ${name(cur)} version.`;
  span.textContent = uiLang === 'ar'
    ? 'ستظهر في الملف كما هي — لم تُترجم بعد.'
    : 'It will appear in the file as it is; it has not been translated.';
  reviewBtn.textContent = uiLang === 'ar' ? 'مراجعة النصوص' : 'Review the text';
  downloadBtn.textContent = uiLang === 'ar' ? 'تنزيل كما هو' : 'Download as is';
  reviewBtn.onclick = () => {
    const el = document.querySelector(`[aria-label$="— ${name(other)}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); }
  };
  downloadBtn.onclick = () => download();
}

function paintLangHint(resolved, empty) {
  const box = document.getElementById('lang-hint');
  if (!box) return;
  const cur = cv().locale === 'ar' ? 'ar' : 'en';
  const other = cur === 'ar' ? 'en' : 'ar';
  // Once a version has been started from the other language it is never offered again: no silent copy lands on top
  // of work the user has done since (Ahmed 2026-12-28).
  const show = !cv().startedFrom && !languageHasText(doc.profile, cur) && languageHasText(doc.profile, other);
  box.hidden = !show;
  if (!show) return;
  const name = (l) => (uiLang === 'ar' ? (l === 'ar' ? 'العربية' : 'الإنجليزية') : (l === 'ar' ? 'Arabic' : 'English'));
  const parts = box.querySelectorAll('strong, span, button');
  const [strong, span, viewBtn, copyBtn] = parts;
  if (uiLang === 'ar') {
    strong.textContent = `محتواك موجود في النسخة ${name(other)}، والنسخة ${name(cur)} لم تُكتب بعد.`;
    span.textContent = `الصفحة تعرض النص كما كتبته حتى الآن. لو بدأت النسخة ${name(cur)} من ${name(other)}، يُنسخ النص كما هو كمسودة تراجعها وتترجمها بنفسك.`;
    viewBtn.textContent = `عرض النسخة ${name(other)}`;
    copyBtn.textContent = `بدء النسخة ${name(cur)} من ${name(other)}`;
  } else {
    strong.textContent = `Your content is in the ${name(other)} version, and the ${name(cur)} version has not been written yet.`;
    span.textContent = `The page shows your text as you wrote it. Starting the ${name(cur)} version from the ${name(other)} one copies it as a draft you review and translate yourself.`;
    viewBtn.textContent = `View the ${name(other)} version`;
    copyBtn.textContent = `Start the ${name(cur)} version from ${name(other)}`;
  }
  viewBtn.onclick = () => { if(!releaseSnapshotForEdit(cv()))return; cv().locale = other; touch(false); rerender(); };
  copyBtn.onclick = () => {
    if(!releaseSnapshotForEdit(cv()))return;
    const n = copyLanguageInto(doc.profile, other, cur);
    if (!n) return;
    cv().startedFrom = other;
    touch();
    draftNotice = uiLang === 'ar'
      ? 'نُسخ النص كمسودة — راجعه وترجمه قبل أن ترسله'
      : 'copied as a draft — review and translate it before you send it';
    rerender();
  };
}

function setPreviewBusy(busy) { document.getElementById('pages')?.setAttribute('aria-busy',String(busy)); }

function schedulePreview() {
  if(!workspaceAllowed())return;
  clearTimeout(previewTimer);
  previewRevision++;
  lastPdfText = null;
  document.getElementById('download')?.setAttribute('disabled', '');
  setPreviewBusy(true);
  setStatus(t('rendering'),'rendering');
  previewTimer = setTimeout(doRender, 450);
}

async function doRender() {
  if (rendering) { pending = true; return; }
  rendering = true;
  const revision = previewRevision;
  try {
    const selected = cv();
    const resolved = resolveVersioned(doc, selected.id, 'web-local');
    const host = document.getElementById('pages');
    const { pages, level, reached, natural, photoDropped, photoDroppedReason } = await preview(resolved, host, { target: selected.style.fitTarget || 1 });
    if (revision !== previewRevision) return;
    setPreviewBusy(false);
    renderedRevision = revision;
    lastPages = pages;
    lastLevel = level;
    // An empty CV has nothing to report: no page count to claim and no PDF worth downloading. The note under the status
    // is the only thing that should speak until there is a word on the page.
    const empty = cvIsEmpty();
    const hint = document.getElementById('empty-hint');
    if (hint) hint.hidden = !empty;
    paintLangHint(resolved, empty);
    paintExportNote(empty);
    const photoNote = photoDropped ? (photoDroppedReason === 'legacy-layout' ? (uiLang === 'ar' ? 'التصميم السابق لا يدعم الصورة.' : 'This previous layout has no photo slot.') : (uiLang === 'ar' ? 'لم تُدرج الصورة حتى لا تزيد الصفحات.' : 'Photo omitted to avoid adding a page.')) : '';
    const fitText = empty ? '' : fitLabel({ pages, level, reached, natural });
    setStatus([fitText, photoNote, draftNotice].filter(Boolean).join(' · '), empty ? '' : (reached && !photoDropped ? 'ok' : 'warn'));
    const btn = document.getElementById('download');
    if (btn) { if (empty || downloading) btn.setAttribute('disabled', ''); else btn.removeAttribute('disabled'); }
    // The Word file is the same page: it is not offered while there is nothing on it (Ahmed 2026-12-28).
    const docxBtn = document.getElementById('download-docx');
    if (docxBtn) { if (empty) docxBtn.setAttribute('disabled', ''); else docxBtn.removeAttribute('disabled'); }
    refreshRating();
  } catch (err) {
    if (revision === previewRevision) { setPreviewBusy(false);setStatus(err.layoutRoute?.status==='choice-required'?(uiLang==='ar'?'اختر التصميم الأصلي قبل التصدير.':'Choose the original layout before exporting.'):String(err.message||err),'error');document.getElementById('download')?.setAttribute('disabled',''); }
  } finally {
    rendering = false;
    if (pending) { pending = false; schedulePreview(); }
  }
}

async function download() {
  if (downloading || renderedRevision !== previewRevision || cvIsEmpty()) return;
  const revision = renderedRevision;
  const selected = cv();
  const filename = pdfFileName(selected.name);
  const pageCount = lastPages;
  const level = lastLevel;
  const resolved = resolveVersioned(doc, selected.id, 'web-local');
  downloading = true;
  const btn = document.getElementById('download');
  btn?.setAttribute('disabled', '');
  setPreviewBusy(true);
  setStatus(t('rendering'),'rendering');
  try {
    lastPdf = await pdf(resolved, { level });
    // Measure the export instead of asserting it: pull the text back out of the bytes just produced
    // so the ATS card reports what a screening system would actually extract.
    try {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      const { pdfLines } = await import('./import/pdftext.js');
      const lines = await pdfLines(pdfjs, new Uint8Array(lastPdf));
      if (revision === previewRevision) lastPdfText = lines.map(l => l.text).join('\n');
    } catch { if (revision === previewRevision) lastPdfText = null; }
    if (revision === previewRevision) refreshRating();
    const name = filename;
    const url = URL.createObjectURL(new Blob([lastPdf], { type: 'application/pdf' }));
    const a = h('a', { href: url, download: `${name}.pdf` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    if (revision === previewRevision) setStatus(`${pagesLabel(pageCount)} · ${Math.round(lastPdf.length / 1024)} KB`, 'ok');
  } catch (err) {
    setStatus(String(err.message || err), 'error');
  } finally {
    downloading = false;
    if (renderedRevision === previewRevision && !cvIsEmpty()) btn?.removeAttribute('disabled');
  }
}

function saveBlob(bytes, type, ext, baseName = pdfFileName(cv().name)) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = h('a', { href: url, download: `${baseName}.${ext}` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
}
function downloadDocx() {
  if (cvIsEmpty()) return;
  try { saveBlob(docxBytes(resolve(doc, cvId)), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'); }
  catch (err) { setStatus(String(err.message || err), 'error'); }
}
function downloadJson() { if (!confirm(uiLang === 'ar' ? 'النسخة الاحتياطية تشمل كل بياناتك، حتى البيانات المخفية. احتفظ بها لنفسك ولا ترسلها لجهة التوظيف.' : 'This personal backup includes all profile data, even hidden fields. Keep it private; do not send it to employers.')) return; saveBlob(jsonBackup(doc), 'application/json', 'json','CVLineo-backup'); }
function openBackup() {
  if(!workspaceAllowed())return;
  const base=beginLocalRestore(),ar=uiLang==='ar';
  const fail=reason=>setStatus(reason==='stale'?(ar?'البيانات أو الحساب اتغيّروا. اختار النسخة من جديد.':'The document or account changed. Pick the backup again.'):(ar?'الاسترجاع ما اكتملش. بياناتك القديمة زي ما هي.':'Restore did not complete. Your previous data is unchanged.'),'error');
  if(!base.ok){fail(base.reason);return;}
  const session={epoch:authEpoch,uid:user?.uid,doc:JSON.stringify(persistableDocument(doc))};
  const current=()=>workspaceAllowed()&&authEpoch===session.epoch&&user?.uid===session.uid&&JSON.stringify(persistableDocument(doc))===session.doc;
  const input = h('input', { type: 'file', accept: '.json,application/json', class: 'file-input' });
  input.addEventListener('change', async () => {
    const file=input.files?.[0];if(!file)return;
    if(!current()){fail('stale');return;}
    try {
      if(file.size>64*1024*1024){setStatus(ar?'حجم النسخة كبير. مفيش حاجة اتغيّرت.':'The backup is too large. Nothing was changed.','error');return;}
      let restored;
      try { restored=markAmbiguousLayouts(normalizeDoc(parseBackup(await file.text()))); }
      catch {setStatus(ar?'النسخة تالفة أو غير متوافقة. مفيش حاجة اتغيّرت.':'The backup is damaged or incompatible. Nothing was changed.','error');return;}
      if(!current()){fail('stale');return;}
      if(!confirm(ar?'الاسترجاع هيستبدل بيانات وسير وإصدارات الجهاز، وقد يزامن التغييرات مع حسابك، لكن مش هيمسح النسخ الناقصة من الحساب تلقائيًا. صدّر نسخة حالية الأول لو عايز تحتفظ بالاتنين. تكمل؟':'Restoring replaces this device profile and CVs and may sync changes; missing CVs are not automatically deleted from the account. Export your current backup first if you want to keep both. Continue?'))return;
      const pending=remoteSaveTail;await pending.catch(()=>{});
      if(!current()||pending!==remoteSaveTail){fail('stale');return;}
      // Existing restore intent stamps the profile and active CV as changed, but never updates UI until storage succeeds.
      const active=restored.activeCvId||restored.cvs[0].id,now=Date.now();
      restored.profileUpdatedAtMillis=now;currentCv(restored,active).updatedAtMillis=now;
      await withLocalDocumentLock(()=>{
        // Lock acquisition is async; recheck account and exact document inside it before disk/UI mutation.
        if(!current()||pending!==remoteSaveTail){fail('stale');return;}
        const committed=commitLocalRestore(restored,base);
        if(!committed.ok){fail(committed.reason);return;}
        replaceDocument(doc,restored);syncConflict=null;cvId=active;lastPdfText=null;
        if(user&&!adopting)queueRemote();
        rerender();showView(view);schedulePreview();
        setStatus(ar?'استرجعت النسخة الاحتياطية':'Backup restored','ok');
      });
    } catch {fail('storage_failed');}
  });
  input.click();
}

// ---------------------------------------------------------------- import
// An import is a suggestion, not a decision. Every value the parser found is shown with the line it came from, and
// nothing reaches the document until the person presses the button, because a CV that quietly arrives half wrong costs
// more time than typing it.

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
  if(!workspaceAllowed())return;
  const importEpoch=authEpoch;
  const chosen = new Set();
  let parsed = null;
  const hasExisting = !cvIsEmpty();
  const mode = h('select', { class: 'field-input', id: 'import-mode' },
    h('option', { value: 'merge' }, uiLang === 'ar' ? 'دمج الحقول المختارة مع ملفي الشخصي' : 'Merge selected fields into my shared profile'),
    h('option', { value: 'replace' }, uiLang === 'ar' ? 'استبدال الملف الشخصي وكل نسخه' : 'Replace my shared profile and all versions'));
  mode.value = hasExisting ? 'merge' : 'replace';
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
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, uiLang === 'ar' ? 'طريقة الاستيراد' : 'Import method'), mode),
    hasExisting ? h('button', { class: 'ghost', type: 'button', onclick: downloadJson }, uiLang === 'ar' ? 'تنزيل نسخة احتياطية من بياناتي الحالية' : 'Download a backup of my current data') : null,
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
      if (!parsed.fields.length) { review.replaceChildren(h('p', { class: 'import-hint' }, t('importNothing'))); return; }
      // A field this device already holds text for is the person's own writing: the imported value starts
      // unticked, so one press of apply cannot replace the name or the summary they typed.
      const written = (f) => {
        const loc = parsed.locale;
        const has = (v) => Boolean(String(v == null ? '' : v).trim());
        if (f.path === 'summary') return has(doc.profile.summary && doc.profile.summary[loc]);
        if (f.path.startsWith('personal.')) {
          const key = f.path.slice('personal.'.length);
          const existing = doc.profile.personal?.[key];
          if (key === 'link') return Boolean(doc.profile.personal?.links?.some(link => has(link.url)));
          return has(typeof existing === 'object' && existing !== null ? existing[loc] : existing);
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
          const low = f.confidence < 0.7;
          return h('label', { class: `rev-row${low ? ' low' : ''}` },
            box,
            h('span', { class: 'rev-body' },
              h('span', { class: 'rev-label' }, importLabel(f), low ? h('span', { class: 'badge' }, t('importReview')) : null),
              // dir=auto, not the CV's language: a phone number and an email read left to right even inside an
              // Arabic sheet, and forcing the sheet's direction on them displays "+20 100 123 4567" backwards.
              h('span', { class: 'rev-value', dir: 'auto' }, importValue(f, parsed)),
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
    if (!parsed || !chosen.size || importEpoch!==authEpoch || !workspaceAllowed()) return;
    const replace = mode.value === 'replace';
    if (replace && hasExisting && !confirm(uiLang === 'ar'
      ? 'سيستبدل هذا ملفك الشخصي وكل نسخ سيرتك السابقة. إذا كانت المزامنة مفعلة فسينعكس ذلك على أجهزتك الأخرى. نزّل نسخة احتياطية أولًا. هل تريد المتابعة؟'
      : 'This replaces your shared profile and all existing CV versions. If sync is enabled, other devices will receive these changes. Download a backup first. Continue?')) return;
    const added = applyCvImport(doc, cvId, parsed, [...chosen], { replace });
    touch(); rerender();
    modal.remove();
    setStatus(`${added} ${t('importDone')}`, 'ok');
  });
}

// "Start over" while signed in would sync the blank document over the cloud copy on every device.
// That needs its own explicit confirmation naming the cloud, separate from the local clear confirm:
// cancelling it leaves everything untouched, and only the explicit yes lets the blank sync.
function resetClick() {
  if(syncState==='conflict'){setStatus(uiLang==='ar'?'المزامنة موقوفة: احتفظ بنسخة الجهاز أولًا.':'Sync paused: keep a device backup first.','error');return;}
  if (!confirm(t('confirmReset'))) return;
  if (user && uploadChoice==='uploaded' && !confirm(uiLang === 'ar'
    ? 'أنت مسجّل الدخول: البدء من جديد يمحو سيرتك من السحابة أيضًا، وستجد كل أجهزتك فارغة. هل تريد محو النسخة السحابية؟'
    : 'You are signed in: starting over also erases your CV from the cloud, and every device will find it empty. Erase the cloud copy too?')) return;
  const fresh = blankDoc(uiLang);
  fresh.cvs[0].id=uidForNewCv();fresh.activeCvId=fresh.cvs[0].id;
  if(user&&uploadChoice==='uploaded')for(const c of doc.cvs)explicitRemoteDeletes.add(c.id);
  if(uploadChoice!=='uploaded')forgetAccount();
  replaceDocument(doc,fresh);
  cvId = doc.cvs[0].id;
  syncConflict = null;
  touch(); rerender(); showView(view); schedulePreview();
}

// ---------------------------------------------------------------- shell
function rerender() {
  localVoicePanel?.dispose();localVoicePanel=null;
  const host = document.getElementById('editor');
  host.replaceChildren(...editor());
  document.documentElement.lang = uiLang;
  document.documentElement.dir = UI[uiLang].dir;
}

function paintChrome() {
  const ar = uiLang === 'ar';
  const mark=document.getElementById('workspace-brand');if(mark)mark.textContent=displayBrand(uiLang);
  document.title=displayBrand(uiLang)+' — '+(ar?'محرر السيرة الذاتية':'Resume Builder');
  const labels = { 'nav-editor': ar ? 'السيرة الذاتية' : 'CV editor', 'nav-apps':t('navApps'), 'nav-cover':t('navCover'),
    import:t('importCv'), download:t('download'), 'download-docx':'Word', 'download-json':ar?'نسخة احتياطية JSON':'JSON backup',
    'restore-json':ar?'استعادة نسخة':'Restore backup', 'reset':t('reset'), 'lang-toggle':ar?'English':'العربية',
    'more-label':ar?'المزيد':'More', 'edit-tab':t('edit'), 'preview-tab':t('preview'), 'preview-heading':ar?'معاينة الملف':'Document preview' };
  for(const [id,label] of Object.entries(labels)){const el=document.getElementById(id);if(el)el.textContent=label;}
  const empty=document.getElementById('empty-hint');
  if(empty){empty.querySelector('strong').textContent=t('empty');empty.querySelector('span').textContent=ar?'ابدأ بالبيانات الشخصية، وستتحدث المعاينة تلقائيًا.':'Start with your personal details; preview updates automatically.';}
  document.getElementById('pages')?.setAttribute('title',t('preview'));
  document.documentElement.lang=uiLang;document.documentElement.dir=ar?'rtl':'ltr';
}
// A menu command is complete once invoked. Keep the popover from covering
// the editor/preview tabs after a download or translated layout change.
function closeActionMenu() { document.querySelector('.action-menu')?.removeAttribute('open'); }
const menuCommand = (command) => () => { closeActionMenu(); command(); };
function shell() {
  const app = document.getElementById('app');
  app.replaceChildren(
    h('header',{class:'topbar'},
      h('div',{class:'brand-line'},
        h('a',{class:'brand',href:'./index.html'},h('span',{class:'cv-mark mini-mark','aria-hidden':'true'},h('img',{src:'./brand/mark-forest.svg',alt:''})),h('span',{id:'workspace-brand',class:'mark',dir:'ltr'},displayBrand(uiLang)),h('span',{class:'tag'},'v'+APP_VERSION)),
        h('div',{class:'account-tools'},h('button',{id:'lang-toggle',class:'ghost',type:'button',onclick:()=>{closeActionMenu();uiLang=uiLang==='ar'?'en':'ar';persistUiLang();paintChrome();rerender();showView(view);paintSync();schedulePreview();}}),
          h('button',{id:'account',class:'ghost',type:'button',onclick:accountClick}))),
      h('div',{class:'workspace-bar'},
        h('nav',{class:'workspace-nav','aria-label':'Workspace'},
          h('button',{id:'nav-editor',class:'ghost on',type:'button',onclick:()=>showView('editor')}),
          h('button',{id:'nav-apps',class:'ghost',type:'button',onclick:()=>showView('apps')}),
          h('button',{id:'nav-cover',class:'ghost',type:'button',onclick:()=>showView('cover')})),
        h('div',{class:'actions'},
          h('button',{id:'import',class:'secondary',type:'button',onclick:openImport}),
          h('button',{id:'download',class:'primary',type:'button',disabled:true,onclick:download}),
          h('details',{class:'action-menu'},h('summary',{id:'more-label'}),
            h('div',{class:'menu-panel'},
              h('button',{id:'download-docx',class:'ghost',onclick:menuCommand(downloadDocx)}),
              h('button',{id:'download-json',class:'ghost',onclick:downloadJson}),
              h('button',{id:'restore-json',class:'ghost',onclick:menuCommand(openBackup)}),
              h('button',{id:'reset',class:'ghost danger',onclick:menuCommand(resetClick)}))))),
      h('span',{id:'sync',class:'sync',role:'status','aria-live':'polite'})),
    h('div',{id:'sync-conflict',class:'conflict-banner',hidden:true}),
    h('div',{id:'sync-choice',class:'conflict-banner',hidden:true}),
    h('main',{class:'layout','data-panel':'editor'},
      h('div',{class:'tabs'},
        h('button',{id:'edit-tab',class:'tab active','data-panel':'editor','aria-pressed':'true',onclick:e=>showPanel(e,'editor')}),
        h('button',{id:'preview-tab',class:'tab','data-panel':'preview','aria-pressed':'false',onclick:e=>showPanel(e,'preview')})),
      h('section',{id:'editor',class:'panel editor-panel'}),
      h('aside',{class:'panel preview-panel'},
        h('div',{class:'preview-head'},h('strong',{id:'preview-heading'}),h('span',{id:'status',role:'status','aria-live':'polite'},t('rendering'))),
        h('div',{id:'empty-hint',class:'empty-hint',hidden:true},h('strong',{}),h('span',{})),
        h('div',{id:'lang-hint',class:'empty-hint',hidden:true},h('strong',{}),h('span',{}),h('button',{class:'ghost',type:'button'}),h('button',{class:'ghost',type:'button'})),
        h('div',{id:'export-note',class:'empty-hint',hidden:true},h('strong',{}),h('span',{}),h('button',{class:'ghost',type:'button'}),h('button',{class:'ghost',type:'button'})),
        h('div',{id:'pages',class:'pages','aria-busy':'false',title:t('preview')}))),
    h('main',{id:'tracker',class:'tracker-view',hidden:true}),
    h('main',{id:'cover',class:'tracker-view',hidden:true}));
  paintChrome();rerender();
}

// Two views in one page: the CV, and the list of jobs it went to. The tracker is not a second app, it is the same
// document's other half, so switching is a swap of what the page shows and nothing reloads.
function showView(name) {
  if(name!=='editor')localVoicePanel?.suspend();
  view = name;
  const layout = document.querySelector('.layout');
  const tracker = document.getElementById('tracker');
  const cover = document.getElementById('cover');
  if (!layout || !tracker || !cover) return;
  layout.hidden = name !== 'editor';
  tracker.hidden = name !== 'apps';
  cover.hidden = name !== 'cover';
  for(const [id,key] of [['nav-editor','editor'],['nav-apps','apps'],['nav-cover','cover']]){
    const button=document.getElementById(id);button?.classList.toggle('on',name===key);button?.setAttribute('aria-pressed',String(name===key));
  }
  if(name==='editor')schedulePreview();
  const persist = () => { saveDoc(doc); if (user && !adopting) queueRemote(); };
  if (name === 'apps') mountTracker(tracker, { doc, t, uiLang, onChange: persist,
    openCv:id=>{if(!workspaceAllowed()||!doc.cvs.some(c=>c.id===id))return;cvId=id;doc.activeCvId=id;persist();rerender();showView('editor');},
    openPacket:id=>{if(!workspaceAllowed())return;const c=openLocalPacket(doc,id);if(!c)return;cvId=c.id;persist();rerender();showView('cover');},
  });
  if (name === 'cover') {
    if(doc.cover?.packetId&&doc.cover.cvId!==cvId)doc.cover={posting:'',role:'',company:'',text:''};
    const productTransport=productCoverTransport();
    const productClient=productTransport?createProductCoverClient({transport:productTransport,getSession:()=>{
      if(authConfiguration.target!=='staging'||!workspaceAllowed()||view!=='cover'||!user||typeof user.getIdToken!=='function')return null;
      const current=cv();if(!current)return null;
      return {target:'staging',uid:user.uid,epoch:authEpoch,cvId:current.id,revision:JSON.stringify([doc.profileUpdatedAtMillis,current.updatedAtMillis,current.locale,current.fields,current.sections]),getToken:()=>user.getIdToken()};
    }}):null;
    mountCover(cover, { doc, cv:cv(),t,uiLang,onChange:persist,productCoverClient:productClient,
      onCreatePacket:state=>{if(!workspaceAllowed())return false;const made=createLocalPacket(doc,cvId,state);if(!made)return false;cvId=made.copy.id;touch(false);rerender();showView('apps');return true;}
    });
  }
}

function showPanel(e, name) {
  if(name==='preview')localVoicePanel?.suspend();
  const root = document.querySelector('.layout');
  root.dataset.panel = name;
  document.querySelectorAll('.tab').forEach(b => {const active=b.dataset.panel===name;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
  if(name==='preview')schedulePreview();
}

watchSaveState((st) => { localSave = st; paintSync(); });
shell();
paintSync();
// A redirect that never comes back must not leave the page without its auth state: the check gets six seconds,
// and the app starts either way.
Promise.race([
  finishRedirect().catch(err => { setStatus(String(err.message || err), 'error'); return null; }),
  new Promise(resolve => setTimeout(() => resolve(null), 6000)),
]).finally(initAuth);

