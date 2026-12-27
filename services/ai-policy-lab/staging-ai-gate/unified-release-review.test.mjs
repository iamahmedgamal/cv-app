import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
import {prepareCoverSelection,renderSelectionPreview} from './cover-selection.mjs';
import {createCoverAiClient} from '../../../web/src/cover-ai-client.js';
const here=new URL('.',import.meta.url);
test('current product never constructs a live AI client; public Worker always denied',async()=>{
 const app=await readFile(new URL('../../../web/src/app.js',here),'utf8');
 const cover=await readFile(new URL('../../../web/src/coverview.js',here),'utf8');
 assert.ok(!app.includes('aiCoverClient')&&!app.includes('staging-ai-gate')&&!app.includes('/v1/staging/ai/'));
 assert.ok(cover.includes('client:ctx.aiCoverClient'));
 assert.equal(createCoverAiClient().available(),false);
 const r=worker.fetch(new Request('https://example.invalid/v1/staging/ai/preview',{method:'POST'}),{AI_ENABLED:'true',QA_ENABLED:'true'});
 assert.equal(r.status,503);assert.equal((await r.json()).autoApply,false);
});
test('selection-only fixture preserves whole facts and cannot be consumed as genuine text preview',async()=>{
 const fact='I helped prepare 3 reports; I did not lead the team.';
 const f={locale:'en',revision:'synthetic-rev',visibleFacts:{summary:fact,example:''},reviewedRequirements:['reporting'],selectedRequirements:['reporting'],confirmed:true,fixtureOnly:true};
 assert.equal(prepareCoverSelection({...f,selections:[{kind:'summary',text:'I helped prepare 3 reports',required:true}]}).ok,false);
 const p=prepareCoverSelection({...f,selections:[{kind:'summary',text:fact,required:true}]});assert.equal(p.ok,true);
 const selected=renderSelectionPreview(p.plan,'{"fact_ids":["F1"],"requirement_ids":["R1"]}',f.revision);
 assert.equal(selected.mode,'selection-contract-fixture');assert.ok(selected.proposed.includes(fact));assert.equal(selected.creditState,'unchanged');
 const calls=[];const client=createCoverAiClient({
  transport:{verifiedCapability:()=>true,post:async(path)=>{calls.push(path);return selected;}},
  getSession:()=>({target:'staging',uid:'synthetic',epoch:1,cvId:'cv1',revision:'r1',getToken:async()=>'fixture-only'}),newId:()=> 'synthetic-id-123456789'
 });
 const r=await client.preview({facts:{summary:fact},selections:[{kind:'summary',text:fact}],jobExcerpt:'reporting',locale:'en',consent:true,fictionalOnly:true});
 assert.equal(r.ok,false);assert.equal((await client.acknowledgeDisplayed(true)).ok,false);assert.deepEqual(calls,['/v1/staging/ai/preview']);
});
test('six GLM transport successes do not pass the strict quality gate',async()=>{
 const s=JSON.parse(await readFile(new URL('./glm-smoke-20261227.json',here),'utf8'));
 assert.equal(s.rows.length,6);
 assert.equal(s.rows.filter(x=>x.httpStatus===200&&x.returnedModel===s.requestedModel).length,6);
 assert.equal(s.rows.filter(x=>x.strictPass===true).length,0);
 assert.equal(s.rows.filter(x=>x.manualFactPreserving===true).length,3);
 assert.equal(s.rows.filter(x=>x.manualUsefulFaithfulOutput===true).length,1);
 assert.equal(s.rows.filter(x=>x.action==='cover_letter'&&x.strictPass===true).length,0);
 assert.equal(s.finalDenyAll,true);assert.equal(s.productionUrlEnabled,false);assert.equal(s.previewUrlsEnabled,false);assert.equal(s.customRoutes,0);
});
