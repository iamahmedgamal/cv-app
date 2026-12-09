// The Firestore shape, kept pure so it can be tested without a network: the phone reads users/{uid}/meta/profile for the
// profile and one document per CV at users/{uid}/cvs/{cvId}, each carrying the object as a JSON string. This module turns
// a document into those fields and back, and decides which CV paths need a tombstone.

export function profileFields(profile, changedAtMillis) {
  if (!profile) return null;
  return { json: JSON.stringify(profile), changedAtMillis };
}

export function cvFields(cv, updatedAtMillis) {
  return { json: JSON.stringify(cv), updatedAtMillis: cv.updatedAtMillis ?? updatedAtMillis };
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
  let profile = null;
  if (profileFieldsIn && typeof profileFieldsIn.json === 'string') {
    try { profile = JSON.parse(profileFieldsIn.json); } catch { profile = null; }
  }
  if (!profile && cvs.length === 0) return { document: null, seen };
  return { document: { profile, cvs }, seen };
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
export function mergeOnSignIn(local, remote) {
  const byId = new Map();
  for (const cv of (remote && remote.cvs) || []) byId.set(cv.id, cv);
  for (const cv of (local && local.cvs) || []) {
    const held = byId.get(cv.id);
    if (!held || (cv.updatedAtMillis ?? 0) > (held.updatedAtMillis ?? 0)) byId.set(cv.id, cv);
  }
  return {
    profile: (remote && remote.profile) || (local && local.profile) || null,
    cvs: [...byId.values()],
  };
}

// What to write: the profile document, one document per CV, and a tombstone for every CV the account had and this
// document no longer has (a deletion made here). Returns the writes so the caller only performs them.
export function planSave(document, previouslySeen, now) {
  const writes = [];
  const keep = new Set();
  const dropped = [];
  const seen = previouslySeen instanceof Map ? previouslySeen : new Map([...(previouslySeen || [])].map(id => [id, null]));
  if (document.profile) writes.push({ kind: 'profile', fields: profileFields(document.profile, now) });
  for (const cv of document.cvs || []) {
    // A deleted CV must never come back. If the account holds a tombstone for this id, the local copy only survives when
    // it was edited after the deletion - otherwise uploading it would resurrect what somebody deliberately deleted.
    const deletedAt = seen.get(cv.id);
    if (deletedAt != null && (cv.updatedAtMillis ?? 0) <= deletedAt) { dropped.push(cv.id); continue; }
    keep.add(cv.id);
    writes.push({ kind: 'cv', id: cv.id, fields: cvFields(cv, now) });
  }
  for (const [id, deletedAt] of seen) {
    if (keep.has(id) || deletedAt != null) continue;
    writes.push({ kind: 'cv', id, fields: tombstoneFields(now) });
  }
  return { writes, keep, dropped };
}
