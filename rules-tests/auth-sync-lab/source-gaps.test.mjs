// Pure diagnostics. Success in a KNOWN GAP test means defect reproduced; not release acceptance.
import assert from 'node:assert/strict';
import test from 'node:test';
import {readAccount,planSave,mergeOnSignIn,hasNewRemoteChanges} from '../../web/src/shape.js';
import {onboardingDestination as gate} from '../../web/src/onboarding-gate.js';
const cv=(id,name,updatedAtMillis)=>({id,name,updatedAtMillis,locale:'ar',fields:{photo:{visible:false}}});
const p={personal:{fullName:{ar:'اسم تجريبي',en:'Synthetic Name'}}};
const doc=(cvs,stamp=100)=>({profile:p,profileUpdatedAtMillis:stamp,cvs});
const encode=(x)=>({json:JSON.stringify(x),updatedAtMillis:x.updatedAtMillis});

test('mandatory cached identity gate admits same bound owner, denies signed-out and different owners',()=>{
 assert.equal(gate({ready:true,uid:null,linkedUid:'fixture-a',hasLocalWork:true}),'sign-in');
 assert.equal(gate({ready:true,uid:'fixture-a',linkedUid:'fixture-a',hasLocalWork:true}),'workspace');
 assert.equal(gate({ready:true,uid:'fixture-b',linkedUid:'fixture-a',hasLocalWork:true}),'different-owner');
 assert.equal(gate({ready:true,uid:'fixture-a',linkedUid:null,hasLocalWork:true}),'guest-migration');
});
test('conflict presented by pure merge has both copies',()=>{
 const a=cv('x','local',200),b=cv('x','remote',201);
 const m=mergeOnSignIn(doc([a]),doc([b]));assert.equal(m.cvConflicts.length,1);
 assert.equal(m.cvConflicts[0].localCv.name,'local');assert.equal(m.cvConflicts[0].remoteCv.name,'remote');
});
test('KNOWN GAP: blind save writes unchanged local profile and every CV, even if remote has newer version',()=>{
 const old=cv('x','stale',100), current=cv('x','newer remotely',300);
 const seen=readAccount({json:JSON.stringify(p),changedAtMillis:300},[['x',encode(current)]]).seen;
 const writes=planSave(doc([old]),seen,301).writes;
 assert.equal(writes.length,2);assert.equal(JSON.parse(writes[1].fields.json).name,'stale');
});
test('KNOWN GAP: snapshot baseline can tombstone remotely created CV absent from stale editor',()=>{
 const local=cv('x','old',100),remoteNew=cv('y','new on device B',300);
 const newSeen=readAccount(null,[['x',encode(local)],['y',encode(remoteNew)]]).seen;
 const writes=planSave(doc([local]),newSeen,301).writes;
 assert.deepEqual(writes.find(w=>w.id==='y').fields,{deletedAtMillis:301});
});
test('KNOWN GAP: pure deletion-only remote change does not trigger live adoption',()=>{
 const local=cv('x','old',100);
 const remote=readAccount({json:JSON.stringify(p),changedAtMillis:100},[['x',{deletedAtMillis:200}]]).document;
 assert.equal(remote.cvs.length,0);assert.equal(hasNewRemoteChanges(doc([local]),remote),false);
});
test('KNOWN GAP: timestamp newer than tombstone allows reinstating old identity, even clock skew not genuine restore',()=>{
 const stale=cv('x','offline clock advanced',999);
 const plan=planSave(doc([stale]),new Map([['x',200]]),1000);
 assert.equal(plan.dropped.length,0);assert.equal(JSON.parse(plan.writes.find(w=>w.id==='x').fields.json).name,stale.name);
});
