// Shared pure consent/selection contract, no transport, provider, or storage.
// Product mode never uses fixtureOnly nor a full CV, and selected facts are ALL required.
import {prepareReviewedProductSelection,renderSelectionPreview} from './cover-selection.mjs';
export const PRODUCT_COVER_MODE='typed-product-cover-preview-v2';
export const PRODUCT_COVER_CONSENT='cvlineo-selected-whole-facts-v2';
export const PRODUCT_PATH='/v2/ai/cover';
export const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.slice().sort().join('|');
export const idValid=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(s);
export const fail=reason=>Object.freeze({ok:false,reason});
const chars=(s,n)=>typeof s==='string'&&s===s.trim()&&s.length>0&&[...s].length<=n;
const containsName=(name,text)=>typeof name==='string'&&name.trim().length>=3&&text.toLocaleLowerCase().includes(name.trim().toLocaleLowerCase());
export function planProductRequest(b){
 if(!exact(b,['idempotencyKey','locale','facts','requirements','consent','consentVersion'])||!idValid(b.idempotencyKey)||!['ar','en'].includes(b.locale)||b.consent!==true||b.consentVersion!==PRODUCT_COVER_CONSENT||!Array.isArray(b.facts)||b.facts.length<1||b.facts.length>2||!Array.isArray(b.requirements)||b.requirements.length<1||b.requirements.length>3)return fail('REVIEW_REQUIRED');
 const visibleFacts={summary:'',example:''},selections=[];
 for(const f of b.facts){
  if(!exact(f,['kind','text'])||!['summary','example'].includes(f.kind)||visibleFacts[f.kind]||!chars(f.text,360))return fail('VISIBLE_WHOLE_FACT_REQUIRED');
  visibleFacts[f.kind]=f.text;selections.push({...f,required:true});
 }
 if(b.facts.reduce((n,f)=>n+[...f.text].length,0)>520||b.requirements.some(r=>!chars(r,120))||b.requirements.reduce((n,r)=>n+[...r].length,0)>260)return fail('REDACTION_REQUIRED');
 // Server validates bounded shape/PII and user consent; it does not claim to prove
 // actual CV provenance. The product UI checks source equality locally.
 return prepareReviewedProductSelection({locale:b.locale,revision:b.idempotencyKey,visibleFacts,reviewedRequirements:b.requirements,selections,selectedRequirements:b.requirements,confirmed:true,productReview:true});
}
export function prepareProductRequest({facts,selections,requirements,locale,consent,idempotencyKey}={}){
 if(consent!==true||!Array.isArray(selections)||!Array.isArray(requirements))return fail('REVIEW_REQUIRED');
 for(const f of selections){if(!exact(f,['kind','text'])||!['summary','example'].includes(f.kind)||typeof facts?.[f.kind]!=='string'||f.text!==facts[f.kind])return fail('VISIBLE_WHOLE_FACT_REQUIRED');}
 if([...selections.map(x=>x.text),...requirements].some(x=>typeof x!=='string'||containsName(facts?.name,x)))return fail('REDACTION_REQUIRED');
 const request={idempotencyKey,locale,facts:selections.map(x=>Object.freeze({...x})),requirements:[...requirements],consent:true,consentVersion:PRODUCT_COVER_CONSENT};
 const p=planProductRequest(request);return p.ok?Object.freeze({ok:true,request:Object.freeze({...request,facts:Object.freeze(request.facts),requirements:Object.freeze(request.requirements)}),plan:p.plan}):p;
}
export function validProductPreview(plan,v,now){
 if(!exact(v,['ok','mode','proposed','evidence','targetRequirements','receipt','expiresAt','trialState','requiresUserReview','autoApply'])||v.ok!==true||v.mode!==PRODUCT_COVER_MODE||v.autoApply!==false||v.requiresUserReview!==true||v.trialState!=='pending_delivery_ack'||typeof v.receipt!=='string'||!/^[A-Za-z0-9_-]{32,43}$/.test(v.receipt)||!Number.isSafeInteger(v.expiresAt)||v.expiresAt<=now||v.expiresAt>now+120000||!Array.isArray(v.evidence)||!Array.isArray(v.targetRequirements)||v.targetRequirements.length!==1)return false;
 const p=renderSelectionPreview(plan,JSON.stringify({fact_ids:plan.facts.map(f=>f.id),requirement_ids:v.targetRequirements.map(r=>r?.id)}),plan.revision);
 return p.ok&&JSON.stringify(p.evidence)===JSON.stringify(v.evidence)&&JSON.stringify(p.targetRequirements)===JSON.stringify(v.targetRequirements)&&p.proposed===v.proposed;
}
