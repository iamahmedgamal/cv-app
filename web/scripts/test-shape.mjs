// No network: proves the mapping the web writes is the mapping the app reads (android/core FirestoreShape) and that a
// deletion becomes a tombstone instead of vanishing.
import fs from 'node:fs';
import { readAccount, planSave, mergeOnSignIn, pdfFileName } from '../src/shape.js';

const doc = JSON.parse(fs.readFileSync(new URL('../../contracts/corpus/cases/01-ar-experienced.json', import.meta.url), 'utf8'));
const now = 1767225600000;

// first save: everything the document holds goes up
const first = planSave(doc, new Set(), now);
const profileWrite = first.writes.find(w => w.kind === 'profile');
if (!profileWrite || JSON.parse(profileWrite.fields.json).cvs) throw new Error('profile write must carry the profile only');
const cvWrites = first.writes.filter(w => w.kind === 'cv');
if (cvWrites.length !== doc.cvs.length) throw new Error(`expected ${doc.cvs.length} cv writes, got ${cvWrites.length}`);

// read it back the way the app does
const read = readAccount(profileWrite.fields, cvWrites.map(w => [w.id, w.fields]));
if (!read.document) throw new Error('nothing came back');
if (read.document.cvs.length !== doc.cvs.length) throw new Error('cv count changed on the way back');
if (read.document.cvs[0].name !== doc.cvs[0].name) throw new Error('a CV name changed on the way back');
if (JSON.stringify(read.document.profile) !== JSON.stringify(doc.profile)) throw new Error('the profile changed on the way back');

// a CV deleted here becomes a tombstone, and a tombstoned CV does not come back as a CV
const shrunk = { ...doc, cvs: doc.cvs.slice(1) };
const second = planSave(shrunk, read.seen, now + 1000);
const tomb = second.writes.find(w => w.kind === 'cv' && w.id === doc.cvs[0].id);
if (!tomb || tomb.fields.deletedAtMillis !== now + 1000) throw new Error('the deletion did not become a tombstone');
const afterTombstone = readAccount(profileWrite.fields, [[doc.cvs[0].id, tomb.fields]]);
if (afterTombstone.document.cvs.length !== 0) throw new Error('a tombstoned CV came back as a CV');

// a tombstone wins over a stale local copy: the deleted CV is not uploaded and is dropped locally
const tombstoned = readAccount(profileWrite.fields, [[doc.cvs[0].id, { deletedAtMillis: now + 5000 }]]);
const third = planSave({ ...doc }, tombstoned.seen, now + 6000);
if (!third.dropped.includes(doc.cvs[0].id)) throw new Error('a tombstoned CV was not dropped from the local document');
if (third.writes.some(w => w.kind === 'cv' && w.id === doc.cvs[0].id)) throw new Error('a tombstoned CV was uploaded again');

// but a local copy edited after the deletion is a real edit and does go up
const edited = { ...doc, cvs: [{ ...doc.cvs[0], updatedAtMillis: now + 9000 }] };
const fourth = planSave(edited, tombstoned.seen, now + 10000);
if (fourth.dropped.length) throw new Error('an edit made after the deletion must not be dropped');
if (!fourth.writes.some(w => w.kind === 'cv' && w.id === doc.cvs[0].id)) throw new Error('an edit made after the deletion was not uploaded');

// a downloaded CV always gets a name a phone can open
const names = [['عربي', 'cv'], ['Ahmed Gamal', 'Ahmed-Gamal'], ['résumé 2026', 'resume-2026'], ['', 'cv'], ['../etc/passwd', 'etc-passwd']];
for (const [input, want] of names) {
  const got = pdfFileName(input);
  if (got !== want) throw new Error('file name for ' + JSON.stringify(input) + ' was ' + JSON.stringify(got) + ', wanted ' + JSON.stringify(want));
}

// signing in keeps work made while signed out, and the newer copy wins when both sides have the same CV
const localDoc = { profile: doc.profile, cvs: [{ ...doc.cvs[0], id: 'local-only', name: 'made signed out' }] };
const remoteDoc = { profile: doc.profile, cvs: [{ ...doc.cvs[0], id: 'account-only' }] };
const merged = mergeOnSignIn(localDoc, remoteDoc);
const ids = merged.cvs.map(c => c.id).sort();
if (JSON.stringify(ids) !== JSON.stringify(['account-only', 'local-only'])) throw new Error('sign-in lost a CV: ' + JSON.stringify(ids));
const sameId = mergeOnSignIn(
  { profile: null, cvs: [{ ...doc.cvs[0], updatedAtMillis: 200 }] },
  { profile: null, cvs: [{ ...doc.cvs[0], updatedAtMillis: 100, name: 'older on the account' }] },
);
if (sameId.cvs[0].updatedAtMillis !== 200) throw new Error('an older copy on the account overwrote a newer local edit');

// an empty account is null, not an empty document: a new device must not overwrite what it has with nothing
const empty = readAccount(null, []);
if (empty.document !== null) throw new Error('an empty account must read as null');

console.log('shape ok: profile +', doc.cvs.length, 'cv(s) round trip, deletion tombstones, empty account is null');
