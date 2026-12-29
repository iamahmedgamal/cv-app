// A single private account-wide SQLite authority candidate, not a public route.
// No provider, user payload, credentials, billing calls or deployment configuration here.
import {DurableObject} from 'cloudflare:workers';
import {createHash,randomBytes} from 'node:crypto';
import {PRODUCT_COVER_MODE,idValid} from '../product-cover-contract.mjs';
import {CLEF_MODEL} from '../clef-choice.mjs';
export const GLOBAL_SHARD='cvlineo-account-ai-authority-v1';
export const LIMITS=Object.freeze({neuronReserve:64,globalDaily:8000,freeDaily:10000,accountDailyCalls:3,leaseMs:120000,receiptMs:120000,maxRecords:100000,attestationMs:60000});
const deny=reason=>({ok:false,reason});const digest=(kind,s)=>createHash('sha256').update(kind+'\0'+s).digest('hex');
const uidValid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x); // server-verified canonical account only
const tokenValid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{32,43}$/.test(x);
const day=t=>new Date(t).toISOString().slice(0,10);const dayEnd=t=>Date.parse(day(t)+'T00:00:00Z')+86400000;
const modeValid=x=>x===PRODUCT_COVER_MODE;
function attested(v,now){return v?.model===CLEF_MODEL&&v.accountFreePlanVerified===true&&v.routeAndPrivacyVerified===true&&v.allAccountAiRoutedThroughAuthority===true&&v.canonicalTrialLedgerVerified===true&&v.freeDailyLimit===LIMITS.freeDaily&&Number.isInteger(v.sharedRemaining)&&v.sharedRemaining>=0&&v.sharedRemaining<=LIMITS.freeDaily&&Number.isSafeInteger(v.checkedAt)&&v.checkedAt<=now&&now-v.checkedAt<=LIMITS.attestationMs&&Number.isSafeInteger(v.expiresAt)&&v.expiresAt>now&&v.expiresAt-v.checkedAt<=LIMITS.attestationMs;}
function makeSchema(sql){
 sql.exec(`CREATE TABLE IF NOT EXISTS authority_meta (singleton INTEGER PRIMARY KEY CHECK(singleton=1), blocked INTEGER NOT NULL CHECK(blocked IN (0,1)), records INTEGER NOT NULL CHECK(records>=0)) STRICT`);
 sql.exec('INSERT OR IGNORE INTO authority_meta VALUES(1,0,0)');
 sql.exec(`CREATE TABLE IF NOT EXISTS authority_day (utc_day TEXT PRIMARY KEY, reserved INTEGER NOT NULL CHECK(reserved>=0 AND reserved<=8000)) STRICT`);
 sql.exec(`CREATE TABLE IF NOT EXISTS authority_trial (account_hash TEXT PRIMARY KEY, consumed INTEGER NOT NULL CHECK(consumed=1)) STRICT`);
 sql.exec(`CREATE TABLE IF NOT EXISTS authority_request (account_hash TEXT NOT NULL, request_hash TEXT NOT NULL, utc_day TEXT NOT NULL, mode TEXT NOT NULL, action TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('inflight','inflight_revoked','awaiting_ack','failed','unknown','expired','revoked','delivered')), attempt_hash TEXT NOT NULL, receipt_hash TEXT, expires_at INTEGER NOT NULL, reserved INTEGER NOT NULL CHECK(reserved=64), PRIMARY KEY(account_hash,request_hash)) STRICT`);
 sql.exec('CREATE INDEX IF NOT EXISTS authority_by_account_day ON authority_request(account_hash,utc_day)');
 sql.exec('CREATE INDEX IF NOT EXISTS authority_by_state_expiry ON authority_request(state,expires_at)');
 sql.exec('CREATE INDEX IF NOT EXISTS authority_by_account_state ON authority_request(account_hash,state)');
}
// This class is only reachable through a private Durable Object binding. Do not bind it to public HTTP.
// The product route must independently verify the Firebase bearer before passing canonical uid.
export function createAccountAuthorityObject({readAttestation=async()=>null,clock=Date.now}={}){
 return class extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.ctx=ctx;this.env=env;this.valid=!!env.ACCOUNT_AUTHORITY&&ctx.id.toString()===env.ACCOUNT_AUTHORITY.idFromName(GLOBAL_SHARD).toString();if(this.valid)ctx.storage.transactionSync(()=>makeSchema(ctx.storage.sql));}
  async fetch(){return new Response(null,{status:404});}
  #tx(fn){if(!this.valid)return deny('AUTHORITY_UNAVAILABLE');try{return this.ctx.storage.transactionSync(()=>fn(this.ctx.storage.sql,clock()));}catch{return deny('AUTHORITY_UNAVAILABLE');}}
  #identity(args,needId=true){return args&&uidValid(args.uid)&&modeValid(args.mode)&&(!needId||idValid(args.id))?{a:digest('cvlineo-canonical-uid-v1',args.uid),r:needId?digest('cvlineo-ai-request-v1',args.id):null}:null;}
  async #proof(){let timer;try{const p=await Promise.race([Promise.resolve().then(()=>readAttestation(this.env)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('ATTESTATION_TIMEOUT')),1000);})]);return attested(p,clock())?Object.freeze({...p}):null;}catch{return null;}finally{clearTimeout(timer);}}
  #advance(sql,now){
   // Expired inference may already have reached a provider. Never silently release or reset its quota latch.
   const expired=sql.exec("UPDATE authority_request SET state='unknown' WHERE state IN ('inflight','inflight_revoked') AND expires_at<=? RETURNING request_hash",now).toArray();if(expired.length)sql.exec('UPDATE authority_meta SET blocked=1 WHERE singleton=1');
   sql.exec("UPDATE authority_request SET state='expired' WHERE state='awaiting_ack' AND expires_at<=?",now);
  }
  #availability(sql,now,account,p){
   const meta=sql.exec('SELECT blocked,records FROM authority_meta WHERE singleton=1').one();
   const consumed=sql.exec('SELECT 1 AS hit FROM authority_trial WHERE account_hash=?',account).toArray().length>0;
   const active=sql.exec("SELECT 1 AS hit FROM authority_request WHERE account_hash=? AND state IN ('inflight','inflight_revoked','awaiting_ack') LIMIT 1",account).toArray().length>0;
   const reserved=sql.exec('SELECT reserved FROM authority_day WHERE utc_day=?',day(now)).toArray()[0]?.reserved??0;
   const calls=sql.exec('SELECT COUNT(*) AS n FROM authority_request WHERE account_hash=? AND utc_day=?',account,day(now)).one().n;
   // Conservatively subtract already reserved daily calls even from fresh remaining meter, tolerating meter lag.
   // This can deny early, never expand free quota. No refund on a failed/fallback model attempt.
   const globalAvailable=Math.max(0,Math.floor((Math.min(LIMITS.globalDaily,p.sharedRemaining)-reserved)/LIMITS.neuronReserve));
   const remainingToday=meta.blocked||meta.records>=LIMITS.maxRecords||now+LIMITS.leaseMs>=dayEnd(now)?0:Math.max(0,Math.min(LIMITS.accountDailyCalls-calls,globalAvailable));
   return {trialAvailable:!meta.blocked&&!consumed&&!active,remainingToday};
  }
  async capability(args){const k=this.#identity(args,false);if(!this.valid||!k)return null;const p=await this.#proof();if(!p)return null;return this.#tx((sql,now)=>{if(!attested(p,now))return null;this.#advance(sql,now);return {model:CLEF_MODEL,freeOnly:true,routeAndPrivacyVerified:true,atomicSharedQuotaVerified:true,authoritativeTrialLedgerVerified:true,checkedAt:p.checkedAt,expiresAt:p.expiresAt,...this.#availability(sql,now,k.a,p)};});}
  async reserve(args){const k=this.#identity(args);if(!this.valid||!k||args.action!=='cover_letter')return deny('ACCESS_DENIED');
   // Do not trust caller-supplied capability booleans. Obtain fresh private server attestation again.
   const p=await this.#proof();if(!p)return deny('CAPABILITY_UNAVAILABLE');return this.#tx((sql,now)=>{
    if(!attested(p,now)||!Number.isSafeInteger(args.capability?.expiresAt)||args.capability.expiresAt<=now)return deny('CAPABILITY_UNAVAILABLE');this.#advance(sql,now);
    if(sql.exec('SELECT 1 AS hit FROM authority_request WHERE account_hash=? AND request_hash=?',k.a,k.r).toArray().length)return deny('DUPLICATE');
    const av=this.#availability(sql,now,k.a,p);if(!av.trialAvailable||av.remainingToday<1)return deny('TRIAL_OR_QUOTA_UNAVAILABLE');
    const attempt=randomBytes(16).toString('hex'),d=day(now);
    sql.exec("INSERT INTO authority_request(account_hash,request_hash,utc_day,mode,action,state,attempt_hash,receipt_hash,expires_at,reserved) VALUES(?,?,?,?,?,'inflight',?,NULL,?,?)",k.a,k.r,d,args.mode,args.action,digest('attempt',attempt),now+LIMITS.leaseMs,LIMITS.neuronReserve);
    sql.exec('INSERT INTO authority_day VALUES(?,?) ON CONFLICT(utc_day) DO UPDATE SET reserved=reserved+excluded.reserved',d,LIMITS.neuronReserve);
    sql.exec('UPDATE authority_meta SET records=records+1 WHERE singleton=1');return {ok:true,attempt};
   });}
  async complete(args){const k=this.#identity(args);if(!k||!tokenValid(args.attempt)||typeof args.valid!=='boolean'||typeof args.unknown!=='boolean')return deny('INVALID_COMPLETION');return this.#tx((sql,now)=>{
   this.#advance(sql,now);const r=sql.exec('SELECT state,attempt_hash FROM authority_request WHERE account_hash=? AND request_hash=? AND mode=?',k.a,k.r,args.mode).toArray()[0];
   if(!r||!['inflight','inflight_revoked'].includes(r.state)||r.attempt_hash!==digest('attempt',args.attempt))return deny('LEASE_LOST');
   if(args.unknown){sql.exec("UPDATE authority_request SET state='unknown' WHERE account_hash=? AND request_hash=?",k.a,k.r);sql.exec('UPDATE authority_meta SET blocked=1 WHERE singleton=1');return deny('RECONCILIATION_REQUIRED');}
   if(!args.valid||r.state==='inflight_revoked'){sql.exec('UPDATE authority_request SET state=? WHERE account_hash=? AND request_hash=?',r.state==='inflight_revoked'?'revoked':'failed',k.a,k.r);return deny('PREVIEW_UNAVAILABLE');}
   const receipt=randomBytes(24).toString('base64url'),expiresAt=now+LIMITS.receiptMs;
   sql.exec("UPDATE authority_request SET state='awaiting_ack',receipt_hash=?,expires_at=? WHERE account_hash=? AND request_hash=?",digest('receipt',receipt),expiresAt,k.a,k.r);return {ok:true,receipt,expiresAt};
  });}
  async ack(args){const k=this.#identity(args);if(!k||!tokenValid(args.receipt))return deny('INVALID_RECEIPT');return this.#tx((sql,now)=>{
   this.#advance(sql,now);const r=sql.exec('SELECT state,receipt_hash FROM authority_request WHERE account_hash=? AND request_hash=? AND mode=?',k.a,k.r,args.mode).toArray()[0];if(!r||r.receipt_hash!==digest('receipt',args.receipt))return deny('INVALID_RECEIPT');
   if(r.state==='delivered')return {ok:true,state:'delivered',trialConsumed:true};if(r.state!=='awaiting_ack')return deny('RECEIPT_EXPIRED');
   if(sql.exec('SELECT 1 AS hit FROM authority_trial WHERE account_hash=?',k.a).toArray().length)return deny('TRIAL_UNAVAILABLE');
   // ACK marks one successfully displayed/reviewed preview consumed. Never roll it back or re-debit.
   sql.exec('INSERT INTO authority_trial VALUES(?,1)',k.a);sql.exec("UPDATE authority_request SET state='delivered' WHERE account_hash=? AND request_hash=?",k.a,k.r);return {ok:true,state:'delivered',trialConsumed:true};
  });}
  async revoke(args){const k=this.#identity(args);if(!k)return deny('INVALID_REQUEST');return this.#tx((sql,now)=>{
   this.#advance(sql,now);const r=sql.exec('SELECT state FROM authority_request WHERE account_hash=? AND request_hash=? AND mode=?',k.a,k.r,args.mode).toArray()[0];
   if(!r||r.state==='delivered'||r.state==='unknown')return deny('REVOKE_UNCONFIRMED');
   if(r.state==='inflight')sql.exec("UPDATE authority_request SET state='inflight_revoked' WHERE account_hash=? AND request_hash=?",k.a,k.r);
   else if(r.state==='awaiting_ack')sql.exec("UPDATE authority_request SET state='revoked',receipt_hash=NULL WHERE account_hash=? AND request_hash=?",k.a,k.r);
   return {ok:true}; // no quota refund, still one charge-free trial if not acknowledged
  });}
 };
}
// Exact injected interface; no user-controlled shard. Only a trusted backend may create this adapter.
export function makeProductAuthority(binding){if(!binding?.idFromName||!binding?.get)return null;const stub=binding.get(binding.idFromName(GLOBAL_SHARD));return Object.freeze(Object.fromEntries(['capability','reserve','complete','ack','revoke'].map(k=>[k,args=>stub[k](args)])));}
