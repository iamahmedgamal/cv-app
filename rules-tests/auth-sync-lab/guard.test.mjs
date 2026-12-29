import assert from 'node:assert/strict';
import test from 'node:test';
import {baselineOf,planGuardedWrites,verifyGuardedWrites,committedBaseline,isCleanAgainstBaseline,SyncConflictError,fieldEqual} from '../../web/src/sync-guard.js';
const p={personal:{fullName:{ar:'اسم تجريبي',en:'Synthetic'}}};
const cv=(id,name,updatedAtMillis=100)=>({id,name,updatedAtMillis,fields:{photo:{visible:false}},locale:'ar'});
const fields=v=>({json:JSON.stringify(v),updatedAtMillis:v.updatedAtMillis});
const pf={json:JSON.stringify(p),changedAtMillis:100};
const a=cv('a','first'), b=cv('b','second');
const base=()=>baselineOf(pf,[['a',fields(a)],['b',fields(b)]]);
const doc=cvs=>({profile:p,profileUpdatedAtMillis:100,cvs});
const hasConflict=e=>e instanceof SyncConflictError;
test('no-op writes zero documents',()=>assert.deepEqual(planGuardedWrites(doc([a,b]),base()),[]));
test('one changed CV writes only that path; preserve multilingual hidden fields',()=>{
 let x=cv('a','changed',101);let writes=planGuardedWrites(doc([x,b]),base());
 assert.equal(writes.length,1);assert.equal(writes[0].id,'a');assert.equal(JSON.parse(writes[0].fields.json).fields.photo.visible,false);
});
test('omission never becomes a deletion',()=>assert.deepEqual(planGuardedWrites(doc([a]),base()),[]));
test('explicit deletion of known CV only, never unseen remote ids',()=>{
 const w=planGuardedWrites(doc([a]),base(),['b','x'],300);assert.deepEqual(w.map(v=>[v.id,v.fields]),[['b',{deletedAtMillis:300}]]);
});
test('explicit deletion canceled by restoring same CV',()=>assert.deepEqual(planGuardedWrites(doc([a,b]),base(),['b'],300),[]));
test('tombstone cannot be resurrected even with clock skew',()=>{
 const tomb=baselineOf(pf,[['a',{deletedAtMillis:300}]]);
 assert.throws(()=>planGuardedWrites(doc([cv('a','old',1000)]),tomb),hasConflict);
});
test('account marker fails closed and no baseline fails closed',()=>{
 assert.throws(()=>planGuardedWrites(doc([a]),null),hasConflict);
 assert.throws(()=>planGuardedWrites(doc([a]),baselineOf({deletedAtMillis:1},[])),hasConflict);
});
test('compare all snapshots before atomic writes: conflicting remote edit preserves every path',()=>{
 const x=cv('a','local',102), y=cv('b','local-b',102);
 const writes=planGuardedWrites(doc([x,y]),base());
 const remote=new Map([['a',fields(cv('a','remote',103))],['b',fields(b)]]);
 assert.throws(()=>verifyGuardedWrites(writes,w=>remote.get(w.id),pf),hasConflict);
 assert.equal(JSON.parse(remote.get('a').json).name,'remote');assert.equal(JSON.parse(remote.get('b').json).name,'second');
 assert.equal(x.name,'local');
});
test('remote tombstone after baseline blocks blind create/update',()=>{
 const writes=planGuardedWrites(doc([cv('a','local',102),b]),base());
 assert.throws(()=>verifyGuardedWrites(writes,()=>({deletedAtMillis:200}),pf),hasConflict);
});
test('same exact already committed value is idempotent',()=>{
 const x=cv('a','local',102);const w=planGuardedWrites(doc([x,b]),base());
 assert.deepEqual(verifyGuardedWrites(w,()=>fields(x),pf),[]);
 const next=committedBaseline(base(),w);assert.ok(isCleanAgainstBaseline(doc([x,b]),next));
});
test('late account deletion prevents all writes',()=>{
 const w=planGuardedWrites(doc([cv('a','local',102),b]),base());
 assert.throws(()=>verifyGuardedWrites(w,()=>fields(a),{deletedAtMillis:201}),hasConflict);
});
test('watch cannot advance baseline while local dirty or deletion in flight',()=>{
 assert.equal(isCleanAgainstBaseline(doc([a,b]),base()),true);
 assert.equal(isCleanAgainstBaseline(doc([cv('a','local',200),b]),base()),false);
 assert.equal(isCleanAgainstBaseline(doc([a]),base(),['b']),false);
});
test('semantic equality allows JSON key reordering but not unknown field loss',()=>{
 assert.ok(fieldEqual({json:'{"a":1,"b":2}',updatedAtMillis:20},{json:'{"b":2,"a":1}',updatedAtMillis:20}));
 assert.ok(!fieldEqual({json:'{"a":1,"b":2}'},{json:'{"a":1}'}));
});
