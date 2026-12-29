// Source-only fail-closed server adapter. No HTTP route, provider probe, account setup or second wallet.
// Only the existing verified identity + authoritative atomic ledger may supply health/permit data.
import {runSnippet,MODEL,LIMITS} from "./adapter.mjs";
export const HEALTH_LIMITS=Object.freeze({dailyFreeNeurons:10000,globalPilotConcurrent:1,planMaxAgeMs:3600000,
  proofMaxAgeMs:604800000,meterMaxAgeMs:60000,qualityCasesMin:30,smokeCases:6});
const methods=["readProviderCapability","reserveOnline","authorizeProviderAttempt","settleOnline","cancelOnline","recordProviderOutcome"];
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const dayOf=t=>new Date(t).toISOString().slice(0,10);
const hold=(reason)=>({available:false,state:"hold",reason});
const fallback=reason=>({ok:false,mode:"local_fallback",reason:reason||"AI_UNAVAILABLE",creditState:"unchanged",useExistingLocalSuggestions:true,autoApply:false});
function fresh(x,now,age){return int(x?.observedAt,0,now)&&now-x.observedAt<=age&&int(x?.expiresAt,now+1,x.observedAt+age);}
export function evaluateProviderCapability(s,now){
  if(!int(now,0,8640000000000000-86400000)||s?.version!==1||typeof s.revision!=="string"||!/^[A-Za-z0-9_-]{16,128}$/.test(s.revision))return hold("HEALTH_UNVERIFIED");
  if(s.enabled!==true)return hold("DISABLED");
  const p=s.plan;
  if(p?.source!=="authorized-account-metadata"||p.workersPlan!=="free"||p.paidAiEnabled!==false||p.prepaidGatewayCredits!==false||p.paidFallbackEnabled!==false||!fresh(p,now,HEALTH_LIMITS.planMaxAgeMs))return hold("FREE_PLAN_NOT_VERIFIED");
  const q=s.proof;
  if(q?.transport!=="workers-ai-binding"||q.model!==MODEL||q.smokeCases!==6||q.smokePassed!==6||!int(q.qualityCases,30,1000)||q.qualityPassed!==q.qualityCases||q.nativeArabicReview!==true||q.noChargesVerified!==true||!fresh(q,now,HEALTH_LIMITS.proofMaxAgeMs))return hold("DIRECT_BINDING_NOT_VERIFIED");
  if(s.circuit?.state!=="closed")return hold("PROVIDER_PAUSED");
  const m=s.meter,day=dayOf(now);
  if(m?.utcDay!==day||m.allProjectsMetered!==true||!int(m.observedAt,Math.max(0,now-60000),now)||!int(m.sharedUsedOrReserved,0,10000)||!int(m.cvUsedOrReserved,0,m.sharedUsedOrReserved)||!int(m.providerRemainingConservative,0,10000)||!int(m.providerAttemptsOutstanding,0,10000)||typeof m.pendingReconciliation!=="boolean")return hold("SHARED_METER_NOT_VERIFIED");
  if(m.pendingReconciliation||m.providerAttemptsOutstanding>0)return hold("RECONCILIATION_OR_INFLIGHT");
  const remaining=Math.max(0,Math.min(LIMITS.sharedAccountDailyNeurons-m.sharedUsedOrReserved,LIMITS.cvDailyNeurons-m.cvUsedOrReserved,m.providerRemainingConservative));
  if(!remaining)return hold("CAPACITY_UNAVAILABLE");
  const reset=Date.parse(day+"T00:00:00Z")+86400000,validUntil=Math.min(p.expiresAt,q.expiresAt,m.observedAt+60000,reset);
  if(now+LIMITS.timeoutMs+LIMITS.ledgerTimeoutMs*3>=validUntil)return hold("HEALTH_EXPIRING");
  return {available:true,state:"ready",reason:"READY",revision:s.revision,utcDay:day,validUntil,remaining,resetAt:new Date(reset).toISOString(),meter:{sharedUsedOrReserved:m.sharedUsedOrReserved,cvUsedOrReserved:m.cvUsedOrReserved,remainingConservative:remaining}};
}
async function deadline(fn,ms){let t;try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{t=setTimeout(()=>reject(Error("DEADLINE")),ms);})]);}finally{clearTimeout(t);}}
async function health(env,ledger,clock){
  if(env?.CV_WORKERS_AI_ENABLED!=="true"||env?.CV_WORKERS_AI_FREE_ACCOUNT_ATTESTED!=="true"||typeof env?.AI?.run!=="function"||!methods.every(k=>typeof ledger?.[k]==="function"))return hold("DISABLED_OR_BRIDGE_MISSING");
  try{const now=clock();if(!int(now,0,8640000000000000-86400000))return hold("HEALTH_UNVERIFIED");
    return evaluateProviderCapability(await deadline(()=>ledger.readProviderCapability({utcDay:dayOf(now),now}),LIMITS.ledgerTimeoutMs),clock());
  }catch{return hold("HEALTH_UNVERIFIED");}
}
// Caller must pass existing server-authenticated admin role, never client JSON.
export async function adminAiCapability({env,ledger,principal,clock=Date.now}){
  if(principal?.verified!==true||principal?.admin!==true)return {status:403,body:hold("ACCESS_DENIED")};
  const h=await health(env,ledger,clock);
  return {status:200,body:{available:h.available,state:h.state,reason:h.reason,model:MODEL,localCoreFree:true,
    ...(h.available?{resetAt:h.resetAt,meter:h.meter}:{}),
    limits:{sharedNeurons:8000,cvNeurons:2000,userCalls:3,globalConcurrent:1}}};
}
function providerFailure(e){const c=Number(e?.code),s=Number(e?.status);return c===5035||s===403?"access_or_paid_required":c===3036?"free_daily_limit":c===3040||s===429?"capacity_or_rate_limit":"provider_error";}
function outcome(r,p,started){if(!started)return "not_attempted";if(r.ok)return "success";
  if(r.creditState==="pending_reconciliation"||r.reason==="SETTLEMENT_UNCONFIRMED")return "settlement_unconfirmed";
  if(r.reason==="PROVIDER_TIMEOUT")return "timeout";
  if(p)return p;return r.reason==="FACT_CHECK_FAILED"?"fact_check_failed":r.reason==="INVALID_PROVIDER_OUTPUT"?"invalid_output":"provider_error";}
export async function runGuardedSnippet({env,ledger,account,request,clock=Date.now,timeoutMs=LIMITS.timeoutMs,ledgerTimeoutMs=LIMITS.ledgerTimeoutMs}){
  if(account?.verified!==true||typeof account.uid!=="string"||!account.uid.trim()||account.uid.length>128||/[\u0000-\u001f\u007f]/u.test(account.uid))return fallback();
  const h=await health(env,ledger,clock);if(!h.available)return fallback(h.reason==="CAPACITY_UNAVAILABLE"?h.reason:undefined);
  let reserve=null,authorized=false,started=false,upstream=null,closed=false;
  const gate={revision:h.revision,utcDay:h.utcDay,validUntil:h.validUntil,limits:{sharedAccountDailyNeurons:8000,cvDailyNeurons:2000,userDailyCalls:3,userConcurrent:1,globalProviderConcurrent:1}};
  const rt=Number.isFinite(timeoutMs)?Math.max(1,Math.min(timeoutMs,LIMITS.timeoutMs)):LIMITS.timeoutMs;
  const lt=Number.isFinite(ledgerTimeoutMs)?Math.max(1,Math.min(ledgerTimeoutMs,LIMITS.ledgerTimeoutMs)):LIMITS.ledgerTimeoutMs;
  const accounting=x=>({...x,providerAttempted:started,actualNeuronsConservative:started?x.actualNeuronsConservative:0});
  const wrapped={
    async reserveOnline(x){
      if(!int(x.maxReservedNeurons,1,h.remaining)||clock()>=h.validUntil)return {acquired:false};
      const r=await ledger.reserveOnline({...x,capability:gate});
      if(r?.acquired===true){if(r.capabilityGuarded!==true||r.capabilityRevision!==h.revision||r.id!==x.idempotencyKey||r.attemptId!==x.attemptId||r.uid!==account.uid||typeof r.lease!=="string"||r.lease.length<16)throw Error("CAPABILITY_UNCONFIRMED");
        reserve={id:r.id,attemptId:r.attemptId,lease:r.lease,expiresAt:r.expiresAt};}return r;
    },
    settleOnline:x=>ledger.settleOnline(accounting(x)),cancelOnline:x=>ledger.cancelOnline(accounting(x))
  };
  const protectedEnv={...env,AI:{async run(model,params){
    if(closed||model!==MODEL||!reserve||clock()>=h.validUntil)throw Error("PROVIDER_PAUSED");
    const startDeadline=performance.now()+Math.max(0,rt-25);
    const permit=await deadline(()=>ledger.authorizeProviderAttempt({uid:account.uid,...reserve,model,capability:gate}),lt);
    if(permit?.allowed!==true||permit.id!==reserve.id||permit.attemptId!==reserve.attemptId||permit.lease!==reserve.lease||permit.capabilityRevision!==h.revision)throw Error("PROVIDER_PAUSED");
    authorized=true;
    if(closed||performance.now()>=startDeadline||clock()>=h.validUntil||clock()>=reserve.expiresAt)throw Error("PROVIDER_PAUSED");
    started=true;try{return await env.AI.run(model,params);}catch(e){upstream=providerFailure(e);throw Error("PROVIDER_UNAVAILABLE");}
  }}};
  const result=await runSnippet({env:protectedEnv,ledger:wrapped,account,request,clock,timeoutMs:rt,ledgerTimeoutMs:lt});
  closed=true;
  if(reserve&&(authorized||started))try{await deadline(()=>ledger.recordProviderOutcome({uid:account.uid,...reserve,model:MODEL,capabilityRevision:h.revision,outcome:outcome(result,upstream,started),providerStarted:started,settlementConfirmed:result.ok||result.creditState!=="pending_reconciliation"}),lt);}catch{/* unresolved permit stays blocked in authoritative ledger */}
  return result;
}
