// Sign-in and sync. The web app writes the same document the phone writes, under the same owner-only rule:
// users/{uid}/{document=**}, allowed only when request.auth.uid == uid. The Firebase web config is public by design
// (it ships in every client); what protects the data is the rule, not the key.
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, collection, getDocs } from 'firebase/firestore';
import { readAccount, planSave } from './shape.js';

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

// The OAuth consent screen is on Testing with this one account, so no other Google account can complete sign-in.
// The check here is a courtesy that names the reason; the rule is what actually refuses everyone else.
export const OWNER_EMAIL = 'ahmedgamalhq@gmail.com';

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

// A full-page redirect, not a popup. The popup came back from Google and the app never saw the result, which is the
// usual cross-origin-opener failure, and a phone browser blocks popups anyway.
// Popup first, because it keeps the work in the tab the user is looking at; a browser that blocks the popup, or a
// cross-origin handoff that never arrives, falls back to a full-page redirect.
export async function signIn() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    if (['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/operation-not-supported-in-this-environment'].includes(err.code)) {
      await signInWithRedirect(auth, provider);
      return;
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

export async function loadRemote(uid) {
  const profileSnap = await getDoc(profileRef(uid));
  const docs = await getDocs(cvsRef(uid));
  const { document, seen } = readAccount(
    profileSnap.exists() ? profileSnap.data() : null,
    docs.docs.map(d => [d.id, d.data() || {}]),
  );
  previouslySeen = seen;
  return document;
}

export async function saveRemote(uid, document) {
  const { writes, keep, dropped } = planSave(document, previouslySeen, Date.now());
  for (const w of writes) {
    if (w.kind === 'profile') await setDoc(profileRef(uid), w.fields);
    else await setDoc(cvRef(uid, w.id), w.fields);
  }
  // A CV the account deleted while this browser still held it is taken off the screen here: leaving it visible would
  // invite the person to keep editing something that will never sync again.
  if (dropped.length && Array.isArray(document.cvs)) {
    document.cvs = document.cvs.filter(cv => !dropped.includes(cv.id));
  }
  previouslySeen = new Map([...keep].map(id => [id, null]));
  return { dropped };
}
