// EXPERIMENT ONLY. No live credentials or production initializer; strict loopback demo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
const projectId='demo-cv-auth-sync',AH='127.0.0.1:19099',FH='127.0.0.1:18088';
if(process.env.CV_AUTH_SYNC_EMULATOR!=='synthetic-only'||process.env.FIREBASE_AUTH_EMULATOR_HOST!==AH||process.env.FIRESTORE_EMULATOR_HOST!==FH||process.env.GCLOUD_PROJECT!==projectId)throw Error('REFUSED: demo loopback only');
for(const host of [AH,FH])await fetch('http://'+host+'/',{signal:AbortSignal.timeout(3000)});
const {initializeApp,deleteApp}=await import('firebase/app');
const {getAuth,connectAuthEmulator,GoogleAuthProvider,signInWithCredential,signOut}=await import('firebase/auth');
const {getFirestore,connectFirestoreEmulator,doc,setDoc,getDocFromServer,deleteDoc,writeBatch,increment,disableNetwork,enableNetwork,terminate}=await import('firebase/firestore');
const {initializeTestEnvironment}=await import('@firebase/rules-unit-testing');
const run=randomUUID(),clients=[];let env;
async function client(n,sub='owner'){
 const app=initializeApp({apiKey:'fake-api-key',authDomain:projectId+'.firebaseapp.com',projectId},n+'-'+run);
 const auth=getAuth(app);connectAuthEmulator(auth,'http://'+AH,{disableWarnings:true});
 const db=getFirestore(app);connectFirestoreEmulator(db,'127.0.0.1',18088);
 const c={app,auth,db};clients.push(c);c.uid=(await signInWithCredential(auth,GoogleAuthProvider.credential(JSON.stringify({sub:run+'-'+sub,email:sub+'-'+run+'@example.invalid',email_verified:true})))).user.uid;return c;
}
const token=()=>randomUUID().replaceAll('-','');
const first=()=>({syncSeq:1,syncRev:token(),syncParentRev:''});
const next=x=>({syncSeq:x.syncSeq+1,syncRev:token(),syncParentRev:x.syncRev});
const prof=(c,uid=c.uid)=>doc(c.db,'users',uid,'meta','profile');
const cv=(c,id,uid=c.uid)=>doc(c.db,'users',uid,'cvs',id);
const ver=(c,uid=c.uid)=>doc(c.db,'users',uid,'cvs','legacy','versions','v1');
const get=async r=>{let s=await getDocFromServer(r);return s.exists()?s.data():null};
const deny=p=>assert.rejects(p,e=>e.code==='permission-denied');
const legacy={json:'{"name":"Synthetic original"}',updatedAtMillis:100};
const legacyProfile={json:'{"name":"Synthetic profile"}',changedAtMillis:100};
const legacyVersion={json:legacy.json,cvId:'legacy',savedAtMillis:100};
test('revision rule lab on official emulators',async t=>{
 // Load experimental rules using the emulator-only testing SDK. No Firebase deployment config points at this file.
 env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:18088,rules:readFileSync(new URL('./firestore.revision-lab.rules',import.meta.url),'utf8')}});
 const a=await client('A'),b=await client('B'),other=await client('X','other');assert.equal(a.uid,b.uid);assert.notEqual(a.uid,other.uid);
 // Seed pre-migration documents ONLY using privileged local test context. No client assertion uses this context.
 await env.withSecurityRulesDisabled(async ctx=>{const c={db:ctx.firestore(),uid:a.uid};await setDoc(prof(c),legacyProfile);await setDoc(cv(c,'legacy'),legacy);await setDoc(ver(c),legacyVersion);});
 let revA,revB,profileRev;
 await t.test('legacy reads retained, old-client overwrites denied, upgrade metadata only',async()=>{
  assert.deepEqual(await get(cv(a,'legacy')),legacy);await deny(setDoc(cv(a,'legacy'),{...legacy,json:'{"name":"old overwrite"}'}));
  await deny(setDoc(cv(a,'legacy'),{...legacy,json:'{"name":"migration overwrite"}',...first()}));
  const r=first();await setDoc(cv(a,'legacy'),{...legacy,...r});assert.deepEqual(await get(cv(b,'legacy')),{...legacy,...r});revA=r;
  profileRev=first();await setDoc(prof(a),{...legacyProfile,...profileRev});
  const v=first();await setDoc(ver(a),{...legacyVersion,...v});await deny(setDoc(ver(b),{...legacyVersion,json:'{"name":"changed immutable version"}',...next(v)}));
 });
 await t.test('new document requires first revision; valid guarded update; stale or guessed parent denied',async()=>{
  await deny(setDoc(cv(a,'new'),legacy));revB=first();await setDoc(cv(a,'new'),{...legacy,...revB});
  const win=next(revA);await setDoc(cv(b,'legacy'),{...legacy,json:'{"name":"newer"}',...win});
  await deny(setDoc(cv(a,'legacy'),{...legacy,json:'{"name":"stale"}',...next(revA)}));
  await deny(setDoc(cv(a,'legacy'),{...legacy,json:'{"name":"guessed"}',syncSeq:win.syncSeq+1,syncRev:token(),syncParentRev:token()}));
  await deny(setDoc(cv(a,'legacy'),{...legacy,json:'{"name":"increment bypass"}',syncSeq:increment(1),syncRev:token(),syncParentRev:revA.syncRev}));
  assert.equal(JSON.parse((await get(cv(a,'legacy'))).json).name,'newer');revA=win;
 });
 await t.test('stale batch cannot apply unrelated valid change either',async()=>{
  const batch=writeBatch(a.db);batch.set(cv(a,'legacy'),{...legacy,json:'{"name":"bad"}',syncSeq:revA.syncSeq,syncRev:token(),syncParentRev:revA.syncRev});batch.set(cv(a,'new'),{...legacy,json:'{"name":"must stay"}',...next(revB)});await deny(batch.commit());assert.equal((await get(cv(a,'new'))).syncRev,revB.syncRev);
 });
 await t.test('offline old revision queued then rejected on reconnect (server wins)',async()=>{
  await disableNetwork(a.db);const pending=setDoc(cv(a,'legacy'),{...legacy,json:'{"name":"offline stale"}',...next(revA)});const rejected=deny(pending);
  const win=next(revA);await setDoc(cv(b,'legacy'),{...legacy,json:'{"name":"online winner"}',...win});await enableNetwork(a.db);await rejected;assert.equal(JSON.parse((await get(cv(b,'legacy'))).json).name,'online winner');revA=win;
 });
 await t.test('explicit tombstone immutable even with next valid parent, direct delete forbidden',async()=>{
  await deny(deleteDoc(cv(a,'new')));const dead={deletedAtMillis:300,...next(revB)};await setDoc(cv(a,'new'),dead);await deny(setDoc(cv(b,'new'),{...legacy,...next(dead)}));await deny(setDoc(cv(b,'new'),{deletedAtMillis:null,...next(dead)}));await setDoc(cv(b,'new'),dead);assert.deepEqual(await get(cv(a,'new')),dead);
 });
 await t.test('cross UID read/write denied including migration',async()=>{await deny(get(cv(other,'legacy',a.uid)));await deny(setDoc(cv(other,'legacy',a.uid),{...legacy,...next(revA)}));});
 await t.test('same-batch account marker + CV alteration fails closed; marker then wipe works',async()=>{
  const dead={deletedAtMillis:400,...next(profileRev)}, batch=writeBatch(a.db);batch.set(prof(a),dead);batch.set(cv(a,'legacy'),{...legacy,json:'{"name":"illegal same-batch"}',...next(revA)});await deny(batch.commit());assert.equal((await get(prof(a))).syncRev,profileRev.syncRev);
  await setDoc(prof(a),dead);await deny(setDoc(cv(b,'legacy'),{...legacy,...next(revA)}));await deny(setDoc(prof(b),{...legacyProfile,...next(dead)}));await deny(deleteDoc(prof(b)));await setDoc(prof(b),dead);await deleteDoc(ver(b));await deleteDoc(cv(b,'legacy'));await deleteDoc(cv(b,'new'));assert.equal(await get(cv(a,'legacy')),null);assert.deepEqual(await get(prof(a)),dead);
 });
 await t.test('signout denies reads',async()=>{await signOut(a.auth);await deny(get(prof(a)));});
});
test.after(async()=>{for (const c of clients){let timer;await Promise.race([(async()=>{await terminate(c.db);await deleteApp(c.app)})().catch(()=>{}),new Promise(r=>{timer=setTimeout(r,1500)})]);clearTimeout(timer)}if(env)await env.cleanup()});
