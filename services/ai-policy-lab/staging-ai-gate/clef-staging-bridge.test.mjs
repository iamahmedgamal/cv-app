import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {generateKeyPairSync,sign} from 'node:crypto';
import fs from 'node:fs';
import {TrialLedger,fresh,TTL_MS} from './ledger.mjs';
import worker from './worker.mjs';
import {createTypedStagingHandler,TYPED_CONSENT,TYPED_MODE} from './clef-staging-bridge.mjs';
const ev=JSON.parse(fs.readFileSync(new URL('./clef-final-eval-20261227.json',import.meta.url),'utf8'));
const fixtures=Object.fromEntries(ev.cases.map(c=>['final-'+c.fixture,c.input]));
const real=id=>{const {http,fixture,...response}=ev.cases.find(c=>c.fixture===id).response;return structuredClone(response)};
const QA='fictional_google_qa_subject_01',OTHER='fictional_google_qa_subject_02',start=Date.parse('2026-12-27T12:00Z');
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048}),pem=publicKey.export({type:'spki',format:'pem'});
function jwt(now,overrides={}){const t=Math.floor(now/1000),a=Buffer.from(JSON.stringify({alg:'RS256',kid:'fictional'})).toString('base64url'),b=Buffer.from(JSON.stringify({aud:'cvlineo-staging',iss:'https://securetoken.google.com/cvlineo-staging',sub:QA,exp:t+3600,iat:t,auth_time:t,firebase:{sign_in_provider:'google.com'},...overrides})).toString('base64url');return a+'.'+b+'.'+sign('RSA-SHA256',Buffer.from(a+'.'+b),privateKey).toString('base64url');}
function setup({respond=()=>real(1),proofExtra={},cap=2000,providerTimeoutMs=100}={}){
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE stage_ai_state (id INTEGER PRIMARY KEY,body TEXT NOT NULL)');
 const store={mutate(fn){db.exec('BEGIN IMMEDIATE');try{const row=db.prepare('SELECT body FROM stage_ai_state WHERE id=1').get(),s=row?JSON.parse(row.body):fresh(),r=fn(s);db.prepare('INSERT INTO stage_ai_state(id,body) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(JSON.stringify(s));db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}},read(){return JSON.parse(db.prepare('SELECT body FROM stage_ai_state WHERE id=1').get()?.body||'{}');}};
 let now=start,calls=0,requests=[];
 const ledger=new TrialLedger(store),make=()=>createTypedStagingHandler({qaUid:QA,lookupKey:async()=>pem,ledger:new TrialLedger(store),env:{CV_TYPED_FIXTURE_ENABLED:'true',AI:{run(m,b){calls++;requests.push({m,b});return respond(m,b)}}},readCapability:async()=>({model:'@cf/cloudflare/clef-2',freePlan:true,hostedRoutePinned:true,externalRoutingDisabledVerified:true,noGatewayOrContentLoggingVerified:true,atomicSharedAccountLedgerVerified:true,fixtureOnly:true,finalLiveGold:10,finalSafe:12,checkedAt:now,expiresAt:now+60000,sharedRemaining:1000,...proofExtra}),fixtures,clock:()=>now,cap,providerTimeoutMs});
 const handler=make(),call=async(b,path='preview',overrides={},origin='http://127.0.0.1:8787',h=handler)=>{const r=await h(new Request(origin+'/v1/staging/ai/typed/'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt(now,overrides)},body:typeof b==='string'?b:JSON.stringify(b)}));return {status:r.status,...await r.json()}};
 return {call,make,ledger,store,requests,calls:()=>calls,advance:ms=>{now+=ms},close:()=>db.close()};
}
const body=(id='fictional_request_1001',n=1,extra={})=>({idempotencyKey:id,fixtureId:'final-'+n,consent:true,consentVersion:TYPED_CONSENT,...extra});
test('public Worker remains 503 no provider calls even with typed enabled',async()=>{let calls=0;const r=await worker.fetch(new Request('https://public.invalid/v1/staging/ai/typed/preview'),{CV_TYPED_FIXTURE_ENABLED:'true',AI:{run(){calls++}}});assert.equal(r.status,503);assert.equal(calls,0)});
test('exact QA Google JWT, consent, fixture allowlist, public origin, injected text and duplicate-key enforcement before AI',async()=>{
 const s=setup();try{
  for(const bad of [body('fictional_request_1001',1,{sourceSnippet:'real data'}),body('fictional_request_1001',1,{consent:false}),body('fictional_request_1001',6),body('fictional_request_1001',12),body('fictional_request_1001',99),JSON.stringify(body()).replace('"consent":true','"consent":false,"consent":true')])assert.equal((await s.call(bad)).status,400);
  for(const b of [{aud:'production'},{sub:OTHER},{firebase:{sign_in_provider:'password'}}])assert.equal((await s.call(body(),'preview',b)).status,401);
  assert.equal((await s.call(body(),'preview',{},'https://public.invalid')).status,503);assert.equal(s.calls(),0);
 }finally{s.close()}
});
test('synthetic fixture success, exact local pinned negation, mode-bound ACK and one lifetime cover trial shared with old route',async()=>{
 const s=setup();try{
  const req=body(),r=await s.call(req);assert.equal(r.status,200);assert.equal(r.mode,TYPED_MODE);assert.equal(r.fixtureOnly,true);assert.equal(r.autoApply,false);assert.equal(r.requiresUserReview,true);assert.equal(r.preserveExistingFacts,true);assert.equal(r.evidence.length,2);assert.ok(r.proposed.includes(fixtures['final-1'].facts[1].text));
  assert.equal(s.requests[0].m,'@cf/cloudflare/clef-2');assert.deepEqual(s.requests[0].b.state,fixtures['final-1']);assert.ok(!JSON.stringify(s.requests).includes(QA));
  assert.equal((await s.call(req)).reason,'DUPLICATE');assert.equal((await s.call(body('fictional_request_1002'))).reason,'TRIAL_UNAVAILABLE');
  const a={idempotencyKey:req.idempotencyKey,receipt:r.receipt};assert.equal(s.ledger.ack({uid:Object.keys(s.store.read().users)[0],id:req.idempotencyKey,receipt:r.receipt,now:start,mode:'ai_preview'}).ok,false);
  assert.equal((await s.call({...a,receipt:'x'.repeat(32)},'ack')).reason,'RECEIPT_INVALID');assert.equal((await s.call(a,'ack')).trialConsumed,true);assert.equal((await s.call(a,'ack')).trialConsumed,true);
  const uid=Object.keys(s.store.read().users)[0];assert.equal(s.ledger.reserve({uid,id:'another_request_id',action:'cover_letter',now:start,sharedRemaining:1000,mode:'ai_preview'}).reason,'TRIAL_UNAVAILABLE');
  assert.equal(s.calls(),1);const saved=JSON.stringify(s.store.read());for(const text of [QA,fixtures['final-1'].facts[0].text,fixtures['final-1'].requirements[0].text,r.proposed,r.receipt])assert.ok(!saved.includes(text));
 }finally{s.close()}
});
test('proof free/hosted/atomic account-wide ledger/expiry gate and quota fail before binding',async()=>{
 for(const extra of [{freePlan:false},{hostedRoutePinned:false},{atomicSharedAccountLedgerVerified:false},{expiresAt:start-1},{sharedRemaining:63}]){
  const s=setup({proofExtra:extra});try{assert.equal((await s.call(body())).status,503);assert.equal(s.calls(),0);}finally{s.close()}
 }
 const s=setup({cap:63});try{assert.equal((await s.call(body())).reason,'QUOTA');assert.equal(s.calls(),0)}finally{s.close()}
});
test('uncertainty and none are safe fallback; invalid/timeout never debit trial, attempt quota retained',async()=>{
 const s=setup({respond:(_,r)=>r.state.facts[0].text===fixtures['final-2'].facts[0].text?real(2):real(5)});
 try{assert.equal((await s.call(body('fictional_request_1101',2))).reason,'UNCERTAIN_CHOICE');assert.equal((await s.call(body('fictional_request_1102',5))).reason,'NO_SUPPORTED_REQUIREMENT');assert.equal(s.store.read().spent,128);assert.equal(Object.values(s.store.read().users)[0].coverConsumed,false);}finally{s.close()}
 for(const respond of [()=>({...real(1),model:'clef-2-external'}),()=>({...real(1),usage:{input_tokens:2901,output_tokens:0}}),()=>new Promise(()=>{}),()=>{throw Error('private provider internals must not leak')}]){const a=setup({respond,providerTimeoutMs:5});try{const failed=await a.call(body());assert.equal(failed.status,503);assert.ok(!JSON.stringify(failed).includes('private provider internals'));assert.equal(a.store.read().blocked,true);assert.equal((await a.call(body('fictional_request_1103'))).reason,'BUSY_OR_RECONCILIATION');assert.equal(a.calls(),1);}finally{a.close()}}
});
test('shared atomic ledger serializes two independently created handlers; lost ACK expires without trial debit',async()=>{
 let resolve;const gate=new Promise(r=>resolve=r),s=setup({respond:()=>gate,providerTimeoutMs:1000});try{
  const first=s.call(body());while(!s.calls())await new Promise(r=>setImmediate(r));
  assert.equal((await s.call(body('fictional_request_1202'),'preview',{},'http://127.0.0.1:8787',s.make())).reason,'BUSY_OR_RECONCILIATION');resolve(real(1));const r=await first;assert.ok(r.ok);s.advance(TTL_MS+1);assert.equal((await s.call({idempotencyKey:body().idempotencyKey,receipt:r.receipt},'ack')).reason,'RECEIPT_EXPIRED');assert.equal(Object.values(s.store.read().users)[0].coverConsumed,false);
 }finally{s.close()}
});
