import {safeProductDenial} from '../../services/ai-policy-lab/staging-ai-gate/product-cover-contract.mjs';
// Reviewed build constants deliberately null. No URL/query/localStorage/env override.
// A later source review must pin both origins after real provider+ledger+privacy
// staging proof. Existing product builds make zero AI calls by default.
export const PRODUCT_COVER_API_ORIGIN=null;
export const PRODUCT_COVER_PAGE_ORIGIN=null;
export function productCoverTransport({apiOrigin=PRODUCT_COVER_API_ORIGIN,pageOrigin=PRODUCT_COVER_PAGE_ORIGIN,actualOrigin=globalThis.location?.origin}={}){
 if(!apiOrigin||!pageOrigin||actualOrigin!==pageOrigin)return null;
 try{const api=new URL(apiOrigin);if(api.protocol!=='https:'||api.origin!==apiOrigin||api.username||api.password)return null;}catch{return null;}
 return Object.freeze({configured:true,async post(path,body,token,signal){
  if(!['/v2/ai/cover/capability','/v2/ai/cover/preview','/v2/ai/cover/ack','/v2/ai/cover/revoke'].includes(path))throw Error('UNAVAILABLE');
  const c=new AbortController(),abort=()=>c.abort(),timer=setTimeout(abort,30000);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)c.abort();
  try{const r=await fetch(apiOrigin+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),signal:c.signal,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
  if(!r.body)throw Error('UNAVAILABLE');const reader=r.body.getReader(),parts=[];let n=0;
  try{while(true){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;if(n>16384)throw Error('UNAVAILABLE');parts.push(x.value);}}finally{await reader.cancel().catch(()=>{});}
  const all=new Uint8Array(n);let p=0;for(const x of parts){all.set(x,p);p+=x.length;}const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));if(r.status!==200){const denial=safeProductDenial(r.status,v);if(!denial)throw Error('UNAVAILABLE');return denial;}return v;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
 }});
}
