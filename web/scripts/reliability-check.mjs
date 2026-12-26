import assert from 'node:assert/strict';
import { blankDoc, loadDoc, normalizeDoc, saveDoc, watchSaveState, flushPendingDoc, clearLocalDoc, beginLocalRestore, commitLocalRestore, localDocumentCurrent } from '../src/doc.js';
import { applyCvImport } from '../src/import/apply.js';
import { hasNewRemoteChanges } from '../src/shape.js';
import { serialQueue } from '../src/serial.js';
import {persistableDocument,replaceDocument,remoteDocument,survivingCvs,canClearAccountLocal} from '../src/document-state.js';
import {jsonBackup,parseBackup} from '../src/studio.js';

const key = 'cv-studio.document.v1';
let n = 0;
const ok = (label, fn) => { fn(); console.log('ok ' + (++n) + ' - ' + label); };
const state = new Map();
globalThis.localStorage = {
  getItem: k => state.get(k) ?? null,
  setItem: (k, v) => state.set(k, v),
  removeItem: k => state.delete(k),
};
const statuses = [];
watchSaveState(s => statuses.push(s.state));

ok('the last edit survives an immediate pagehide flush', () => {
  const d = blankDoc(); d.profile.personal.fullName.en = 'Demo';
  saveDoc(d);
  d.profile.personal.fullName.en = 'Demo Final';
  saveDoc(d);
  assert.equal(state.has(key), false);
  assert.equal(flushPendingDoc(), true);
  assert.equal(JSON.parse(state.get(key)).profile.personal.fullName.en, 'Demo Final');
  assert.equal(statuses.at(-1), 'saved');
});
ok('erasing storage cancels pending saves, never resurrects previous data', () => {
  saveDoc(blankDoc()); clearLocalDoc(); flushPendingDoc();
  assert.equal(state.has(key), false);
});
ok('a failed autosave reports error and retains the pending edit for retry', () => {
  const d = blankDoc(); d.profile.personal.fullName.ar = 'مستخدم تجريبي';
  const set = localStorage.setItem; localStorage.setItem = () => { throw Error('quota'); };
  saveDoc(d); assert.equal(flushPendingDoc(), false); assert.equal(statuses.at(-1), 'error');
  localStorage.setItem = set; assert.equal(flushPendingDoc(), true);
  assert.equal(JSON.parse(state.get(key)).profile.personal.fullName.ar, 'مستخدم تجريبي');
  clearLocalDoc();
});
ok('restore persists before UI replacement and failed quota preserves exact old bytes',()=>{
  clearLocalDoc();const old=blankDoc();old.profile.personal.fullName.en='Original synthetic';saveDoc(old);
  const base=beginLocalRestore();assert.equal(base.ok,true);const bytes=state.get(key);
  const replacement=blankDoc();replacement.profile.personal.fullName.en='Restored synthetic';
  const set=localStorage.setItem;localStorage.setItem=()=>{throw Error('quota')};
  assert.deepEqual(commitLocalRestore(replacement,base),{ok:false,reason:'storage_failed'});
  assert.equal(state.get(key),bytes);assert.equal(old.profile.personal.fullName.en,'Original synthetic');
  localStorage.setItem=set;assert.equal(flushPendingDoc(),true);assert.equal(state.get(key),bytes);
  assert.deepEqual(commitLocalRestore(replacement,base),{ok:true});
  assert.equal(JSON.parse(state.get(key)).profile.personal.fullName.en,'Restored synthetic');
  assert.equal(old.profile.personal.fullName.en,'Original synthetic');
  replaceDocument(old,replacement);assert.equal(old.profile.personal.fullName.en,'Restored synthetic');clearLocalDoc();
});
ok('restore refuses stale key, intervening pending edit, and unreadable previous bytes',()=>{
  const d=blankDoc();saveDoc(d);const base=beginLocalRestore();const other=blankDoc();other.profile.personal.fullName.en='Other';
  localStorage.setItem(key,JSON.stringify(other));assert.deepEqual(commitLocalRestore(d,base),{ok:false,reason:'stale'});
  assert.equal(JSON.parse(state.get(key)).profile.personal.fullName.en,'Other');
  assert.equal(beginLocalRestore().reason,'stale');loadDoc();const fresh=beginLocalRestore();assert.equal(fresh.ok,true);saveDoc(other);assert.equal(commitLocalRestore(d,fresh).reason,'stale');flushPendingDoc();
  localStorage.setItem(key,'{damaged');assert.equal(beginLocalRestore().ok,false);assert.equal(state.get(key),'{damaged');loadDoc();clearLocalDoc();
});
ok('older tab autosave refuses to overwrite a changed storage revision',()=>{
  clearLocalDoc();const d=blankDoc();saveDoc(d);assert.equal(flushPendingDoc(),true);
  const fromOther=blankDoc();fromOther.profile.personal.fullName.en='Other tab';localStorage.setItem(key,JSON.stringify(fromOther));
  d.profile.personal.fullName.en='Pending old tab';saveDoc(d);assert.equal(flushPendingDoc(),false);
  assert.equal(JSON.parse(state.get(key)).profile.personal.fullName.en,'Other tab');assert.equal(localDocumentCurrent(),false);
  // Explicit reload/clear of the synthetic fixture, not an automatic overwrite.
  loadDoc();clearLocalDoc();
});
ok('sparse valid documents have safe editable lists without dropping existing data', () => {
  const doc = normalizeDoc({ schemaVersion: 1, profile: { personal: { fullName: { en: 'Demo' } }, experience: [{id:'e1',title:{en:'Analyst'},company:{und:'ACME'}}] }, cvs:[{id:'v1'}] });
  assert.equal(doc.profile.personal.fullName.en, 'Demo');
  assert.equal(doc.profile.personal.links[0].url, '');
  assert.deepEqual(doc.profile.experience[0].bullets, []);
  assert.deepEqual(doc.profile.courses, []);
});
const imported = { locale: 'en', profile: { experience: [{ id: 'exp2', title: { en: 'Engineer'}, company:{und:'Beta'}, start:'2026' }] } };
const chosen = [{path:'personal.fullName',value:'New Name'}, {path:'experience',value:'1 entry'}];
ok('merge import preserves other versions, the other language and current jobs', () => {
  const d = blankDoc();
  d.profile.personal.fullName.ar = 'اسم سابق';
  d.profile.experience = [{ id:'exp1', title:{en:'Analyst'}, company:{und:'Alpha'}, start:'2020' }];
  d.cvs.push({ ...d.cvs[0], id:'other', name:'Other job' });
  assert.equal(applyCvImport(d, 'cv1', imported, chosen), 2);
  assert.deepEqual(d.cvs.map(cv=>cv.id), ['cv1','other']);
  assert.deepEqual(d.profile.personal.fullName, { ar:'اسم سابق',en:'New Name' });
  assert.deepEqual(new Set(d.profile.experience.map(e=>e.title.en)), new Set(['Analyst','Engineer']));
});
ok('explicit replacement has no stale profile data or pretend previous profile versions', () => {
  const d = blankDoc(); d.profile.personal.email = 'demo@example.com'; d.cvs.push({...d.cvs[0],id:'other'});
  applyCvImport(d,'cv1',imported,chosen,{replace:true});
  assert.equal(d.profile.personal.email,'');
  assert.equal(d.cvs.length,1);
  assert.equal(d.profile.experience[0].title.en,'Engineer');
});
ok('live sync notices a newer CV without falsely restamping the profile', () => {
  const local=blankDoc(); local.profileUpdatedAtMillis=50; local.cvs[0].updatedAtMillis=100;
  const remote=structuredClone(local); remote.cvs[0].updatedAtMillis=101;
  assert.equal(hasNewRemoteChanges(local,remote),true);
  assert.equal(hasNewRemoteChanges(remote,local),false);
  assert.equal(hasNewRemoteChanges(local,structuredClone(local)),false);
  const newCv=structuredClone(local); newCv.cvs.push({...newCv.cvs[0],id:'new',updatedAtMillis:5});
  assert.equal(hasNewRemoteChanges(local,newCv),true);
});
const diagnostic = 'INTERNAL_DIAGNOSTIC_SENTINEL';
ok('legacy conflict copies and unknown private metadata are removed from disk, memory and backup',()=>{
  const d=blankDoc();d.cover={body:'supported cover'};d.applications=[{id:'a',company:'supported tracker'}];
  d.conflict={old:diagnostic};d.cvConflicts=[{loser:diagnostic}];d.unknownPrivate=diagnostic;
  // Normalization may add keys simultaneously; the removed keys must be detected individually.
  delete d.applications;
  state.set(key,JSON.stringify(d));
  assert.ok(!JSON.stringify(loadDoc()).includes(diagnostic));assert.ok(!state.get(key).includes(diagnostic));
  assert.equal(loadDoc().cover.body,'supported cover');
  assert.ok(!jsonBackup(d).includes(diagnostic));
  assert.ok(!JSON.stringify(parseBackup(JSON.stringify({document:d}))).includes(diagnostic));
});
ok('remote adoption retains local cover and tracker, never competing profile snapshots',()=>{
  const d=blankDoc();d.cover={body:'cover'};d.applications=[{id:'a',company:'tracker'}];
  const remote=blankDoc();remote.conflict={old:diagnostic};remote.cvConflicts=[{old:diagnostic}];
  const result=remoteDocument(d,remote,d.activeCvId);
  assert.deepEqual(result.cover,d.cover);assert.deepEqual(result.applications,d.applications);
  assert.ok(!JSON.stringify(result).includes(diagnostic));
  const identity=d;d.unknownPrivate=diagnostic;
  replaceDocument(d,blankDoc('ar'));assert.equal(d,identity);assert.equal(d.cover,undefined);assert.deepEqual(d.applications,[]);
  assert.ok(!JSON.stringify(d).includes(diagnostic));assert.equal(d.cvs[0].name,'سيرتي');
});
ok('failed local erase is reported, and cancelled pending saves cannot resurrect data',()=>{
  const d=blankDoc();d.cover={body:'do not silently claim erased'};
  saveDoc(d);flushPendingDoc();const before=state.get(key);
  saveDoc(blankDoc());const remove=localStorage.removeItem;localStorage.removeItem=()=>{throw Error('blocked')};
  assert.equal(clearLocalDoc(),false);assert.equal(statuses.at(-1),'error');assert.equal(flushPendingDoc(),true);assert.equal(state.get(key),before);
  localStorage.removeItem=remove;assert.equal(clearLocalDoc(),true);assert.equal(state.has(key),false);
});
ok('late cloud deletion cannot drop the new account or a new edit to the same ID',()=>{
  const sent=blankDoc(),newDoc=structuredClone(sent),session={uid:'A',epoch:1};
  assert.equal(survivingCvs(newDoc,sent,['cv1'],session,{uid:'B',epoch:2}).current,false);
  assert.equal(survivingCvs(newDoc,sent,['cv1'],session,{uid:'A',epoch:2}).changed,false);
  newDoc.cvs[0].name='Edited while saving';
  assert.equal(survivingCvs(newDoc,sent,['cv1'],session,session).changed,false);
  assert.equal(survivingCvs(sent,sent,['cv1'],session,session).cvs.length,0);
  assert.equal(canClearAccountLocal('A','A',{uid:'B'}),false);
  assert.equal(canClearAccountLocal('A',null,null),false);
  assert.equal(canClearAccountLocal('A','B',null),false);
  assert.equal(canClearAccountLocal('A','A',null),true);
});
const queue = serialQueue(), trace = [];
let release;
const first = queue(async()=>{ trace.push('preview start'); await new Promise(r=>release=r); trace.push('preview done'); });
const second = queue(async()=>{ trace.push('pdf'); throw Error('fixture'); });
const third = queue(async()=>trace.push('next'));
await Promise.resolve();
assert.deepEqual(trace,['preview start']);
release(); await first; await assert.rejects(second); await third;
assert.deepEqual(trace,['preview start','preview done','pdf','next']);
console.log('ok ' + (++n) + ' - render operations cannot interleave and failure releases queue');
console.log('reliability-check: ' + n + ' checks OK');
