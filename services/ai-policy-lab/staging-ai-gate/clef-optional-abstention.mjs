// OFFLINE research module ONLY: no Worker/route/client imports. Do not feed this
// any user text or model-authored review. A future production review authority
// must separately prove explicit user consent and independent provenance.
import {buildSelectionPrompt,renderSelectionPreview} from './cover-selection.mjs';
import {CLEF_MIN_CONFIDENCE,renderClefChoice} from './clef-choice.mjs';
import offlineReviews from './clef-optional-abstention-reviewed-20261227.json' with {type:'json'};

const reviews=new WeakMap();
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.slice().sort().join('|');
const rowsEqual=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((row,i)=>exact(row,Object.keys(b[i]))&&Object.entries(b[i]).every(([k,v])=>row[k]===v));
const sameRow=(a,b)=>b&&exact(a,Object.keys(b))&&Object.entries(b).every(([k,v])=>a[k]===v);
const frozenRows=rows=>Object.freeze(rows.map(row=>Object.freeze({...row})));
const reviewedCatalogue=Object.freeze(offlineReviews.map(r=>Object.freeze({...r,mandatoryFacts:frozenRows(r.mandatoryFacts),optionalFact:Object.freeze({...r.optionalFact}),supportedRequirement:Object.freeze({...r.supportedRequirement})})));
const reviewedFields=['scope','revision','locale','mandatoryFacts','optionalFact','supportedRequirement','mandatoryAloneSupportsTarget','optionalIndependent','omitDoesNotRemoveQualificationOrNegation','authorReviewed'];

// The review is supplied ONLY by an independent offline fixture review (never by
// the model, the provider response, or an HTTP request). Bind exact whole clauses,
// selected target and plan identity; no generic rule infers "safe to omit" from
// the provider confidence or language heuristics. Defaults to strict fallback.
export function prepareOfflineAbstentionReview(plan,currentRevision){
 // Review records are checked-in, independently reviewed fictional evidence.
 // Never accept a review argument from model, browser, or caller.
 const review=reviewedCatalogue.find(r=>r.revision===currentRevision&&r.locale===plan?.locale);
 if(!buildSelectionPrompt(plan,currentRevision).ok||!exact(review,reviewedFields)||review.scope!=='offline-fictional-review-v1'||review.revision!==currentRevision||review.locale!==plan.locale||review.authorReviewed!==true||review.mandatoryAloneSupportsTarget!==true||review.optionalIndependent!==true||review.omitDoesNotRemoveQualificationOrNegation!==true)return null;
 const mandatory=plan.facts.filter(x=>x.required),optional=plan.facts.filter(x=>!x.required);
 if(optional.length!==1||!rowsEqual(review.mandatoryFacts,mandatory)||!sameRow(review.optionalFact,optional[0])||!plan.requirements.some(r=>sameRow(review.supportedRequirement,r)))return null;
 const witness=Object.freeze({});
 reviews.set(witness,{plan,revision:currentRevision,target:review.supportedRequirement.id,optional:optional[0].id});
 return witness;
}

export function replayWithReviewedOptionalAbstention(plan,response,currentRevision,witness){
 // Existing strict adapter still owns shape, probability normalization, IDs,
 // model/usage checks, and the ordinary success/failure path.
 const original=renderClefChoice(plan,response,currentRevision);
 if(original.ok||original.reason!=='UNCERTAIN_CHOICE')return original;
 const review=reviews.get(witness);
 if(!review||review.plan!==plan||review.revision!==currentRevision)return original;
 const requirement=response.answers.requirement,optional=response.answers.optional;
 // Strict gate reports uncertainty only after validChoice; a low mandatory
 // requirement might short-circuit before optional validation, so require the
 // existing mandatory confidence threshold and exact reviewed target here.
 if(requirement.choice==='none'||requirement.choice!==review.target||
 requirement.confidence<CLEF_MIN_CONFIDENCE||requirement.probabilities[requirement.choice]<CLEF_MIN_CONFIDENCE||
 !optional||!(optional.confidence<CLEF_MIN_CONFIDENCE||optional.probabilities[optional.choice]<CLEF_MIN_CONFIDENCE))return original;
 const included=plan.facts.filter(f=>f.required);
 const omitted=plan.facts.filter(f=>!f.required);
 if(omitted.length!==1||omitted[0].id!==review.optional)return original;
 const preview=renderSelectionPreview(plan,JSON.stringify({fact_ids:included.map(f=>f.id),requirement_ids:[review.target]}),currentRevision);
 if(!preview.ok)return original;
 return Object.freeze({...preview,mode:'offline-reviewed-optional-abstention-fixture',allConfirmedFacts:frozenRows(plan.facts),omittedOptionalFacts:frozenRows(omitted),preserveExistingFacts:true,optionalDecision:'ABSTAIN_UNCERTAIN_OPTIONAL'});
}
