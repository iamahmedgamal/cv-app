// Product client source. No provider, endpoint, auth credential or billing config here.
import {PRODUCT_COVER_MODE,PRODUCT_PATH,exact,fail,prepareProductRequest,validProductPreview,productDenialCode} from '../../services/ai-policy-lab/staging-ai-gate/product-cover-contract.mjs';
const sessionValid=s=>s?.target==='staging'&&typeof s.uid==='string'&&!!s.uid&&Number.isSafeInteger(s.epoch)&&typeof s.cvId==='string'&&!!s.cvId&&typeof s.revision==='string'&&typeof s.getToken==='function';
const same=(a,b)=>sessionValid(a)&&sessionValid(b)&&a.uid===b.uid&&a.epoch===b.epoch&&a.cvId===b.cvId&&a.revision===b.revision;
const capValid=(v,now)=>exact(v,['ok','mode','available','trialAvailable','remainingToday','expiresAt'])&&v.ok===true&&v.mode===PRODUCT_COVER_MODE&&typeof v.available==='boolean'&&typeof v.trialAvailable==='boolean'&&Number.isInteger(v.remainingToday)&&v.remainingToday>=0&&v.remainingToday<=3&&v.available===(v.trialAvailable&&v.remainingToday>0)&&Number.isSafeInteger(v.expiresAt)&&v.expiresAt>now&&v.expiresAt<=now+60000;
export function createProductCoverClient({transport,getSession,now=Date.now,newId=()=>crypto.randomUUID().replaceAll('-','')}={}){
 let capability=null,pending=null,active=null,delivered=null,generation=0,busy=false,controller=null;
 const snapshot=()=>{try{return getSession?.();}catch{return null;}};
 const current=s=>same(s,snapshot());
 const configured=()=>transport?.configured===true&&typeof transport.post==='function'&&sessionValid(snapshot());
 function available(){return configured()&&capability?.value.available===true&&capability.value.expiresAt>now()&&current(capability.session);}
 function invalidate(){generation++;capability=null;pending=null;active=null;delivered=null;controller?.abort();}
 function hasRevocableRequest(){const p=pending||active;return !!p&&current(p.session);}
 function canAcknowledge(){return !!pending&&current(pending.session)&&pending.expiresAt>now();}
 function canApply(){return !!delivered&&current(delivered.session)&&delivered.expiresAt>now();}
 async function post(path,body,s,signal){
  const token=await s.getToken();if(!token||!current(s)||signal?.aborted)throw Error('STALE');return transport.post(PRODUCT_PATH+path,body,token,signal);
 }
 async function check(){
  if(!configured()||busy)return fail('UNAVAILABLE');const s={...snapshot()},ticket=generation;busy=true;controller=new AbortController();capability=null;
  try{const v=await post('/capability',{},s,controller.signal);if(ticket!==generation||!current(s)||!capValid(v,now()))return fail('UNAVAILABLE');capability={session:s,value:v};return {ok:true,available:v.available,trialAvailable:v.trialAvailable,remainingToday:v.remainingToday};}catch{return fail('UNAVAILABLE');}finally{busy=false;controller=null;}
 }
 async function preview(selection){
  if(!available()||busy||pending)return fail('UNAVAILABLE');
  const s={...snapshot()},ticket=generation,p=prepareProductRequest({...selection,idempotencyKey:newId()});if(!p.ok)return p;
  busy=true;controller=new AbortController();active={session:s,id:p.request.idempotencyKey};
  try{const v=await post('/preview',p.request,s,controller.signal);
   if(ticket!==generation||!current(s))return fail('SESSION_CHANGED');
   const refusal=productDenialCode(v);if(refusal)return fail(refusal);
   if(!validProductPreview(p.plan,v,now()))return fail('NO_VERIFIED_PREVIEW');
   pending={session:s,id:p.request.idempotencyKey,receipt:v.receipt,expiresAt:v.expiresAt};return {ok:true,proposed:v.proposed,evidence:v.evidence,targetRequirements:v.targetRequirements,expiresAt:v.expiresAt};
  }catch{return fail('NO_VERIFIED_PREVIEW');}finally{busy=false;controller=null;capability=null;/* Retain request ID in memory for explicit revocation even if delivery is unknown. */}
 }
 async function acknowledgeDisplayed(displayed){
  const p=pending,ticket=generation;if(busy||!p||displayed!==true||!current(p.session)||p.expiresAt<=now())return fail('PREVIEW_NOT_DISPLAYED');
  busy=true;controller=new AbortController();
  try{const v=await post('/ack',{idempotencyKey:p.id,receipt:p.receipt},p.session,controller.signal);
   if(ticket!==generation||!current(p.session)||!exact(v,['ok','mode','state','trialConsumed','autoApply'])||v.ok!==true||v.mode!==PRODUCT_COVER_MODE||v.state!=='delivered'||v.trialConsumed!==true||v.autoApply!==false)return fail('ACK_UNCONFIRMED');
   invalidate();delivered={session:p.session,expiresAt:p.expiresAt};return {ok:true,acknowledged:true};
  }catch{return fail('ACK_UNCONFIRMED');}finally{busy=false;controller=null;}
 }
 async function revoke(){
  const p=pending||active;invalidate();if(!p||!current(p.session))return {ok:true,localOnly:true};
  try{const v=await post('/revoke',{idempotencyKey:p.id},p.session);return exact(v,['ok','mode','state','autoApply'])&&v.ok===true&&v.mode===PRODUCT_COVER_MODE&&v.state==='revoked'&&v.autoApply===false?{ok:true,localOnly:false}:fail('REVOKE_UNCONFIRMED');}catch{return fail('REVOKE_UNCONFIRMED');}
 }
 return Object.freeze({configured,available,check,preview,acknowledgeDisplayed,canAcknowledge,canApply,hasRevocableRequest,revoke,invalidate});
}
