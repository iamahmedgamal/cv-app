import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {prepareCoverSelection,buildSelectionPrompt,renderSelectionPreview} from './cover-selection.mjs';
const evidence=JSON.parse(fs.readFileSync(new URL('./glm-selection-smoke-20261227.json',import.meta.url),'utf8'));
test('real six synthetic provider responses: actual ID and usage preserved',()=>{
 assert.equal(evidence.results.length,6);
 assert.ok(evidence.results.every(x=>x.http===200&&x.model===evidence.model));
 assert.equal(evidence.results.reduce((sum,x)=>sum+x.usage.total_tokens,0),1132);
 assert.ok(Math.abs(evidence.results.reduce((sum,x)=>sum+x.usage.neurons,0)-14.26)<0.001);
});
test('replay exact immutable source contract: only case six renders; other cases fail closed',()=>{
 const outcomes=evidence.results.map(x=>{
  const revision='fixture-'+x.fixture;
  const kinds=['summary','example','overflow'];
  const selections=x.input.facts.map((f,i)=>({kind:kinds[i],text:f.text,required:f.required}));
  const reviewedRequirements=x.input.requirements.map(r=>r.text);
  const p=prepareCoverSelection({locale:x.input.locale,revision,visibleFacts:{summary:selections[0].text,example:selections[1].text},reviewedRequirements,selections,selectedRequirements:reviewedRequirements,confirmed:true,fixtureOnly:true});
  if(!p.ok){assert.equal(p.mode,'existing-local-fallback');return p.reason;}
  assert.ok(buildSelectionPrompt(p.plan,revision).ok);
  const result=renderSelectionPreview(p.plan,x.content,revision);
  if(!result.ok){assert.equal(result.mode,'existing-local-fallback');return result.reason;}
  assert.equal(result.mode,'selection-contract-fixture');assert.equal(result.autoApply,false);assert.equal(result.requiresUserReview,true);assert.equal(result.creditState,'unchanged');
  assert.deepEqual(result.evidence.map(f=>f.text),[x.input.facts[0].text]);
  assert.ok(result.proposed.includes(x.input.facts[0].text));
  assert.ok(result.proposed.includes('I would welcome the opportunity to discuss'));
  assert.ok(!result.proposed.includes(x.input.facts[1].text));
  return 'render';
 });
 assert.deepEqual(outcomes,['INVALID_SELECTION','INVALID_SELECTION','INVALID_SELECTION_RESULT','INVALID_SELECTION','INVALID_SELECTION','render']);
});
test('generic policy selection accepts two of six but cannot override source contract',()=>{
 const valid=evidence.results.map(x=>{
  if(x.finish_reason!=='stop')return false;
  let p;try{p=JSON.parse(x.content)}catch{return false}
  if(Object.keys(p).sort().join('|')!=='fact_ids|requirement_ids')return false;
  return ['fact_ids','requirement_ids'].every((key,i)=>Array.isArray(p[key])&&new Set(p[key]).size===p[key].length&&p[key].every(id=>x.input[i?'requirements':'facts'].some(q=>q.id===id)))&&p.fact_ids.length>0&&x.input.facts.filter(f=>f.required).every(f=>p.fact_ids.includes(f.id));
 });
 assert.deepEqual(valid,[false,false,false,false,true,true]);
});
