import {FIXTURES} from './fixtures.mjs';
import {prepareCoverSelection,renderSelectionPreview} from '../../../services/ai-policy-lab/staging-ai-gate/cover-selection.mjs';
export const QA_ORIGIN='http://127.0.0.1:4173';
export const CONSENT='cvlineo-staging-typed-fixture-v1';
const MODE='typed-selection-preview',ids=Object.freeze(Object.keys(FIXTURES));
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.slice().sort().join('|');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Never expose exception messages, URLs, response bodies, tokens, receipts or input.
const DENIAL_CODES=Object.freeze({
 400:['INVALID_REQUEST','INVALID_FIXTURE'],
 401:['ACCESS_DENIED'],403:['ORIGIN_DENIED'],404:['NOT_FOUND'],
 409:['QA_CAP_OR_ALREADY_ATTEMPTED','ACK_NOT_FOUND'],
 422:['UNCERTAIN_CHOICE','INVALID_TYPED_CHOICE','INVALID_TYPED_RESPONSE','NO_REQUIREMENTS','NO_SUPPORTED_REQUIREMENT','REVIEW_STALE','INVALID_SELECTION','INVALID_SELECTION_RESULT','REQUIRED_FACT_MISSING','REVIEW_REQUIRED','VISIBLE_REVIEW_REQUIRED','VISIBLE_WHOLE_FACT_REQUIRED'],
 503:['QA_DISABLED','QA_DISARMED','PROVIDER_UNVERIFIED'],
});
const LOCAL_CODES=new Set(['UNAVAILABLE','REVIEW_REQUIRED','REQUEST_BLOCKED','AUTH_REQUIRED','ACCOUNT_CHANGED','INVALID_ID','SESSION_CHANGED','TOKEN_UNAVAILABLE','TRANSPORT_UNCONFIRMED','TIMEOUT_UNCONFIRMED','RESPONSE_UNREADABLE','PREVIEW_CONTRACT_REJECTED','HTTP_DENIAL_UNCLASSIFIED','REQUEST_UNCONFIRMED','PREVIEW_NOT_DISPLAYED','EXPIRED_OR_SESSION_CHANGED','ACK_UNCONFIRMED']);
const statusSafe=status=>Number.isInteger(status)&&status>=100&&status<=599?status:null;
const bad=(reason,status=null)=>({ok:false,reason,diagnostic:{code:reason,status:statusSafe(status)}});
const denial=(status,v)=>{
 const approved=exact(v,['ok','reason','mode','creditState','autoApply'])&&v.ok===false&&v.mode==='unavailable'&&v.creditState==='unchanged'&&v.autoApply===false&&DENIAL_CODES[status]?.includes(v.reason);
 return bad(approved?v.reason:'HTTP_DENIAL_UNCLASSIFIED',status);
};
export function diagnosticLabel(result){
 const d=result?.diagnostic,status=statusSafe(d?.status);
 const code=LOCAL_CODES.has(d?.code)||DENIAL_CODES[status]?.includes(d?.code)?d.code:'REQUEST_UNCONFIRMED';
 return (status?'HTTP '+status+' · ':'')+code;
}
const idValid=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(s);
export function verifiedEndpoint(origin,pageOrigin){
 if(pageOrigin!==QA_ORIGIN||typeof origin!=='string')return null;
 try{const u=new URL(origin);if(u.protocol!=='https:'||u.origin!==origin||u.username||u.password||u.pathname!=='/'||u.search||u.hash)return null;return u.origin;}catch{return null;}
}
function planFor(id){
 const f=FIXTURES[id],kinds=['summary','example'];if(!f)return null;
 const p=prepareCoverSelection({locale:f.locale,revision:id,visibleFacts:{summary:f.facts[0].text,example:f.facts[1].text},reviewedRequirements:f.requirements.map(x=>x.text),selections:f.facts.map((x,i)=>({kind:kinds[i],text:x.text,required:x.required})),selectedRequirements:f.requirements.map(x=>x.text),confirmed:true,fixtureOnly:true});
 return p.ok?p.plan:null;
}
export function validateTypedPreview(id,value,now){
 const f=FIXTURES[id],plan=planFor(id);
 if(!f||!plan||!exact(value,['ok','mode','fixtureOnly','qaOnly','proposed','evidence','targetRequirements','allConfirmedFacts','omittedOptionalFacts','preserveExistingFacts','autoApply','requiresUserReview','receipt','expiresAt','trialState'])||value.ok!==true||value.mode!==MODE||value.fixtureOnly!==true||value.qaOnly!==true||value.preserveExistingFacts!==true||value.autoApply!==false||value.requiresUserReview!==true||value.trialState!=='pending_delivery_ack'||typeof value.receipt!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(value.receipt)||!Number.isSafeInteger(value.expiresAt)||value.expiresAt<=now||value.expiresAt>now+900000||!eq(value.allConfirmedFacts,f.facts)||!Array.isArray(value.evidence)||!Array.isArray(value.targetRequirements)||value.targetRequirements.length!==1)return false;
 const evidenceIds=value.evidence.map(x=>x?.id),requirementIds=value.targetRequirements.map(x=>x?.id);
 const chosen=f.facts.filter(x=>evidenceIds.includes(x.id)),omitted=f.facts.filter(x=>!x.required&&!evidenceIds.includes(x.id));
 if(!eq(value.evidence,chosen.map(({id,text})=>({id,text})))||!eq(value.omittedOptionalFacts,omitted)||f.facts.some(x=>x.required&&!evidenceIds.includes(x.id))||!eq(value.targetRequirements,f.requirements.filter(x=>requirementIds.includes(x.id))))return false;
 const expected=renderSelectionPreview(plan,JSON.stringify({fact_ids:evidenceIds,requirement_ids:requirementIds}),id);
 return expected.ok&&expected.proposed===value.proposed;
}
const sessionValid=s=>s&&typeof s.uid==='string'&&!!s.uid&&Number.isSafeInteger(s.epoch)&&typeof s.getToken==='function';
const same=(a,b)=>sessionValid(a)&&sessionValid(b)&&a.uid===b.uid&&a.epoch===b.epoch;
async function boundedJson(response){
 const len=response.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>16384))throw Error('RESPONSE_INVALID');
 if(!response.body)throw Error('RESPONSE_INVALID');
 const reader=response.body.getReader(),parts=[];let n=0;
 try{while(true){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;if(n>16384)throw Error('RESPONSE_INVALID');parts.push(x.value);}}
 finally{await reader.cancel().catch(()=>{});}
 const all=new Uint8Array(n);let p=0;for(const x of parts){all.set(x,p);p+=x.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));
}
export function createTypedFixtureQa({approvedOrigin,pageOrigin,getSession,fetchImpl=globalThis.fetch,now=Date.now,newId=()=>crypto.randomUUID().replaceAll('-','')}={}){
 // approvedOrigin must be a trusted reviewed build constant, never text input, URL/query/local storage.
 const endpoint=verifiedEndpoint(approvedOrigin,pageOrigin);
 let boundUid=null,pending=null,busy=false,closed=false,generation=0;const attempted=new Set();
 const current=s=>{try{return !closed&&same(s,getSession())&&s.uid===boundUid;}catch{return false;}};
 const available=()=>!!endpoint&&!closed&&typeof fetchImpl==='function'&&typeof getSession==='function';
 const state=()=>({available:available(),attempts:attempted.size,remaining:3-attempted.size,pending:!!pending,closed});
 function invalidate(){pending=null;generation++;}
 async function post(path,body,s,ticket){
  let token;
  try{token=await s.getToken();}catch{return {failure:bad('TOKEN_UNAVAILABLE')};}
  if(ticket!==generation||!current(s))return {failure:bad('SESSION_CHANGED')};
  if(typeof token!=='string'||!token)return {failure:bad('TOKEN_UNAVAILABLE')};
  // Server certificate lookup can consume 5s, and its provider deadline is 12s.
  // Add 13s for DO routing, SQL and transit; a timeout remains ambiguous and never retries.
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  let status=null;
  try{
   let r;try{r=await fetchImpl(endpoint+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal});}catch{return {failure:bad(controller.signal.aborted?'TIMEOUT_UNCONFIRMED':'TRANSPORT_UNCONFIRMED')};}
   status=statusSafe(r.status);
   try{return {status,body:await boundedJson(r)};}catch{return {failure:bad(controller.signal.aborted?'TIMEOUT_UNCONFIRMED':'RESPONSE_UNREADABLE',status)};}
  }finally{clearTimeout(timer);}
 }
 async function preview(id,consent){
  if(!available())return bad('UNAVAILABLE');
  if(consent!==true||!ids.includes(id))return bad('REVIEW_REQUIRED');
  if(busy||pending||attempted.has(id)||attempted.size>=3)return bad('REQUEST_BLOCKED');
  let s;try{s={...getSession()};}catch{return bad('AUTH_REQUIRED');}if(!sessionValid(s))return bad('AUTH_REQUIRED');
  if(boundUid!==null&&boundUid!==s.uid)return bad('ACCOUNT_CHANGED');
  boundUid=s.uid;
  const requestId=newId();if(!idValid(requestId))return bad('INVALID_ID');
  attempted.add(id);busy=true;const ticket=generation;
  try{
   const r=await post('/v1/staging/ai/typed/preview',{idempotencyKey:requestId,fixtureId:id,consent:true,consentVersion:CONSENT},s,ticket);
   if(ticket!==generation||!current(s))return bad('SESSION_CHANGED');
   if(r.failure)return r.failure;
   if(r.status!==200)return denial(r.status,r.body);
   if(!validateTypedPreview(id,r.body,now()))return bad('PREVIEW_CONTRACT_REJECTED',200);
   pending={s,requestId,receipt:r.body.receipt,expiresAt:r.body.expiresAt,proposed:r.body.proposed,displayed:false};
   return {ok:true,proposed:r.body.proposed,evidence:r.body.evidence,targetRequirements:r.body.targetRequirements,expiresAt:r.body.expiresAt};
  }catch{return bad('REQUEST_UNCONFIRMED');}finally{busy=false;}
 }
 async function ackDisplayed(displayed){
  const p=pending;if(busy||!p||displayed!==true)return bad('PREVIEW_NOT_DISPLAYED');
  if(!current(p.s)||now()>=p.expiresAt){invalidate();return bad('EXPIRED_OR_SESSION_CHANGED');}
  p.displayed=true;busy=true;const ticket=generation;
  try{
   const r=await post('/v1/staging/ai/typed/ack',{idempotencyKey:p.requestId,receipt:p.receipt},p.s,ticket);
   if(ticket!==generation||!current(p.s))return bad('SESSION_CHANGED');
   if(r.failure)return r.failure;
   if(r.status!==200)return denial(r.status,r.body);
   const v=r.body;
   if(!exact(v,['ok','mode','fixtureOnly','qaOnly','trialConsumed','autoApply'])||v.ok!==true||v.fixtureOnly!==true||v.qaOnly!==true||v.trialConsumed!==false||v.mode!==MODE||v.autoApply!==false)return bad('ACK_UNCONFIRMED',200);
   invalidate();return {ok:true,acknowledged:true};
  }catch{return bad('ACK_UNCONFIRMED');}finally{busy=false;}
 }
 function discardExpired(){if(!pending||busy||now()<pending.expiresAt)return false;invalidate();return true;}
 return Object.freeze({state,preview,ackDisplayed,discardExpired,invalidate});
}
