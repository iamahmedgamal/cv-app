// Review-only Cloudflare Worker/SQLite Durable Object adapter. No routes enabled.
import {DurableObject} from 'cloudflare:workers';
import {TrialLedger,durableStore} from '../ledger.mjs';
import {createTypedStagingHandler} from '../clef-staging-bridge.mjs';
export const ACCOUNT_SHARD='cvlineo-account-ai-staging-v1';
const internalOrigin='http://127.0.0.1:8787';
const endpoints=new Set(['/v1/staging/ai/typed/preview','/v1/staging/ai/typed/ack']);
export function unavailable(){return Response.json({ok:false,mode:'unavailable',reason:'LIVE_PROVIDER_NOT_VERIFIED',creditState:'unchanged',autoApply:false},{status:503,headers:{'Cache-Control':'no-store'}});}
function notFound(){return Response.json({ok:false,reason:'NOT_FOUND'},{status:404,headers:{'Cache-Control':'no-store'}});}
function isRouted(request){const u=new URL(request.url);return request.method==='POST'&&endpoints.has(u.pathname)&&!u.search;}
/** Only a trusted service-binding entrypoint should call this after separately authorized
 * routing and origin controls. No browser/public handler is wired in the review source. */
export async function dispatchPrivateTyped(request,env){
 if(!isRouted(request))return notFound();
 if(!env?.ACCOUNT_LEDGER?.idFromName||!env.ACCOUNT_LEDGER.get)return unavailable();
 const u=new URL(request.url),stub=env.ACCOUNT_LEDGER.get(env.ACCOUNT_LEDGER.idFromName(ACCOUNT_SHARD));
 // Never forward cookies, origin, IP, other untrusted routing or auth headers.
 const h=new Headers();for(const key of ['authorization','content-type','content-length']){
  const v=request.headers.get(key);if(v!==null)h.set(key,v);
 }
 const len=h.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>1024))return Response.json({ok:false,reason:'INVALID_REQUEST'},{status:400});
 try{return await stub.fetch(new Request(internalOrigin+u.pathname,{method:'POST',headers:h,body:request.body}));}catch{return unavailable();}
}
/** All supported client routes go through one real SQLite transactionSync ledger
 * in one named durable object. A future cross-app authority MUST route other AI
 * workloads through the single shared global reservation service, not separate copies.
 */
export function createStagingAccountObject({dependencies}){
 return class extends DurableObject {
  constructor(ctx,env){super(ctx,env);
   const wanted=env.ACCOUNT_LEDGER.idFromName(ACCOUNT_SHARD);
   this.valid=ctx.id.toString()===wanted.toString();
   if(!this.valid)return;
   const opts=dependencies(env);
   this.handle=createTypedStagingHandler({...opts,ledger:new TrialLedger(durableStore(ctx))});
  }
  async fetch(request){
   if(!this.valid||!this.handle)return unavailable();
   if(new URL(request.url).origin!==internalOrigin||!isRouted(request))return notFound();
   return this.handle(request);
  }
 };
}
