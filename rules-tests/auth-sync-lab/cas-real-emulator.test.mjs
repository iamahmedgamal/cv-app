// Standalone synthetic-only transaction contract QA; never imports production Firebase initializer.
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {baselineOf,planGuardedWrites,verifyGuardedWrites,committedBaseline} from '../../web/src/sync-guard.js';
import {profileFields,cvFields} from '../../web/src/shape.js';
const projectId='demo-cv-auth-sync', AH='127.0.0.1:19099', FH='127.0.0.1:18088';
if(process.env.CV_AUTH_SYNC_EMULATOR!=='synthetic-only'||process.env.FIREBASE_AUTH_EMULATOR_HOST!==AH||process.env.FIRESTORE_EMULATOR_HOST!==FH||process.env.GCLOUD_PROJECT!==projectId)throw Error('REFUSED: loopback demo only');
for(const host of [AH,FH]) await fetch('http://'+host+'/',{signal:AbortSignal.timeout(3000)});
const {initializeApp,deleteApp}=await import('firebase/app');
const {getAuth,connectAuthEmulator,GoogleAuthProvider,signInWithCredential,signOut}=await import('firebase/auth');
const {getFirestore,connectFirestoreEmulator,doc,collection,getDocFromServer,getDocsFromServer,setDoc,runTransaction,terminate,disableNetwork,enableNetwork}=await import('firebase/firestore');
const instances=[],run=randomUUID();
async function client(name,subject='owner'){
 const app=initializeApp({apiKey:'fake-api-key',authDomain:projectId+'.firebaseapp.com',projectId},name+'-'+run);
 const auth=getAuth(app);connectAuthEmulator(auth,'http://'+AH,{disableWarnings:true});
 const db=getFirestore(app);connectFirestoreEmulator(db,'127.0.0.1',18088);
 const c={app,auth,db};instances.push(c);
 const cred=GoogleAuthProvider.credential(JSON.stringify({sub:run+'-'+subject,email:subject+'-'+run+'@example.invalid',email_verified:true}));
 c.uid=(await signInWithCredential(auth,cred)).user.uid;return c;
}
const ref=(c,uid,w)=>w.kind==='profile'?doc(c.db,'users',uid,'meta','profile'):doc(c.db,'users',uid,'cvs',w.id);
const profile=(c,uid=c.uid)=>ref(c,uid,{kind:'profile'});
const cv=(c,id,uid=c.uid)=>ref(c,uid,{kind:'cv',id});
const get=async r=>{const s=await getDocFromServer(r);assert.equal(s.metadata.fromCache,false);assert.equal(s.metadata.hasPendingWrites,false);return s.exists()?s.data():null};
async function base(c,uid=c.uid){const p=await get(profile(c,uid)), d=await getDocsFromServer(collection(c.db,'users',uid,'cvs'));assert.equal(d.metadata.fromCache,false);assert.equal(d.metadata.hasPendingWrites,false);return baselineOf(p,d.docs.map(x=>[x.id,x.data()]));}
// Same transaction callback contract as web/src/firebase.js, with explicitly targeted demo clients, no live initializer.
async function transact(c,writes,uid=c.uid){
 const current=()=>c.auth.currentUser?.uid===uid;
 if(!current())throw Error('account changed');
 return runTransaction(c.db,async txn=>{
  if(!current())throw Error('account changed');
  const m=await txn.get(profile(c,uid)), marker=m.exists()?m.data():null,actual=new Map();
  for(const w of writes){if(w.kind==='profile'){actual.set(w,marker);continue}const s=await txn.get(ref(c,uid,w));actual.set(w,s.exists()?s.data():null)}
  if(!current())throw Error('account changed');
  const needed=verifyGuardedWrites(writes,w=>actual.get(w),marker);
  for(const w of needed)txn.set(ref(c,uid,w),w.fields);
  return needed.length;
 },{maxAttempts:3});
}
const fixture={profile:{personal:{fullName:{ar:'اسم تجريبي',en:'Synthetic Name'}},skills:[]},profileUpdatedAtMillis:100,cvs:['cv-a','cv-b'].map((id,i)=>({id,name:'Fictional '+i,locale:'ar',updatedAtMillis:100,fields:{photo:{visible:false}},sections:[]}))};
const edit=(d,id,name,at)=>({...d,cvs:d.cvs.map(x=>x.id===id?{...x,name,updatedAtMillis:at}:x)});
const isConflict=e=>e.code==='cv-sync-conflict';
const body=fields=>JSON.parse(fields.json);
test('real SDK transaction + exact guarded-write contract',async t=>{
 const a=await client('one'),b=await client('two'),other=await client('stranger','stranger');assert.equal(a.uid,b.uid);assert.notEqual(a.uid,other.uid);
 let state=structuredClone(fixture);
 await t.test('seed exact owner wire via guarded transaction',async()=>{const initial=await base(a);const w=planGuardedWrites(state,initial);assert.equal(await transact(a,w),3);assert.deepEqual(await base(b),committedBaseline(initial,w));});
 await t.test('omission alone never deletes server CV',async()=>{const stale=await base(a);const omitted={...state,cvs:state.cvs.slice(0,1)};const w=planGuardedWrites(omitted,stale);assert.equal(w.length,0);assert.equal(body(await get(cv(b,'cv-b'))).name,'Fictional 1');});
 await t.test('stale multi-document transaction rejects entirely and preserves unrelated write',async()=>{
  const observed=await base(a);const win=edit(state,'cv-a','winning remote',200);const stale=edit(edit(state,'cv-a','losing stale',201),'cv-b','must not commit',201);
  const writes=planGuardedWrites(stale,observed);assert.equal(writes.length,2);
  await transact(b,planGuardedWrites(win,await base(b)));
  await assert.rejects(transact(a,writes),isConflict);
  assert.equal(body(await get(cv(a,'cv-a'))).name,'winning remote');assert.equal(body(await get(cv(a,'cv-b'))).name,'Fictional 1');state=win;
 });
 await t.test('retry exact committed payload is idempotent',async()=>{const seen=await base(a);const next=edit(state,'cv-a','next winner',210);const w=planGuardedWrites(next,seen);assert.equal(await transact(a,w),1);assert.equal(await transact(a,w),0);state=next;});
 await t.test('explicit tombstone and stale resurrection denial',async()=>{const staleBase=await base(a);const resurrect=edit(state,'cv-b','stale resurrection',999);const staleWrites=planGuardedWrites(resurrect,staleBase);const removed={...state,cvs:state.cvs.filter(v=>v.id!=='cv-b')};const w=planGuardedWrites(removed,await base(b),['cv-b'],300);assert.equal(w.length,1);assert.equal(await transact(b,w),1);assert.equal((await get(cv(b,'cv-b'))).deletedAtMillis,300);await assert.rejects(transact(a,staleWrites),isConflict);state=removed;
 });
 await t.test('fresh tombstone baseline cannot recreate same ID',async()=>{const fresh=await base(a);assert.throws(()=>planGuardedWrites({...state,cvs:[...state.cvs,fixture.cvs[1]]},fresh),isConflict);assert.equal((await get(cv(a,'cv-b'))).deletedAtMillis,300);});
 await t.test('signed in as stranger cannot transact across UID',async()=>{await assert.rejects(transact(other,[],a.uid),/account changed/);await assert.rejects(get(cv(other,'cv-a',a.uid)),e=>e.code==='permission-denied');});
 await t.test('account deletion marker aborts stale plan before any update',async()=>{const w=planGuardedWrites(edit(state,'cv-a','must not land',400),await base(a));await setDoc(profile(b),{deletedAtMillis:399});await assert.rejects(transact(a,w),isConflict);assert.equal(body(await get(cv(b,'cv-a'))).name,'next winner');await assert.rejects(setDoc(cv(a,'cv-a'),cvFields(state.cvs[0],0)),e=>e.code==='permission-denied');});
});
// Test-only bounded cleanup: all assertions unchanged, stop indefinite SDK teardown.
test.after(async()=>{
 for(const [i,c] of instances.entries()){
  let timer; const cleanup=(async()=>{await terminate(c.db);await deleteApp(c.app);return 'done';})();
  const result=await Promise.race([cleanup.catch(e=>'error:'+e.code),new Promise(r=>{timer=setTimeout(()=>r('timeout'),1500)})]);clearTimeout(timer);
  if(result!=='done')console.log(`Synthetic client cleanup ${i}: ${result}; emulator CLI handles final shutdown`);
 }
});
