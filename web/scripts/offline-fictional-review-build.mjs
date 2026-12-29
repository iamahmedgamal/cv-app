import fs from 'node:fs/promises';
import path from 'node:path';
import {build} from 'vite';
const root=path.resolve('.'),bundle=path.resolve(process.argv[2]);
process.env.CV_WEB_TARGET='disabled';delete process.env.CV_WEB_STAGING_ORIGIN;delete process.env.CV_WEB_STAGING_FIREBASE_CONFIG;
const {default:base}=await import('../vite.config.js');
const cdir=path.resolve(root,'../services/ai-policy-lab/staging-ai-gate');
const cases=JSON.parse(await fs.readFile(path.join(cdir,'clef-final-eval-20261227.json'),'utf8')).cases.filter(c=>[1,7].includes(c.fixture));
const authCode=`
import {blankDoc} from ${JSON.stringify(path.join(root,'src/doc.js'))};
const cases=${JSON.stringify(cases.map(c=>c.input))},UID='cvlineo-fictional-local-review',KEY='cvlineo-review-session-v1',DOC='cv-studio.document.v1',OWNER='cv-studio.local-owner';
export const authConfiguration=Object.freeze({target:'staging',ready:true,reason:null});
let listener;
function seed(){if(localStorage.getItem(DOC))return;const lang=new URL(location.href).searchParams.get('lang')==='ar'?'ar':'en',d=blankDoc(lang);d.profile.personal.fullName={ar:'نور مثال',en:'Nour Example'};d.profile.personal.headline={ar:'مساعد مشتريات',en:'Purchasing Assistant'};d.profile.experience[0].title={ar:'مساعد مشتريات',en:'Purchasing Assistant'};d.profile.experience[0].company={und:'Fictional Example Studio'};d.profile.summary=Object.fromEntries(cases.map(c=>[c.locale,c.facts[0].text]));d.profile.experience[0].bullets=[{id:'sample',text:Object.fromEntries(cases.map(c=>[c.locale,c.facts[1].text]))}];d.cvs[0].name=lang==='ar'?'سيرة تجريبية':'Fictional CV';localStorage.setItem(DOC,JSON.stringify(d));localStorage.setItem(OWNER,UID);}
function who(){return localStorage.getItem(KEY)==='signed-out'?null:{uid:UID,displayName:'Fictional Local Demo',email:'demo@example.invalid',getIdToken:async()=> 'local-fictional-only'};}
seed();
export function watchAuth(cb){listener=cb;seed();queueMicrotask(()=>cb(who()));return()=>{listener=null};}
export async function signIn(){seed();localStorage.removeItem(KEY);listener?.(who());return who();}
export async function signOutNow(){localStorage.setItem(KEY,'signed-out');listener?.(null);}
export async function finishRedirect(){return null;}
export async function loadRemote(){return null;}
export async function saveRemote(){throw Error('Local fixture only: no remote account');}
export function watchRemote(){return()=>{};}
export async function deleteAccountData(){throw Error('Local fixture has no remote account');}
`;
const transportCode=`
import {PRODUCT_COVER_MODE as mode,planProductRequest} from ${JSON.stringify(path.join(cdir,'product-cover-contract.mjs'))};
import {buildClefChoiceRequest,renderClefChoice} from ${JSON.stringify(path.join(cdir,'clef-choice.mjs'))};
const cases=${JSON.stringify(cases)};
const rows=new Map(),deny=reason=>({ok:false,mode:'unavailable',reason,autoApply:false});let used=0,consumed=false;
function advance(){for(const r of rows.values())if(r.state==='pending'&&r.expiresAt<=Date.now())r.state='expired'}
export function productCoverTransport(){return {configured:true,async post(path,b,token,signal){
 if(token!=='local-fictional-only'||signal?.aborted)return deny('ACCESS_DENIED');advance();
 const active=()=>Array.from(rows.values()).some(r=>r.state==='pending');
 if(path.endsWith('/capability'))return {ok:true,mode,available:!consumed&&!active()&&used<3,trialAvailable:!consumed&&!active(),remainingToday:3-used,expiresAt:Date.now()+30000};
 if(path.endsWith('/revoke')){const r=rows.get(b.idempotencyKey);if(!r||r.state==='delivered')return deny('REVOKE_UNCONFIRMED');r.state='revoked';return {ok:true,mode,state:'revoked',autoApply:false}}
 if(path.endsWith('/ack')){const r=rows.get(b.idempotencyKey);if(!r||r.receipt!==b.receipt||!['pending','delivered'].includes(r.state))return deny('ACK_UNCONFIRMED');r.state='delivered';consumed=true;return {ok:true,mode,state:'delivered',trialConsumed:true,autoApply:false}}
 if(!path.endsWith('/preview')||consumed||active()||used>=3||rows.has(b.idempotencyKey))return deny('TRIAL_OR_QUOTA_UNAVAILABLE');
 const p=planProductRequest(b);if(!p.ok)return deny('INVALID_OR_UNREVIEWED_SELECTION');
 const choice=buildClefChoiceRequest(p.plan,p.plan.revision);if(!choice.ok)return deny('INVALID_OR_UNREVIEWED_SELECTION');
 used++;const rcase=cases.find(c=>JSON.stringify(c.input)===JSON.stringify(choice.request.state));if(!rcase){rows.set(b.idempotencyKey,{state:'failed'});return deny('NO_SUPPORTED_REQUIREMENT')}
 const {http,fixture,...response}=rcase.response,result=renderClefChoice(p.plan,response,p.plan.revision);
 if(!result.ok){rows.set(b.idempotencyKey,{state:'failed'});return deny(result.reason==='UNCERTAIN_CHOICE'?'UNCERTAIN_CHOICE':'NO_SUPPORTED_REQUIREMENT')}
 const receipt=crypto.randomUUID().replaceAll('-',''),expiresAt=Date.now()+90000;rows.set(b.idempotencyKey,{state:'pending',receipt,expiresAt});
 return {ok:true,mode,proposed:result.proposed,evidence:result.evidence,targetRequirements:result.targetRequirements,receipt,expiresAt,trialState:'pending_delivery_ack',requiresUserReview:true,autoApply:false};
}}}
`;
const plugin={name:'private-fictional-local-only',enforce:'pre',resolveId(id,importer){if(importer?.endsWith('/src/app.js')&&id==='./firebase.js')return '\0cv-review-auth';if(importer?.endsWith('/src/app.js')&&id==='./product-cover-config.js')return '\0cv-review-cover';},load(id){if(id==='\0cv-review-auth')return authCode;if(id==='\0cv-review-cover')return transportCode;},transform(code,id){
 if(id.endsWith('/src/app.js')){
  if(!code.includes('const remote = await loadRemote(u.uid);'))throw Error('Fixture patch source drift');
  return code.replace('const remote = await loadRemote(u.uid);','uploadChoice = "device"; syncState = "local"; paintSync(); return; const remote = null;')
    .replace("copy('Continue with Google','المتابعة باستخدام Google')","copy('Open local demo','افتح النسخة التجريبية')")
    .replace("box.hidden = !user || (uploadChoice === 'uploaded'","box.hidden = true || !user || (uploadChoice === 'uploaded'");
 }
 if(id.endsWith('/src/product-cover-panel.js'))return code.replace("Check online availability","Check local demo availability").replace("تحقق من الإتاحة","تحقق من إتاحة المثال").replace("according to the server","in the fictional demo").replace("حسب الخادم","في المثال التجريبي").replace("Trial delivery confirmed by server.","Demo trial confirmed locally.").replace("تم تأكيد التجربة من الخادم.","تم تأكيد التجربة محليًا في المثال.");
},transformIndexHtml(html){return html.replace('<body>','<body><div style="padding:7px 12px;text-align:center;background:#f8e6c1;color:#253421;font:600 12px system-ui;line-height:1.4;position:relative;z-index:99">PRIVATE OFFLINE DEMO · Fictional CV only · No Google, network AI or payment &nbsp; | &nbsp; نسخة محلية تجريبية · بيانات وهمية فقط · بدون اتصال أو دفع</div>')}};
await build({...base,configFile:false,root,plugins:[plugin],build:{...base.build,outDir:path.join(bundle,'site'),emptyOutDir:true}});
await fs.mkdir(path.join(bundle,'BUILD'),{recursive:true});
await fs.copyFile(new URL(import.meta.url),path.join(bundle,'BUILD','build-fictional-review.mjs'));
