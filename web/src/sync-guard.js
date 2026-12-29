// Server-observed baseline + explicit deletion intent. Pure, with no Firebase dependency.
// Existing document shape is unchanged so older Android clients can still read it.
import {profileFields,cvFields,tombstoneFields} from './shape.js';
export class SyncConflictError extends Error {
  constructor(reason, ids=[]) { super('CV sync paused: '+reason); this.name='SyncConflictError'; this.code='cv-sync-conflict';this.reason=reason;this.ids=ids; }
}
function stable(v) {
  if(v===null||typeof v!=='object')return JSON.stringify(v);
  if(Array.isArray(v))return '['+v.map(stable).join(',')+']';
  return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
}
function semantic(fields) {
  if(!fields)return null;
  const copy={...fields};
  if(typeof copy.json==='string')try{copy.json=JSON.parse(copy.json)}catch{/* compare undecodable raw string */}
  return copy;
}
export const fieldEqual=(a,b)=>stable(semantic(a))===stable(semantic(b));
export function baselineOf(profile,entries) {
  return {profile:profile?structuredClone(profile):null,cvs:new Map(entries.map(([id,fields])=>[id,structuredClone(fields)]))};
}
export function revisionAt(base,kind,id) {return kind==='profile'?base.profile:(base.cvs.get(id)??null);}
export function planGuardedWrites(document,base,deleteIds=[],now=Date.now()) {
  if(!base)throw new SyncConflictError('server-baseline-required');
  if(base.profile?.deletedAtMillis!=null)throw new SyncConflictError('account-deleted');
  const writes=[];
  const local=new Set();
  function add(kind,id,fields){
    const expected=revisionAt(base,kind,id);
    if(!fieldEqual(expected,fields))writes.push({kind,id,expected,fields});
  }
  if(document.profile)add('profile',null,profileFields(document.profile,document.profileUpdatedAtMillis||0));
  for(const v of document.cvs||[]){
    local.add(v.id);
    if(base.cvs.get(v.id)?.deletedAtMillis!=null)throw new SyncConflictError('remote-deletion',[v.id]);
    add('cv',v.id,cvFields(v,0));
  }
  // Never infer deletion from absence in an editor, snapshot, backup or stale tab.
  for(const id of new Set(deleteIds)){
    if(local.has(id))continue;
    const expected=base.cvs.get(id);
    if(expected&&expected.deletedAtMillis==null)add('cv',id,tombstoneFields(now));
  }
  if(writes.length>100)throw new SyncConflictError('too-many-atomic-writes');
  return writes;
}
export function isCleanAgainstBaseline(document,base,deleteIds=[]) {
  if(!base||deleteIds.length)return false;
  try{
    if(planGuardedWrites(document,base,[],0).length)return false;
    const actual=new Set((document.cvs||[]).map(v=>v.id));
    for(const [id,fields] of base.cvs)if(fields?.deletedAtMillis==null&&!actual.has(id))return false;
    return true;
  }catch{return false;}
}
export function verifyGuardedWrites(writes,read,marker) {
  if(marker?.deletedAtMillis!=null)throw new SyncConflictError('account-deleted');
  const mismatches=[], needed=[];
  for(const w of writes){
    const current=read(w);
    // Ambiguous successful network response: the exact desired payload is already committed.
    if(fieldEqual(current,w.fields))continue;
    if(!fieldEqual(current,w.expected)){mismatches.push(w.id??'profile');continue;}
    needed.push(w);
  }
  if(mismatches.length)throw new SyncConflictError('server-version-changed',mismatches);
  return needed;
}
export function committedBaseline(base,writes) {
  const copy=baselineOf(base.profile,[...base.cvs]);
  for(const w of writes)if(w.kind==='profile')copy.profile=structuredClone(w.fields);else copy.cvs.set(w.id,structuredClone(w.fields));
  return copy;
}
