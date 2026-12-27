// Future UI integration seam: mounted only by an independently verified
// staging client. No app code constructs that client at this checkpoint.
export function mountCoverAiPanel({client,currentFacts,locale,uiLang}) {
 if(client?.available?.()!==true)return null;
 const ar=uiLang==='ar',say=(a,b)=>ar?a:b;
 const el=(tag,text)=>{const x=document.createElement(tag);if(text)x.textContent=text;return x;};
 const panel=el('section');panel.className='cover-notes';panel.id='staging-cover-ai';
 const sourceKind=el('select');sourceKind.className='field-input';
 for(const [kind,label] of [['summary',say('النبذة الظاهرة','Visible summary')],['example',say('مثال الخبرة الظاهر','Visible experience example')]]){const o=el('option',label);o.value=kind;sourceKind.append(o);}
 const picked=el('textarea');picked.className='field-input';picked.maxLength=360;picked.rows=4;picked.dir='auto';
 const job=el('textarea');job.className='field-input';job.maxLength=260;job.rows=3;job.dir='auto';
 const consent=el('input');consent.type='checkbox';
 const send=el('button',say('اطلب معاينة AI','Request AI preview'));send.type='button';send.className='secondary';send.disabled=true;
 const status=el('p');status.setAttribute('role','status');
 const result=el('div');result.setAttribute('aria-live','polite');
 const acknowledge=el('button',say('أكد إن المعاينة ظهرت','Confirm preview displayed'));acknowledge.type='button';acknowledge.className='secondary';acknowledge.hidden=true;
 let pendingPreview=null,inflight=false;
 const label=(name,node)=>{const l=el('label');l.className='field';l.append(el('span',name),node);return l;};
 function refreshSelection(){try{picked.value=currentFacts()[sourceKind.value]||'';}catch{picked.value='';}changed();}
 function changed(){
  consent.checked=false;send.disabled=true;pendingPreview=null;acknowledge.hidden=true;result.replaceChildren();
  // A deliberate change invalidates any unacknowledged response; an in-flight
  // result must never land in changed facts. No client-side charge inference.
  client.invalidate();
 }
 sourceKind.addEventListener('change',refreshSelection);
 for(const x of [picked,job])x.addEventListener('input',changed);
 consent.addEventListener('change',()=>send.disabled=inflight||!consent.checked);
 const displayed=()=>panel.isConnected&&!panel.closest('[hidden]')&&document.visibilityState==='visible'&&!!pendingPreview&&result.textContent.includes(pendingPreview)&&(()=>{const r=result.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight&&r.width>0&&r.height>0;})();
 async function ack(){
  if(!displayed()||inflight)return;
  inflight=true;acknowledge.disabled=true;
  const a=await client.acknowledgeDisplayed(true);
  inflight=false;acknowledge.disabled=false;
  if(!panel.isConnected)return;
  if(a.ok){status.textContent=say('تم تأكيد عرض المعاينة. القرار والتطبيق بإيدك.','Preview delivery acknowledged. Review and edit yourself.');acknowledge.hidden=true;}
  else {status.textContent=say('تعذر تأكيد العرض؛ لا نفترض حالة الرصيد.','Delivery acknowledgment unconfirmed; credit state unknown.');acknowledge.hidden=false;}
 }
 acknowledge.addEventListener('click',ack);
 send.addEventListener('click',async()=>{
  if(inflight||!consent.checked||client.available()!==true)return;
  inflight=true;send.disabled=true;result.replaceChildren();acknowledge.hidden=true;status.textContent=say('بنطلب المعاينة...','Requesting preview…');
  let facts;try{facts=currentFacts();}catch{facts=null;}
  const original=[sourceKind.value,picked.value,job.value,facts?.[sourceKind.value]];
  const v=await client.preview({facts,selections:[{kind:original[0],text:original[1]}],jobExcerpt:original[2],locale,consent:true,fictionalOnly:true});
  inflight=false;send.disabled=!consent.checked;
  let latest;try{latest=currentFacts()?.[sourceKind.value]}catch{latest=null;}
  if(!panel.isConnected||panel.closest('[hidden]')||!consent.checked||original[0]!==sourceKind.value||original[1]!==picked.value||original[2]!==job.value||original[3]!==latest){client.invalidate();return;}
  if(!v.ok){status.textContent=say('المعاينة غير متاحة أو النص محتاج مراجعة. المسودة المحلية مجانية.','Preview unavailable or the selection needs review. Local drafting remains free.');return;}
  pendingPreview=v.proposed;
  result.append(el('h4',say('معاينة للمراجعة فقط','Review-only preview')),el('pre',v.proposed),el('p',say('الأدلة: ','Evidence: ')+v.evidence.join(' · ')),el('p',say('معلومات غير موجودة: ','Not evidenced: ')+v.missingInfo.join(' · ')));
  acknowledge.hidden=false;
  status.textContent=say('راجع النص. مش هيتطبق أو يتحفظ تلقائيًا.','Review the text. It is not automatically applied or saved.');
  // Acknowledge only after actual displayed result, never upon raw receipt.
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>requestAnimationFrame(()=>{if(displayed())void ack();}));
 });
 const consentLabel=el('label');consentLabel.className='toggle';consentLabel.append(consent,el('span',say('راجعت النصين الوهميين وحذفت أي بيانات تعريفية، وأوافق على إرسال النص المحدد للمعاينة؛ تجربة ناجحة واحدة للحساب حسب الخادم.','I reviewed both fictional excerpts, removed identifying data, and consent to sending the selected text; one successful trial per account, server-authoritative.')));
 panel.append(el('h3',say('معاينة AI تجريبية للخطاب','Staging AI cover preview')),el('p',say('اختر جزءًا أصليًا من الحقائق الظاهرة؛ اختصر بالاختيار بدل إعادة الكتابة. لا ترسل سيرة كاملة أو بيانات حقيقية.','Choose an exact substring of visible evidence; shorten by selection, not rewriting. Never send a full CV or real data.')),label(say('نوع المصدر','Source kind'),sourceKind),label(say('النص الذي سيُرسل','Exact text to send'),picked),label(say('جزء من متطلبات الوظيفة، بدون بيانات تعريفية','Fictional redacted job requirements excerpt'),job),consentLabel,send,status,result,acknowledge);
 refreshSelection();return panel;
}
