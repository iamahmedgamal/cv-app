// Private, disabled-by-default, fictional-only staging wiring; no product/live CV access.
import {createProductCoverHandler,createStagingProductVerifier} from '../product-cover-gate.mjs';
import {PRODUCT_PATH,PRODUCT_COVER_CONSENT,exact,planProductRequest} from '../product-cover-contract.mjs';
import {CLEF_MODEL,buildClefChoiceRequest} from '../clef-choice.mjs';
import {makeProductAuthority} from '../product-authority/authority.mjs';
export const STAGING_ORIGIN='http://127.0.0.1:4173',STAGING_MODE='one-fictional-cover-v1';
// Immutable fictional body and lifetime request ID. A renewed browser/session/day cannot repeat inference.
export const STAGING_FIXTURE=Object.freeze({idempotencyKey:'fictional-staging-product-cover-v1',locale:'ar',facts:Object.freeze([Object.freeze({kind:'summary',text:'ساعدت في إدخال 12 طلب شراء يوميًا'}),Object.freeze({kind:'example',text:'لا أوافق على المدفوعات'})]),requirements:Object.freeze(['إدخال طلبات الشراء','اعتماد المدفوعات']),consent:true,consentVersion:PRODUCT_COVER_CONSENT});
const routes=new Set(['/capability','/preview','/ack','/revoke'].map(p=>PRODUCT_PATH+p));
const deny=(status,reason)=>Response.json({ok:false,reason,mode:'unavailable',autoApply:false},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
function cors(r){const h=new Headers(r.headers);h.set('Access-Control-Allow-Origin',STAGING_ORIGIN);h.set('Vary','Origin');h.set('Access-Control-Allow-Methods','POST, OPTIONS');h.set('Access-Control-Allow-Headers','authorization, content-type');h.set('Access-Control-Max-Age','0');return new Response(r.body,{status:r.status,headers:h});}
function windowValid(env,now){const checked=Number(env?.STAGING_CHECKED_AT),until=Number(env?.STAGING_UNTIL);return env?.STAGING_MODE===STAGING_MODE&&env?.STAGING_ORIGIN===STAGING_ORIGIN&&Number.isSafeInteger(checked)&&Number.isSafeInteger(until)&&checked<=now&&until>now&&until-checked<=900000;}
const configured=(env,now)=>windowValid(env,now)&&typeof env.STAGING_QA_UID==='string'&&/^[A-Za-z0-9_-]{20,128}$/.test(env.STAGING_QA_UID);
function armed(env,now){return configured(env,now)&&env.STAGING_ARMED==='true';}
const expectedPlan=planProductRequest(STAGING_FIXTURE);if(!expectedPlan.ok)throw Error('INVALID_SAFE_FIXTURE');
const expectedRequest=buildClefChoiceRequest(expectedPlan.plan,STAGING_FIXTURE.idempotencyKey);if(!expectedRequest.ok)throw Error('INVALID_SAFE_FIXTURE');
// Actual direct Workers AI adapter; no arbitrary prompt/URL/model, Gateway, fallback or external routing.
export function makeDirectFixtureProvider(env,clock=Date.now){if(typeof env?.AI?.run!=='function')return null;return Object.freeze({async run(model,request){if(!armed(env,clock())||model!==CLEF_MODEL||JSON.stringify(request)!==JSON.stringify(expectedRequest.request))throw Error('STAGING_PROVIDER_DENIED');return env.AI.run(CLEF_MODEL,expectedRequest.request);}});}
// Private trusted attestation service binding absent by default. Never read proof from HTTP input or an env boolean.
export async function readStagingAttestation(env,clock=Date.now){if(!armed(env,clock())||typeof env.ACCOUNT_ATTESTATION?.readCapability!=='function')return null;
 const p=await env.ACCOUNT_ATTESTATION.readCapability({scope:'cvlineo-private-fictional-staging-v1',model:CLEF_MODEL});
 if(!p||p.model!==CLEF_MODEL||!Number.isInteger(p.sharedRemaining)||p.sharedRemaining<0||p.sharedRemaining>10000)return null;
 // The unchanged authority checks every attestation field again; never fabricate global or trial proof.
 return {...p,sharedRemaining:Math.min(64,p.sharedRemaining),expiresAt:Math.min(p.expiresAt,Number(env.STAGING_UNTIL))};
}
async function canonicalBody(req){if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||!req.body)throw Error('INVALID');const len=req.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>1024))throw Error('INVALID');const r=req.body.getReader(),chunks=[];let n=0;try{while(true){const x=await r.read();if(x.done)break;n+=x.value.byteLength;if(n>1024)throw Error('INVALID');chunks.push(x.value);}}finally{await r.cancel().catch(()=>{});}const all=new Uint8Array(n);let i=0;for(const x of chunks){all.set(x,i);i+=x.length;}const raw=new TextDecoder('utf-8',{fatal:true}).decode(all),v=JSON.parse(raw);if(JSON.stringify(v)!==raw)throw Error('INVALID');return {raw,v};}
function allowedBody(path,v){if(path.endsWith('/capability'))return exact(v,[]);if(path.endsWith('/preview'))return JSON.stringify(v)===JSON.stringify(STAGING_FIXTURE);if(path.endsWith('/ack'))return exact(v,['idempotencyKey','receipt'])&&v.idempotencyKey===STAGING_FIXTURE.idempotencyKey&&typeof v.receipt==='string'&&/^[A-Za-z0-9_-]{32,43}$/.test(v.receipt);return exact(v,['idempotencyKey'])&&v.idempotencyKey===STAGING_FIXTURE.idempotencyKey;}
// Test seam only: generated fictional signing key and offline AI binding; never deploy a test entrypoint.
export function createStagingWorker({clock=Date.now,lookupKey,providerFactory=makeDirectFixtureProvider}={}){return {async fetch(req,env){
 if(!configured(env,clock()))return deny(503,'STAGING_DISABLED');const url=new URL(req.url),origin=req.headers.get('origin');if(url.protocol!=='https:'||origin!==STAGING_ORIGIN)return deny(403,'ORIGIN_DENIED');if(url.search||!routes.has(url.pathname))return cors(deny(404,'NOT_FOUND'));
 if(req.method==='OPTIONS')return cors(new Response(null,{status:204}));if(req.method!=='POST')return cors(deny(404,'NOT_FOUND'));
 // Verify exact real QA account first, no credential logging or content read before auth.
 const authorization=req.headers.get('authorization'),verifier=createStagingProductVerifier({qaUid:env.STAGING_QA_UID,clock,...(lookupKey?{lookupKey}:{})});let principal;try{principal=await verifier(authorization);}catch{return cors(deny(401,'ACCESS_DENIED'));}
 let input;try{input=await canonicalBody(req);}catch{return cors(deny(400,'INVALID_REQUEST'));}if(!allowedBody(url.pathname,input.v))return cors(deny(400,'FICTIONAL_FIXTURE_ONLY'));
 if(!armed(env,clock()))return cors(deny(503,'QA_DISARMED'));
 const authority=makeProductAuthority(env.ACCOUNT_AUTHORITY),provider=providerFactory(env,clock);if(!authority||!provider)return cors(deny(503,'LIVE_PROVIDER_NOT_VERIFIED'));
 // Same product handler and strict parser; verified principal only in this request's closure.
 const handle=createProductCoverHandler({enabled:true,allowedOrigin:STAGING_ORIGIN,clock,authority,provider,verifyBearer:async header=>{if(header!==authorization)throw Error('ACCESS_DENIED');return principal;}});
 return handle(new Request(req.url,{method:'POST',headers:{Origin:STAGING_ORIGIN,Authorization:authorization,'Content-Type':'application/json'},body:input.raw}));
 }};}
