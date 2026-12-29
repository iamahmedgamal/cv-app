// Official Auth + Firestore emulator only, with synthetic Google IDP credentials.
// Never import the production Firebase initializer or configure real project credentials.
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {onboardingDestination as gate} from '../../web/src/onboarding-gate.js';
import {readAccount,planSave,mergeOnSignIn} from '../../web/src/shape.js';

const projectId='demo-cv-auth-sync';
const authHost='127.0.0.1:19099', storeHost='127.0.0.1:18088';
if (process.env.CV_AUTH_SYNC_EMULATOR !== 'synthetic-only'
  || process.env.FIREBASE_AUTH_EMULATOR_HOST !== authHost
  || process.env.FIRESTORE_EMULATOR_HOST !== storeHost
  || (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT!==projectId)) {
  throw Error('REFUSED: only the documented demo project with both literal loopback emulator hosts is permitted.');
}
// Prove the emulator processes are reachable before loading any SDK.
for(const [host,path] of [[authHost,'/'],[storeHost,'/']]){
  try {await fetch('http://'+host+path,{signal:AbortSignal.timeout(3000)})}
  catch{throw Error('REFUSED: local emulator unavailable at '+host)}
}

const {initializeApp,deleteApp}=await import('firebase/app');
const {getAuth,connectAuthEmulator,GoogleAuthProvider,signInWithCredential,signOut}=await import('firebase/auth');
const {getFirestore,connectFirestoreEmulator,doc,collection,getDocFromServer,getDocsFromServer,getDocFromCache,setDoc,deleteDoc,disableNetwork,enableNetwork,terminate}=await import('firebase/firestore');
const run=randomUUID();
const instances=[];
function client(name){
  const app=initializeApp({apiKey:'fake-api-key',authDomain:projectId+'.firebaseapp.com',projectId},name+'-'+run);
  const auth=getAuth(app);
  connectAuthEmulator(auth,'http://'+authHost,{disableWarnings:true});
  const db=getFirestore(app);
  connectFirestoreEmulator(db,'127.0.0.1',18088);
  const c={app,auth,db};instances.push(c);return c;
}
async function sign(c,who){
  // Firebase official emulator docs permit literal JSON as a fake ID token. Not a real Google identity.
  const credential=GoogleAuthProvider.credential(JSON.stringify({sub:run+'-'+who,email:who+'-'+run+'@example.invalid',email_verified:true}));
  const u=(await signInWithCredential(c.auth,credential)).user;
  assert.ok(u.uid);
  return u.uid;
}
const profile=(c,uid)=>doc(c.db,'users',uid,'meta','profile');
const cv=(c,uid,id='lab-cv')=>doc(c.db,'users',uid,'cvs',id);
const version=(c,uid)=>doc(c.db,'users',uid,'cvs','lab-cv','versions','-42');
async function deny(p){await assert.rejects(p,e=>e.code==='permission-denied');}
async function serverRead(ref){const snap=await getDocFromServer(ref);return snap.exists()?snap.data():null;}
const fixture={profile:{personal:{fullName:{ar:'اسم تجريبي',en:'Synthetic Name'}},skills:[]},profileUpdatedAtMillis:100,cvs:[{id:'lab-cv',name:'Fixture CV',locale:'ar',updatedAtMillis:100,fields:{'photo':{visible:false}},sections:[{id:'s',kind:'experience',visible:true}]}]};
function wire(d,uid,c){return planSave(d,new Map(),100).writes.map(w=>[w.kind==='profile'?profile(c,uid):cv(c,uid,w.id),w.fields]);}

test('official SDK loopback: identity, owner paths, conflict behavior and offline queue',async t=>{
  const a=client('web-like'), b=client('second-device-like'), stranger=client('other'), guest=client('signed-out');
  let uid,other;
  await t.test('mandatory gate does not trust local owner or cached marker without SDK identity',()=>{
    assert.equal(gate({ready:false,uid:null,linkedUid:'old'}),'checking');
    assert.equal(gate({ready:true,uid:null,linkedUid:'old',hasLocalWork:true}),'sign-in');
    assert.equal(gate({ready:true,uid:'new',linkedUid:'old',hasLocalWork:true}),'different-owner');
  });
  await t.test('same synthetic provider subject signs into same Firebase UID across SDK instances',async()=>{
    uid=await sign(a,'owner');assert.equal(await sign(b,'owner'),uid);
    other=await sign(stranger,'other');assert.notEqual(other,uid);
    assert.equal(gate({ready:true,uid,linkedUid:uid,hasLocalWork:true}),'workspace');
  });
  await t.test('profile, Arabic+English and hidden field round-trip through exact owner wire paths',async()=>{
    for(const [ref,fields] of wire(fixture,uid,a))await setDoc(ref,fields);
    const p=await serverRead(profile(b,uid)), v=await serverRead(cv(b,uid));
    const decoded=readAccount(p,[['lab-cv',v]]).document;
    assert.deepEqual(decoded.profile,fixture.profile);
    assert.deepEqual(decoded.cvs,fixture.cvs);
    const snapshot={json:JSON.stringify(fixture.cvs[0]),cvId:'lab-cv',savedAtMillis:42,reason:'conflict'};
    await setDoc(version(a,uid),snapshot);
    assert.deepEqual(await serverRead(version(b,uid)),snapshot);
  });
  await t.test('owner rules deny other UID and unauthenticated read, write, list and versions',async()=>{
    await deny(getDocFromServer(profile(stranger,uid)));
    await deny(getDocFromServer(cv(stranger,uid)));
    await deny(getDocFromServer(version(stranger,uid)));
    await deny(getDocsFromServer(collection(stranger.db,'users',uid,'cvs')));
    await deny(setDoc(cv(stranger,uid),{json:'{}',updatedAtMillis:999}));
    await deny(setDoc(profile(stranger,uid),{json:'{}',changedAtMillis:999}));
    await deny(deleteDoc(cv(stranger,uid)));
    await deny(getDocFromServer(profile(guest,uid)));
    await deny(setDoc(profile(guest,uid),{json:'{}'}));
    await setDoc(profile(stranger,other),{json:'{}',changedAtMillis:1});
  });
  await t.test('same CV conflict is visible in current pure merge; direct writes demonstrate SDK last-write-wins risk',async()=>{
    const A={...fixture.cvs[0],name:'edit A',updatedAtMillis:200};
    const B={...fixture.cvs[0],name:'edit B',updatedAtMillis:201};
    const merged=mergeOnSignIn({...fixture,cvs:[A]},{...fixture,cvs:[B]});
    assert.equal(merged.cvConflicts.length,1);assert.equal(merged.cvConflicts[0].localCv.name,'edit A');
    await setDoc(cv(a,uid),{json:JSON.stringify(A),updatedAtMillis:200});
    await setDoc(cv(b,uid),{json:JSON.stringify(B),updatedAtMillis:201});
    assert.equal(JSON.parse((await serverRead(cv(a,uid))).json).name,'edit B');
  });
  await t.test('offline authenticated editor can queue write; reconnect can overwrite newer server without CAS (known gap)',async()=>{
    await serverRead(cv(a,uid));
    await disableNetwork(a.db);
    assert.equal(gate({ready:true,uid:a.auth.currentUser?.uid,linkedUid:uid,hasLocalWork:true}),'workspace');
    const offline={...fixture.cvs[0],name:'offline pending',updatedAtMillis:250};
    const pending=setDoc(cv(a,uid),{json:JSON.stringify(offline),updatedAtMillis:250});
    // Wait for the local SDK change, not an arbitrary network delay.
    let cached;for(let i=0;i<20;i++){cached=await getDocFromCache(cv(a,uid));if(cached.data()?.updatedAtMillis===250)break;await new Promise(r=>setTimeout(r,25));}
    assert.equal(cached.data()?.updatedAtMillis,250);
    const newer={...fixture.cvs[0],name:'newer online',updatedAtMillis:300};
    await setDoc(cv(b,uid),{json:JSON.stringify(newer),updatedAtMillis:300});
    await enableNetwork(a.db);await pending;
    assert.equal(JSON.parse((await serverRead(cv(b,uid))).json).name,'offline pending');
  });
  await t.test('marker blocks stale owner writes and allows wipe only after marker',async()=>{
    await deny(deleteDoc(cv(b,uid)));
    await setDoc(profile(b,uid),{deletedAtMillis:400});
    await deny(setDoc(cv(a,uid),{json:'{}',updatedAtMillis:401}));
    await deny(setDoc(profile(a,uid),{json:'{}',changedAtMillis:401}));
    await deleteDoc(version(b,uid));await deleteDoc(cv(b,uid));
    await deny(deleteDoc(profile(b,uid)));
    const marker=await serverRead(profile(a,uid));
    assert.equal(readAccount(marker,[]).deletedAtMillis,400);
  });
  await t.test('sign-out blocks editor and server access; synthetic local fixture remains intact',async()=>{
    await signOut(a.auth);
    assert.equal(gate({ready:true,uid:a.auth.currentUser?.uid,linkedUid:uid,hasLocalWork:true}),'sign-in');
    await deny(getDocFromServer(profile(a,uid)));
    assert.equal(fixture.profile.personal.fullName.en,'Synthetic Name');
  });
});
// Test-only bounded cleanup: all assertions unchanged, stop indefinite SDK teardown.
test.after(async()=>{
 for(const [i,c] of instances.entries()){
  let timer; const cleanup=(async()=>{await terminate(c.db);await deleteApp(c.app);return 'done';})();
  const result=await Promise.race([cleanup.catch(e=>'error:'+e.code),new Promise(r=>{timer=setTimeout(()=>r('timeout'),1500)})]);clearTimeout(timer);
  if(result!=='done')console.log(`Synthetic client cleanup ${i}: ${result}; emulator CLI handles final shutdown`);
 }
});
