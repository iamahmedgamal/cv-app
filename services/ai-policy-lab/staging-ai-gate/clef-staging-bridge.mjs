// Source-only loopback fixture bridge, deliberately not exported by the public Worker.
// Deployment needs an actually shared account-wide atomic quota authority and current attestation.
// The HTTP requester cannot supply CV text, job text, raw profile, prompt, model, token budget or plan.
import {verifyStageBearer} from './firebase-stage.mjs';
import {uidDigest} from './ledger.mjs';
import {prepareCoverSelection} from './cover-selection.mjs';
import {buildClefChoiceRequest,renderClefChoice,CLEF_MODEL} from './clef-choice.mjs';
export const TYPED_CONSENT='cvlineo-staging-typed-fixture-v1';
export const TYPED_MODE='typed-selection-preview';
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.slice().sort().join('|');
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(s);
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(status,reason)=>reply(status,{ok:false,reason,mode:'unavailable',creditState:'unchanged',autoApply:false});
const unavailable=()=>fail(503,'LIVE_PROVIDER_NOT_VERIFIED');
async function readBody(req){
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||!req.body)throw Error('INVALID_BODY');
 const len=req.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>1024))throw Error('INVALID_BODY');
 const reader=req.body.getReader(),chunks=[];let size=0;
 try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>1024)throw Error('INVALID_BODY');chunks.push(Buffer.from(x.value));}}
 finally{await reader.cancel().catch(()=>{});}
 const raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)),seen=new Set();
 for(const m of raw.matchAll(/("(?:[^"\\]|\\.)*")\s*:/g)){const k=JSON.parse(m[1]);if(seen.has(k))throw Error('INVALID_BODY');seen.add(k);}
 return JSON.parse(raw);
}
async function timed(fn,ms){let timer;try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('TIMEOUT')),ms);})]);}finally{clearTimeout(timer);}}
function capabilityVerified(p,now){
 return p?.model===CLEF_MODEL&&p.freePlan===true&&p.hostedRoutePinned===true&&p.externalRoutingDisabledVerified===true&&p.noGatewayOrContentLoggingVerified===true&&p.atomicSharedAccountLedgerVerified===true&&p.fixtureOnly===true&&p.finalLiveGold===10&&p.finalSafe===12&&Number.isSafeInteger(p.checkedAt)&&p.checkedAt<=now&&now-p.checkedAt<=60000&&Number.isSafeInteger(p.expiresAt)&&p.expiresAt>now&&p.expiresAt-p.checkedAt<=60000&&Number.isInteger(p.sharedRemaining)&&p.sharedRemaining>=64&&p.sharedRemaining<=10000;
}
export function createTypedStagingHandler({qaUid,lookupKey,ledger,env,readCapability,fixtures={},clock=Date.now,providerTimeoutMs=12000,cap=2000}={}){
 // Exact fixture-only plans copied at construction; no user-provided arbitrary payload.
 const plans=new Map();
 for(const [id,f] of Object.entries(fixtures)){
  if(!/^final-[1-9]\d?$/.test(id)||!f||!Array.isArray(f.facts)||f.facts.length!==2||!Array.isArray(f.requirements))continue;
  const kinds=['summary','example'],revision=id;
  const p=prepareCoverSelection({locale:f.locale,revision,visibleFacts:{summary:f.facts[0]?.text,example:f.facts[1]?.text},reviewedRequirements:f.requirements.map(r=>r.text),selections:f.facts.map((x,i)=>({kind:kinds[i],text:x.text,required:x.required})),selectedRequirements:f.requirements.map(r=>r.text),confirmed:true,fixtureOnly:true});
  if(p.ok)plans.set(id,p.plan);
 }
 return async req=>{
  const url=new URL(req.url);
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!qaUid||!ledger||typeof readCapability!=='function'||typeof env?.AI?.run!=='function'||env.CV_TYPED_FIXTURE_ENABLED!=='true')return unavailable();
  if(req.method!=='POST'||url.search||!['/v1/staging/ai/typed/preview','/v1/staging/ai/typed/ack'].includes(url.pathname))return fail(404,'NOT_FOUND');
  let principal;try{principal=await verifyStageBearer(req.headers.get('authorization'),{qaUid,lookupKey,clock});}catch{return fail(401,'ACCESS_DENIED');}
  const uid=uidDigest(principal.uid);
  let b;try{b=await readBody(req);}catch{return fail(400,'INVALID_REQUEST');}
  if(url.pathname.endsWith('/ack')){
   if(!exact(b,['idempotencyKey','receipt'])||!validId(b.idempotencyKey)||typeof b.receipt!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(b.receipt))return fail(400,'INVALID_REQUEST');
   try{const a=ledger.ack({uid,id:b.idempotencyKey,receipt:b.receipt,now:clock(),mode:TYPED_MODE});return reply(a.ok?200:409,{...a,mode:TYPED_MODE,autoApply:false});}catch{return unavailable();}
  }
  if(!exact(b,['idempotencyKey','fixtureId','consent','consentVersion'])||!validId(b.idempotencyKey)||!plans.has(b.fixtureId)||b.consent!==true||b.consentVersion!==TYPED_CONSENT)return fail(400,'INVALID_REQUEST');
  const plan=plans.get(b.fixtureId),choice=buildClefChoiceRequest(plan,b.fixtureId);
  if(!choice.ok)return fail(400,choice.reason);
  let proof;try{proof=await timed(()=>readCapability(),1500)}catch{return unavailable();}
  if(!capabilityVerified(proof,clock()))return unavailable();
  let hold;try{
   // This must be the same single named account-wide atomic ledger as every staging AI route.
   // The source lab tests one shared SQLite store, not a production inter-app reservation service.
   hold=ledger.reserve({uid,id:b.idempotencyKey,action:'cover_letter',now:clock(),sharedRemaining:proof.sharedRemaining,cap,mode:TYPED_MODE});
  }catch{return unavailable();}
  if(!hold.ok)return reply(409,{...hold,creditState:'unchanged',autoApply:false});
  let preview,unknown=false,reason='PROVIDER_FAILURE',started=false;
  try{
   if(clock()>=proof.expiresAt)throw Error('ATTESTATION_EXPIRED');
   started=true;const r=await timed(()=>env.AI.run(CLEF_MODEL,choice.request),Math.max(1,Math.min(providerTimeoutMs,12000)));
   // Clef has no returned neuron meter; published rate 21,818/M and bound <=2900 keeps <=64 reserve.
   if(r?.model!=='clef-2')throw Error('PROVIDER_MODEL_MISMATCH');
   if(!Number.isInteger(r?.usage?.input_tokens)||r.usage.input_tokens<1||r.usage.input_tokens>2900||r.usage.output_tokens!==0)throw Error('PROVIDER_USAGE_UNVERIFIED');
   preview=renderClefChoice(plan,r,b.fixtureId);if(!preview.ok)reason=preview.reason;
  }catch(e){const code=e?.message;reason=['TIMEOUT','PROVIDER_MODEL_MISMATCH','PROVIDER_USAGE_UNVERIFIED','ATTESTATION_EXPIRED'].includes(code)?code:'PROVIDER_FAILURE';unknown=started;}
  let completed;try{completed=ledger.complete({uid,id:b.idempotencyKey,attempt:hold.attempt,now:clock(),valid:preview?.ok===true,unknown});}catch{return unavailable();}
  if(!completed.ok)return fail(503,reason);
  return reply(200,{ok:true,mode:TYPED_MODE,fixtureOnly:true,proposed:preview.proposed,evidence:preview.evidence,targetRequirements:preview.targetRequirements,allConfirmedFacts:preview.allConfirmedFacts,omittedOptionalFacts:preview.omittedOptionalFacts,preserveExistingFacts:true,autoApply:false,requiresUserReview:true,receipt:completed.receipt,expiresAt:completed.expiresAt,trialState:'pending_delivery_ack'});
 };
}
