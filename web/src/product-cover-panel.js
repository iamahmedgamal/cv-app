// Product UI for the separately protected typed route. No fixture IDs or
// free-form rewriting. No UI at all if the reviewed transport is unconfigured.
export function mountProductCoverPanel({client,currentFacts,getDraft,applyDraft,locale,uiLang}={}){
 if(client?.configured?.()!==true)return null;
 const ar=uiLang==='ar',say=(a,b)=>ar?a:b;
 const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
 const panel=el('section');panel.className='card product-cover-panel';panel.id='product-cover-ai';
 const info=el('p',say('معاينة AI لاختيار أنسب متطلب من اللي هتراجعه. الكلام نفسه بيتكوّن من حقائقك بالحرف، من غير اختراع خبرات. المسودة المحلية مجانية وموجودة حتى لو الخدمة غير متاحة.','AI selects a relevant reviewed job requirement. The letter uses your exact facts, not invented experience. Local drafting stays available for free.'));
 const check=el('button',say('تحقق من الإتاحة','Check online availability'));check.className='secondary';check.type='button';check.id='product-cover-check';
 const status=el('p');status.id='product-cover-status';status.setAttribute('role','status');
 const factsBox=el('div'),form=el('div');form.hidden=true;
 const req=el('textarea');req.className='field-input';req.id='product-cover-requirements';req.rows=3;req.maxLength=260;req.dir='auto';
 const consent=el('input');consent.type='checkbox';consent.id='product-cover-consent';
 const request=el('button',say('اطلب معاينة من الحقائق المحددة','Request selected-fact preview'));request.type='button';request.id='product-cover-request';request.className='primary';request.disabled=true;
 const revoke=el('button',say('اسحب الموافقة واحتفظ بالمسودة','Withdraw consent and keep draft'));revoke.type='button';revoke.id='product-cover-revoke';revoke.className='ghost';
 const result=el('section');result.hidden=true;result.id='product-cover-result';result.className='cover-review';const body=el('pre');body.className='cover-compare-text';body.id='product-cover-proposal';body.dir=locale==='ar'?'rtl':'ltr';
 const old=el('pre');old.className='cover-compare-text';old.dir=body.dir;
 const evidence=el('div');evidence.className='cover-notes';const reviewTitle=el('h3',say('معاينة للمراجعة قبل الحفظ','Review before saving'));reviewTitle.tabIndex=-1;
 const acknowledge=el('button',say('أكد إن المعاينة ظهرت (تستهلك التجربة المجانية)','Confirm preview displayed (uses free trial)'));acknowledge.type='button';acknowledge.id='product-cover-ack';acknowledge.className='secondary';
 const use=el('button',say('اعتمد المقترح','Accept proposal'));use.type='button';use.id='product-cover-use';use.className='primary';use.disabled=true;
 let boxes=[],snapshot=null,shown=null,acknowledged=false,busy=false,generation=0;
 const live=()=>panel.isConnected&&!panel.closest('[hidden]');
 const readFacts=()=>{try{return currentFacts();}catch{return null;}};
 const selection=()=>boxes.filter(x=>x.box.checked).map(x=>({kind:x.kind,text:x.text}));
 const requirements=()=>req.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const key=()=>JSON.stringify({facts:readFacts(),selections:selection(),requirements:requirements(),draft:getDraft?.()});
 const matches=()=>snapshot!==null&&snapshot===key();
 const enabled=()=>client.available()&&consent.checked&&selection().length>0&&requirements().length>0&&!busy&&!shown;
 function paint(){request.disabled=!enabled();check.disabled=busy||!!shown;acknowledge.disabled=busy||acknowledged||!shown||!matches();use.disabled=busy||!acknowledged||!shown||!matches()||!client.canApply();}
 function clear(){generation++;snapshot=null;shown=null;acknowledged=false;body.textContent='';old.textContent='';evidence.replaceChildren();result.hidden=true;consent.checked=false;paint();}
 function change(){const hadPreview=shown||busy||snapshot!==null;if(hadPreview){client.invalidate();clear();status.textContent=say('اتغيّر الاختيار. تحقق من الإتاحة وراجع الموافقة من جديد.','Selection changed. Check availability and review consent again.');}else{consent.checked=false;paint();}}
 // Initial selections are intentionally unchecked; only whole visible values,
 // never editable snippets/name/contact/hidden facts, are offered.
 function facts(){factsBox.replaceChildren();boxes=[];const f=readFacts();for(const [kind,label] of [['summary',say('النبذة الظاهرة','Visible summary')],['example',say('مثال الخبرة الظاهر','Visible experience example')]]){
  const text=f?.[kind];if(!text)continue;const box=el('input');box.type='checkbox';box.id='product-cover-fact-'+kind;box.addEventListener('change',change);const l=el('label');l.className='toggle';l.append(box,el('strong',label));const p=el('p',text);p.dir='auto';factsBox.append(l,p);boxes.push({kind,text,box});
 }}
 req.addEventListener('input',change);consent.addEventListener('change',()=>{if(!consent.checked){void withdraw();}else paint();});
 check.addEventListener('click',async()=>{busy=true;paint();const ticket=generation,r=await client.check();busy=false;if(!live()||ticket!==generation)return;if(!r.ok){status.textContent=say('الخدمة غير متاحة. استخدم المسودة المحلية.','Online service unavailable. Use local drafting.');form.hidden=true;paint();return;}form.hidden=!r.available;status.textContent=r.available?say('متاحة حاليًا حسب الخادم. تجربة خطاب واحدة ناجحة للحساب. المحاولات المتبقية اليوم: ','Currently available by server check. One successful cover trial per account. Attempts today remaining: ')+r.remainingToday:say('التجربة أو الحصة غير متاحة. المسودة المحلية مجانية.','Trial or quota unavailable. Local drafting remains free.');paint();});
 async function withdraw(){++generation;busy=true;paint();const v=await client.revoke();busy=false;clear();if(live())status.textContent=v.ok?say('اتسحبت الموافقة؛ مش هنطبّق النص. النص اللي اتبعت بالفعل لا يمكن استرجاعه.','Consent withdrawn; nothing applied. Already transmitted text cannot be recalled.'):say('اتسحبت الموافقة محليًا؛ تأكيد الخادم غير متاح. لا نفترض حالة الرصيد.','Consent withdrawn locally; server confirmation unknown. Credit state is not inferred.');}
 revoke.addEventListener('click',withdraw);
 request.addEventListener('click',async()=>{if(!enabled())return;const f=readFacts();if(!f)return;const ticket=generation;snapshot=key();busy=true;paint();status.textContent=say('بنطلب معاينة واحدة...','Requesting one preview…');
  const v=await client.preview({facts:f,selections:selection(),requirements:requirements(),locale,consent:true});busy=false;
  if(!live()||ticket!==generation||!consent.checked||!matches()){client.invalidate();clear();return;}
  if(!v.ok){clear();status.textContent=say('لا توجد معاينة مؤكدة. المسودة المحلية متاحة، لا نعيد الطلب تلقائيًا.','No verified preview. Local drafting is available; no automatic retry.');return;}
  shown=v;old.textContent=getDraft?.()||say('لا توجد مسودة حالية.','No current draft.');body.textContent=v.proposed;evidence.append(el('p',say('الحقائق المستخدمة: ','Exact facts: ')+v.evidence.map(x=>x.text).join(' · ')),el('p',say('المتطلب المختار للنقاش: ','Selected requirement to discuss: ')+v.targetRequirements.map(x=>x.text).join(' · ')));
  result.hidden=false;reviewTitle.focus({preventScroll:true});reviewTitle.scrollIntoView({block:'start'});status.textContent=say('راجع المعاينة، مش محفوظة.','Review the preview; it is not saved.');paint();
 });
 acknowledge.addEventListener('click',async()=>{if(!live()||!shown||!matches()||!consent.checked||document.visibilityState!=='visible'||body.textContent!==shown.proposed||busy)return;const ticket=generation;busy=true;paint();const v=await client.acknowledgeDisplayed(true);busy=false;if(ticket!==generation||!live()||!matches())return;acknowledged=v.ok;status.textContent=v.ok?say('تم تأكيد التجربة من الخادم. اعتمد النص لو مناسب.','Trial delivery confirmed by server. Accept only if the text suits you.'):say('تأكيد العرض غير محسوم. لا نفترض حالة الرصيد.','Delivery unconfirmed. Credit state is not inferred.');paint();});
 use.addEventListener('click',()=>{if(!shown||!acknowledged||!consent.checked)return;if(!matches()||!client.canApply()){client.invalidate();clear();status.textContent=say('اتغيّر الحساب أو المسودة أو انتهت المعاينة. راجع من جديد.','Account, draft or preview changed. Review again.');return;}if(applyDraft(shown.proposed,getDraft())===true){client.invalidate();clear();status.textContent=say('تم اعتماد النص بعد مراجعتك.','Proposal accepted after review.');}});
 const compare=el('div');compare.className='cover-compare';const a=el('div'),b=el('div');a.append(el('h4',say('المسودة الحالية','Current draft')),old);b.append(el('h4',say('المقترح','Proposed draft')),body);compare.append(a,b);
 const controls=el('div');controls.className='cover-actions';controls.append(acknowledge,use);result.append(reviewTitle,compare,evidence,controls);
 const reqLabel=el('label');reqLabel.className='field';reqLabel.append(el('span',say('متطلبات محددة من الإعلان، كل متطلب في سطر (حد أقصى 3)','Reviewed job requirements, one per line (maximum 3)')),req);
 const consentLabel=el('label');consentLabel.className='toggle cover-confirm';consentLabel.append(consent,el('span',say('راجعت الحقائق والمتطلبات المختارة، بدون أسماء أو بيانات تعريفية، وأوافق على إرسالها للمعاينة. لو فيها بيانات خاصة عدّل المصدر أولًا.','I reviewed the selected whole facts and requirements, removed identifying details, and consent to sending them for this preview. Edit the source first if it contains personal data.')));
 form.append(factsBox,reqLabel,consentLabel,request,revoke,result);panel.append(el('h2',say('تخصيص الخطاب بالذكاء الاصطناعي','AI-assisted cover tailoring')),info,check,status,form);
 facts();paint();return panel;
}
