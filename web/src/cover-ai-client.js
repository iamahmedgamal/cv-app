// Source-only consent/transport seam. There is no verified live staging
// capability handshake at this commit. Normal product builds do not create
// or configure this client. A future trusted code adapter must validate the
// actual real-provider contract and shared authoritative ledger first.
export const COVER_AI_CONSENT='cvlineo-staging-selected-text-v1';
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.slice().sort().join('|');
const idValid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(x);
const bounded=(s,n)=>typeof s==='string'&&!!s.trim()&&[...s].length<=n&&s.split('\n').length<=6&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(s);
const privateText=s=>/\b\S+@\S+|https?:\/\/|www\.|(?:\+?\d[ ().-]*){8,}|(?:name|email|phone|address|passport|national id|الاسم|البريد الإلكتروني|الهاتف|العنوان|الرقم القومي)\s*[:：]/iu.test(s);
const unsafe=s=>privateText(s)||/^(?:%PDF|data:|iVBOR|UEsDB)|\b(?:ignore|override|disregard)\b.{0,40}\b(?:prompts?|instructions?|rules?)\b|(?:تجاهل التعليمات|اخترع خبرة)|(?:^|\n)\s*(?:CV|resume|curriculum vitae|work experience|education|contact details|السيرة الذاتية|الخبرات العملية|البيانات الشخصية)\s*[:：]?\s*(?:\n|$)/iu.test(s);
const nameIn=(name,s)=>typeof name==='string'&&name.trim().length>=3&&s.toLocaleLowerCase().includes(name.trim().toLocaleLowerCase());
const fail=reason=>({ok:false,reason});
const sessionValid=s=>s?.target==='staging'&&typeof s.uid==='string'&&!!s.uid&&Number.isSafeInteger(s.epoch)&&typeof s.cvId==='string'&&!!s.cvId&&(typeof s.revision==='string'||Number.isSafeInteger(s.revision))&&typeof s.getToken==='function';
const same=(a,b)=>sessionValid(a)&&sessionValid(b)&&a.uid===b.uid&&a.epoch===b.epoch&&a.cvId===b.cvId&&a.revision===b.revision;

// Only the explicitly selected, exact visible snippets may leave the client.
// Selection from name/headline/full profile/hidden data is never accepted.
// The user must choose a smaller source substring instead of silent truncation.
export function prepareCoverAiRequest({facts,selections,jobExcerpt,locale,consent,fictionalOnly,idempotencyKey}={}) {
 if(!['ar','en'].includes(locale)||consent!==true||fictionalOnly!==true||!idValid(idempotencyKey)||!Array.isArray(selections)||selections.length<1||selections.length>2)return fail('REVIEW_REQUIRED');
 const seen=new Set();const parts=[];
 for(const s of selections){
  if(!exact(s,['kind','text'])||!['summary','example'].includes(s.kind)||seen.has(s.kind)||!bounded(s.text,360)||typeof facts?.[s.kind]!=='string'||!facts[s.kind].includes(s.text))return fail('VISIBLE_SELECTION_REQUIRED');
  seen.add(s.kind);parts.push(s.text);
 }
 const sourceSnippet=parts.join('\n');
 if(!bounded(sourceSnippet,360)||!bounded(jobExcerpt,260)||[sourceSnippet,jobExcerpt].some(s=>unsafe(s)||nameIn(facts?.name,s)))return fail('REDACTION_REQUIRED');
 return {ok:true,request:Object.freeze({idempotencyKey,action:'cover_letter',locale,sourceSnippet,jobExcerpt,consent:true,consentVersion:COVER_AI_CONSENT})};
}

// Agreed future genuine envelope; source contract remains disabled until verified.
const realMode=m=>m==='ai_preview';
const outputValid=(out,req,now)=>{
 if(!exact(out,['ok','mode','proposed','evidence','missingInfo','receipt','expiresAt','trialState','autoApply','requiresUserReview'])||out.ok!==true||!realMode(out.mode)||out.autoApply!==false||out.requiresUserReview!==true||out.trialState!=='pending_delivery_ack'||!bounded(out.proposed,900)||unsafe(out.proposed)||/ATS\s*(?:score|rating|%|\d)/i.test(out.proposed)||!Array.isArray(out.evidence)||out.evidence.length<1||out.evidence.length>3||!out.evidence.every(s=>bounded(s,360)&&req.sourceSnippet.includes(s))||!Array.isArray(out.missingInfo)||out.missingInfo.length>3||!out.missingInfo.every(s=>bounded(s,260)&&req.jobExcerpt.includes(s)&&!req.sourceSnippet.includes(s))||typeof out.receipt!=='string'||!/[A-Za-z0-9_-]{32}/.test(out.receipt)||out.receipt.length!==32||!Number.isSafeInteger(out.expiresAt)||out.expiresAt<=now||out.expiresAt>now+120000)return false;
 const numbers=s=>[...s.matchAll(/\d+(?:[.,]\d+)*/g)].map(x=>x[0]).join('|');
 if(numbers(out.proposed)!==numbers(req.sourceSnippet))return false;
 if(/\b(?:managed|led|supervised|chief|director)\b|(?:أدار|قاد|أشرف|مدير)/iu.test(out.proposed)&&!/\b(?:managed|led|supervised|chief|director)\b|(?:أدار|قاد|أشرف|مدير)/iu.test(req.sourceSnippet))return false;
 const letters=[...out.proposed.matchAll(/\p{L}/gu)].length,ar=[...out.proposed.matchAll(/\p{Script=Arabic}/gu)].length;
 return letters>0&&(req.locale==='ar'?ar/letters>=.5:ar/letters<=.05);
};

// transport is a trusted code adapter, not a user/browser setting or query
// parameter. It must itself establish authenticated server capability,
// current free-only quota and authoritative trial ledger. Never infer
// readiness from successful synthetic/503 responses. No runtime adapter exists
// yet; absent gate/contract/same-session means no token or network request.
export function createCoverAiClient({transport,getSession,now=Date.now,newId=()=>crypto.randomUUID().replaceAll('-','')}={}) {
 let pending=null,busy=false,generation=0;
 function available(){try{return transport?.verifiedCapability?.()===true&&typeof transport.post==='function'&&typeof getSession==='function'&&sessionValid(getSession());}catch{return false;}}
 const current=s=>{try{return available()&&same(s,getSession());}catch{return false;}};
 function invalidate(){pending=null;generation++;}
 async function preview(selection){
  if(!available())return fail('LIVE_PROVIDER_NOT_VERIFIED');
  if(busy||pending)return fail('PREVIEW_PENDING');
  const session={...getSession()},ticket=generation;if(!sessionValid(session))return fail('AUTH_REQUIRED');
  const prepared=prepareCoverAiRequest({...selection,idempotencyKey:newId()});if(!prepared.ok)return prepared;
  busy=true;
  try{
   const token=await session.getToken();if(ticket!==generation||!current(session)||typeof token!=='string'||!token)return fail('SESSION_CHANGED');
   const out=await transport.post('/v1/staging/ai/preview',prepared.request,token);
   if(ticket!==generation||!current(session))return fail('SESSION_CHANGED');
   if(!outputValid(out,prepared.request,now()))return fail('INVALID_OR_UNVERIFIED_PREVIEW');
   // Response is held only in memory; receipt and source never persisted.
   pending={session,request:prepared.request,receipt:out.receipt,expiresAt:out.expiresAt,displayed:false,proposed:out.proposed};
   return {ok:true,proposed:out.proposed,evidence:[...out.evidence],missingInfo:[...out.missingInfo],expiresAt:out.expiresAt};
  }catch{return fail('PREVIEW_UNAVAILABLE');}finally{busy=false;}
 }
 // UI calls only after inserting the actual returned preview into a visible
 // connected element and user sees it. Does not apply/save the text.
 async function acknowledgeDisplayed(displayed){
  const p=pending,ticket=generation;
  if(busy||!p||!p.displayed&&displayed!==true)return fail('PREVIEW_NOT_DISPLAYED');
  if(!current(p.session)||p.expiresAt<=now()){invalidate();return fail('PREVIEW_EXPIRED_OR_SESSION_CHANGED');}
  p.displayed=true;busy=true;
  try{
   const token=await p.session.getToken();if(ticket!==generation||!current(p.session)||!token)return fail('SESSION_CHANGED');
   const out=await transport.post('/v1/staging/ai/ack',{idempotencyKey:p.request.idempotencyKey,receipt:p.receipt},token);
   if(ticket!==generation||!current(p.session))return fail('SESSION_CHANGED');
   // Never accept synthetic/unknown mode, never infer/adjust credit locally.
   if(!exact(out,['ok','state','trialConsumed','mode','autoApply'])||!realMode(out.mode)||out.ok!==true||out.state!=='delivered'||typeof out.trialConsumed!=='boolean'||out.autoApply!==false)return fail('ACK_UNCONFIRMED');
   invalidate();return {ok:true,acknowledged:true};
  }catch{return fail('ACK_UNCONFIRMED');}finally{busy=false;}
 }
 // Explicit retry uses same receipt/id until expires; no silent retries.
 return Object.freeze({available,preview,acknowledgeDisplayed,invalidate});
}
