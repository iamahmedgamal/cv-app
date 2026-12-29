import {createLocalSpeechCapture,voiceAvailability,reviewedAppend,VOICE_MAX_CHARS} from './local-voice.js';
// A temporary review draft lives only in this mounted panel. No listening
// starts until a person's explicit action, and no profile edit until Apply.
export function createLocalVoicePanel({h,uiLang,enabled,getContext,commit,Recognition=globalThis.SpeechRecognition,secure=globalThis.isSecureContext===true}){
 const ar=uiLang==='ar',say=(a,b)=>ar?a:b;
 const status=h('p',{class:'import-hint','aria-live':'polite',role:'status'});
 const draft=h('textarea',{class:'field-input',rows:4,dir:'auto',maxlength:String(VOICE_MAX_CHARS),'aria-label':say('راجع نص الكلام','Review transcript')});
 const locale=h('select',{class:'field-input','aria-label':say('لغة النبذة','Summary language')},h('option',{value:'ar'},'العربية'),h('option',{value:'en'},'English'));locale.value=uiLang==='ar'?'ar':'en';
 const launch=h('button',{type:'button',class:'secondary'},say('ابدأ الإملاء المحلي','Start local dictation'));
 const stop=h('button',{type:'button',class:'secondary',disabled:true},say('وقف الإملاء','Stop dictation'));
 const clear=h('button',{type:'button',class:'ghost'},say('امسح المسودة','Clear draft'));
 const apply=h('button',{type:'button',class:'primary',disabled:true},say('أضف للنبذة','Append to summary'));
 const confirmation=h('input',{type:'checkbox'});
 const checkbox=h('label',{class:'field'},h('span',{},confirmation,' ',say('راجعت كل الكلمات والأرقام وأنا موافق أضيف النص للنبذة المشتركة.','I checked every word and number and agree to append this to my shared profile summary.')));
 const note=h('p',{class:'import-hint'},say('المسودة مؤقتة، لا تُحفظ ولا تُرسل لخدمة صوتية من التطبيق. عند التأكيد، النبذة تتحفظ وتخضع لإعدادات المزامنة الحالية. مفيش اقتراح أو ترجمة تلقائية.','The draft is temporary; the app does not save it or send it to a speech service. After confirmation, the summary saves and follows your existing sync settings. Nothing is automatically generated or translated.'));
 const panel=h('details',{id:'local-voice-panel',class:'visibility-options'},h('summary',{},say('راجع نصك قبل إضافته للنبذة','Review a transcript before adding to summary')),note,
   h('label',{class:'field'},h('span',{class:'field-label'},say('اللغة','Language')),locale),status,
   h('div',{class:'pair'},launch,stop),
   h('label',{class:'field'},h('span',{class:'field-label'},say('اكتب أو الصق النص وراجعه','Type or paste your text and review it')),draft),checkbox,h('div',{class:'pair'},apply,clear));
 let controller=null,session=null,baseline='',recording=false,state='disabled',disposed=false;
 const context=()=>getContext(locale.value);
 const same=(a,b)=>a&&b&&a.owner===b.owner&&a.epoch===b.epoch&&a.cvId===b.cvId&&a.locale===b.locale&&a.original===b.original;
 const resetConfirmation=()=>{confirmation.checked=false;session=null};
 function update(){
  const busy=recording||state==='checking';
  const available=voiceAvailability({enabled,Recognition,secure,locale:locale.value});
  launch.disabled=busy||available!=='check-required'||!!draft.value.trim();
  stop.disabled=!recording;
  locale.disabled=busy||!!draft.value;draft.readOnly=busy;checkbox.hidden=busy;
  apply.disabled=busy||!confirmation.checked||!same(session,context())||reviewedAppend(session?.original,draft.value)===null;
 }
 const messages={
  disabled:say('الإملاء الصوتي غير مُفعّل في هذه النسخة. تقدر تكتب أو تلصق نص راجعته.','Voice dictation is not enabled in this build. Type or paste a reviewed transcript.'),
  unsupported:say('المتصفح لا يضمن الإملاء على الجهاز. استخدم الكتابة أو اللصق.','This browser cannot guarantee on-device dictation. Type or paste instead.'),
  'check-required':say('لو حزمة اللغة المحلية مثبتة، تقدر تبدأ بعد موافقتك على الميكروفون.','If the local language pack is installed, you can start after granting microphone permission.'),
  checking:say('بنتأكد من توفر حزمة اللغة على الجهاز…','Checking for an installed on-device language pack…'),
  'pack-unavailable':say('حزمة اللغة المحلية غير جاهزة. مفيش تحويل سحابي؛ اكتب أو الصق النص.','The local language pack is not ready. No cloud dictation is used; type or paste.'),
  listening:say('الإملاء المحلي شغال. وقف لما تخلص.','Local dictation is listening. Stop when you finish.'),
  ended:say('الإملاء انتهى. راجع النص والأرقام قبل إضافتهم.','Dictation ended. Review the words and numbers before adding them.'),
  error:say('الإملاء مش متاح أو إذن الميكروفون مرفوض. اكتب أو الصق النص.','Dictation unavailable or microphone permission denied. Type or paste instead.'),
  'too-long':say('الحد 1000 حرف. راجع الجزء اللي اتكتب قبل الإضافة.','The limit is 1000 characters. Review the captured part before adding.'),
  changed:say('الملف أو الحساب اتغيّر. المسودة لم تتحفظ؛ راجعها من جديد.','The profile or account changed. The draft was not saved; review again.'),
  applied:say('تمت إضافة النص اللي راجعته للنبذة.','Your reviewed text was appended to the summary.')
 };
 const setState=s=>{if(disposed)return;state=s;recording=s==='listening';status.textContent=messages[s]??messages.error;update()};
 const cancelCapture=()=>{controller?.cancel();controller=null;recording=false;setState(voiceAvailability({enabled,Recognition,secure,locale:locale.value}))};
 locale.onchange=()=>{cancelCapture();draft.value='';resetConfirmation();update()};
 draft.oninput=()=>{resetConfirmation();update()};
 confirmation.onchange=()=>{session=confirmation.checked?context():null;update()};
 launch.onclick=()=>{
  if(disposed||launch.disabled||!panel.open||!context())return;
  resetConfirmation();baseline=draft.value;const selected=context();
  controller=createLocalSpeechCapture({Recognition,enabled,secure,locale:locale.value,
   stillAllowed:()=>!disposed&&panel.isConnected&&panel.open&&same(selected,context())&&!document.hidden,
   onState:setState,onText:text=>{draft.value=baseline+text;resetConfirmation();update()}});
  controller.begin();
 };
 stop.onclick=()=>controller?.stop();
 clear.onclick=()=>{cancelCapture();draft.value='';resetConfirmation();update()};
 apply.onclick=()=>{
  const append=reviewedAppend(session?.original,draft.value),current=context();
  if(!confirmation.checked||!same(session,current)||append===null){resetConfirmation();setState('changed');return}
  if(commit(current,append)){draft.value='';resetConfirmation();setState('applied')}else{resetConfirmation();setState('changed')}
 };
 panel.addEventListener('toggle',()=>{if(!panel.open)cancelCapture()});
 setState(voiceAvailability({enabled,Recognition,secure,locale:locale.value}));
 return {panel,announceApplied(){setState('applied')},dispose(){disposed=true;controller?.cancel();controller=null;draft.value='';session=null},suspend(){cancelCapture();resetConfirmation();draft.value='';update()}};
}
