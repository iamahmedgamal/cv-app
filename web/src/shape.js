// The Firestore shape, kept pure so it can be tested without a network: the phone reads users/{uid}/meta/profile for the
// profile and one document per CV at users/{uid}/cvs/{cvId}, each carrying the object as a JSON string. This module turns
// a document into those fields and back, and decides which CV paths need a tombstone.

export function profileFields(profile, changedAtMillis) {
  if (!profile) return null;
  return { json: JSON.stringify(profile), changedAtMillis };
}

export function cvFields(cv, updatedAtMillis) {
  // deletedAtMillis is written explicitly as null: the write is merged, and a merge that leaves an older tombstone in
  // place would keep a CV the person is working on deleted on every other device.
  return { json: JSON.stringify(cv), updatedAtMillis: cv.updatedAtMillis ?? updatedAtMillis, deletedAtMillis: null };
}

export function tombstoneFields(deletedAtMillis) {
  return { deletedAtMillis };
}

// Reads what the account holds. Tombstoned CVs are recorded as seen so a later save does not mistake them for new work,
// and a document that will not decode is skipped rather than thrown: one bad document must not stop a sync.
export function readAccount(profileFieldsIn, cvDocs) {
  // id -> deletedAtMillis for tombstones, null for a live CV
  const seen = new Map();
  const cvs = [];
  for (const [id, fields] of cvDocs) {
    seen.set(id, fields && fields.deletedAtMillis != null ? fields.deletedAtMillis : null);
    if (!fields || fields.deletedAtMillis != null) continue;
    if (typeof fields.json !== 'string') continue;
    try {
      const cv = JSON.parse(fields.json);
      if (cv && cv.id === id) cvs.push(cv);
    } catch {
      /* skipped on purpose */
    }
  }
  // The deletion marker: profile reduced to {deletedAtMillis}. It must surface as `deleted`, never as
  // "empty account" — treating it as empty made the next sign-in upload the local document over a
  // half-finished deletion instead of resuming the wipe (docs/DELETE-ACCOUNT.md).
  if (profileFieldsIn && profileFieldsIn.deletedAtMillis != null) {
    return { document: null, seen, deletedAtMillis: profileFieldsIn.deletedAtMillis };
  }
  let profile = null;
  if (profileFieldsIn && typeof profileFieldsIn.json === 'string') {
    try { profile = JSON.parse(profileFieldsIn.json); } catch { profile = null; }
  }
  if (!profile && cvs.length === 0) return { document: null, seen };
  const profileUpdatedAtMillis = (profileFieldsIn && profileFieldsIn.changedAtMillis) || 0;
  // The deletions travel with the document: without them a device that still holds a copy cannot tell "the account
  // deleted this" from "the account has not sent it yet".
  const deletedCvIds = [...seen.entries()].filter(([, at]) => at != null).map(([id, at]) => ({ id, at }));
  return { document: { profile, cvs, profileUpdatedAtMillis, deletedCvIds }, seen };
}

// The name the downloaded file gets. A name with no ASCII left in it (an Arabic CV name, say) makes Chrome fall back to a
// file called "download" with no extension, which a phone then cannot open, so the fallback is a plain name.
export function pdfFileName(rawName) {
  const stripped = String(rawName || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const ascii = stripped
    .replace(/[^A-Za-z0-9._ -]+/g, '-')
    .replace(/[\s-]+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');
  return ascii || 'cv';
}

// Signing in must not throw away work made while signed out, and must not let an old local copy overwrite a newer one on
// the account. Union by id; when both sides have the same CV, the one edited more recently wins.
// Whose document is on this device? Signing out leaves the document on screen; signing into a different account used
// to merge it into that account and upload it, so one person's CV landed in another person's account. The device
// carries the uid it last synced with, and that decides:
//   - no stamp (never synced here): the work on the device is this person's own, merge it into the account;
//   - same uid: their own account, merge as usual;
//   - a different uid: the document belongs to someone else, so the account's own copy is adopted and the document on
//     screen is not uploaded anywhere.
export function signInPlan({ ownerUid, uid, local, remote }) {
  const foreign = Boolean(ownerUid) && Boolean(uid) && ownerUid !== uid;
  if (foreign) {
    return { action: remote && remote.cvs && remote.cvs.length ? 'adopt' : 'blank', foreign: true, merge: false };
  }
  if (remote && remote.cvs && remote.cvs.length) return { action: 'merge', foreign: false, merge: true };
  if (local && local.cvs && local.cvs.length && !docIsEmpty(local)) return { action: 'ask-upload', foreign: false, merge: false };
  return { action: 'upload-empty', foreign: false, merge: false };
}

const docIsEmpty = (d) => {
  const cv = (d.cvs || [])[0];
  if (!cv) return true;
  const p = d.profile || {};
  const hasText = (v) => Boolean(v && (typeof v === 'string' ? v.trim() : Object.values(v).some(x => String(x || '').trim())));
  const named = hasText(p.personal && p.personal.fullName);
  const jobs = (p.experience || []).length;
  return !named && !jobs;
};

// Three-way merge of one object's top-level fields. `base` is the account copy this screen last agreed with, so a
// field only one side changed follows that side and only a field both sides changed has to be decided: there the
// newer copy takes it and the key is named. Without a base (a first sign-in, or a caller that never watched) the
// caller keeps its old whole-copy rule; this returns null so it can.
export function mergeFieldsThreeWay(base, local, remote, preferLocal) {
  if (!base || !local || !remote) return null;
  const value = {};
  const conflicts = [];
  // The id and the edit stamp are bookkeeping, not content: both sides always change them, and naming them as a
  // conflict would put a notice over every sync. The stamp is recomputed by the caller as the later of the two.
  const bookkeeping = new Set(['id', 'updatedAtMillis']);
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  for (const key of keys) {
    if (bookkeeping.has(key)) { if (local[key] !== undefined) value[key] = local[key]; continue; }
    const l = local[key];
    const r = remote[key];
    const b = base[key];
    if (same(l, r)) { if (l !== undefined) value[key] = l; continue; }
    const localChanged = !same(l, b);
    const remoteChanged = !same(r, b);
    if (localChanged && !remoteChanged) { if (l !== undefined) value[key] = l; continue; }
    if (remoteChanged && !localChanged) { if (r !== undefined) value[key] = r; continue; }
    conflicts.push(key);
    const pick = preferLocal ? l : r;
    if (pick !== undefined) value[key] = pick;
  }
  return { value, conflicts };
}

export function mergeOnSignIn(local, remote, base = null) {
  const byId = new Map();
  for (const cv of (remote && remote.cvs) || []) byId.set(cv.id, cv);
  const baseById = new Map(((base && base.cvs) || []).map(c => [c.id, c]));
  // Same CV edited on two devices: the newer copy is kept, but no longer silently — each such CV is
  // reported with both copies so the person can flip that one CV without touching the rest.
  const cvConflicts = [];
  const localProfileNow = (local && local.profile) || null;
  const remoteProfileNow = (remote && remote.profile) || null;
  const twoPeople = !!localProfileNow && !!remoteProfileNow && JSON.stringify(localProfileNow) !== JSON.stringify(remoteProfileNow);
  // A version deleted on this device while signed out stays deleted, unless the account's copy was edited after the
  // deletion: that is the person working on it elsewhere, and their newer work wins.
  const deleted = new Map(((local && local.deletedCvIds) || []).map(d => [d.id, d.at || 0]));
  for (const [id, at] of deleted) {
    const held = byId.get(id);
    if (held && (held.updatedAtMillis || 0) <= at) byId.delete(id);
  }
  // A CV the account deleted must not come back through this device's copy. It survives only when this device edited it
  // after that deletion - someone still working on it, not a stale copy.
  const remoteDeleted = new Map(((remote && remote.deletedCvIds) || []).map(d => [d.id, d.at || 0]));
  for (const cv of (local && local.cvs) || []) {
    const goneAt = remoteDeleted.get(cv.id);
    if (goneAt != null && (cv.updatedAtMillis || 0) <= goneAt) continue;
    const held = byId.get(cv.id);
    if (!held) { byId.set(cv.id, cv); continue; }
    if (JSON.stringify(cv) === JSON.stringify(held)) continue;
    const localNewer = (cv.updatedAtMillis ?? 0) > (held.updatedAtMillis ?? 0);
    // Field-level: a field one device changed and the other never touched follows the device that changed it, so the
    // newer copy winning the CV no longer throws the other device's work away. Only a field both sides changed
    // differently is decided by the stamp, and it is named in the notice.
    const three = mergeFieldsThreeWay(baseById.get(cv.id), cv, held, localNewer);
    if (three) {
      const mergedCv = { ...(localNewer ? cv : held), ...three.value };
      mergedCv.updatedAtMillis = Math.max(cv.updatedAtMillis ?? 0, held.updatedAtMillis ?? 0);
      byId.set(cv.id, mergedCv);
      if (three.conflicts.length) {
        const owned = (copy, profile) => (copy && !copy.profile && profile ? { ...copy, profile } : copy);
        cvConflicts.push({ id: cv.id, name: cv.name || held.name || cv.id, kept: localNewer ? 'local' : 'remote', fields: three.conflicts, localCv: twoPeople ? owned(cv, localProfileNow) : cv, remoteCv: twoPeople ? owned(held, remoteProfileNow) : held });
      }
      continue;
    }
    if (localNewer) byId.set(cv.id, cv);
    // In a document that holds two people, a version without a profile of its own belongs to the person whose profile
    // was live on its side. The copy set aside keeps its owner, so it cannot be opened and printed as the other person.
    const owned = (copy, profile) => (copy && !copy.profile && profile ? { ...copy, profile } : copy);
    cvConflicts.push({
      id: cv.id, name: cv.name || held.name || cv.id, kept: localNewer ? 'local' : 'remote',
      localCv: twoPeople ? owned(cv, localProfileNow) : cv,
      remoteCv: twoPeople ? owned(held, remoteProfileNow) : held,
    });
  }
  // The profile used to be "remote always wins", which silently threw away edits made on this device while signed
  // out. Now the newer stamp wins, and when both sides hold different text the caller is told it was a conflict
  // so the person sees it and can flip the choice instead of discovering it later.
  const localAt = (local && local.profileUpdatedAtMillis) || 0;
  const remoteAt = (remote && remote.profileUpdatedAtMillis) || 0;
  const localProfile = (local && local.profile) || null;
  const remoteProfile = (remote && remote.profile) || null;
  const differ = !!localProfile && !!remoteProfile && JSON.stringify(localProfile) !== JSON.stringify(remoteProfile);
  const localWins = !!localProfile && (!remoteProfile || localAt > remoteAt);
  // Section-level resolution: there are no per-field stamps to merge by, so instead of one all-or-
  // nothing flip, every top-level section that differs is named with both copies and can be flipped
  // on its own (keep the account's experience, take this device's skills, and so on).
  const sections = [];
  const profileThree = mergeFieldsThreeWay(base && base.profile, localProfile, remoteProfile, localWins);
  if (profileThree) {
    // Only the sections both devices changed differently are named; the rest were merged field by field, so there is
    // nothing for the person to decide about them.
    for (const key of profileThree.conflicts) {
      sections.push({ key, local: localProfile[key] ?? null, remote: remoteProfile[key] ?? null });
    }
  } else if (differ) {
    const keys = new Set([...Object.keys(localProfile), ...Object.keys(remoteProfile)]);
    for (const key of keys) {
      if (JSON.stringify(localProfile[key] ?? null) !== JSON.stringify(remoteProfile[key] ?? null)) {
        sections.push({ key, local: localProfile[key] ?? null, remote: remoteProfile[key] ?? null });
      }
    }
  }
  return {
    profile: profileThree ? profileThree.value : (localWins ? localProfile : (remoteProfile || localProfile)),
    profileUpdatedAtMillis: Math.max(localAt, remoteAt),
    cvs: [...byId.values()],
    // A field-level merge that resolved everything by itself leaves nothing to decide, so it raises no notice:
    // a banner over a page that already shows both devices' work is noise the person cannot act on.
    conflict: (profileThree ? profileThree.conflicts.length > 0 : differ)
      ? { kept: localWins ? 'local' : 'remote', localProfile, remoteProfile, localAt, remoteAt, sections } : null,
    cvConflicts,
  };
}

// What to write: the profile document, one document per CV, and a tombstone for every CV the account had and this
// document no longer has (a deletion made here). Returns the writes so the caller only performs them.
export function planSave(document, previouslySeen, now) {
  const writes = [];
  const keep = new Set();
  const dropped = [];
  const seen = previouslySeen instanceof Map ? previouslySeen : new Map([...(previouslySeen || [])].map(id => [id, null]));
  // The profile keeps its own edit stamp, not the save time: restamping on every sync (a template change
  // syncs too) would make a stale profile win the sign-in merge over a newer edit from another device.
  if (document.profile) writes.push({ kind: 'profile', fields: profileFields(document.profile, document.profileUpdatedAtMillis || now) });
  for (const cv of document.cvs || []) {
    // A deleted CV must never come back. If the account holds a tombstone for this id, the local copy only survives when
    // it was edited after the deletion - otherwise uploading it would resurrect what somebody deliberately deleted.
    const deletedAt = seen.get(cv.id);
    if (deletedAt != null && (cv.updatedAtMillis ?? 0) <= deletedAt) { dropped.push(cv.id); continue; }
    keep.add(cv.id);
    writes.push({ kind: 'cv', id: cv.id, fields: cvFields(cv, now) });
  }
  // A deletion is what THIS device recorded in deletedCvIds, with the time it happened. The old rule - "the account
  // holds an id this document does not" - also matched a CV the account created on another device and this one had not
  // received yet, so a single save here wrote a tombstone over that person's work and it disappeared everywhere.
  const deletedHere = [];
  for (const d of document.deletedCvIds || []) {
    const id = d && d.id;
    if (!id || keep.has(id)) continue;
    if (seen.get(id) != null) continue; // the account already holds the tombstone
    const at = (d && d.at) || now;
    deletedHere.push(id);
    writes.push({ kind: 'cv', id, fields: tombstoneFields(at) });
  }
  return { writes, keep, dropped, deletedHere };
}

// Whether a snapshot from the account should replace what is on this screen. Written out here so the rule is tested
// without a browser; the caller passes the two documents and nothing else.
export function shouldAdoptRemote(local, remote) {
  if (!remote || !Array.isArray(remote.cvs)) return false;
  const remoteStamp = remote.profileUpdatedAtMillis || 0;
  const localStamp = (local && local.profileUpdatedAtMillis) || 0;
  if (remoteStamp > localStamp) return true;
  // The profile stamp alone missed everything that happens to a CV: a version made on the phone, or one edited there,
  // arrived in a snapshot that this check threw away, and the work never reached this screen.
  const mine = new Map(((local && local.cvs) || []).map(c => [c.id, c]));
  for (const d of remote.deletedCvIds || []) {
    const held = mine.get(d.id);
    if (held && (d.at || 0) >= (held.updatedAtMillis || 0)) return true;
  }
  for (const cv of remote.cvs) {
    const held = mine.get(cv.id);
    if (!held) return true;
    if ((cv.updatedAtMillis || 0) > (held.updatedAtMillis || 0)) return true;
    if (JSON.stringify(cv) !== JSON.stringify(held)) return true;
  }
  return false;
}

// Whether the sync notice still describes what is on the screen. It records a decision taken at merge time; once the
// document has been edited since, the screen shows neither of the two copies the notice talks about.
export function noticeStillApplies(conflict, doc) {
  if (!conflict) return false;
  const at = conflict.at || 0;
  const stamp = (doc && doc.profileUpdatedAtMillis) || 0;
  // Edited since the merge: the screen no longer shows either copy the notice is about, so it goes. A notice that
  // contradicts the page and never leaves is worse than no notice at all.
  return !(at && stamp > at);
}
