// Two devices, one account. The rules that keep one device from eating the other's work, checked without a network.
//   node scripts/sync-plan-check.mjs
import { planSave, shouldAdoptRemote, noticeStillApplies, readAccount, cvFields, mergeOnSignIn } from '../src/shape.js';

const cv = (id, at) => ({ id, name: id, updatedAtMillis: at, sections: [], style: {} });
const doc = (cvs, extra = {}) => ({ profile: { personal: { fullName: { en: 'S' } } }, profileUpdatedAtMillis: 100, cvs, ...extra });
const seen = (ids) => new Map(ids.map(([id, at]) => [id, at]));

const fails = [];
const check = (name, ok, detail) => { if (!ok) fails.push(`${name}${detail ? ' — ' + detail : ''}`); };

// 1. The account holds a CV this device has not received yet. Saving here must not tombstone it: that deleted the
//    other device's CV, and the person saw their work vanish with no action of their own.
const p1 = planSave(doc([cv('a', 100)]), seen([['a', null], ['b', null]]), 200);
const tombstones = p1.writes.filter(w => w.fields && w.fields.deletedAtMillis != null).map(w => w.id);
check('a CV the account holds is never tombstoned just because this device has not seen it', tombstones.length === 0, JSON.stringify(tombstones));

// 2. A deletion this device recorded still reaches the account as a tombstone.
const p2 = planSave(doc([cv('a', 100)], { deletedCvIds: [{ id: 'b', at: 150 }] }), seen([['a', null], ['b', null]]), 200);
check('a CV deleted here is tombstoned on the account', p2.writes.some(w => w.id === 'b' && w.fields && w.fields.deletedAtMillis === 150), JSON.stringify(p2.writes.map(w => w.id)));

// 3. A CV the account deleted, and this device did not touch since, is dropped rather than uploaded back.
const p3 = planSave(doc([cv('a', 100), cv('b', 120)]), seen([['a', null], ['b', 150]]), 200);
check('a CV deleted on the account is not resurrected', p3.dropped.includes('b') && !p3.writes.some(w => w.id === 'b'), JSON.stringify({ dropped: p3.dropped, writes: p3.writes.map(w => w.id) }));

// 4. A CV edited here after the account deleted it still survives (the person was working on it).
const p4 = planSave(doc([cv('b', 200)]), seen([['b', 150]]), 220);
check('a CV edited after the account deleted it is kept', p4.writes.some(w => w.id === 'b' && w.fields.json), JSON.stringify(p4.writes));

// 5. The watch: a snapshot carrying a CV this device has never seen is adopted even when the profile stamp is older.
check('a new CV on the account is adopted even if its profile stamp is older',
  shouldAdoptRemote(doc([cv('a', 100)]), { profileUpdatedAtMillis: 50, cvs: [cv('a', 100), cv('b', 300)] }) === true);
// 6. A newer profile is adopted.
check('a newer profile on the account is adopted',
  shouldAdoptRemote(doc([cv('a', 100)]), { profileUpdatedAtMillis: 500, cvs: [cv('a', 100)] }) === true);
// 7. Our own write echoing back changes nothing.
check('an identical snapshot is ignored',
  shouldAdoptRemote(doc([cv('a', 100)]), { profileUpdatedAtMillis: 100, cvs: [cv('a', 100)] }) === false);
// 8. A CV edited on the account is adopted.
check('a CV edited elsewhere is adopted',
  shouldAdoptRemote(doc([cv('a', 100)]), { profileUpdatedAtMillis: 100, cvs: [cv('a', 900)] }) === true);

// 9. The conflict notice must stop describing a screen it no longer matches: after the person edits, the banner is
//    talking about two copies that are both gone, and it sat there forever saying the opposite of what was displayed.
const notice = { profile: { sections: [{ key: 'personal' }] }, cvs: [], at: 1000 };
check('the conflict notice clears once the document is edited after the merge',
  noticeStillApplies(notice, { profileUpdatedAtMillis: 2000 }) === false);
// 10. An untouched document keeps the notice, so a person can still flip the copy that lost.
check('the conflict notice stays while nothing has changed since the merge',
  noticeStillApplies(notice, { profileUpdatedAtMillis: 900 }) === true);
// 11. No conflict, no notice.
check('no notice without a conflict', noticeStillApplies(null, { profileUpdatedAtMillis: 5000 }) === false);

// 12. A CV deleted on the account has to leave this screen: the watch only looked at the CVs the account still has,
//     so a deletion made elsewhere never reached the device that still held a copy.
const acct = readAccount({ json: JSON.stringify({ personal: {} }), changedAtMillis: 100 },
  [['a', { json: JSON.stringify(cv('a', 100)), updatedAtMillis: 100 }], ['b', { deletedAtMillis: 900 }]]);
check('the account read reports the CVs it deleted', Array.isArray(acct.document.deletedCvIds) && acct.document.deletedCvIds.some(d => d.id === 'b'),
  JSON.stringify(acct.document.deletedCvIds));
check('a CV deleted on the account is adopted away from this device',
  shouldAdoptRemote(doc([cv('a', 100), cv('b', 120)]), acct.document) === true);
// 13. Writing a live CV must state that it is alive, so a merge write cannot leave an old tombstone on the document.
check('a live CV write carries deletedAtMillis: null', cvFields(cv('a', 100), 200).deletedAtMillis === null,
  JSON.stringify(cvFields(cv('a', 100), 200)));

// 14. The merge itself has to drop a CV the account deleted, or the device keeps showing it forever.
const mergedDeleted = mergeOnSignIn(doc([cv('a', 100), cv('b', 120)]), acct.document);
check('a CV deleted on the account does not survive the merge',
  !mergedDeleted.cvs.some(c => c.id === 'b'), JSON.stringify(mergedDeleted.cvs.map(c => c.id)));
// 15. ...unless this device edited it after that deletion, which is someone still working on it.
const mergedEdited = mergeOnSignIn(doc([cv('a', 100), cv('b', 1000)]), acct.document);
check('a CV edited here after the account deleted it survives the merge',
  mergedEdited.cvs.some(c => c.id === 'b'), JSON.stringify(mergedEdited.cvs.map(c => c.id)));

if (fails.length) { console.error(`FAIL ${fails.length} rule(s):`); for (const f of fails) console.error('  - ' + f); process.exit(1); }
console.log('PASS: 8 sync rules — a device never tombstones work it has not received, deletions still reach the account, and the watch adopts new and newer CVs');
