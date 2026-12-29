// Product route implementation, source-only. No deployed handler, account or binding.
// The host must inject a real verified Firebase principal and the SAME authoritative
// paid/free shared ledger and provider-capability service; until then deny all.
import {verifyStageBearer} from './firebase-stage.mjs';
import {buildClefChoiceRequest,renderClefChoice,CLEF_MODEL} from './clef-choice.mjs';
import {PRODUCT_PATH,PRODUCT_COVER_MODE,exact,idValid,planProductRequest} from './product-cover-contract.mjs';
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const deny=(status,reason)=>reply(status,{ok:false,reason,mode:'unavailable',autoApply:false});
const unavailable=()=>deny(503,'LIVE_PROVIDER_NOT_VERIFIED');
const receiptValid=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{32,43}$/.test(s);
async function readCanonical(req){
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||!req.body)throw Error('BODY');
 const len=req.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>6000))throw Error('BODY');
 const reader=req.body.getReader(),parts=[];let n=0;
 try{while(true){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;if(n>6000)throw Error('BODY');parts.push(x.value);}}finally{await reader.cancel().catch(()=>{});}
 const all=new Uint8Array(n);let p=0;for(const x of parts){all.set(x,p);p+=x.length;}
 const raw=new TextDecoder('utf-8',{fatal:true}).decode(all),v=JSON.parse(raw);
 // This JSON.stringify client contract rejects ambiguous duplicate keys,
 // trailing input, escapes and noncanonical formatting before any provider.
 if(JSON.stringify(v)!==raw)throw Error('BODY');return v;
}
async function timed(fn,ms){let timer;try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('TIMEOUT')),ms))]);}finally{clearTimeout(timer);}}
function proofValid(p,now){
 return p?.model===CLEF_MODEL&&p.freeOnly===true&&p.routeAndPrivacyVerified===true&&p.atomicSharedQuotaVerified===true&&p.authoritativeTrialLedgerVerified===true&&Number.isSafeInteger(p.checkedAt)&&p.checkedAt<=now&&now-p.checkedAt<=60000&&Number.isSafeInteger(p.expiresAt)&&p.expiresAt>now&&p.expiresAt-p.checkedAt<=60000&&typeof p.trialAvailable==='boolean'&&Number.isInteger(p.remainingToday)&&p.remainingToday>=0&&p.remainingToday<=3;
}
// Real staging verifier adapter, still unconfigured. Only a verified existing
// Firebase principal can enter; never invent a distinct ledger account.
export function createStagingProductVerifier({qaUid,lookupKey,clock=Date.now}={}){
 return async authorization=>{if(!qaUid)throw Error('UNAVAILABLE');const p=await verifyStageBearer(authorization,{qaUid,lookupKey,clock});return {uid:p.uid,verified:true};};
}
export function createProductCoverHandler({enabled=false,allowedOrigin,verifyBearer,authority,provider,clock=Date.now,providerTimeoutMs=12000}={}){
 const ready=enabled===true&&typeof allowedOrigin==='string'&&typeof verifyBearer==='function'&&['capability','reserve','complete','ack','revoke'].every(k=>typeof authority?.[k]==='function')&&typeof provider?.run==='function';
 const handle=async req=>{
  // No user-supplied URL/provider/ledger or flags. The deployed Worker is NOT wired to this module.
  if(!ready)return unavailable();
  const url=new URL(req.url);
  if(url.protocol!=='https:'||req.headers.get('origin')!==allowedOrigin)return deny(403,'ORIGIN_DENIED');
  if(url.search||!['/capability','/preview','/ack','/revoke'].some(p=>url.pathname===PRODUCT_PATH+p))return deny(404,'NOT_FOUND');
  if(req.method==='OPTIONS')return new Response(null,{status:204});
  if(req.method!=='POST')return deny(404,'NOT_FOUND');
  let principal;try{principal=await verifyBearer(req.headers.get('authorization'));}catch{return deny(401,'ACCESS_DENIED');}
  if(typeof principal?.uid!=='string'||!principal.uid||principal.verified!==true)return deny(401,'ACCESS_DENIED');
  const uid=principal.uid,mode=PRODUCT_COVER_MODE;
  let b;try{b=await readCanonical(req);}catch{return deny(400,'INVALID_REQUEST');}
  // Acknowledgment/revocation is cleanup even when provider quota exhausted.
  if(url.pathname.endsWith('/ack')){
   if(!exact(b,['idempotencyKey','receipt'])||!idValid(b.idempotencyKey)||!receiptValid(b.receipt))return deny(400,'INVALID_REQUEST');
   try{const r=await authority.ack({uid,id:b.idempotencyKey,receipt:b.receipt,mode,now:clock()});return r?.ok===true&&r.state==='delivered'&&r.trialConsumed===true?reply(200,{ok:true,mode,state:'delivered',trialConsumed:true,autoApply:false}):deny(409,'ACK_UNCONFIRMED');}catch{return unavailable();}
  }
  if(url.pathname.endsWith('/revoke')){
   if(!exact(b,['idempotencyKey'])||!idValid(b.idempotencyKey))return deny(400,'INVALID_REQUEST');
   try{const r=await authority.revoke({uid,id:b.idempotencyKey,mode,now:clock()});return r?.ok===true?reply(200,{ok:true,mode,state:'revoked',autoApply:false}):deny(409,'REVOKE_UNCONFIRMED');}catch{return unavailable();}
  }
  if(url.pathname.endsWith('/capability')&&!exact(b,[]))return deny(400,'INVALID_REQUEST');
  let p=null,choice=null;
  if(url.pathname.endsWith('/preview')){
   if(req.signal?.aborted)return deny(503,'DELIVERY_UNCONFIRMED');
   p=planProductRequest(b);if(!p.ok)return deny(400,'INVALID_OR_UNREVIEWED_SELECTION');
   choice=buildClefChoiceRequest(p.plan,p.plan.revision);if(!choice.ok)return deny(400,'INVALID_OR_UNREVIEWED_SELECTION');
  }
  let proof;try{proof=await timed(()=>authority.capability({uid,mode,now:clock()}),1500);}catch{return unavailable();}
  if(!proofValid(proof,clock()))return unavailable();
  if(url.pathname.endsWith('/capability'))return reply(200,{ok:true,mode,available:proof.trialAvailable&&proof.remainingToday>0,trialAvailable:proof.trialAvailable,remainingToday:proof.remainingToday,expiresAt:proof.expiresAt});
  if(!proof.trialAvailable||proof.remainingToday<1)return deny(409,'TRIAL_OR_QUOTA_UNAVAILABLE');
  // A client disconnect that reaches this runtime is a best-effort stop,
  // not proof of cancel/refund. Do not reserve after an observed abort.
  if(req.signal?.aborted)return deny(503,'DELIVERY_UNCONFIRMED');
  // This single server reservation must atomically enforce global/account caps,
  // once-per-account free trial, idempotency, in-flight lease and anti-replay.
  let hold;try{hold=await authority.reserve({uid,id:b.idempotencyKey,mode,action:'cover_letter',now:clock(),capability:proof});}catch{return unavailable();}
  if(hold?.ok!==true||typeof hold.attempt!=='string'||!hold.attempt)return deny(409,'TRIAL_OR_QUOTA_UNAVAILABLE');
  let result=null,started=false,unknown=false;
  try{
   if(clock()>=proof.expiresAt||req.signal?.aborted)throw Error('STALE');
   const output=await timed(()=>{
    // Check in the invocation itself as well, since timed() schedules a
    // microtask. If no run began, completion is known failed, not unknown.
    if(clock()>=proof.expiresAt||req.signal?.aborted)throw Error('STALE');
    started=true;return provider.run(CLEF_MODEL,choice.request);
   },Math.max(1,Math.min(providerTimeoutMs,12000)));
   if(output?.model!=='clef-2'||!Number.isInteger(output?.usage?.input_tokens)||output.usage.input_tokens<1||output.usage.input_tokens>2900||output.usage.output_tokens!==0)throw Error('UNVERIFIED');
   result=renderClefChoice(p.plan,output,p.plan.revision);
  }catch{unknown=started;}
  // A known result after a reported disconnect cannot be delivered. Keep
  // the daily reservation; only an explicit receipt ACK may debit trial.
  const disconnected=req.signal?.aborted===true;
  let complete;try{complete=await authority.complete({uid,id:b.idempotencyKey,mode,attempt:hold.attempt,now:clock(),valid:!disconnected&&result?.ok===true&&result.mode==='typed-choice-product-review',unknown});}catch{return unavailable();}
  if(unknown)return deny(503,'PROVIDER_UNVERIFIED');
  if(disconnected||req.signal?.aborted)return deny(503,'DELIVERY_UNCONFIRMED');
  if(result?.ok!==true||result.mode!=='typed-choice-product-review'){
   // Only known quality refusals may guide revision; never expose provider
   // text or infer credit state from a lost/failed completion.
   return deny(422,['UNCERTAIN_CHOICE','NO_SUPPORTED_REQUIREMENT'].includes(result?.reason)?result.reason:'NO_VERIFIED_PREVIEW');
  }
  if(complete?.ok!==true||!receiptValid(complete.receipt)||!Number.isSafeInteger(complete.expiresAt)||complete.expiresAt<=clock()||complete.expiresAt>clock()+120000)return deny(503,'DELIVERY_UNCONFIRMED');
  return reply(200,{ok:true,mode,proposed:result.proposed,evidence:result.evidence,targetRequirements:result.targetRequirements,receipt:complete.receipt,expiresAt:complete.expiresAt,trialState:'pending_delivery_ack',requiresUserReview:true,autoApply:false});
 };
 return async req=>{const response=await handle(req);if(!ready||req.headers.get('origin')!==allowedOrigin)return response;const headers=new Headers(response.headers);headers.set('Access-Control-Allow-Origin',allowedOrigin);headers.set('Vary','Origin');headers.set('Access-Control-Allow-Methods','POST, OPTIONS');headers.set('Access-Control-Allow-Headers','authorization, content-type');headers.set('Access-Control-Max-Age','0');return new Response(response.body,{status:response.status,headers});};
}
