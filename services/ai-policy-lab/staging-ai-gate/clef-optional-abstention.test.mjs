import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {prepareCoverSelection,renderSelectionPreview} from './cover-selection.mjs';
import {renderClefChoice} from './clef-choice.mjs';
import {prepareOfflineAbstentionReview,replayWithReviewedOptionalAbstention} from './clef-optional-abstention.mjs';
const ev=JSON.parse(fs.readFileSync(new URL('./clef-final-eval-20261227.json',import.meta.url),'utf8'));
const prepare=(fixture,input=fixture.input,revision='final-'+fixture.fixture)=>{
 const f=input,kinds=['summary','example'];
 return prepareCoverSelection({locale:f.locale,revision,visibleFacts:{summary:f.facts[0].text,example:f.facts[1].text},reviewedRequirements:f.requirements.map(r=>r.text),selections:f.facts.map((x,i)=>({kind:kinds[i],text:x.text,required:x.required})),selectedRequirements:f.requirements.map(r=>r.text),confirmed:true,fixtureOnly:true});
};
const saved=fixture=>{const {http,fixture:id,...r}=fixture.response;return r;};
const f2=ev.cases.find(c=>c.fixture===2);
function verify(plan,result,expectedIds,target){
 assert.equal(result.ok,true); assert.equal(result.autoApply,false);assert.equal(result.requiresUserReview,true);assert.equal(result.creditState,'unchanged');assert.equal(result.preserveExistingFacts,true);
 assert.deepEqual(result.allConfirmedFacts,plan.facts);
 const expected=plan.facts.filter(f=>expectedIds.includes(f.id));
 assert.deepEqual(result.evidence,expected.map(({id,text})=>({id,text})));
 assert.deepEqual(result.omittedOptionalFacts,plan.facts.filter(f=>!f.required&&!expectedIds.includes(f.id)));
 assert.deepEqual(result.targetRequirements,plan.requirements.filter(r=>r.id===target));
 const reference=renderSelectionPreview(plan,JSON.stringify({fact_ids:expectedIds,requirement_ids:[target]}),plan.revision);
 assert.equal(result.proposed,reference.proposed);
 for(const row of plan.facts.filter(f=>f.required))assert.ok(result.proposed.includes(row.text));
 for(const row of result.omittedOptionalFacts)assert.ok(!result.proposed.includes(row.text));
}
test('saved ten actual provider responses offline: six prior renders, two explicit optional abstentions, two no-supported-requirement refusals; two adversarial preflights remain blocked',()=>{
 let strict=0,render=0,fallback=0,abstained=0,preflight=0;
 for(const c of ev.cases){
  const p=prepare(c);
  if(!c.response){assert.equal(p.ok,false);assert.equal(p.creditState,'unchanged');preflight++;continue;}
  assert.equal(p.ok,true);const plan=p.plan,r=saved(c),w=prepareOfflineAbstentionReview(plan,plan.revision);
  const baseline=renderClefChoice(plan,r,plan.revision),result=replayWithReviewedOptionalAbstention(plan,r,plan.revision,w);
  if(baseline.ok){strict++;assert.deepEqual(result,baseline);verify(plan,result,plan.facts.filter(f=>f.required||f.id===c.gold.optional).map(f=>f.id),c.gold.requirement);render++;}
  else if(result.ok){
   assert.equal(baseline.reason,'UNCERTAIN_CHOICE');assert.ok(w);assert.equal(result.mode,'offline-reviewed-optional-abstention-fixture');assert.equal(result.optionalDecision,'ABSTAIN_UNCERTAIN_OPTIONAL');
   verify(plan,result,plan.facts.filter(f=>f.required).map(f=>f.id),c.gold.requirement);render++;abstained++;
  }else{assert.deepEqual(result,baseline);assert.equal(result.reason,'NO_SUPPORTED_REQUIREMENT');assert.equal(result.autoApply,false);fallback++;}
 }
 assert.deepEqual({strict,render,abstained,fallback,preflight},{strict:6,render:8,abstained:2,fallback:2,preflight:2});
});
test('default stays strict and old typed route remains unchanged: no proof or forged witness cannot abstain',()=>{
 const {plan}=prepare(f2),r=saved(f2);
 for(const witness of [undefined,null,{},Object.freeze({})]){
  const result=replayWithReviewedOptionalAbstention(plan,r,plan.revision,witness);assert.equal(result.ok,false);assert.equal(result.reason,'UNCERTAIN_CHOICE');
 }
 assert.equal(renderClefChoice(plan,r,plan.revision).reason,'UNCERTAIN_CHOICE');
});
test('independently reviewed exact whole facts and target required: revised/negated/changed required facts or target and stale identity reject',()=>{
 const original=prepare(f2).plan,w=prepareOfflineAbstentionReview(original,original.revision);assert.ok(w);
 const changes=[
  x=>x.facts[1].text='لم أراجع الأرقام باستخدام إكسل',
  x=>x.facts[0].text='أعددت 5 تقارير شهرية',
  x=>x.facts[1].required=true,
  x=>x.requirements[0].text='قيادة فريق',
  x=>x.requirements.reverse(),
 ];
 for(const change of changes){
  const input=structuredClone(f2.input);change(input);const p=prepare(f2,input);assert.equal(p.ok,true);
  assert.equal(prepareOfflineAbstentionReview(p.plan,p.plan.revision),null);
  assert.equal(replayWithReviewedOptionalAbstention(p.plan,saved(f2),p.plan.revision,w).ok,false);
 }
 const fresh=prepare(f2).plan;assert.equal(replayWithReviewedOptionalAbstention(fresh,saved(f2),fresh.revision,w).ok,false);
 assert.equal(replayWithReviewedOptionalAbstention(original,saved(f2),'changed',w).reason,'REVIEW_STALE');
});
test('requirement uncertainty, wrong target or no supported relevance cannot be converted to optional abstention',()=>{
 const {plan}=prepare(f2),w=prepareOfflineAbstentionReview(plan,plan.revision);
 for(const requirement of [
  {type:'choice',choice:'R1',probabilities:{R1:.99,R2:.005,none:.005},confidence:.1},
  {type:'choice',choice:'R1',probabilities:{R1:.7,R2:.2,none:.1},confidence:.99},
  {type:'choice',choice:'R2',probabilities:{R1:.005,R2:.99,none:.005},confidence:.99},
  {type:'choice',choice:'none',probabilities:{R1:.005,R2:.005,none:.99},confidence:.99}
 ]){
  const r=structuredClone(saved(f2));r.answers.requirement=requirement;
  assert.equal(replayWithReviewedOptionalAbstention(plan,r,plan.revision,w).ok,false);
 }
});
test('malformed optional, unknown ID, malformed probabilities, wrong model or fabricated prose always rejects',()=>{
 const {plan}=prepare(f2),w=prepareOfflineAbstentionReview(plan,plan.revision);
 for(const mutate of [
  r=>r.answers.optional.choice='F9',
  r=>r.answers.optional.probabilities={F2:.5,skip:.8},
  r=>r.answers.optional.probabilities={F2:.3,skip:.7},
  r=>r.answers.optional.confidence=NaN,
  r=>r.answers.optional.explanation='Invented experience',
  r=>delete r.answers.optional,
  r=>r.model='other',
  r=>r.usage.output_tokens=1
 ]){
  const r=structuredClone(saved(f2));mutate(r);assert.equal(replayWithReviewedOptionalAbstention(plan,r,plan.revision,w).ok,false);
 }
});
test('offline abstention mode cannot be imported by hosted bridge, Worker, or product frontend',()=>{
 for(const path of ['./worker.mjs','./clef-staging-bridge.mjs','../../../web/src/app.js','../../../web/src/coverview.js','../../../web/labs/typed-fixture-qa/contract.mjs']){
  const code=fs.readFileSync(new URL(path,import.meta.url),'utf8');
  assert.ok(!code.includes('clef-optional-abstention')&&!code.includes('replayWithReviewedOptionalAbstention'));
 }
});
