// The two server fields are deliberately separate. A disabled trial
// can also mean a pending/blocked request: never claim it was consumed.
export function coverTrialStatus(r,uiLang){
 const ar=uiLang==='ar',say=(a,b)=>ar?a:b;
 if(r?.ok!==true||typeof r.trialAvailable!=='boolean'||!Number.isInteger(r.remainingToday)||r.remainingToday<0||r.remainingToday>3||r.available!==(r.trialAvailable&&r.remainingToday>0))return say('حالة التجربة والمحاولات غير معروفة حاليًا. المسودة المحلية مجانية.','Trial and attempt status are currently unknown. Local drafting remains free.');
 const attempts=say('المحاولات المتاحة حاليًا اليوم حسب الخادم: ','Attempts currently available today according to the server: ')+r.remainingToday+'. ';
 if(r.available)return attempts+say('التجربة المجانية متاحة حسب التحقق الحالي.','Free trial available on this check.');
 if(r.trialAvailable)return attempts+say('لا توجد محاولة متاحة حاليًا، حتى لو كانت التجربة المجانية متاحة.','No attempt is currently available, even if the free trial is available.');
 return attempts+say('التجربة غير متاحة أو فيه طلب سابق لسه مش محسوم؛ العدد لا يعني إن تجربة جديدة متاحة.','Trial unavailable or a previous request is unresolved; the count does not grant another trial.');
}
// Fixed, user-readable refusal explanations. Never display raw provider errors.
export function previewFailureMessage(reason,uiLang){
 const ar=uiLang==='ar',say=(a,b)=>ar?a:b;
 switch(reason){
 case 'NO_SUPPORTED_REQUIREMENT':return say('الحقائق المختارة لا تدعم أي متطلب من اللي راجعته. عدّل المتطلبات أو اختار حقيقة ظاهرة مختلفة، من غير اختلاق خبرة. المسودة المحلية متاحة.','None of the reviewed requirements is supported by the selected facts. Revise the requirements or choose another visible fact, without inventing experience. Local drafting remains available.');
 case 'UNCERTAIN_CHOICE':return say('النموذج مش واثق كفاية من التطابق. اكتب متطلب واضح ومحدد وراجع الحقائق من جديد. لم تظهر معاينة مؤكدة.','The model was not confident enough in a match. Use a clear, specific requirement and review the facts again. No verified preview was shown.');
 case 'REDACTION_REQUIRED':return say('الاختيار طويل أو يحتوي على بيانات تعريفية معروفة في ملفك. عدّل المصدر أو اختار حقيقة غير معرّفة. لم يُرسل النص من هذا التحقق المحلي.','Your selection is too long or contains known identifying details from your profile. Edit the source or select a non-identifying fact. This local check did not send the text.');
 case 'VISIBLE_WHOLE_FACT_REQUIRED':case 'REVIEW_REQUIRED':case 'VISIBLE_REVIEW_REQUIRED':case 'INVALID_SELECTION':return say('راجع الحقيقة الظاهرة بالكامل ومتطلبات الوظيفة المختلفة. لا تقص جزء يغيّر المعنى.','Review the complete visible facts and distinct job requirements. Never cut a clause that changes its meaning.');
 case 'INVALID_OR_UNREVIEWED_SELECTION':return say('الخادم رفض صيغة الحقائق أو المتطلبات. راجع الاختيارات؛ المسودة المحلية متاحة.','The server rejected the selected facts or requirements. Review the choices; local drafting remains available.');
 case 'TRIAL_OR_QUOTA_UNAVAILABLE':return say('التجربة أو الحصة أو طلب سابق غير متاح حاليًا. تحقق من الإتاحة؛ المسودة المحلية مجانية.','Trial, quota or a previous request is currently unavailable. Check availability; local drafting stays free.');
 case 'SESSION_CHANGED':return say('اتغيّرت السيرة أو الحساب. راجع الاختيارات من جديد.','The CV or account changed. Review the choices again.');
 default:return say('لا توجد معاينة مؤكدة. تحقق من الإتاحة قبل أي طلب جديد. لا نفترض حالة الرصيد ولا نعيد الطلب تلقائيًا. المسودة المحلية متاحة.','No verified preview. Check availability before another request. Credit state is not inferred and no automatic retry is made. Local drafting remains available.');
 }
}
// Product UI for the separately protected typed route. No fixture IDs or
// free-form rewriting. No UI at all if the reviewed transport is unconfigured.
export function mountProductCoverPanel({client,currentFacts,getPrivateTerms,getDraft,applyDraft,locale,uiLang}={}){
 if(client?.configured?.()!==true)return null;
 const ar=uiLang==='ar',say=(a,b)=>ar?a:b;
 const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
 const panel=el('section');panel.className='card product-cover-panel';panel.id='product-cover-ai';
 const info=el('p',say('معاينة AI لاختيار أنسب متطلب من اللي هتراجعه. الكلام نفسه بيتكوّن من حقائقك بالحرف، من غير اختراع خبرات. المسودة المحلية مجانية وموجودة حتى لو الخدمة غير متاحة.','AI selects a relevant reviewed job requirement. The letter uses your exact facts, not invented experience. Local drafting stays available for free.'));
 const quotaExplain=el('p',say('الطلب قد يستخدم محاولة من حد اليوم حتى لو ما ظهرش مقترح. التجربة المجانية الواحدة للحساب تُستهلك بس لما تأكد إن المعاينة ظهرت، حتى لو قررت بعد كده ما تعتمدش النص. لا دفع أو اشتراك Pro هنا.','A request may use one daily attempt even if no proposal appears. The account’s one free trial is consumed only when you explicitly confirm the preview appeared, even if you later decline to save it. No payment or Pro subscription here.'));quotaExplain.className='import-hint';
 const check=el('button',say('تحقق من الإتاحة','Check online availability'));check.className='secondary';check.type='button';check.id='product-cover-check';
 const status=el('p');status.id='product-cover-status';status.setAttribute('role','status');
 const factsBox=el('div'),form=el('div');form.hidden=true;
 const req=el('textarea');req.className='field-input';req.id='product-cover-requirements';req.rows=3;req.maxLength=260;req.dir='auto';req.setAttribute('aria-describedby','product-cover-requirement-count product-cover-feedback');
 const requirementCount=el('p');requirementCount.id='product-cover-requirement-count';requirementCount.className='import-hint';requirementCount.setAttribute('aria-live','polite');
 const feedback=el('p');feedback.id='product-cover-feedback';feedback.className='cover-feedback';feedback.setAttribute('role','status');
 const consent=el('input');consent.type='checkbox';consent.id='product-cover-consent';
 const request=el('button',say('اطلب معاينة من الحقائق المحددة','Request selected-fact preview'));request.type='button';request.id='product-cover-request';request.className='primary';request.disabled=true;
 const revoke=el('button',say('ألغِ الطلب أو المعاينة واحتفظ بالمسودة','Discard request or preview and keep draft'));revoke.type='button';revoke.id='product-cover-revoke';revoke.className='ghost';
 const result=el('section');result.hidden=true;result.id='product-cover-result';result.className='cover-review';const body=el('pre');body.className='cover-compare-text';body.id='product-cover-proposal';body.dir=locale==='ar'?'rtl':'ltr';
 const old=el('pre');old.className='cover-compare-text';old.dir=body.dir;
 const evidence=el('div');evidence.className='cover-notes';const reviewTitle=el('h3',say('معاينة للمراجعة قبل الحفظ','Review before saving'));reviewTitle.tabIndex=-1;
 const acknowledge=el('button',say('أكد ظهور المعاينة واستخدم التجربة المجانية','Confirm displayed and use free trial'));acknowledge.type='button';acknowledge.id='product-cover-ack';acknowledge.className='secondary';
 const use=el('button',say('اعتمد المقترح','Accept proposal'));use.type='button';use.id='product-cover-use';use.className='primary';use.disabled=true;
 let boxes=[],snapshot=null,shown=null,acknowledged=false,busy=false,generation=0,expiryTimer=null,requestInFlight=false,withdrawing=false;
 const canRevoke=()=>client.hasRevocableRequest?.()===true;
 const live=()=>panel.isConnected&&!panel.closest('[hidden]');
 const readFacts=()=>{try{return currentFacts();}catch{return null;}};
 const selection=()=>boxes.filter(x=>x.box.checked).map(x=>({kind:x.kind,text:x.text}));
 const requirements=()=>req.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const requirementsValid=()=>{const a=requirements();return a.length>=1&&a.length<=3&&a.every(x=>[...x].length<=120)&&a.reduce((n,x)=>n+[...x].length,0)<=260&&new Set(a.map(x=>x.normalize('NFC').toLocaleLowerCase('en-US').replace(/\s+/g,' '))).size===a.length;};
 const key=()=>JSON.stringify({facts:readFacts(),selections:selection(),requirements:requirements(),draft:getDraft?.()});
 const matches=()=>snapshot!==null&&snapshot===key();
 const enabled=()=>client.available()&&consent.checked&&selection().length>0&&requirementsValid()&&!busy&&!shown&&!canRevoke();
 function paint(){const a=requirements();requirementCount.textContent=say('المتطلبات: ','Requirements: ')+a.length+'/3 · '+a.reduce((n,x)=>n+[...x].length,0)+'/260'+(a.length&&!requirementsValid()?say(' — اكتب متطلبات مختلفة، كل سطر 120 حرف بحد أقصى.',' — Use distinct requirements, up to 120 characters per line.'):'');request.disabled=!enabled();check.disabled=busy||!!shown;const locked=busy||!!shown||canRevoke();req.disabled=locked;for(const x of boxes)x.box.disabled=locked;consent.disabled=busy;revoke.hidden=!consent.checked&&!shown&&!canRevoke();revoke.disabled=withdrawing||(busy&&!requestInFlight);acknowledge.disabled=busy||acknowledged||!shown||!matches()||client.canAcknowledge?.()!==true;use.disabled=busy||!acknowledged||!shown||!matches()||!client.canApply();}
 function clear(){clearTimeout(expiryTimer);expiryTimer=null;generation++;snapshot=null;shown=null;acknowledged=false;body.textContent='';old.textContent='';evidence.replaceChildren();result.hidden=true;consent.checked=false;paint();}
 function change(){feedback.textContent='';if(shown||snapshot!==null||canRevoke()){consent.checked=false;void withdraw();return;}consent.checked=false;paint();}
 // Initial selections are intentionally unchecked; only whole visible values,
 // never editable snippets/name/contact/hidden facts, are offered.
 function facts(){factsBox.replaceChildren();boxes=[];const f=readFacts();for(const [kind,label] of [['summary',say('النبذة الظاهرة','Visible summary')],['example',say('مثال الخبرة الظاهر','Visible experience example')]]){
  const text=f?.[kind];if(!text)continue;const box=el('input');box.type='checkbox';box.id='product-cover-fact-'+kind;box.addEventListener('change',change);const l=el('label');l.className='toggle';l.append(box,el('strong',label));const p=el('p',text);p.dir='auto';factsBox.append(l,p);boxes.push({kind,text,box});
 }}
 req.addEventListener('input',change);consent.addEventListener('change',()=>{if(!consent.checked){void withdraw();}else paint();});
 check.addEventListener('click',async()=>{feedback.textContent='';busy=true;paint();const ticket=generation,r=await client.check();if(!live()||ticket!==generation)return;busy=false;form.hidden=!r.ok||!r.available;status.textContent=coverTrialStatus(r,uiLang);paint();});
 async function withdraw(){if(withdrawing)return;const ticket=++generation;withdrawing=true;requestInFlight=false;busy=true;paint();const wasConfirmed=acknowledged;const v=await client.revoke();if(ticket!==generation)return;withdrawing=false;busy=false;clear();if(live())status.textContent=wasConfirmed?say('اتلغت المعاينة والمسودة زي ما هي. التجربة اللي تأكدت من الخادم مش بتترجع.','Preview discarded; local draft unchanged. The server-confirmed trial is not restored.'):v.ok?say('اتسحبت الموافقة؛ مش هنطبّق النص. النص اللي اتبعت بالفعل لا يمكن استرجاعه، ومفيش وعد بإرجاع محاولة.','Consent withdrawn; nothing applied. Already transmitted text cannot be recalled, and no attempt refund is promised.'):say('اتسحبت الموافقة محليًا؛ تأكيد الخادم غير متاح. لا نفترض حالة الرصيد؛ تحقق من الإتاحة.','Consent withdrawn locally; server confirmation unknown. Credit state is not inferred; check availability.');}
 revoke.addEventListener('click',withdraw);
 request.addEventListener('click',async()=>{if(!enabled())return;const f=readFacts();if(!f)return;const ticket=generation;snapshot=key();requestInFlight=true;busy=true;paint();status.textContent=say('بنطلب معاينة واحدة...','Requesting one preview…');
  let privateTerms;try{privateTerms=getPrivateTerms?.()??[];}catch{privateTerms=null;}
  const v=await client.preview({facts:f,selections:selection(),requirements:requirements(),locale,consent:true,localPrivateTerms:privateTerms});if(ticket!==generation)return;requestInFlight=false;busy=false;
  if(!live()||!consent.checked||!matches()){client.invalidate();clear();return;}
  if(!v.ok){clear();feedback.textContent=previewFailureMessage(v.reason,uiLang);status.textContent=say('لا توجد معاينة مؤكدة.','No verified preview.');req.focus();return;}
  shown=v;old.textContent=getDraft?.()||say('لا توجد مسودة حالية.','No current draft.');body.textContent=v.proposed;evidence.append(el('p',say('الحقائق المستخدمة: ','Exact facts: ')+v.evidence.map(x=>x.text).join(' · ')),el('p',say('المتطلب المختار للنقاش: ','Selected requirement to discuss: ')+v.targetRequirements.map(x=>x.text).join(' · ')));
  result.hidden=false;clearTimeout(expiryTimer);expiryTimer=setTimeout(()=>{if(!shown||!live())return;feedback.textContent=say('انتهت مهلة المعاينة؛ احتفظ بمسودتك أو ألغ المعاينة وتحقق من الإتاحة.','The preview expired. Keep your draft or discard the preview and check availability.');paint();},Math.max(0,v.expiresAt-Date.now()+25));reviewTitle.focus({preventScroll:true});reviewTitle.scrollIntoView({block:'start'});status.textContent=say('راجع المعاينة، مش محفوظة.','Review the preview; it is not saved.');paint();
 });
 acknowledge.addEventListener('click',async()=>{if(!live()||!shown||!matches()||!consent.checked||document.visibilityState!=='visible'||body.textContent!==shown.proposed||busy||client.canAcknowledge?.()!==true)return;const ticket=generation;busy=true;paint();const v=await client.acknowledgeDisplayed(true);if(ticket!==generation||!live()||!matches())return;busy=false;acknowledged=v.ok;status.textContent=v.ok?say('تم تأكيد التجربة من الخادم. اعتمد النص لو مناسب.','Trial delivery confirmed by server. Accept only if the text suits you.'):say('تأكيد العرض غير محسوم. لا نفترض حالة الرصيد.','Delivery unconfirmed. Credit state is not inferred.');paint();});
 use.addEventListener('click',()=>{if(!shown||!acknowledged||!consent.checked)return;if(!matches()||!client.canApply()){client.invalidate();clear();status.textContent=say('اتغيّر الحساب أو المسودة أو انتهت المعاينة. راجع من جديد.','Account, draft or preview changed. Review again.');return;}if(applyDraft(shown.proposed,getDraft())===true){client.invalidate();clear();status.textContent=say('تم اعتماد النص بعد مراجعتك.','Proposal accepted after review.');}});
 const compare=el('div');compare.className='cover-compare';const a=el('div'),b=el('div');a.append(el('h4',say('المسودة الحالية','Current draft')),old);b.append(el('h4',say('المقترح','Proposed draft')),body);compare.append(a,b);
 const controls=el('div');controls.className='cover-actions';controls.append(acknowledge,use);result.append(reviewTitle,compare,evidence,controls);
 const reqLabel=el('label');reqLabel.className='field';reqLabel.append(el('span',say('متطلبات محددة من الإعلان، كل متطلب في سطر (حد أقصى 3، مش إعلان الوظيفة بالكامل)','Reviewed job requirements, one per line (maximum 3, not the full job posting)')),req);
 const consentLabel=el('label');consentLabel.className='toggle cover-confirm';consentLabel.append(consent,el('span',say('راجعت الحقائق والمتطلبات المختارة، بدون أسماء أو بيانات تعريفية، وأوافق على إرسالها للمعاينة. لو فيها بيانات خاصة عدّل المصدر أولًا.','I reviewed the selected whole facts and requirements, removed identifying details, and consent to sending them for this preview. Edit the source first if it contains personal data.')));
 form.append(factsBox,reqLabel,requirementCount,feedback,consentLabel,request,result);panel.append(el('h2',say('تخصيص الخطاب بالذكاء الاصطناعي','AI-assisted cover tailoring')),info,quotaExplain,check,status,form,revoke);
 facts();paint();return panel;
}
