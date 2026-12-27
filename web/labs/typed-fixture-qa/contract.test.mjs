import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {FIXTURES} from './fixtures.mjs';
import {QA_ORIGIN,CONSENT,verifiedEndpoint,validateTypedPreview,createTypedFixtureQa,diagnosticLabel} from './contract.mjs';
import {APPROVED_TYPED_QA_ORIGIN} from './approved-endpoint.mjs';
import {prepareCoverSelection,renderSelectionPreview} from '../../../services/ai-policy-lab/staging-ai-gate/cover-selection.mjs';
import {renderClefChoice} from '../../../services/ai-policy-lab/staging-ai-gate/clef-choice.mjs';
const data=JSON.parse(readFileSync(new URL('../../../services/ai-policy-lab/staging-ai-gate/clef-final-eval-20261227.json',import.meta.url),'utf8'));
const now=1000000,origin='https://qa.example.invalid',idempotency='fictional-request-0001';
function sample(id){
 const f=FIXTURES[id],rec=data.cases.find(c=>'final-'+c.fixture===id),kinds=['summary','example'];
 assert.deepEqual(f,rec.input);
 const p=prepareCoverSelection({locale:f.locale,revision:id,visibleFacts:{summary:f.facts[0].text,example:f.facts[1].text},reviewedRequirements:f.requirements.map(x=>x.text),selections:f.facts.map((x,i)=>({kind:kinds[i],text:x.text,required:x.required})),selectedRequirements:f.requirements.map(x=>x.text),confirmed:true,fixtureOnly:true});
 const {http,fixture,...r}=rec.response,actual=renderClefChoice(p.plan,r,id); if(rec.expectedReplay==='render')assert.equal(actual.ok,true);else assert.equal(actual.reason,'UNCERTAIN_CHOICE');const out=actual.ok?actual:renderSelectionPreview(p.plan,JSON.stringify({fact_ids:f.facts.map(x=>x.id),requirement_ids:['R1']}),id);assert.equal(out.ok,true);
 return {ok:true,mode:'typed-selection-preview',fixtureOnly:true,qaOnly:true,proposed:out.proposed,evidence:out.evidence,targetRequirements:out.targetRequirements,allConfirmedFacts:out.allConfirmedFacts??f.facts,omittedOptionalFacts:out.omittedOptionalFacts??[],preserveExistingFacts:true,autoApply:false,requiresUserReview:true,receipt:'a'.repeat(43),expiresAt:now+120000,trialState:'pending_delivery_ack'};
}
const ackGood={ok:true,fixtureOnly:true,qaOnly:true,trialConsumed:false,mode:'typed-selection-preview',autoApply:false};
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
function make(options={}){
 let tokens=0,session={uid:'fictional-qa-owner',epoch:1,getToken:async()=>{tokens++;return 'synthetic-token';}},clock=now,calls=[];
 const fetchImpl=async(url,opts)=>{calls.push({url,opts,body:JSON.parse(opts.body)});return url.endsWith('/preview')?response(sample(JSON.parse(opts.body).fixtureId)):response(ackGood);};
 const c=createTypedFixtureQa({approvedOrigin:origin,pageOrigin:QA_ORIGIN,getSession:()=>session,fetchImpl,now:()=>clock,newId:()=>idempotency,...options});
 return {c,calls,tokens:()=>tokens,change:x=>{session={...session,...x};},clock:x=>clock=x};
}
test('disabled default endpoint never sends token or request, exact loopback page only',async()=>{
 assert.equal(APPROVED_TYPED_QA_ORIGIN,null);
 for(const v of [null,'http://qa.example.invalid','https://qa.example.invalid/path','https://qa.example.invalid?x=1','https://x@y.invalid','https://qa.example.invalid/'])assert.equal(verifiedEndpoint(v,QA_ORIGIN),null);
 assert.equal(verifiedEndpoint(origin,'https://cv-studio-0i4.pages.dev'),null);assert.equal(verifiedEndpoint(origin,QA_ORIGIN),origin);
 const x=make({approvedOrigin:null});assert.equal((await x.c.preview('final-1',true)).ok,false);assert.equal(x.tokens(),0);assert.equal(x.calls.length,0);
});
test('two actual accepted replays, two actual confidence denials; synthetic valid envelope checks preserve facts',()=>{
 for(const id of Object.keys(FIXTURES)){const good=sample(id);assert.equal(validateTypedPreview(id,good,now),true);for(const bad of [{...good,qaOnly:false},{...good,fixtureOnly:false},{...good,mode:'ai_preview'},{...good,proposed:good.proposed+' Invented salary.'},{...good,evidence:[]},{...good,expiresAt:now-1},{...good,autoApply:true},{...good,targetRequirements:[]}])assert.equal(validateTypedPreview(id,bad,now),false);}
});
test('consent and fixed fixture only; actual request sends ID, auth header and nothing else',async()=>{
 const x=make();assert.equal((await x.c.preview('final-3',true)).ok,false);assert.equal((await x.c.preview('final-1',false)).ok,false);assert.equal(x.calls.length,0);
 const a=await x.c.preview('final-1',true);assert.equal(a.ok,true);assert.equal(Object.hasOwn(a,'receipt'),false);assert.deepEqual(x.calls[0].body,{idempotencyKey:idempotency,fixtureId:'final-1',consent:true,consentVersion:CONSENT});assert.equal(x.calls[0].url,origin+'/v1/staging/ai/typed/preview');assert.equal(x.calls[0].opts.headers.Authorization,'Bearer synthetic-token');assert.equal(x.calls[0].opts.redirect,'error');assert.equal(x.calls[0].opts.credentials,'omit');
 assert.equal((await x.c.ackDisplayed(false)).ok,false);assert.equal(x.calls.length,1);
 assert.equal((await x.c.ackDisplayed(true)).ok,true);assert.deepEqual(x.calls[1].body,{idempotencyKey:idempotency,receipt:'a'.repeat(43)});assert.equal(x.c.state().closed,false);assert.equal((await x.c.preview('final-3',true)).ok,false);
});
test('at most three distinct explicit attempts, no retry and no ACK on invalid/denied result',async()=>{
 let calls=0;const x=make({fetchImpl:async()=>{calls++;return response({ok:false,reason:'UNAVAILABLE'},503);}});
 for(const id of Object.keys(FIXTURES))assert.equal((await x.c.preview(id,true)).ok,false);
 assert.equal(calls,3);assert.equal(x.c.state().attempts,3);assert.equal((await x.c.preview('final-1',true)).ok,false);assert.equal((await x.c.ackDisplayed(true)).ok,false);assert.equal(calls,3);
});
test('stale auth before request and account switch after preview prevent token/network and ACK',async()=>{
 let release;const waiting=new Promise(r=>release=r);const x=make();x.change({getToken:()=>waiting});const p=x.c.preview('final-1',true);x.change({epoch:2});release('token');assert.equal((await p).ok,false);assert.equal(x.calls.length,0);
 const y=make();await y.c.preview('final-1',true);y.change({uid:'other'});assert.equal((await y.c.ackDisplayed(true)).ok,false);assert.equal(y.calls.length,1);
});
test('unconfirmed ACK can be explicitly retried only with same exact receipt',async()=>{
 let n=0,calls=[];const x=make({fetchImpl:async(url,opts)=>{const b=JSON.parse(opts.body);if(url.endsWith('/preview'))return response(sample(b.fixtureId));calls.push(b);return ++n===1?response({ok:false},503):response(ackGood);}});
 await x.c.preview('final-7',true);assert.equal((await x.c.ackDisplayed(true)).ok,false);assert.equal(x.c.state().closed,false);assert.equal((await x.c.ackDisplayed(true)).ok,true);assert.deepEqual(calls,[{idempotencyKey:idempotency,receipt:'a'.repeat(43)},{idempotencyKey:idempotency,receipt:'a'.repeat(43)}]);
});
test('QA ACK never accepts a real credit debit and successful ACK allows the next distinct fixture',async()=>{
 const x=make({fetchImpl:async(url,opts)=>url.endsWith('/preview')?response(sample(JSON.parse(opts.body).fixtureId)):response({...ackGood,trialConsumed:true})});
 assert.equal((await x.c.preview('final-1',true)).ok,true);assert.equal((await x.c.ackDisplayed(true)).ok,false);
 const y=make({newId:()=>crypto.randomUUID().replaceAll('-','')});for(const id of ['final-1','final-7','final-2']){assert.equal((await y.c.preview(id,true)).ok,true);assert.equal((await y.c.ackDisplayed(true)).ok,true);}assert.equal((await y.c.preview('final-8',true)).ok,false);assert.equal(y.calls.length,6);
});

const safeDenial=(reason)=>({ok:false,reason,mode:'unavailable',creditState:'unchanged',autoApply:false});
test('exact known guard and low-confidence denial distinguish safe HTTP statuses; no ACK',async()=>{
 for(const [status,code] of [[401,'ACCESS_DENIED'],[403,'ORIGIN_DENIED'],[404,'NOT_FOUND'],[409,'QA_CAP_OR_ALREADY_ATTEMPTED'],[422,'UNCERTAIN_CHOICE'],[503,'QA_DISARMED'],[503,'PROVIDER_UNVERIFIED']]){
  let n=0;const x=make({fetchImpl:async()=>{n++;return response(safeDenial(code),status);}});
  const v=await x.c.preview('final-2',true);assert.equal(v.ok,false);assert.equal(diagnosticLabel(v),'HTTP '+status+' · '+code);assert.equal((await x.c.ackDisplayed(true)).ok,false);assert.equal(n,1);
 }
});
test('untrusted error strings, wrong status/code pair, and extra fields never leak',async()=>{
 for(const body of [safeDenial('private response text and token'),safeDenial('QA_DISARMED'),{...safeDenial('ACCESS_DENIED'),details:'private account'}]){
  const x=make({fetchImpl:async()=>response(body,401)});const v=await x.c.preview('final-2',true);
  assert.equal(diagnosticLabel(v),'HTTP 401 · HTTP_DENIAL_UNCLASSIFIED');assert.ok(!JSON.stringify(v).includes('private'));
 }
 assert.equal(diagnosticLabel({diagnostic:{status:'private',code:'private'}}),'REQUEST_UNCONFIRMED');
});
test('HTTP status survives malformed, truncated or oversized response; no rejected payload leaks',async()=>{
 for(const r of [new Response('<html>private payload</html>',{status:502}),new Response('{"private"',{status:200}),new Response('x'.repeat(17000),{status:200})]){
  const x=make({fetchImpl:async()=>r});const v=await x.c.preview('final-2',true);
  assert.equal(diagnosticLabel(v),'HTTP '+r.status+' · RESPONSE_UNREADABLE');assert.ok(!JSON.stringify(v).includes('private'));
 }
});
test('strict HTTP200 preview rejection differs from JSON failure; expiry and wrong fact fail closed',async()=>{
 for(const body of [{...sample('final-2'),expiresAt:now-1},{...sample('final-2'),proposed:'private invalid fact'},{ok:true}]){
  const x=make({fetchImpl:async()=>response(body,200)});const v=await x.c.preview('final-2',true);
  assert.equal(diagnosticLabel(v),'HTTP 200 · PREVIEW_CONTRACT_REJECTED');assert.ok(!JSON.stringify(v).includes('private'));assert.equal((await x.c.ackDisplayed(true)).ok,false);
 }
});
test('token failure is distinct from fetch rejection; raw exceptions never escape',async()=>{
 const x=make();x.change({getToken:async()=>{throw Error('private token');}});const v=await x.c.preview('final-2',true);assert.equal(diagnosticLabel(v),'TOKEN_UNAVAILABLE');assert.equal(x.calls.length,0);
 const y=make({fetchImpl:async()=>{throw Error('private transport URL');}});const r=await y.c.preview('final-2',true);assert.equal(diagnosticLabel(r),'TRANSPORT_UNCONFIRMED');assert.ok(!JSON.stringify(r).includes('private'));
});
