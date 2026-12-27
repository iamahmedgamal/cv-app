import {initializeApp} from 'firebase/app';
import {initializeAuth,inMemoryPersistence,browserPopupRedirectResolver,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'firebase/auth';
import {FIXTURES} from './fixtures.mjs';
import {APPROVED_TYPED_QA_ORIGIN} from './approved-endpoint.mjs';
import {QA_ORIGIN,verifiedEndpoint,createTypedFixtureQa,diagnosticLabel} from './contract.mjs';
const $=id=>document.getElementById(id),status=$('status'),login=$('login'),logout=$('logout'),fixture=$('fixture'),facts=$('facts'),consent=$('consent'),send=$('send'),preview=$('preview'),proposal=$('proposal'),evidence=$('evidence'),ack=$('ack'),discard=$('discard'),count=$('count');
const origin=verifiedEndpoint(APPROVED_TYPED_QA_ORIGIN,location.origin);
const config=typeof __CV_TYPED_QA_FIREBASE__==='undefined'?null:__CV_TYPED_QA_FIREBASE__;
if(origin&&config?.projectId==='cvlineo-staging'&&location.origin===QA_ORIGIN){
 // Authentication lives only in this isolated page memory. No Firestore,
 // localStorage/sessionStorage, email display, identity logging or token copy.
 const app=initializeApp(config,'cv-typed-fixture-only');
 const auth=initializeAuth(app,{persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver});
 let epoch=0,user=null,bound=false,shown=null,busy=false,expiredTimer=null;
 const client=createTypedFixtureQa({approvedOrigin:origin,pageOrigin:location.origin,getSession:()=>user?{uid:user.uid,epoch,getToken:()=>user.getIdToken(true)}:null});
 for(const [id,f] of Object.entries(FIXTURES)){const option=document.createElement('option');option.value=id;option.textContent=id+' — '+f.locale.toUpperCase();fixture.append(option);}
 function paint(){const s=client.state();count.textContent='الطلبات في الجلسة: '+s.attempts+'/3 اليوم. حد الخادم 4 طلبات إجمالًا. بدون خصم من رصيد حقيقي.';fixture.disabled=busy||s.pending||s.closed;consent.disabled=busy||s.pending||s.closed;send.disabled=!user||!consent.checked||busy||s.pending||s.closed||s.remaining<=0;ack.disabled=busy||!shown||s.closed;discard.disabled=busy||!shown||Date.now()<shown.expiresAt;}
 function clearPreview(){shown=null;preview.hidden=true;proposal.textContent='';evidence.textContent='';if(expiredTimer)clearTimeout(expiredTimer);expiredTimer=null;}
 function updateFixture(){const f=FIXTURES[fixture.value];facts.textContent='الحقائق الخيالية:\n'+f.facts.map(x=>x.text).join('\n')+'\nالمتطلبات الخيالية:\n'+f.requirements.map(x=>x.text).join('\n');consent.checked=false;paint();}
 fixture.addEventListener('change',updateFixture);consent.addEventListener('change',paint);
 onAuthStateChanged(auth,u=>{epoch++;user=u;client.invalidate();clearPreview();if(u){bound=true;login.disabled=true;logout.disabled=false;$('test').hidden=false;status.textContent='تم تسجيل دخول حساب الاختبار. الخادم يتحقق من الحساب المصرح به.';}else{$('test').hidden=true;logout.disabled=true;login.disabled=bound;status.textContent=bound?'تم الخروج؛ اقفل الصفحة بعد الاختبار.':'اختر حساب الاختبار المصرح به فقط.';}paint();});
 login.disabled=false;login.addEventListener('click',async()=>{if(bound)return;login.disabled=true;try{const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await signInWithPopup(auth,provider);}catch{status.textContent='فشل تسجيل الدخول أو تم إلغاؤه. لا طلب AI.';login.disabled=bound;}});
 logout.addEventListener('click',async()=>{client.invalidate();try{await signOut(auth);}catch{status.textContent='تعذر تسجيل الخروج؛ اقفل الصفحة الخاصة.';}});
 send.addEventListener('click',async()=>{if(!user||!consent.checked||busy)return;busy=true;const id=fixture.value;fixture.disabled=true;consent.disabled=true;paint();status.textContent='طلب حالة خيالية واحدة...';const v=await client.preview(id,true);busy=false;fixture.disabled=false;consent.disabled=false;consent.checked=false;if(!user)return;if(!v.ok){status.textContent=v.reason==='QA_DISARMED'?'نجح اختبار الحماية: QA_DISARMED (503). لا يوجد طلب AI. انتظر الإذن قبل إعادة فتح الصفحة.':'لا توجد معاينة مؤكدة. لا نعيد الطلب تلقائيًا. التشخيص الآمن: '+diagnosticLabel(v);paint();return;}shown=v;proposal.textContent=v.proposed;evidence.textContent=JSON.stringify({evidence:v.evidence,targetRequirements:v.targetRequirements},null,2);preview.hidden=false;status.textContent='راجع النص الخيالي الظاهر. لم يُطبّق أو يُحفظ أو يُرسل كطلب وظيفة.';expiredTimer=setTimeout(paint,Math.max(0,v.expiresAt-Date.now()));paint();});
 ack.addEventListener('click',async()=>{const rect=preview.getBoundingClientRect();if(!shown||preview.hidden||document.visibilityState!=='visible'||rect.bottom<=0||rect.top>=innerHeight||proposal.textContent!==shown.proposed||busy)return;busy=true;paint();const a=await client.ackDisplayed(true);busy=false;if(!user)return;status.textContent=a.ok?'تم تأكيد العرض الخيالي؛ بدون خصم من تجربة حقيقية.':'تعذر تأكيد العرض. يمكنك تأكيد نفس المعاينة مجددًا قبل انتهاء الصلاحية. التشخيص الآمن: '+diagnosticLabel(a);if(a.ok){clearPreview();}paint();});
 discard.addEventListener('click',()=>{if(client.discardExpired()){clearPreview();status.textContent='انتهت صلاحية المعاينة غير المؤكدة؛ لا نفترض حالة الرصيد.';paint();}});
 updateFixture();
}
