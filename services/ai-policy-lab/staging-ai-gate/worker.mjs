// Source-only localhost synthetic route; public Worker fails closed.
// No real binding, no provider credentials, no mock success when deployed.
import {verifyStageBearer} from './firebase-stage.mjs';
import {uidDigest,TrialLedger,durableStore} from './ledger.mjs';
export const CONSENT='cvlineo-staging-selected-text-v1';
const BOUND=8192,ACTIONS=new Set(['paragraph','bullets','tailor','cover_letter','voice_to_cv']);
const idValid=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(s);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.slice().sort().join('|');
function reply(status,body){return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
const denied=()=>reply(503,{ok:false,mode:'unavailable',reason:'LIVE_PROVIDER_NOT_VERIFIED',creditState:'unchanged',autoApply:false});
function pii(s){return /\b\S+@\S+|https?:\/\/|www\.|(?:\+?\d[ ().-]*){8,}|(?:name|email|phone|address|passport|national id|الاسم|البريد الإلكتروني|الهاتف|العنوان|الرقم القومي)\s*[:：]/iu.test(s);}
function bounded(s,max,optional=false){return typeof s==='string'&&(optional||s.trim())&&[...s].length<=max&&s.split('\n').length<=6&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(s);}
function requestValid(b){
 if(!exact(b,['idempotencyKey','action','locale','sourceSnippet','jobExcerpt','consent','consentVersion'])||!idValid(b.idempotencyKey)||!ACTIONS.has(b.action)||!['ar','en'].includes(b.locale)||b.consent!==true||b.consentVersion!==CONSENT)return false;
 if(!bounded(b.sourceSnippet,360)||!bounded(b.jobExcerpt,260,true)||(['tailor','cover_letter'].includes(b.action)&&!b.jobExcerpt.trim()))return false;
 if([b.sourceSnippet,b.jobExcerpt].some(s=>pii(s)||/^(?:%PDF|data:|iVBOR|UEsDB)|\b(?:ignore|override|disregard)\b.{0,40}\b(?:prompts?|instructions?|rules?)\b|(?:تجاهل التعليمات|اخترع خبرة)|(?:^|\n)\s*(?:CV|resume|curriculum vitae|work experience|education|contact details|السيرة الذاتية|الخبرات العملية|البيانات الشخصية)\s*[:：]?\s*(?:\n|$)/iu.test(s)))return false;
 return true;
}
function outputValid(out,req){
 if(!exact(out,['proposed','evidence','missingInfo'])||!bounded(out.proposed,900)||pii(out.proposed)||/ATS\s*(?:score|rating|%|\d)/i.test(out.proposed))return false;
 if(!Array.isArray(out.evidence)||out.evidence.length<1||out.evidence.length>3||
    !out.evidence.every(x=>bounded(x,360)&&req.sourceSnippet.includes(x)))return false;
 if(!Array.isArray(out.missingInfo)||out.missingInfo.length>3||!out.missingInfo.every(x=>bounded(x,260)&&req.jobExcerpt.includes(x)&&!req.sourceSnippet.includes(x)))return false;
 const numbers=s=>[...s.matchAll(/\d+(?:[.,]\d+)*/g)].map(m=>m[0]).join('|');
 if(numbers(out.proposed)!==numbers(req.sourceSnippet))return false;
 if(/\b(?:managed|led|supervised|chief|director)\b|(?:أدار|قاد|أشرف|مدير)/iu.test(out.proposed)&&!/\b(?:managed|led|supervised|chief|director)\b|(?:أدار|قاد|أشرف|مدير)/iu.test(req.sourceSnippet))return false;
 if(!/\p{L}/u.test(out.proposed))return false;
 const ar=[...out.proposed.matchAll(/\p{Script=Arabic}/gu)].length,letters=[...out.proposed.matchAll(/\p{L}/gu)].length;
 return req.locale==='ar'?ar/letters>=.5:ar/letters<=.05;
}
async function readJson(req){
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||!req.body)throw Error('INVALID_BODY');
 const len=req.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>BOUND))throw Error('INVALID_BODY');
 const reader=req.body.getReader(),chunks=[];let size=0;
 try{while(true){const x=await reader.read();if(x.done) break;size+=x.value.byteLength;if(size>BOUND)throw Error('INVALID_BODY');chunks.push(Buffer.from(x.value));}}
 finally{await reader.cancel().catch(()=>{});}
 const raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
 // Reject duplicate JSON member names, including escaped aliases. All request values are scalars.
 const seen=new Set();for(const m of raw.matchAll(/("(?:[^"\\]|\\.)*")\s*:/g)){let k;try{k=JSON.parse(m[1]);}catch{throw Error('INVALID_BODY');}if(seen.has(k))throw Error('INVALID_BODY');seen.add(k);}
 return JSON.parse(raw);
}
async function timed(fn,ms){let timer;try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('TIMEOUT')),ms);})]);}finally{clearTimeout(timer);}}
export function createSyntheticStagingHandler(options){return createHandler({...options,mode:"synthetic-fixture",authorize:null});}
// Internal trusted adapter seam; never expose provider/authorize selection to HTTP input.
export function createHandler({qaUid,ledger,lookupKey,provider,clock=Date.now,providerTimeoutMs=12000,cap=2000,sharedRemaining=2000,mode,authorize}){
 // Test harness only: no public URL, no Worker binding, no caller-supplied provider/tier/identity.
 return async function handle(req){
  const url=new URL(req.url);
  if(!['synthetic-fixture','ai_preview'].includes(mode)||(mode==='ai_preview'&&typeof authorize!=='function'))return denied();
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!qaUid||!ledger||typeof provider!=='function')return denied();
  if(req.method!=='POST'||!['/v1/staging/ai/preview','/v1/staging/ai/ack'].includes(url.pathname)||url.search)return reply(404,{ok:false,reason:'NOT_FOUND'});
  let principal;try{principal=await verifyStageBearer(req.headers.get('authorization'),{qaUid,lookupKey,clock});}catch{return reply(401,{ok:false,reason:'ACCESS_DENIED'});}
  const uid=uidDigest(principal.uid);
  let b;try{b=await readJson(req);}catch{return reply(400,{ok:false,reason:'INVALID_REQUEST'});}
  if(url.pathname.endsWith('/ack')){
   if(!exact(b,['idempotencyKey','receipt'])||!idValid(b.idempotencyKey)||typeof b.receipt!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(b.receipt))return reply(400,{ok:false,reason:'INVALID_REQUEST'});
   try{const a=ledger.ack({uid,id:b.idempotencyKey,receipt:b.receipt,now:clock(),mode});return reply(a.ok?200:409,{...a,mode,autoApply:false});}catch{return denied();}
  }
  if(!requestValid(b))return reply(400,{ok:false,reason:'INVALID_REQUEST',creditState:'unchanged'});
  if(b.action==='voice_to_cv')return reply(403,{ok:false,reason:'PRO_NOT_VERIFIED',creditState:'unchanged'});
  let permitted=sharedRemaining,invoke=provider;
  if(authorize){let grant;try{grant=await timed(()=>authorize(b),1500);}catch{return denied();}permitted=grant?.remaining;invoke=grant?.provider;if(!Number.isInteger(permitted)||permitted<64||typeof invoke!=='function')return denied();}
  let hold;try{hold=ledger.reserve({uid,id:b.idempotencyKey,action:b.action,now:clock(),sharedRemaining:permitted,cap,mode});}catch{return denied();}
  if(!hold.ok)return reply(409,{...hold,creditState:'unchanged'});
  let out,unknown=false,providerReason=null;
  try{
   // No UID, idempotency, consent, raw CV/contact details or private identifiers forwarded.
   out=await timed(()=>invoke({action:b.action,locale:b.locale,sourceSnippet:b.sourceSnippet,jobExcerpt:b.jobExcerpt}),Math.max(1,Math.min(providerTimeoutMs,12000)));
  }catch(e){unknown=['TIMEOUT','PROVIDER_MODEL_MISMATCH','PROVIDER_USAGE_UNVERIFIED'].includes(e?.message);if(['PROVIDER_MODEL_MISMATCH','PROVIDER_USAGE_UNVERIFIED','INVALID_PROVIDER_OUTPUT','FACT_CHECK_FAILED'].includes(e?.message))providerReason=e.message;}
  const valid=!!out&&outputValid(out,b);
  let result;try{result=ledger.complete({uid,id:b.idempotencyKey,attempt:hold.attempt,now:clock(),valid,unknown});}catch{return denied();}
  if(!result.ok)return reply(503,{ok:false,reason:providerReason||result.reason,creditState:'unchanged'});
  // Preview persisted nowhere; client ACK only after displaying. No fake production AI label.
  return reply(200,{ok:true,mode,proposed:out.proposed,evidence:out.evidence,missingInfo:out.missingInfo,receipt:result.receipt,expiresAt:result.expiresAt,trialState:'pending_delivery_ack',autoApply:false,requiresUserReview:true});
 };
}
// This is a staging review checkpoint, deliberately not wired to remote DO or real model.
// Enabling a flag alone cannot bypass the existing capability-gate and production ledger.
export default {fetch(){return denied();}};
export class StagingTrialObject {
 constructor(ctx){this.ledger=new TrialLedger(durableStore(ctx))}
 fetch(){return denied()} // no public/admin mutation endpoint
}
