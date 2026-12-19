// The Firestore shape, kept pure so it can be tested without a network: the phone reads users/{uid}/meta/profile for the
// profile and one document per CV at users/{uid}/cvs/{cvId}, each carrying the object as a JSON string. This module turns
// a document into those fields and back, and decides which CV paths need a tombstone.

// ---------------------------------------------------------------- per-field sync (19 Dec 2026)
// A CV used to be written to the account as one JSON string, so a device that saved from a stale copy erased the
// other device's field before any merge could see it — a merge cannot recover what the write already dropped. Now
// every field is written on its own path, `fields.<key>`, with the time it was written in `stamps.<key>`, and the
// write is merged into the document instead of replacing it. The account then holds the union of both devices, and
// resolving a snapshot is a comparison of two stamps per field, not a choice between two whole copies.
export const CV_FIELDS = ['name', 'locale', 'templateId', 'preset', 'sections', 'fields', 'style'];
// The structure of a version travels as one unit: a preset change rewrites the section list and the per-section
// visibility in the same breath, so writing them as three independent fields lets two devices leave a version that is
// half one preset and half another. One stamp for the three, taken whole from whichever side stamped it last.
export const CV_LAYOUT = ['preset', 'sections', 'fields'];
const LAYOUT_STAMP = '__layout';

/**
 * The part of a save that goes field by field: only the fields this device actually changed, plus their stamps.
 * Nested maps rather than dotted keys, because Firestore's `setDoc(..., { merge: true })` merges nested maps
 * recursively and a key containing a dot is stored literally.
 */
export function cvFieldWrites(cv, stamps, changedKeys, now) {
  const fields = {};
  const stampMap = {};
  const layoutChanged = changedKeys.some(k => CV_LAYOUT.includes(k));
  for (const key of changedKeys) {
    if (!CV_FIELDS.includes(key)) continue;
    fields[key] = cv[key] === undefined ? null : cv[key];
    if (CV_LAYOUT.includes(key)) continue;
    stampMap[key] = (stamps && stamps[key]) || now;
  }
  if (layoutChanged) {
    for (const key of CV_LAYOUT) fields[key] = cv[key] === undefined ? null : cv[key];
    stampMap[LAYOUT_STAMP] = (stamps && stamps[LAYOUT_STAMP]) || now;
  }
  return { fields, stamps: stampMap };
}

/** A CV read back out of its document: the per-field values win over the legacy JSON string, key by key. */
export function cvFromDoc(id, doc) {
  if (!doc || doc.deletedAtMillis != null) return null;
  let base = null;
  if (typeof doc.json === 'string') {
    try { base = JSON.parse(doc.json); } catch { base = null; }
  }
  const fields = doc.fields && typeof doc.fields === 'object' && !Array.isArray(doc.fields) ? doc.fields : null;
  if (!fields && !base) return null;
  // A whole-document writer (the phone, until it moves to this shape) stamps updatedAtMillis and leaves the per-field
  // stamps behind. When that stamp is the later one, its JSON is the truth and the per-field map is the stale side.
  const newestFieldStamp = Math.max(0, ...Object.values(stampsFromDoc(doc)).map(v => Number(v) || 0));
  const wholeDocIsNewer = typeof doc.json === 'string' && (Number(doc.updatedAtMillis) || 0) > newestFieldStamp;
  const cv = { ...(base || {}), ...((wholeDocIsNewer ? null : fields) || {}) };
  if (!cv.id) cv.id = id;
  return cv.id === id ? cv : null;
}

/** The stamps a document carries, key by key; empty for a document written before this shape. */
export function stampsFromDoc(doc) {
  const stamps = doc && doc.stamps;
  return stamps && typeof stamps === 'object' && !Array.isArray(stamps) ? stamps : {};
}

/**
 * Two copies of one CV, resolved field by field: the later stamp wins the field it stamped, and a field the other
 * side never touched is carried over as it is. A field both sides changed at the same millisecond keeps the local
 * value, so two devices cannot trade it back and forth.
 */
export function mergeCvByStamps(localCv, localStamps, remoteCv, remoteStamps, baseCv = null) {
  const value = {};
  const stamps = {};
  const conflicts = [];
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const keys = new Set([...Object.keys(localCv || {}), ...Object.keys(remoteCv || {})]);
  // The layout travels whole: decide the three keys once, by their shared stamp, and copy the winner's three.
  const lsLayout = (localStamps && localStamps[LAYOUT_STAMP]) || 0;
  const rsLayout = (remoteStamps && remoteStamps[LAYOUT_STAMP]) || 0;
  const baseLayout = baseCv ? CV_LAYOUT.map(k => JSON.stringify(baseCv[k] ?? null)).join('|') : null;
  const localLayout = localCv ? CV_LAYOUT.map(k => JSON.stringify(localCv[k] ?? null)).join('|') : null;
  const remoteLayout = remoteCv ? CV_LAYOUT.map(k => JSON.stringify(remoteCv[k] ?? null)).join('|') : null;
  let layoutWinner = null;
  if (localLayout !== null || remoteLayout !== null) {
    if (localLayout === remoteLayout) layoutWinner = 'local';
    else if (baseLayout !== null) {
      const localMoved = localLayout !== baseLayout;
      const remoteMoved = remoteLayout !== baseLayout;
      layoutWinner = localMoved && !remoteMoved ? 'local' : remoteMoved && !localMoved ? 'remote' : (rsLayout > lsLayout ? 'remote' : 'local');
    } else layoutWinner = rsLayout > lsLayout ? 'remote' : 'local';
    const src = layoutWinner === 'remote' ? remoteCv : localCv;
    for (const key of CV_LAYOUT) if (src && src[key] !== undefined) value[key] = src[key];
    stamps[LAYOUT_STAMP] = Math.max(lsLayout, rsLayout);
    // The losing side is told. A preset that changes back under someone's hands is not a detail: the page they were
    // looking at is no longer the page they have, and the change they made is gone. Silence here is the bug.
    if (layoutWinner === 'remote' && baseLayout !== null && localLayout !== baseLayout) conflicts.push('preset');
  }
  for (const key of keys) {
    if (CV_LAYOUT.includes(key)) continue;
    const l = localCv ? localCv[key] : undefined;
    const r = remoteCv ? remoteCv[key] : undefined;
    const ls = (localStamps && localStamps[key]) || 0;
    const rs = (remoteStamps && remoteStamps[key]) || 0;
    if (key === 'id') { value.id = l ?? r; continue; }
    if (same(l, r)) { if (l !== undefined) value[key] = l; stamps[key] = Math.max(ls, rs); continue; }
    // With the copy this device last wrote in hand, "who changed this field" is a fact rather than a guess: an edit
    // typed here and not yet saved is a change even though it carries no stamp yet, and it must not be dropped by a
    // snapshot that arrives in the second before its own save goes out.
    if (baseCv) {
      const b = baseCv[key];
      const localChanged = !same(l, b);
      const remoteChanged = !same(r, b);
      if (localChanged && !remoteChanged) { if (l !== undefined) value[key] = l; stamps[key] = ls || rs; continue; }
      if (remoteChanged && !localChanged) { if (r !== undefined) value[key] = r; stamps[key] = rs || ls; continue; }
      if (localChanged && remoteChanged) {
        if (l !== undefined && r !== undefined) conflicts.push(key);
        const remoteWins = rs > ls;
        const pick = remoteWins ? r : l;
        if (pick !== undefined) value[key] = pick;
        stamps[key] = Math.max(ls, rs);
        continue;
      }
    }
    if (l !== undefined && r !== undefined && ls > 0 && rs > 0 && ls !== rs) conflicts.push(key);
    const remoteWins = rs > ls;
    const pick = remoteWins ? r : l;
    if (pick !== undefined) value[key] = pick;
    stamps[key] = Math.max(ls, rs);
  }
  return { value, stamps, conflicts };
}

export const PROFILE_FIELDS = ['personal', 'summary', 'experience', 'education', 'skills', 'languages', 'courses'];

/** The profile document: the whole copy the phone reads, plus each section on its own path so two devices keep both. */
export function profileFields(profile, changedAtMillis, stamps = null, changedKeys = PROFILE_FIELDS) {
  if (!profile) return null;
  const out = { json: JSON.stringify(profile), changedAtMillis, fields: {}, stamps: {} };
  for (const key of changedKeys) {
    if (!PROFILE_FIELDS.includes(key)) continue;
    out.fields[key] = profile[key] === undefined ? null : profile[key];
    out.stamps[key] = (stamps && stamps[key]) || changedAtMillis;
  }
  return out;
}

/** The profile read back out of its document: per-section values win over the legacy JSON string. */
export function profileFromDoc(doc) {
  if (!doc) return null;
  let base = null;
  if (typeof doc.json === 'string') {
    try { base = JSON.parse(doc.json); } catch { base = null; }
  }
  const fields = doc.fields && typeof doc.fields === 'object' && !Array.isArray(doc.fields) ? doc.fields : null;
  if (!fields && !base) return null;
  const newestFieldStamp = Math.max(0, ...Object.values(stampsFromDoc(doc)).map(v => Number(v) || 0));
  const wholeDocIsNewer = typeof doc.json === 'string' && (Number(doc.changedAtMillis) || 0) > newestFieldStamp;
  return { ...(base || {}), ...((wholeDocIsNewer ? null : fields) || {}) };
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
    const cv = cvFromDoc(id, fields);
    if (cv) cvs.push(cv);
  }
  // The deletion marker: profile reduced to {deletedAtMillis}. It must surface as `deleted`, never as
  // "empty account" — treating it as empty made the next sign-in upload the local document over a
  // half-finished deletion instead of resuming the wipe (docs/DELETE-ACCOUNT.md).
  if (profileFieldsIn && profileFieldsIn.deletedAtMillis != null) {
    return { document: null, seen, deletedAtMillis: profileFieldsIn.deletedAtMillis };
  }
  const profile = profileFromDoc(profileFieldsIn);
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

export function mergeOnSignIn(local, remote) {
  const byId = new Map();
  for (const cv of (remote && remote.cvs) || []) byId.set(cv.id, cv);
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
  if (differ) {
    const keys = new Set([...Object.keys(localProfile), ...Object.keys(remoteProfile)]);
    for (const key of keys) {
      if (JSON.stringify(localProfile[key] ?? null) !== JSON.stringify(remoteProfile[key] ?? null)) {
        sections.push({ key, local: localProfile[key] ?? null, remote: remoteProfile[key] ?? null });
      }
    }
  }
  return {
    profile: localWins ? localProfile : (remoteProfile || localProfile),
    profileUpdatedAtMillis: Math.max(localAt, remoteAt),
    cvs: [...byId.values()],
    conflict: differ ? { kept: localWins ? 'local' : 'remote', localProfile, remoteProfile, localAt, remoteAt, sections } : null,
    cvConflicts,
  };
}

// What to write: the profile document, one document per CV, and a tombstone for every CV the account had and this
// document no longer has (a deletion made here). Returns the writes so the caller only performs them.
export function planSave(document, previouslySeen, now, previous) {
  const writes = [];
  const keep = new Set();
  const dropped = [];
  const seen = previouslySeen instanceof Map ? previouslySeen : new Map([...(previouslySeen || [])].map(id => [id, null]));
  // The profile keeps its own edit stamp, not the save time: restamping on every sync (a template change
  // syncs too) would make a stale profile win the sign-in merge over a newer edit from another device.
  if (document.profile) {
    const prevProfile = previous && previous.get ? previous.get('__profile__') : null;
    const prevValue = (prevProfile && prevProfile.cv) || null;
    const pStamps = { ...((prevProfile && prevProfile.stamps) || {}) };
    const pChanged = prevValue
      ? PROFILE_FIELDS.filter(k => JSON.stringify(prevValue[k] ?? null) !== JSON.stringify(document.profile[k] ?? null))
      : PROFILE_FIELDS.slice();
    for (const k of pChanged) pStamps[k] = now;
    writes.push({ kind: 'profile', changed: pChanged, stamps: pStamps, fields: profileFields(document.profile, document.profileUpdatedAtMillis || now, pStamps, pChanged) });
  }
  for (const cv of document.cvs || []) {
    // A deleted CV must never come back. If the account holds a tombstone for this id, the local copy only survives when
    // it was edited after the deletion - otherwise uploading it would resurrect what somebody deliberately deleted.
    const deletedAt = seen.get(cv.id);
    if (deletedAt != null && (cv.updatedAtMillis ?? 0) <= deletedAt) { dropped.push(cv.id); continue; }
    keep.add(cv.id);
    // Only the fields that differ from the copy this device last wrote or adopted are written, each on its own path:
    // a field another device changed and this one never touched is left exactly as the account holds it.
    const prev = previous && previous.get ? previous.get(cv.id) : null;
    const prevCv = (prev && prev.cv) || null;
    const stamps = { ...((prev && prev.stamps) || {}) };
    const changed = prevCv
      ? CV_FIELDS.filter(k => JSON.stringify(prevCv[k] ?? null) !== JSON.stringify(cv[k] ?? null))
      : CV_FIELDS.slice();
    for (const k of changed) stamps[k] = now;
    writes.push({ kind: 'cv', id: cv.id, changed, stamps, fields: { ...cvFields(cv, now), ...cvFieldWrites(cv, stamps, changed, now) } });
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
