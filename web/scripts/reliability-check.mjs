import assert from 'node:assert/strict';
import { blankDoc, normalizeDoc, saveDoc, watchSaveState, flushPendingDoc, clearLocalDoc } from '../src/doc.js';
import { applyCvImport } from '../src/import/apply.js';
import { hasNewRemoteChanges } from '../src/shape.js';
import { serialQueue } from '../src/serial.js';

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
