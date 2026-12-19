// Sign-in and sync. The web app writes the same document the phone writes, under the same owner-only rule:
// users/{uid}/{document=**}, allowed only when request.auth.uid == uid. The Firebase web config is public by design
// (it ships in every client); what protects the data is the rule, not the key.
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, getRedirectResult, signOut, onAuthStateChanged, deleteUser, reauthenticateWithPopup } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, collection, getDocs, deleteDoc, onSnapshot } from 'firebase/firestore';
import { readAccount, planSave, cvFromDoc, stampsFromDoc, profileFromDoc, mergeCvByStamps, PROFILE_FIELDS } from './shape.js';

const firebaseConfig = {
  apiKey: 'AIzaSyB9O4iA5EFr39TQSl4tnsj46U-V6CGmaCo',
  authDomain: 'rafeeq-cv.firebaseapp.com',
  projectId: 'rafeeq-cv',
  storageBucket: 'rafeeq-cv.firebasestorage.app',
  messagingSenderId: '32466981374',
  appId: '1:32466981374:web:7d740454d6ce2a0fd830af',
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
const db = getFirestore(app);

// Any Google account may sign in: the account exists only to sync, never as a condition to start or download.
// Firestore rules scope every document to its owner's uid, so one account can never read another's CVs. (The
// Firebase project's OAuth consent screen must also be out of Testing mode, or Google itself refuses strangers —
// that switch lives in the Firebase console, not in this file.)

// The shape is the app's, not one of our own: the phone reads users/{uid}/meta/profile for the profile and one document
// per CV at users/{uid}/cvs/{cvId}, each carrying the object as a JSON string. Writing a single blob at
// users/{uid}/web/current (what this file used to do) meant a CV made on the web could never appear on the phone, and
// the phone's CVs could never appear here. Deletions are a tombstone at the CV path so an offline copy cannot resurrect
// one, exactly as DocumentRemoteStore does it.
const profileRef = (uid) => doc(db, 'users', uid, 'meta', 'profile');
const cvsRef = (uid) => collection(db, 'users', uid, 'cvs');
const cvRef = (uid, cvId) => doc(db, 'users', uid, 'cvs', cvId);

export function watchAuth(cb) {
  return onAuthStateChanged(auth, user => cb(user));
}

// Popup only, never a full-page redirect. The redirect leaves the tab on the Firebase auth handler page, and when
// that handoff does not come back the first sign-in looks like a dead end: the tab sits on a blank handler page and
// the app never changes. A blocked popup is its own answer, so the app can ask for permission and let the person try
// again in the tab they are already looking at.
export async function signIn() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await signInWithPopup(auth, provider);
    return result ? result.user : null;
  } catch (err) {
    // A second click while the first popup is still open is not a failure: the first popup carries the sign-in.
    if (err.code === 'auth/cancelled-popup-request') return null;
    if (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment') {
      const blocked = new Error('popup-blocked');
      blocked.code = 'popup-blocked';
      throw blocked;
    }
    throw err;
  }
}

export async function finishRedirect() {
  const result = await getRedirectResult(auth);
  return result ? result.user : null;
}

export function signOutNow() {
  return signOut(auth);
}

// The mapping itself lives in shape.js, where it is tested without a network; this file only moves the bytes.
let previouslySeen = new Set();
// What this device last wrote or adopted, per document, with the stamp of every field. A save diffs against it so it
// writes only the fields that actually changed: a field the other device owns is never rewritten from here.
let writtenCvs = new Map();      // cvId -> { cv, stamps }
let writtenProfile = null;       // { cv, stamps }
const snapshotState = () => new Map([['__profile__', writtenProfile], ...writtenCvs]);

/** What this device last wrote or adopted per document: the base that tells a local edit from an untouched field. */
export function currentBases() {
  const out = new Map();
  for (const [id, entry] of snapshotState()) if (entry && entry.cv) out.set(id, entry.cv);
  return out;
}

/** The stamps of what this device last wrote or adopted, so the caller can resolve a snapshot field by field. */
export function currentStamps() {
  const out = new Map();
  for (const [id, entry] of snapshotState()) if (entry && entry.stamps) out.set(id, entry.stamps);
  return out;
}

export async function loadRemote(uid) {
  const profileSnap = await getDoc(profileRef(uid));
  const docs = await getDocs(cvsRef(uid));
  const { document, seen, deletedAtMillis } = readAccount(
    profileSnap.exists() ? profileSnap.data() : null,
    docs.docs.map(d => [d.id, d.data() || {}]),
  );
  previouslySeen = seen;
  writtenCvs = new Map();
  for (const d of docs.docs) {
    const cv = cvFromDoc(d.id, d.data() || {});
    if (cv) writtenCvs.set(d.id, { cv, stamps: stampsFromDoc(d.data() || {}) });
  }
  writtenProfile = profileSnap.exists() ? { cv: profileFromDoc(profileSnap.data()), stamps: stampsFromDoc(profileSnap.data()) } : null;
  // A half-finished deletion reads as {deleted:true}, not as an empty account: the caller resumes
  // the wipe instead of uploading the local document over the marker.
  if (deletedAtMillis != null) return { deleted: true, deletedAtMillis, cvs: [] };
  return document;
}

// Live sync: the account is watched, not polled. A CV written on another device (or on the phone) arrives here as a
// snapshot and the caller decides what to do with it, so two devices never have to reload the page to see each other
// — and a stale copy cannot quietly write over a newer one. The snapshots carry the data, so a change costs no extra
// reads beyond the documents Firestore sends.
export function watchRemote(uid, onChange) {
  let profileData = null;
  let cvs = new Map();
  let stopped = false;
  let timer = 0;
  const emit = () => {
    if (stopped) return;
    const { document, seen, deletedAtMillis } = readAccount(profileData, [...cvs]);
    previouslySeen = seen;
    if (deletedAtMillis != null) { onChange({ deleted: true, deletedAtMillis, cvs: [] }); return; }
    // What the account holds now, with its stamps: the caller resolves each field against this, not the whole copy.
    const stamps = new Map();
    for (const [id, doc] of cvs) stamps.set(id, stampsFromDoc(doc));
    if (profileData) stamps.set('__profile__', stampsFromDoc(profileData));
    onChange(document, stamps);
  };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(emit, 120); };
  const stopProfile = onSnapshot(profileRef(uid), snap => { profileData = snap.exists() ? snap.data() : null; schedule(); },
    () => {});
  const stopCvs = onSnapshot(cvsRef(uid), snap => {
    cvs = new Map(snap.docs.map(d => [d.id, d.data() || {}]));
    schedule();
  }, () => {});
  return () => { stopped = true; clearTimeout(timer); stopProfile(); stopCvs(); };
}

export async function saveRemote(uid, document) {
  const { writes, keep, dropped, deletedHere } = planSave(document, previouslySeen, Date.now(), snapshotState());
  for (const w of writes) {
    // Every write is a merge: the document holds one path per field, and a plain set would replace the paths another
    // device wrote. This is what makes two devices editing different fields keep both.
    if (w.kind === 'profile') {
      await setDoc(profileRef(uid), w.fields, { merge: true });
      writtenProfile = { cv: document.profile, stamps: w.stamps || {} };
    } else {
      await setDoc(cvRef(uid, w.id), w.fields, { merge: true });
      if (w.changed) {
        const cv = (document.cvs || []).find(c => c.id === w.id);
        if (cv) writtenCvs.set(w.id, { cv, stamps: w.stamps || {} });
      }
    }
  }
  // A CV the account deleted while this browser still held it is taken off the screen here: leaving it visible would
  // invite the person to keep editing something that will never sync again.
  if (dropped.length && Array.isArray(document.cvs)) {
    document.cvs = document.cvs.filter(cv => !dropped.includes(cv.id));
  }
  previouslySeen = new Map([...keep].map(id => [id, null]));
  const writtenStamps = new Map();
  for (const w of writes) if (w.kind === 'cv' && w.stamps) writtenStamps.set(w.id, w.stamps);
  if (writtenProfile && writtenProfile.stamps) writtenStamps.set('__profile__', writtenProfile.stamps);
  // A tombstone that reached the account is not written again on the next save.
  if (deletedHere && deletedHere.length && Array.isArray(document.deletedCvIds)) {
    document.deletedCvIds = document.deletedCvIds.filter(d => !deletedHere.includes(d && d.id));
  }
  return { dropped, stamps: writtenStamps };
}

// Delete the account and everything under it, in the order docs/DELETE-ACCOUNT.md fixes: marker first (so no
// other device can write the CVs back), then every CV document, then the auth user. The marker itself stays,
// by design of the rules. Throws with the stage that failed so the UI never claims a deletion it did not get.
//
// Reauth + resume: Firebase refuses deleteUser on an old session (auth/requires-recent-login) — that used
// to strand the account with its data wiped and no way forward in the UI. Now that refusal triggers one
// fresh Google re-authentication and one retry, exactly as the protocol's step 6 fixes. If it still fails,
// the error carries dataWiped so the UI can say "data gone, account not yet" and clear locally; signing in
// again later finds the marker (loadRemote {deleted:true}) and resumes this same idempotent wipe.
export async function deleteAccountData(user) {
  const uid = user.uid;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const err = new Error('offline'); err.stage = 'offline'; err.dataWiped = false; throw err;
  }
  let stage = 'marker';
  try {
    await setDoc(profileRef(uid), { deletedAtMillis: Date.now() });
    stage = 'wipe';
    const docs = await getDocs(cvsRef(uid));
    for (const d of docs.docs) {
      // Deleting a CV document does not delete its versions subcollection in Firestore; the snapshots
      // would survive the account deletion as orphans, so they go first, as DELETE-ACCOUNT.md fixes.
      const versions = await getDocs(collection(db, 'users', uid, 'cvs', d.id, 'versions'));
      for (const v of versions.docs) await deleteDoc(doc(db, 'users', uid, 'cvs', d.id, 'versions', v.id));
      await deleteDoc(cvRef(uid, d.id));
    }
    stage = 'auth';
    try {
      await deleteUser(user);
    } catch (err) {
      if (err.code !== 'auth/requires-recent-login') throw err;
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account', login_hint: user.email || undefined });
      await reauthenticateWithPopup(user, provider);
      await deleteUser(user);
    }
  } catch (err) {
    err.stage = err.stage || stage;
    err.dataWiped = stage === 'auth';
    throw err;
  }
}
