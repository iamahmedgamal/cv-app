import test from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,copyFileSync,mkdirSync,rmSync} from 'node:fs';
import path from 'node:path';import os from 'node:os';import {fileURLToPath} from 'node:url';
import {createTypedFixtureQa,QA_ORIGIN,diagnosticLabel} from '../../../../web/labs/typed-fixture-qa/contract.mjs';
const here=fileURLToPath(new URL('.',import.meta.url)),source=path.dirname(here),ORIGIN='https://fictional.invalid',UID='fictional_google_qa_subject_01';
const records=JSON.parse(readFileSync(path.join(source,'clef-final-eval-20261227.json'),'utf8')).cases.filter(c=>[1,2,7,8].includes(c.fixture));
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048}),pem=publicKey.export({type:'spki',format:'pem'});
const token=(over={})=>{const t=Math.floor(Date.now()/1000),h=Buffer.from(JSON.stringify({alg:'RS256',kid:'fictional'})).toString('base64url'),p=Buffer.from(JSON.stringify({iss:'https://securetoken.google.com/cvlineo-staging',aud:'cvlineo-staging',sub:UID,exp:t+3600,iat:t,auth_time:t,firebase:{sign_in_provider:'google.com'},...over})).toString('base64url');return h+'.'+p+'.'+sign('RSA-SHA256',Buffer.from(h+'.'+p),privateKey).toString('base64url');};
const SHA='ac232b0b1582fe605694e61684f45be559e91f16dfb9814ee16b366119fd820c';
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
function fixtureRuntime({armed=true,delay=false,wrongModel=false}={}){
 const root=mkdtempSync(path.join(os.tmpdir(),'cvlineo-hosted-replay-'));
 assert.equal(sha(path.join(here,'snapshot/qa-core.mjs')),SHA);
 mkdirSync(path.join(root,'hosted-lab'));
 for(const p of ['qa-core.mjs','hosted-lab/fixture-data.mjs'])copyFileSync(path.join(here,'snapshot',p),path.join(root,p));
 for(const p of ['firebase-stage.mjs','cover-selection.mjs','clef-choice.mjs'])copyFileSync(path.join(source,p),path.join(root,p));
 const evidence=records.map(c=>({input:c.input,response:{model:c.response.model,answers:c.response.answers,usage:c.response.usage}}));
 writeFileSync(path.join(root,'local-entry.mjs'),`import {createEntry,createObject} from './qa-core.mjs';const sleep=ms=>new Promise(r=>setTimeout(r,ms));const evidence=${JSON.stringify(evidence)};export const FixtureQuota=createObject({lookupKey:async()=>{${delay?'await sleep(4800);':''}return ${JSON.stringify(pem)};},provider:async(_,request)=>{${delay?'await sleep(11000);':''}const rec=evidence.find(x=>JSON.stringify(x.input)===JSON.stringify(request.state));if(!rec)throw Error('UNRECOGNIZED_SYNTHETIC_FACTS');return ${wrongModel?"{...rec.response,model:'unverified-model'}":"rec.response"};}});export default createEntry();`);
 const modules=['local-entry.mjs','qa-core.mjs','firebase-stage.mjs','cover-selection.mjs','clef-choice.mjs','hosted-lab/fixture-data.mjs'].map(p=>({type:'ESModule',path:path.join(root,p)}));
 const now=Date.now(),m=new Miniflare({...convertV4MiniflareOptions({compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat'],modulesRoot:root,modules,bindings:{QA_UID:UID,QA_ORIGIN,QA_ARMED:armed?'true':'false',QA_CHECKED_AT:String(now-1000),QA_UNTIL:String(now+300000)},durableObjects:{QA_LEDGER:{className:'FixtureQuota',useSQLite:true}},host:'127.0.0.1',port:0}),telemetry:{enabled:false},enableDevRegistry:false});
 let n=0;const actual=[];function client({claims={},authFailure=false,transportFailure=false,wrongOrigin=false}={}){let session={uid:UID,epoch:1,getToken:async()=>{if(authFailure)throw Error('PRIVATE OMITTED');return token(claims)}};
  return createTypedFixtureQa({approvedOrigin:ORIGIN,pageOrigin:QA_ORIGIN,getSession:()=>session,newId:()=>`fictional_request_${(++n).toString().padStart(5,'0')}`,fetchImpl:async(url,opts)=>{
   if(transportFailure)throw Error('PRIVATE OMITTED');const origin=wrongOrigin?'https://wrong.invalid':QA_ORIGIN;
   const pre=await m.dispatchFetch(url,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'}});
   if(pre.status!==204||pre.headers.get('access-control-allow-origin')!==QA_ORIGIN)throw Error('CORS');
   const req=m.dispatchFetch(url,{method:opts.method,headers:{...opts.headers,Origin:origin},body:opts.body});const done=req.then(r=>({status:r.status,clone:r.clone()}));actual.push(done);
   // Browser abort rejects locally; deliberately do not cancel server execution. Admission may be consumed even after timeout.
   const response=await Promise.race([req,new Promise((_,reject)=>{if(opts.signal.aborted)reject(Error('ABORTED'));else opts.signal.addEventListener('abort',()=>reject(Error('ABORTED')),{once:true});})]);
   assert.equal(response.headers.get('access-control-allow-origin'),QA_ORIGIN);return response;
  }});}
 return {m,client,actual,async close(){await Promise.allSettled(actual);await m.dispose();rmSync(root,{recursive:true,force:true});}};
}
const expect=(r,status,code)=>assert.equal(diagnosticLabel(r),`HTTP ${status} · ${code}`);
const t=async(name,opts,fn)=>test(name,async()=>{const x=fixtureRuntime(opts);try{await fn(x)}finally{await x.close()}});
t('exact disarmed and authentic-shape synthetic proof', {armed:false},async x=>{expect(await x.client().preview('final-2',true),503,'QA_DISARMED');expect(await x.client({claims:{sub:'fictional_other_account_02'}}).preview('final-2',true),401,'ACCESS_DENIED');});
t('actual recorded final-2 rejection traverses Worker, SQLite DO, CORS and browser parser; no ACK or retry',{},async x=>{const c=x.client(),r=await c.preview('final-2',true);expect(r,422,'UNCERTAIN_CHOICE');assert.equal(c.state().attempts,1);assert.equal(c.state().pending,false);assert.equal((await c.ackDisplayed(true)).reason,'PREVIEW_NOT_DISPLAYED');assert.equal((await c.preview('final-2',true)).reason,'REQUEST_BLOCKED');expect(await x.client().preview('final-2',true),409,'QA_CAP_OR_ALREADY_ATTEMPTED');const pass=await c.preview('final-1',true);assert.equal(pass.ok,true);assert.ok(pass.proposed.includes('لا أوافق على المدفوعات'));assert.equal((await c.ackDisplayed(true)).ok,true);expect(await c.preview('final-8',true),422,'UNCERTAIN_CHOICE');expect(await x.client().preview('final-7',true),409,'QA_CAP_OR_ALREADY_ATTEMPTED');});
t('unknown provider route latches server admissions; no ACK and no second fixture', {wrongModel:true},async x=>{expect(await x.client().preview('final-1',true),503,'PROVIDER_UNVERIFIED');expect(await x.client().preview('final-7',true),409,'QA_CAP_OR_ALREADY_ATTEMPTED');});
t('status diagnosis excludes token, stale auth, and CORS transport failures',{},async x=>{const now=Math.floor(Date.now()/1000);expect(await x.client({claims:{auth_time:now-601}}).preview('final-1',true),401,'ACCESS_DENIED');assert.equal((await x.client({authFailure:true}).preview('final-1',true)).reason,'TOKEN_UNAVAILABLE');assert.equal((await x.client({wrongOrigin:true}).preview('final-1',true)).reason,'TRANSPORT_UNCONFIRMED');assert.equal((await x.client({transportFailure:true}).preview('final-1',true)).reason,'TRANSPORT_UNCONFIRMED');});
t('cold-auth 4.8s + provider 11s: coherent client deadline, no duplicate admission',{delay:true},async x=>{const c=x.client(),started=Date.now(),r=await c.preview('final-1',true),elapsed=Date.now()-started;console.log('delayed client result',diagnosticLabel(r),r.ok,'elapsedMs',elapsed);if(process.env.EXPECT_BASELINE_TIMEOUT==='true'){assert.equal(r.reason,'TIMEOUT_UNCONFIRMED');assert.equal(c.state().pending,false);await Promise.all(x.actual);expect(await x.client().preview('final-1',true),409,'QA_CAP_OR_ALREADY_ATTEMPTED');}else{assert.equal(r.ok,true);assert.ok(elapsed>=15000);assert.equal((await c.ackDisplayed(true)).ok,true);expect(await x.client().preview('final-1',true),409,'QA_CAP_OR_ALREADY_ATTEMPTED');}});
