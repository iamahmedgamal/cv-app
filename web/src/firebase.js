// Sign-in and sync. The web app writes the same document the phone writes, under the same owner-only rule:
// users/{uid}/{document=**}, allowed only when request.auth.uid == uid. The Firebase web config is public by design
// (it ships in every client); what protects the data is the rule, not the key.
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';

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

const docRef = (uid) => doc(db, 'users', uid, 'web', 'current');

export function watchAuth(cb) {
  return onAuthStateChanged(auth, user => cb(user));
}

export async function signIn() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const { user } = await signInWithPopup(auth, provider);
  if (user.email !== OWNER_EMAIL) {
    await signOut(auth);
    throw new Error(`this build signs in ${OWNER_EMAIL} only`);
  }
  return user;
}

export function signOutNow() {
  return signOut(auth);
}

export async function loadRemote(uid) {
  const snap = await getDoc(docRef(uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  return data && data.document ? data.document : null;
}

export async function saveRemote(uid, document) {
  await setDoc(docRef(uid), { document, updatedAt: serverTimestamp() });
}
