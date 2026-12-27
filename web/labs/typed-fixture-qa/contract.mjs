import {FIXTURES} from './fixtures.mjs';
import {prepareCoverSelection,renderSelectionPreview} from '../../../services/ai-policy-lab/staging-ai-gate/cover-selection.mjs';
export const QA_ORIGIN='http://127.0.0.1:4173';
export const CONSENT='cvlineo-staging-typed-fixture-v1';
const MODE='typed-selection-preview',ids=Object.freeze(Object.keys(FIXTURES));
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.slice().sort().join('|');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const bad=reason=>({ok:false,reason});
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
 if(!f||!plan||!exact(value,['ok','mode','fixtureOnly','proposed','evidence','targetRequirements','allConfirmedFacts','omittedOptionalFacts','preserveExistingFacts','autoApply','requiresUserReview','receipt','expiresAt','trialState'])||value.ok!==true||value.mode!==MODE||value.fixtureOnly!==true||value.preserveExistingFacts!==true||value.autoApply!==false||value.requiresUserReview!==true||value.trialState!=='pending_delivery_ack'||typeof value.receipt!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(value.receipt)||!Number.isSafeInteger(value.expiresAt)||value.expiresAt<=now||value.expiresAt>now+120000||!eq(value.allConfirmedFacts,f.facts)||!Array.isArray(value.evidence)||!Array.isArray(value.targetRequirements)||value.targetRequirements.length!==1)return false;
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
 const state=()=>({available:available(),attempts:attempted.size,remaining:4-attempted.size,pending:!!pending,closed});
 function invalidate(){pending=null;generation++;}
 async function post(path,body,s,ticket){
  const token=await s.getToken();if(ticket!==generation||!current(s)||typeof token!=='string'||!token)throw Error('SESSION_CHANGED');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{const r=await fetchImpl(endpoint+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal});return {status:r.status,body:await boundedJson(r)};}
  finally{clearTimeout(timer);}
 }
 async function preview(id,consent){
  if(!available())return bad('UNAVAILABLE');
  if(consent!==true||!ids.includes(id))return bad('REVIEW_REQUIRED');
  if(busy||pending||attempted.has(id)||attempted.size>=4)return bad('REQUEST_BLOCKED');
  const s={...getSession()};if(!sessionValid(s))return bad('AUTH_REQUIRED');
  if(boundUid!==null&&boundUid!==s.uid)return bad('ACCOUNT_CHANGED');
  boundUid=s.uid;
  const requestId=newId();if(!idValid(requestId))return bad('INVALID_ID');
  attempted.add(id);busy=true;const ticket=generation;
  try{
   const r=await post('/v1/staging/ai/typed/preview',{idempotencyKey:requestId,fixtureId:id,consent:true,consentVersion:CONSENT},s,ticket);
   if(ticket!==generation||!current(s))return bad('SESSION_CHANGED');
   if(r.status!==200||!validateTypedPreview(id,r.body,now()))return bad('NO_VERIFIED_PREVIEW');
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
   const v=r.body;
   if(r.status!==200||!exact(v,['ok','state','trialConsumed','mode','autoApply'])||v.ok!==true||v.state!=='delivered'||typeof v.trialConsumed!=='boolean'||v.mode!==MODE||v.autoApply!==false)return bad('ACK_UNCONFIRMED');
   closed=true;invalidate();return {ok:true,acknowledged:true};
  }catch{return bad('ACK_UNCONFIRMED');}finally{busy=false;}
 }
 function discardExpired(){if(!pending||busy||now()<pending.expiresAt)return false;invalidate();return true;}
 return Object.freeze({state,preview,ackDisplayed,discardExpired,invalidate});
}
