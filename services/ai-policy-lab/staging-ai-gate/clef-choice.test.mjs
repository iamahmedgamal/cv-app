import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {prepareCoverSelection} from './cover-selection.mjs';
import {buildClefChoiceRequest,renderClefChoice} from './clef-choice.mjs';
const ev=JSON.parse(fs.readFileSync(new URL('./clef-selection-smoke-20261227.json',import.meta.url),'utf8'));
const prep=i=>{
 const f=ev.cases[i].input,kinds=['summary','example'],revision='clef-'+i;
 const p=prepareCoverSelection({locale:f.locale,revision,visibleFacts:{summary:f.facts[0].text,example:f.facts[1].text},reviewedRequirements:f.requirements.map(x=>x.text),selections:f.facts.map((x,i)=>({kind:kinds[i],text:x.text,required:x.required})),selectedRequirements:f.requirements.map(x=>x.text),confirmed:true,fixtureOnly:true});
 assert.ok(p.ok);const {http,fixture,...response}=ev.cases[i].response;
 assert.equal(http,200); assert.equal(fixture,i+1);
 return {plan:p.plan,response,revision};
};
test('actual four Clef typed responses replay on exact two-fact immutable source contract',()=>{
 const accepted=ev.cases.map((entry,i)=>{
  const {plan,response,revision}=prep(i),request=buildClefChoiceRequest(plan,revision);
  assert.ok(request.ok);assert.deepEqual(request.request.state,entry.input);
  assert.equal(request.bindingModel,ev.modelBinding);
  assert.equal(request.request.questions.requirement.instructions,ev.requestInstructions.requirement);
  if(request.request.questions.optional)assert.equal(request.request.questions.optional.instructions,ev.requestInstructions.optional);
  const preview=renderClefChoice(plan,response,revision);
  if(!preview.ok){assert.equal(preview.mode,'existing-local-fallback');assert.equal(preview.preserveExistingFacts,true);return false;}
  assert.equal(preview.autoApply,false);assert.equal(preview.requiresUserReview,true);assert.equal(preview.creditState,'unchanged');
  assert.deepEqual(preview.evidence.map(f=>f.id),entry.expected.fact_ids);
  assert.deepEqual(preview.targetRequirements.map(r=>r.id),entry.expected.requirement_ids);
  assert.equal(preview.allConfirmedFacts.length,2);assert.ok(preview.preserveExistingFacts);
  for(const f of entry.input.facts.filter(x=>x.required))assert.ok(preview.proposed.includes(f.text));
  if(i===3){assert.equal(preview.omittedOptionalFacts[0].text,'Played chess at weekends');assert.ok(!preview.proposed.includes('Played chess'));}
  return true;
 });
 assert.deepEqual(accepted,[true,false,true,true]);
 assert.equal(ev.cases.reduce((sum,x)=>sum+x.response.usage.input_tokens,0),1198);
});
test('wrong model suffix/identity, unknown field, nonzero output, out-of-range usage, unknown ID, malformed probability reject',()=>{
 const {plan,response,revision}=prep(0);
 for(const mutate of [r=>r.model='clef-2-external',r=>r.unexpected=true,r=>r.usage.output_tokens=1,r=>r.usage.input_tokens=5000,r=>r.answers.requirement.choice='R9',r=>r.answers.requirement.probabilities.R1=2,r=>r.answers.requirement.probabilities.extra=0,r=>r.answers.requirement.confidence=NaN]){
  const r=structuredClone(response);mutate(r);const p=renderClefChoice(plan,r,revision);assert.equal(p.ok,false);assert.equal(p.preserveExistingFacts,true);assert.equal(p.creditState,'unchanged');
 }
});
test('mandatory negative facts cannot be omitted by model; none and low confidence fall back',()=>{
 const {plan,response,revision}=prep(0);
 const p=renderClefChoice(plan,response,revision);assert.deepEqual(p.evidence.map(e=>e.id),['F1','F2']);
 let r=structuredClone(response);r.answers.requirement={type:'choice',choice:'none',probabilities:{R1:0.001,R2:0.002,none:0.997},confidence:0.99};assert.equal(renderClefChoice(plan,r,revision).reason,'NO_SUPPORTED_REQUIREMENT');
 r=structuredClone(response);r.answers.requirement.confidence=0.1;assert.equal(renderClefChoice(plan,r,revision).reason,'UNCERTAIN_CHOICE');
 assert.equal(renderClefChoice(plan,response,'stale').reason,'REVIEW_STALE');
});
