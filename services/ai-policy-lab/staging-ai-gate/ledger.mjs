// Single staging-only global ledger. Never a production credit wallet.
// SQLite-backed Durable Object transactionSync is the authority, not KV get/put races.
import {createHash,randomBytes} from 'node:crypto';
const MAX_NEURONS=2000,GLOBAL_NEURONS=8000,RESERVE=64,MAX_CALLS=3,TTL_MS=120000;
const hash=s=>createHash('sha256').update(s).digest('hex');
export const uidDigest=uid=>hash('cvlineo-staging\0'+uid);
const day=t=>new Date(t).toISOString().slice(0,10);
const key=(uid,id)=>uid+':'+id;
const fresh=()=>({day:null,spent:0,globalSpent:0,todayCalls:{},users:{},requests:{},inflight:null,blocked:false});
function advance(state,now){
 if(state.inflight){
   const r=state.requests[state.inflight];
   // A crashed/expired inference has unknown provider outcome: latch rather than start another.
   if(!r||r.expiresAt<=now){state.blocked=true;state.inflight=null;if(r)r.state='reconciliation';}
 }
 for(const r of Object.values(state.requests))if(r.state==='awaiting_ack'&&r.expiresAt<=now)r.state='expired';
 if(state.day!==day(now)){
   state.day=day(now);state.spent=0;state.globalSpent=0;state.todayCalls={};
   // Keep success flag and consumed idempotency keys; never reset free lifetime cover grant.
 }
}
export class TrialLedger {
 constructor(store){this.store=store}
 reserve({uid,id,action,now,sharedRemaining,cap=MAX_NEURONS,mode="synthetic-fixture"}){
  return this.store.mutate(s=>{
   advance(s,now);if(!["synthetic-fixture","ai_preview","typed-selection-preview"].includes(mode))return {ok:false,reason:"MODE_INVALID"};const k=key(uid,id),prior=s.requests[k];if(prior)return {ok:false,reason:'DUPLICATE',state:prior.state};
   if(s.blocked||s.inflight)return {ok:false,reason:'BUSY_OR_RECONCILIATION'};
   if(Object.keys(s.users).length>=1&&!s.users[uid])return {ok:false,reason:'QA_ONLY'}; // single approved staging identity
   if(Object.keys(s.requests).length>=1000)return {ok:false,reason:'STAGING_CAPACITY'};
   const u=s.users[uid]??(s.users[uid]={coverConsumed:false});
   if(action==='cover_letter'&&(u.coverConsumed||Object.values(s.requests).some(r=>r.uid===uid&&r.action==='cover_letter'&&r.state==='awaiting_ack')))return {ok:false,reason:'TRIAL_UNAVAILABLE'};
   // Account-wide capacity attestation is supplied only by a verified server capability
   // bridge. The staging harness fixtures cannot activate a real provider.
   if(!Number.isInteger(sharedRemaining)||sharedRemaining<RESERVE||sharedRemaining>10000||
      s.spent+RESERVE>Math.min(cap,MAX_NEURONS)||s.globalSpent+RESERVE>GLOBAL_NEURONS||
      (s.todayCalls[uid]||0)>=MAX_CALLS||now+TTL_MS>=Date.parse(s.day+'T00:00:00Z')+86400000)return {ok:false,reason:'QUOTA'};
   const attempt=randomBytes(16).toString('hex');
   s.requests[k]={uid,action,mode,state:'inflight',attempt,expiresAt:now+TTL_MS};
   s.inflight=k;s.spent+=RESERVE;s.globalSpent+=RESERVE;s.todayCalls[uid]=(s.todayCalls[uid]||0)+1;
   return {ok:true,attempt};
  });
 }
 complete({uid,id,attempt,now,valid,unknown=false}){
  return this.store.mutate(s=>{
   advance(s,now);const k=key(uid,id),r=s.requests[k];
   if(s.inflight!==k||r?.attempt!==attempt||r.state!=='inflight')return {ok:false,reason:'LEASE_LOST'};
   s.inflight=null;
   if(!valid){r.state=unknown?'reconciliation':'failed';if(unknown)s.blocked=true;return {ok:false,reason:unknown?'RECONCILIATION':'PROVIDER_FAILURE'};}
   // Preview isn't stored. A lost response expires the hold without consuming trial.
   const receipt=randomBytes(24).toString('base64url');r.receiptHash=hash(receipt);r.expiresAt=now+TTL_MS;r.state='awaiting_ack';
   return {ok:true,receipt,expiresAt:r.expiresAt};
  });
 }
 ack({uid,id,receipt,now,mode="synthetic-fixture"}){
  return this.store.mutate(s=>{
   advance(s,now);const r=s.requests[key(uid,id)];
   if(!r||(r.mode??'synthetic-fixture')!==mode||typeof receipt!=='string'||r.receiptHash!==hash(receipt))return {ok:false,reason:'RECEIPT_INVALID'};
   if(r.state==='delivered')return {ok:true,state:'delivered',trialConsumed:r.action==='cover_letter'};
   if(r.state!=='awaiting_ack')return {ok:false,reason:'RECEIPT_EXPIRED'};
   if(r.action==='cover_letter'){
     if(s.users[uid].coverConsumed)return {ok:false,reason:'TRIAL_UNAVAILABLE'};
     s.users[uid].coverConsumed=true;
   }
   r.state='delivered';return {ok:true,state:'delivered',trialConsumed:r.action==='cover_letter'};
  });
 }
}
// Production primitive: only one named staging object, SQLite transactionSync.
// Public Worker intentionally does not call this class without verified bridge.
export function durableStore(ctx){
 const sql=ctx.storage.sql;
 sql.exec('CREATE TABLE IF NOT EXISTS stage_ai_state (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)');
 return {mutate(fn){return ctx.storage.transactionSync(()=>{
   const row=sql.exec('SELECT body FROM stage_ai_state WHERE id=1').toArray()[0];
   const s=row?JSON.parse(row.body):fresh();const result=fn(s);
   sql.exec('INSERT INTO stage_ai_state(id,body) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',JSON.stringify(s));
   return result;
 });}};
}
export {fresh,RESERVE,TTL_MS,MAX_CALLS};
