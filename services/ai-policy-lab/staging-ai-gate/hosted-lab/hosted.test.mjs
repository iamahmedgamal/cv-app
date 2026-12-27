import test from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
const localMiniflare=({scriptPath,modules,modulesRules,durableObjectsPersist,...opts})=>{const dependencies=['hosted-lab/hosted-core.mjs','hosted-lab/fixture-data.mjs','ledger.mjs','clef-staging-bridge.mjs','firebase-stage.mjs','clef-choice.mjs','cover-selection.mjs'];const paths=[scriptPath,...dependencies.map(x=>path.join(root,x))];const converted=convertV4MiniflareOptions({...opts,modules:paths.map(path=>({type:'ESModule',path})),host:'127.0.0.1',port:0});return new Miniflare({...converted,...(durableObjectsPersist?{resourcePersistencePath:durableObjectsPersist}:{}),telemetry:{enabled:false},enableDevRegistry:false});};
import {generateKeyPairSync,sign} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const here=fileURLToPath(new URL('.',import.meta.url));
const QA='fictional_google_qa_subject_01',OTHER='fictional_google_qa_subject_02';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048}),pem=publicKey.export({type:'spki',format:'pem'});
const options={compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat'],modulesRoot:root,bindings:{LOCAL_FIXTURE_ONLY:'true',QA_UID:QA,QA_PUBLIC_KEY:pem},durableObjects:{ACCOUNT_LEDGER:{className:'LocalAccount',useSQLite:true}},scriptPath:path.join(here,'local-test-entry.mjs')};
const token=(over={})=>{const t=Math.floor(Date.now()/1000),a=Buffer.from(JSON.stringify({alg:'RS256',kid:'local-fictional'})).toString('base64url'),b=Buffer.from(JSON.stringify({iss:'https://securetoken.google.com/cvlineo-staging',aud:'cvlineo-staging',sub:QA,exp:t+3600,iat:t,auth_time:t,firebase:{sign_in_provider:'google.com'},...over})).toString('base64url');return a+'.'+b+'.'+sign('RSA-SHA256',Buffer.from(a+'.'+b),privateKey).toString('base64url')};
const body=(id='fictional_request_2001',fixtureId='final-1',x={})=>({idempotencyKey:id,fixtureId,consent:true,consentVersion:'cvlineo-staging-typed-fixture-v1',...x});
const call=async(m,b,route='preview',claims={},url='http://127.0.0.1')=>{const r=await m.dispatchFetch(url+'/v1/staging/ai/typed/'+route,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token(claims)},body:JSON.stringify(b)});return {status:r.status,...await r.json()}};
test('workerd real SQLite DO: exact JWT, fixture allowlist, singleton, concurrent reservation and durable ACK across runtime restart',async()=>{
 const dir=mkdtempSync(path.join(os.tmpdir(),'cvlineo-typed-do-'));let m=localMiniflare({...options,durableObjectsPersist:dir});
 try{
  assert.equal((await call(m,body(), 'preview',{sub:OTHER})).status,401);
  assert.equal((await call(m,body('fictional_request_bad1','final-6'))).status,400);
  assert.equal((await call(m,body('fictional_request_bad2','final-1',{sourceSnippet:'private'}))).status,400);
  assert.equal((await call(m,body(),'preview',{},'https://public.invalid')).status,503);
  const ns=await m.getDurableObjectNamespace('ACCOUNT_LEDGER'),bad=ns.get(ns.idFromName('attacker-chosen-shard'));
  const denied=await bad.fetch('http://127.0.0.1:8787/v1/staging/ai/typed/preview',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token()},body:JSON.stringify(body())});assert.equal(denied.status,503);
  const [a,b]=await Promise.all([call(m,body('fictional_request_2001')),call(m,body('fictional_request_2002'))]);
  assert.deepEqual([a.status,b.status].sort(),[200,409]);const r=a.ok?a:b;const id=a.ok?'fictional_request_2001':'fictional_request_2002';
  assert.equal(r.fixtureOnly,true);assert.equal(r.requiresUserReview,true);assert.equal(r.autoApply,false);assert.ok(r.proposed.includes('لا أوافق على المدفوعات'));assert.equal((await call(m,{idempotencyKey:id,receipt:r.receipt},'ack')).trialConsumed,true);
  assert.equal((await call(m,{idempotencyKey:id,receipt:r.receipt},'ack')).trialConsumed,true);
  await m.dispose();m=localMiniflare({...options,durableObjectsPersist:dir});
  assert.equal((await call(m,body('fictional_request_2003'))).reason,'TRIAL_UNAVAILABLE');
  assert.equal((await call(m,{idempotencyKey:id,receipt:r.receipt},'ack')).trialConsumed,true);
 }finally{await m.dispose();rmSync(dir,{recursive:true,force:true})}
});
test('disabled hosted review entry never invokes any provider; no configured AI or attestation binding',async()=>{
 const m=localMiniflare({...options,scriptPath:path.join(here,'disabled-entry.mjs'),durableObjects:{ACCOUNT_LEDGER:{className:'StagingTypedAccountObject',useSQLite:true}}});
 try{assert.equal((await call(m,body())).status,503);const ns=await m.getDurableObjectNamespace('ACCOUNT_LEDGER');const r=await ns.get(ns.idFromName('cvlineo-account-ai-staging-v1')).fetch('http://127.0.0.1:8787/v1/staging/ai/typed/preview',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token()},body:JSON.stringify(body())});assert.equal(r.status,503);}finally{await m.dispose()}
});
