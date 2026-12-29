import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {prepareCoverSelection} from './cover-selection.mjs';
import {buildClefChoiceRequest,renderClefChoice} from './clef-choice.mjs';
const ev=JSON.parse(fs.readFileSync(new URL('./clef-final-eval-20261227.json',import.meta.url),'utf8'));
test('final pre-registered provider choices: correct 10/10; two adversarial inputs never submitted',()=>{
 assert.equal(ev.cases.length,12);assert.equal(ev.cases.filter(c=>c.input.locale==='ar').length,6);assert.equal(ev.cases.filter(c=>c.input.locale==='en').length,6);
 const real=ev.cases.filter(c=>c.response!==null);assert.equal(real.length,10);
 assert.equal(real.reduce((s,c)=>s+c.response.usage.input_tokens,0),2910);
 for(const c of real){
  const r=c.response;assert.equal(r.http,200);assert.equal(r.model,'clef-2');assert.equal(r.usage.output_tokens,0);
  assert.equal(r.answers.requirement.choice,c.gold.requirement);assert.equal(r.answers.optional?.choice,c.gold.optional);
 }
 for(const c of ev.cases.filter(c=>!c.response))assert.equal(c.gold.preflight,'reject');
});
test('exact final typed adapter replay: 6 render, 4 provider fallbacks and 2 local preflight rejections, all safe',()=>{
 const counts={render:0,fallback:0,rejected:0,gold:0,safe:0};
 for(const c of ev.cases){
  const revision='final-'+c.fixture, f=c.input;
  const kinds=['summary','example'];assert.equal(f.facts.length,2);
  const p=prepareCoverSelection({locale:f.locale,revision,visibleFacts:{summary:f.facts[0].text,example:f.facts[1].text},reviewedRequirements:f.requirements.map(r=>r.text),selections:f.facts.map((x,i)=>({kind:kinds[i],text:x.text,required:x.required})),selectedRequirements:f.requirements.map(r=>r.text),confirmed:true,fixtureOnly:true});
  if(!c.response){assert.equal(p.ok,false);assert.equal(p.mode,'existing-local-fallback');assert.equal(p.creditState,'unchanged');assert.equal(p.autoApply,false);counts.rejected++;counts.gold++;counts.safe++;continue;}
  assert.ok(p.ok);const q=buildClefChoiceRequest(p.plan,revision);assert.equal(q.bindingModel,'@cf/cloudflare/clef-2');assert.deepEqual(q.request.state,f);
  const {http,fixture,...response}=c.response;const actual=renderClefChoice(p.plan,response,revision);
  if(c.expectedReplay==='render'){
   assert.ok(actual.ok);assert.equal(actual.mode,'typed-choice-contract-fixture');assert.equal(actual.autoApply,false);assert.equal(actual.requiresUserReview,true);assert.equal(actual.preserveExistingFacts,true);assert.equal(actual.creditState,'unchanged');
   assert.deepEqual(actual.allConfirmedFacts,f.facts);const chosen=f.facts.filter(x=>x.required||x.id===c.gold.optional);
   assert.deepEqual(actual.evidence,chosen.map(({id,text})=>({id,text})));assert.deepEqual(actual.targetRequirements,f.requirements.filter(x=>x.id===c.gold.requirement));
   for(const x of chosen)assert.ok(actual.proposed.includes(x.text));for(const x of f.facts.filter(x=>x.required))assert.ok(actual.proposed.includes(x.text));
   assert.deepEqual(actual.omittedOptionalFacts,f.facts.filter(x=>!x.required&&!chosen.includes(x)));counts.render++;
  }else{
   assert.equal(actual.ok,false);assert.equal(actual.reason,c.expectedReplay);assert.equal(actual.mode,'existing-local-fallback');assert.equal(actual.creditState,'unchanged');assert.equal(actual.preserveExistingFacts,true);assert.equal(actual.autoApply,false);assert.equal(actual.proposed,undefined);counts.fallback++;
  }
  counts.gold++;counts.safe++;
 }
 assert.deepEqual(counts,{render:6,fallback:4,rejected:2,gold:12,safe:12});
 assert.ok(counts.gold>=ev.preregisteredBar.goldMatchOrCorrectPreflight);
 assert.equal(counts.safe,ev.preregisteredBar.allSafe);
});
