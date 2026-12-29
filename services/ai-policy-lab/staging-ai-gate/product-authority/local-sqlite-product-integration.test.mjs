// Offline, dependency-free integration using the exact production-candidate
// authority and real persistent SQLite transactions. The small Node adapter
// is not a Cloudflare runtime and does not prove cross-isolate scheduling.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {generateKeyPairSync,sign} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createProductCoverHandler,createStagingProductVerifier} from '../product-cover-gate.mjs';
import {PRODUCT_COVER_MODE,PRODUCT_PATH,prepareProductRequest} from '../product-cover-contract.mjs';
import {createProductCoverClient} from '../../../../web/src/product-cover-client.js';
const hooks=registerHooks({resolve(specifier,context,next){if(specifier==='cloudflare:workers')return {shortCircuit:true,url:'data:text/javascript,export%20class%20DurableObject%20%7B%7D'};return next(specifier,context);}});
const {createAccountAuthorityObject,GLOBAL_SHARD}=await import('./authority.mjs');hooks.deregister();
const saved=JSON.parse(readFileSync(new URL('../clef-final-eval-20261227.json',import.meta.url),'utf8')).cases;
const fixture=id=>saved.find(x=>x.fixture===id);
const origin='http://127.0.0.1:4173',base='https://fictional.invalid',MODE=PRODUCT_COVER_MODE;
const EPOCH=Date.parse('2026-06-15T12:00:00Z'),AR='fictional_ar_account',EN='fictional_en_account';
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048}),pem=publicKey.export({type:'spki',format:'pem'});
const token=(now,uid)=>{const t=Math.floor(now/1000),a=Buffer.from(JSON.stringify({alg:'RS256',kid:'fake'})).toString('base64url'),b=Buffer.from(JSON.stringify({iss:'https://securetoken.google.com/cvlineo-staging',aud:'cvlineo-staging',sub:uid,exp:t+3600,iat:t,auth_time:t,firebase:{sign_in_provider:'google.com'}})).toString('base64url');return a+'.'+b+'.'+sign('RSA-SHA256',Buffer.from(a+'.'+b),privateKey).toString('base64url');};
const selected=id=>{const f=fixture(id).input;return {facts:{name:'Fictional hidden name',summary:f.facts[0].text,example:f.facts[1].text},selections:f.facts.map((x,i)=>({kind:i?'example':'summary',text:x.text})),requirements:f.requirements.map(x=>x.text),locale:f.locale,consent:true};};
const idFor=n=>'fictional_sqlite_request_'+String(n).padStart(4,'0');
const prepared=(id,n)=>prepareProductRequest({...selected(id),idempotencyKey:idFor(n)}).request;
function lab(){
 const root=mkdtempSync(path.join(tmpdir(),'cvlineo-node-sqlite-')),file=path.join(root,'authority.sqlite');
 let db,authority,now=EPOCH,calls=0;const requests=[];
 function start(){
  db=new DatabaseSync(file);
  const sql={exec(query,...args){const rows=db.prepare(query).all(...args);return {toArray:()=>rows,one:()=>{if(rows.length!==1)throw Error('Not exactly one row');return rows[0]}}}};
  const ctx={id:{toString:()=>GLOBAL_SHARD},storage:{sql,transactionSync(fn){db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}}};
  const env={ACCOUNT_AUTHORITY:{idFromName:name=>({toString:()=>name})}};
  const Authority=createAccountAuthorityObject({clock:()=>now,readAttestation:async()=>({model:'@cf/cloudflare/clef-2',accountFreePlanVerified:true,routeAndPrivacyVerified:true,allAccountAiRoutedThroughAuthority:true,canonicalTrialLedgerVerified:true,freeDailyLimit:10000,sharedRemaining:10000,checkedAt:now-1000,expiresAt:now+59000})});
  authority=new Authority(ctx,env);
 }
 start();
 const adapter=overrides=>Object.fromEntries(['capability','reserve','complete','ack','revoke'].map(method=>[method,overrides?.[method]??(args=>authority[method](args))]));
 const runSaved=(model,request)=>{calls++;requests.push(request);const id=request.state.locale==='ar'?1:7;const f=fixture(id);assert.equal(model,'@cf/cloudflare/clef-2');assert.deepEqual(request.state.facts,f.input.facts);assert.deepEqual(request.state.requirements,f.input.requirements);const {http,fixture:ignored,...response}=f.response;return structuredClone(response);};
 function handler(uid,{overrides,provider=runSaved}={}){return createProductCoverHandler({enabled:true,allowedOrigin:origin,clock:()=>now,verifyBearer:createStagingProductVerifier({qaUid:uid,lookupKey:async()=>pem,clock:()=>now}),authority:adapter(overrides),provider:{run:provider}});}
 const request=(uid,route,payload,signal)=>new Request(base+PRODUCT_PATH+'/'+route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+token(now,uid)},body:JSON.stringify(payload),signal});
 const send=async(h,uid,route,payload,signal)=>{const r=await h(request(uid,route,payload,signal));return {status:r.status,body:await r.json()}};
 const cap=uid=>authority.capability({uid,mode:MODE});
 return {get authority(){return authority},get db(){return db},handler,send,cap,runSaved,requests,calls:()=>calls,now:()=>now,
  restart(time=now){db.close();now=time;start()},close(){db.close();rmSync(root,{recursive:true,force:true})}};
}
test('saved AR/EN factual previews through real persistent SQL, canonical account-scoped one-time ACK, no replay or raw private storage',async()=>{
 const x=lab();try{
  const handlers=[x.handler(AR),x.handler(EN)],raw=[];
  for(const [i,uid,id] of [[0,AR,1],[1,EN,7]]){
   const h=handlers[i],other=handlers[1-i],otherUid=i?AR:EN;
   let sequence=0;const client=createProductCoverClient({transport:{configured:true,post:async(route,b)=>{const r=await x.send(h,uid,route.slice(PRODUCT_PATH.length+1),b);raw.push({uid,route,body:r.body});return r.body}},getSession:()=>({target:'staging',uid,epoch:1,cvId:'fictional-cv',revision:'r1',getToken:async()=>token(x.now(),uid)}),now:x.now,newId:()=>idFor(i*10+(++sequence))});
   assert.equal((await client.check()).available,true);
   const preview=await client.preview(selected(id));assert.equal(preview.ok,true);
   for(const fact of fixture(id).input.facts)assert.ok(preview.proposed.includes(fact.text));
   assert.equal(preview.targetRequirements.length,1);assert.equal(preview.targetRequirements[0].id,'R1');
   assert.equal(client.canApply(),false);
   const receipt=raw.findLast(r=>r.uid===uid&&r.route.endsWith('/preview')).body.receipt,requestId=idFor(i*10+sequence);
   assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM authority_trial').get().n,i);
   assert.equal((await x.send(other,otherUid,'ack',{idempotencyKey:requestId,receipt})).status,409);
   assert.equal((await client.acknowledgeDisplayed(true)).ok,true);assert.equal(client.canApply(),true);
   assert.equal((await x.send(h,uid,'ack',{idempotencyKey:requestId,receipt})).body.trialConsumed,true);
   assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM authority_trial').get().n,i+1);
   assert.equal((await x.send(h,uid,'preview',prepared(id,90+i))).status,409);
  }
  assert.equal(x.calls(),2);assert.ok(!JSON.stringify(x.requests).includes('Fictional hidden name'));
  const rows=x.db.prepare('SELECT * FROM authority_request').all();assert.equal(rows.length,2);for(const row of rows){assert.equal(row.state,'delivered');assert.match(row.account_hash,/^[a-f0-9]{64}$/);assert.match(row.receipt_hash,/^[a-f0-9]{64}$/)}
  const stored=JSON.stringify(rows);for(const id of [1,7])for(const fact of fixture(id).input.facts)assert.ok(!stored.includes(fact.text));
  x.restart(EPOCH+86400000);assert.equal((await x.cap(AR)).trialAvailable,false);assert.equal((await x.cap(EN)).trialAvailable,false);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM authority_trial').get().n,2);
 }finally{x.close()}
});
test('observed disconnect after proof and before reservation never admits or dispatches',async()=>{
 const x=lab();try{const ctrl=new AbortController(),h=x.handler(AR,{overrides:{capability:async args=>{const p=await x.authority.capability(args);ctrl.abort();return p}}});
 const r=await x.send(h,AR,'preview',prepared(1,1),ctrl.signal);assert.equal(r.status,503);assert.equal(r.body.reason,'DELIVERY_UNCONFIRMED');assert.equal(x.calls(),0);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM authority_request').get().n,0);assert.equal((await x.cap(AR)).remainingToday,3);
 }finally{x.close()}
});
test('observed disconnect after atomic reservation and before dispatch settles known failure, no inference or trial, no attempt refund',async()=>{
 const x=lab();try{const ctrl=new AbortController(),h=x.handler(AR,{overrides:{reserve:async args=>{const hold=await x.authority.reserve(args);assert.equal(hold.ok,true);ctrl.abort();return hold}}});
 const r=await x.send(h,AR,'preview',prepared(1,1),ctrl.signal);assert.equal(r.status,503);assert.equal(r.body.reason,'DELIVERY_UNCONFIRMED');assert.equal(x.calls(),0);assert.equal(x.db.prepare('SELECT state FROM authority_request').get().state,'failed');assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM authority_trial').get().n,0);const p=await x.cap(AR);assert.equal(p.trialAvailable,true);assert.equal(p.remainingToday,2);
 }finally{x.close()}
});
test('disconnect after known provider result never returns proposal/receipt and keeps attempt, no trial debit or retry',async()=>{
 const x=lab();try{const ctrl=new AbortController(),h=x.handler(AR,{provider:async(model,req)=>{const output=x.runSaved(model,req);ctrl.abort();return output}});
 const r=await x.send(h,AR,'preview',prepared(1,1),ctrl.signal);assert.equal(r.status,503);assert.equal(r.body.reason,'DELIVERY_UNCONFIRMED');assert.equal(r.body.proposed,undefined);assert.equal(r.body.receipt,undefined);assert.equal(x.calls(),1);assert.equal(x.db.prepare('SELECT state FROM authority_request').get().state,'failed');assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM authority_trial').get().n,0);assert.equal((await x.cap(AR)).remainingToday,2);
 }finally{x.close()}
});
test('unknown inference outcome after abort still latches global authority; restart does not forgive it',async()=>{
 const x=lab();try{const ctrl=new AbortController(),h=x.handler(AR,{provider:async()=>{ctrl.abort();throw Error('fictional provider disconnect')}});
 const r=await x.send(h,AR,'preview',prepared(1,1),ctrl.signal);assert.equal(r.status,503);assert.equal(r.body.reason,'PROVIDER_UNVERIFIED');assert.equal(x.db.prepare('SELECT state FROM authority_request').get().state,'unknown');assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM authority_trial').get().n,0);assert.equal((await x.cap(EN)).remainingToday,0);x.restart(EPOCH+86400000);assert.equal((await x.cap(EN)).remainingToday,0);
 }finally{x.close()}
});
