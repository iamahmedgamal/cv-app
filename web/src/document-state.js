/** The editor's persisted document has only the CV model plus explicitly supported local UI data.
 * Sync diagnostics carry raw competing copies and must never be serialized, restored or left by a reset.
 */
const STORED_KEYS = ['schemaVersion','profile','cvs','activeCvId','profileUpdatedAtMillis','applications','cover'];
export function persistableDocument(doc) {
  return Object.fromEntries(STORED_KEYS.filter(k=>Object.prototype.hasOwnProperty.call(doc||{},k)).map(k=>[k,doc[k]]));
}

/** Replace, do not merge. The target's identity is retained for mounted UI bindings, not its previous keys. */
export function replaceDocument(target, source) {
  const next=persistableDocument(source);
  for(const key of Object.keys(target)) delete target[key];
  Object.assign(target,next);
  return target;
}

/** The remote CV wire model does not include the local tracker or cover-letter draft. */
export function remoteDocument(local,remote,activeCvId) {
  return persistableDocument({...remote,schemaVersion:1,activeCvId,applications:local.applications||[],cover:local.cover});
}

export function sameSession(sent,current) {
  return sent?.uid != null && sent.uid===current?.uid && sent.epoch===current?.epoch;
}

/** Apply a remote tombstone result only to the identical captured local CV in the same authenticated session.
 * Never let an old network promise mutate whichever account now happens to own the shared UI object.
 */
export function survivingCvs(current,snapshot,dropped,sentSession,currentSession) {
  if(!sameSession(sentSession,currentSession)) return {current:false,changed:false,cvs:current.cvs};
  const ids=new Set(dropped||[]);
  if(!ids.size) return {current:true,changed:false,cvs:current.cvs};
  const sentById=new Map((snapshot.cvs||[]).map(c=>[c.id,c]));
  const cvs=current.cvs.filter(c=>!ids.has(c.id)||JSON.stringify(c)!==JSON.stringify(sentById.get(c.id)));
  return {current:true,changed:cvs.length!==current.cvs.length,cvs};
}

/** A completed account deletion may clear only the copy linked to that account, never a guest or new account. */
export function canClearAccountLocal(uid,linked,currentUser) {
  return !!uid && linked===uid && (!currentUser || currentUser.uid===uid);
}
