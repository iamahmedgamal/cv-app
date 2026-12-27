import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,collection,getDoc,getDocs,setDoc,deleteDoc,writeBatch,runTransaction} from 'firebase/firestore';

const projectId='demo-cv-stage-singleuid-v2';
const allowed='fictional_qa_google_subject_01',other='fictional_other_google_subject_02';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:18119'||process.env.GCLOUD_PROJECT!==projectId||process.env.CV_STAGE_RULES_TEST!=='synthetic-only') throw Error('Refusing non-loopback/synthetic rules test');
const template=await fs.readFile(new URL('./firestore.staging.template.rules',import.meta.url),'utf8');
const profile=(at=100,json='{"name":"Fictional"}')=>({json,changedAtMillis:at});
const cv=(at=100,json='{"id":"cv-01"}')=>({json,updatedAtMillis:at});
const marker=(at=200)=>({deletedAtMillis:at});
const version={json:'{"id":"cv-01"}',savedAtMillis:100,cvId:'cv-01',reason:null};
const at=(db,uid=allowed)=>({p:doc(db,'users',uid,'meta','profile'),c:doc(db,'users',uid,'cvs','cv-01'),v:doc(db,'users',uid,'cvs','cv-01','versions','100')});
const token=provider=>({firebase:{sign_in_provider:provider}});
test('synthetic-only official Firestore rules matrix',async t=>{
 let env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:18119,rules:template}});
 try{
   await t.test('default deny even allowed fictional Google user',async()=>{
     const db=env.authenticatedContext(allowed,token('google.com')).firestore();
     await assertFails(getDoc(at(db).p));await assertFails(setDoc(at(db).p,profile()));
   });
 }finally{await env.cleanup();}
 env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:18119,rules:template.replace("function qaUid() { return ''; }",`function qaUid() { return '${allowed}'; }`)}});
 const db=env.authenticatedContext(allowed,token('google.com')).firestore(), own=at(db);
 try{
   await env.clearFirestore();
   await t.test('actual JS and Kotlin outer shapes, null new Android CV stamp',async()=>{
     await assertSucceeds(setDoc(own.p,profile(0)));
     await assertSucceeds(setDoc(own.c,cv(null)));
     await assertSucceeds(setDoc(own.v,version));
     await assertSucceeds(getDocs(collection(db,'users',allowed,'cvs')));
     await assertSucceeds(getDocs(collection(db,'users',allowed,'cvs','cv-01','versions')));
   });
   await t.test('other owner, unauth and wrong provider denied',async()=>{
     for(const ctx of [env.authenticatedContext(other,token('google.com')),env.authenticatedContext(allowed,token('password')),env.unauthenticatedContext()]){
       const d=ctx.firestore();await assertFails(getDoc(at(d).p));await assertFails(setDoc(at(d).c,cv(200)));
     }
     await assertFails(setDoc(at(db,other).p,profile()));
     await assertFails(getDocs(collection(db,'users')));
     await assertFails(setDoc(doc(db,'unrelated','record'),{x:1}));
   });
   await t.test('unknown outer fields including prototype revision rejected',async()=>{
      await assertFails(setDoc(own.c,{...cv(200),revision:1}));
      await assertFails(setDoc(own.p,{...profile(200),deletedAtMillis:null}));
      await assertFails(setDoc(own.v,{...version,cvId:'wrong'}));
   });
   await t.test('newer and identical updates allowed; old and equal-stamp mutation denied',async()=>{
      await assertSucceeds(setDoc(own.p,profile(100)));await assertSucceeds(setDoc(own.p,profile(100)));
      await assertFails(setDoc(own.p,profile(99)));await assertFails(setDoc(own.p,profile(100,'{"name":"changed"}')));
      await assertSucceeds(setDoc(own.c,cv(100)));await assertSucceeds(setDoc(own.c,cv(100)));
      await assertFails(setDoc(own.c,cv(99)));await assertFails(setDoc(own.c,cv(100,'{"id":"cv-01","changed":true}')));
      await assertSucceeds(setDoc(own.v,version));await assertFails(setDoc(own.v,{...version,reason:'changed'}));
   });
   await t.test('physical delete denied; tombstone immutable even with newer clock',async()=>{
      await assertFails(deleteDoc(own.c));await assertFails(deleteDoc(own.v));
      await assertSucceeds(setDoc(own.c,marker(200)));await assertSucceeds(setDoc(own.c,marker(200)));
      await assertFails(setDoc(own.c,cv(999)));await assertFails(setDoc(own.c,marker(201)));
   });
   await t.test('same-batch marker and CV create fails atomically',async()=>{
      const another=doc(db,'users',allowed,'cvs','cv-02');
      const batch=writeBatch(db);batch.set(own.p,marker(300));batch.set(another,cv(300,'{"id":"cv-02"}'));
      await assertFails(batch.commit());assert.equal((await getDoc(own.p)).data().changedAtMillis,100);
      assert.equal((await getDoc(another)).exists(),false);
   });
   await t.test('account marker permanent; wipe and marker retry allowed',async()=>{
      await assertSucceeds(setDoc(own.p,marker(300)));await assertSucceeds(setDoc(own.p,marker(301)));
      await assertFails(setDoc(own.p,profile(1000)));await assertFails(deleteDoc(own.p));
      await assertFails(setDoc(doc(db,'users',allowed,'cvs','cv-03'),cv(1000)));
      await assertFails(setDoc(own.v,version));await assertSucceeds(deleteDoc(own.v));await assertSucceeds(deleteDoc(own.c));
   });
 }finally{await env.cleanup();}
});
