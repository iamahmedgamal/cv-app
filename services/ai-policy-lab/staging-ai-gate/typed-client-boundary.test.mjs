import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {createTypedStagingHandler,TYPED_MODE,TYPED_CONSENT} from './clef-staging-bridge.mjs';
import {createCoverAiClient} from '../../../web/src/cover-ai-client.js';

// A test-only typed preview must never be treated as a genuine user AI feature.
test('typed route remains unreachable from default public Worker and unconfigured loopback handler',async()=>{
 const req=new Request('https://example.invalid/v1/staging/ai/typed/preview',{method:'POST'});
 const publicResult=await worker.fetch(req,{CV_TYPED_FIXTURE_ENABLED:'true'});
 assert.equal(publicResult.status,503);
 const local=await createTypedStagingHandler()(new Request('http://127.0.0.1/v1/staging/ai/typed/preview',{method:'POST'}));
 assert.equal(local.status,503);
 assert.equal((await local.json()).creditState,'unchanged');
 assert.equal(TYPED_CONSENT,'cvlineo-staging-typed-fixture-v1');
});
test('typed fixture envelope and stripped legacy-shaped variant cannot populate legacy real preview or ACK',async()=>{
 const facts={summary:'I helped prepare 3 reports.'},selection={facts,selections:[{kind:'summary',text:facts.summary}],jobExcerpt:'Reporting role',locale:'en',consent:true,fictionalOnly:true};
 const legacyShape={ok:true,mode:TYPED_MODE,proposed:facts.summary,evidence:[facts.summary],missingInfo:[],receipt:'a'.repeat(32),expiresAt:120000,trialState:'pending_delivery_ack',autoApply:false,requiresUserReview:true};
 const typed={ok:true,mode:TYPED_MODE,fixtureOnly:true,proposed:facts.summary,evidence:[{id:'F1',text:facts.summary}],targetRequirements:[],allConfirmedFacts:[{id:'F1',text:facts.summary,required:true}],omittedOptionalFacts:[],preserveExistingFacts:true,autoApply:false,requiresUserReview:true,receipt:'a'.repeat(32),expiresAt:120000,trialState:'pending_delivery_ack'};
 for(const response of [typed,legacyShape]){
  const calls=[];
  const c=createCoverAiClient({transport:{verifiedCapability:()=>true,post:async path=>{calls.push(path);return response;}},getSession:()=>({target:'staging',uid:'fictional',epoch:1,cvId:'cv1',revision:'r1',getToken:async()=>'fixture'}),newId:()=> 'fixture-client-boundary-1',now:()=>0});
  assert.equal((await c.preview(selection)).ok,false);
  assert.equal((await c.acknowledgeDisplayed(true)).ok,false);
  assert.deepEqual(calls,['/v1/staging/ai/preview']);
 }
});
test('product client is not wired to typed fixtures or provider, free local draft remains',async()=>{
 const app=await readFile(new URL('../../../web/src/app.js',import.meta.url),'utf8');
 const cover=await readFile(new URL('../../../web/src/coverview.js',import.meta.url),'utf8');
 assert.ok(!app.includes('aiCoverClient')&&!app.includes('typed/preview')&&!cover.includes('typed/preview'));
 const draft=await readFile(new URL('../../../web/src/cover-draft-review.js',import.meta.url),'utf8');
 assert.ok(cover.includes('prepareLocalCoverPreview')&&cover.includes('acceptLocalCoverPreview')&&cover.includes('cover-generate')&&draft.includes('buildReviewedCoverLetter'));
 assert.equal(createCoverAiClient().available(),false);
});
