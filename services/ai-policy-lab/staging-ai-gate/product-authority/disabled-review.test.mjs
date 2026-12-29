import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {validateDisabledReviewConfig,configPath} from './disabled-review-dry-run.mjs';
const config=JSON.parse(readFileSync(configPath,'utf8')),dir=path.dirname(configPath);
test('disabled-only configuration rejects route, public preview, provider, service and env override drift',()=>{
 assert.equal(validateDisabledReviewConfig(config),true);
 for(const edit of [{workers_dev:true},{preview_urls:true},{routes:['example.invalid/*']},{ai:{binding:'AI'}},{services:[{binding:'ATTESTATION',service:'another'}]},{env:{stage:{workers_dev:true}}},{vars:{QA_ARMED:true}},{account_id:'fictional'},{main:'../product-cover-gate.mjs'},{durable_objects:{bindings:[{name:'ACCOUNT_AUTHORITY',class_name:'AccountAuthority',script_name:'unrelated'}]}},{observability:{enabled:true}}])assert.throws(()=>validateDisabledReviewConfig({...config,...edit}),/refuse bundle/);
});
test('real workerd disabled entry denies every HTTP route and does not admit private authority RPC',async()=>{
 const m=new Miniflare({...convertV4MiniflareOptions({workers:[{name:'disabled',compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,modulesRoot:path.dirname(dir),modules:['product-authority/disabled-entry.mjs','product-authority/authority.mjs','product-cover-contract.mjs','cover-selection.mjs','clef-choice.mjs'].map(p=>({type:'ESModule',path:path.join(path.dirname(dir),p)})),durableObjects:{ACCOUNT_AUTHORITY:{className:'AccountAuthority',useSQLite:true}}}],host:'127.0.0.1',port:0}),telemetry:{enabled:false},enableDevRegistry:false});
 try{
  const worker=await m.getWorker('disabled');
  for(const route of ['/','/v2/ai/cover/capability','/v2/ai/cover/preview','/v2/ai/cover/ack','/v2/ai/cover/revoke','/v1/staging/ai/preview','/admin/enable']){
   const res=await worker.fetch('https://fictional.invalid'+route,{method:'POST',headers:{Authorization:'Bearer fictional',Origin:'http://127.0.0.1:4173','Content-Type':'application/json'},body:JSON.stringify({QA_ARMED:true,enabled:true,freeOnly:true})});
   assert.equal(res.status,503,route+" "+await res.clone().text());assert.equal(res.headers.get('cache-control'),'no-store');assert.deepEqual(await res.json(),{ok:false,reason:'LIVE_PROVIDER_NOT_VERIFIED'});
  }
  const ns=await m.getDurableObjectNamespace('ACCOUNT_AUTHORITY','disabled'),authority=ns.get(ns.idFromName('cvlineo-account-ai-authority-v1'));
  const principal={uid:'fictional_account',mode:'typed-product-cover-preview-v2'};
  assert.equal(await authority.capability(principal),null);
  assert.equal((await authority.reserve({...principal,id:'fictional_request_12345',action:'cover_letter',capability:{expiresAt:Date.now()+59000,freeOnly:true}})).reason,'CAPABILITY_UNAVAILABLE');
 }finally{await m.dispose();}
});
