// The cover letter screen: paste the posting, get a letter built from the CV, edit it, copy it.
//
// The letter is never presented as finished prose from a machine. The screen shows the two lists that matter — the
// posting's words the CV backs up, and the ones it does not — so the person can see exactly what the letter is built on
// and what they still have to say themselves.
import { reviewedCoverFacts } from './cover.js';
import { visibleCoverProfile } from './local-coach.js';
import { resolve } from './resolve.generated.js';
import { saveLocalPacketCover } from './local-packet.js';
import {prepareLocalCoverPreview,acceptLocalCoverPreview} from './cover-draft-review.js';
import { mountCoverAiPanel } from './cover-ai-panel.js';
import {mountProductCoverPanel} from './product-cover-panel.js';
import {localCoverPrivateTerms} from './product-cover-privacy.js';

const h = (tag, props, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(4)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};

export function mountCover(host, ctx) {
  const { doc, cv, t, uiLang, onChange, onCreatePacket } = ctx;
  const ar = uiLang === 'ar';
  const locale = cv.locale === 'ar' ? 'ar' : 'en';
  doc.cover = doc.cover && typeof doc.cover === 'object' ? doc.cover : { posting: '', role: '', company: '', text: '' };
  const state = doc.cover;

  // The newest tracked application names the job, so the letter does not start by asking for what the tracker knows.
  const latest = (doc.applications || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];

  const posting = h('textarea', { class: 'field-input cover-posting', maxlength:10000, dir: 'auto', rows: 4, placeholder: t('coverPaste'), value: state.posting || '' });
  const role = h('input', { class: 'field-input', maxlength:140, dir: 'auto', value: state.role || (latest && latest.role) || '', placeholder: t('appRole') });
  const company = h('input', { class: 'field-input', maxlength:140, dir: 'auto', value: state.company || (latest && latest.company) || '', placeholder: t('appCompany') });
  const out = h('textarea', { class: 'field-input cover-text', dir: locale === 'ar' ? 'rtl' : 'ltr', rows: 14, maxlength:20000, value: state.text || '' });
  const notes = h('div', { class: 'cover-notes' });
  const say=(a,b)=>ar?a:b;let reviewed=null,pending=null;
  const currentFacts=()=>reviewedCoverFacts(visibleCoverProfile(resolve(doc,cv.id)),locale,posting.value);
  const sourceNotes=h('dl',{id:'cover-facts-preview','aria-live':'polite',class:'cover-facts'});
  const feedback=h('p',{id:'cover-feedback',class:'cover-feedback',role:'status','aria-live':'polite'});
  const confirm=h('input',{type:'checkbox',id:'cover-confirm-facts','aria-describedby':'cover-feedback'});
  const summary=h('input',{type:'checkbox',checked:true}),example=h('input',{type:'checkbox',checked:true}),matches=h('input',{type:'checkbox',checked:true});
  const toggle=(box,label)=>h('label',{class:box===confirm?'toggle cover-confirm':'toggle cover-option'},box,h('span',{},label));
  const fact=(label,value)=>h('div',{class:'cover-fact'},h('dt',{},label),h('dd',{dir:'auto'},value||'—'));
  const previewFacts=()=>{const wasConfirmed=confirm.checked;clearProposal();let f;try{f=currentFacts()}catch{reviewed=null;confirm.checked=false;sourceNotes.textContent=say('نسخة السيرة غير متاحة الآن.','This CV version is unavailable.');return}reviewed=JSON.stringify(f);sourceNotes.replaceChildren(
    fact(say('الاسم الظاهر','Visible name'),f.name),
    fact(say('المسمى الظاهر','Visible headline'),f.headline),
    fact(say('النبذة الظاهرة','Visible summary'),f.summary),
    fact(say('مثال خبرة ظاهر','Visible experience example'),f.example),
    fact(say('كلمات مشتركة فقط','Literal overlapping terms'),f.matched.join(' · ')),
    fact(say('كلمات لا تظهر في النسخة؛ ليست مؤهلات مفقودة مؤكدة','Terms not found in this version; not proof of missing qualifications'),f.missing.join(' · ')));confirm.checked=false;if(wasConfirmed)feedback.textContent=say('اتغيّرت الاختيارات. راجعها وأكّد من جديد.','Your choices changed. Review and confirm again.');};
  for(const el of [posting,role,company,summary,example,matches])el.addEventListener(el.type==='checkbox'?'change':'input',previewFacts);
  const status = h('span', { class: 'cover-status',role:'status','aria-live':'polite' });
  // No product build supplies aiCoverClient yet; no fake/disabled feature is advertised.
  const aiPanel = mountCoverAiPanel({client:ctx.aiCoverClient,currentFacts,locale,uiLang});

  const oldText=h('pre',{class:'cover-compare-text',dir:locale==='ar'?'rtl':'ltr'});
  const newText=h('pre',{class:'cover-compare-text',dir:locale==='ar'?'rtl':'ltr'});
  const reviewStatus=h('p',{role:'status','aria-live':'polite'});
  const reviewPanel=h('section',{class:'cover-review',hidden:true,id:'cover-draft-review','aria-labelledby':'cover-review-title'},
    h('h3',{id:'cover-review-title',tabindex:'-1'},say('راجع التغييرات قبل الحفظ','Review before saving')),
    h('p',{class:'import-hint'},say('المعاينة لم تُحفظ. يمكنك الاحتفاظ بمسودتك الحالية أو اعتماد النص المقترح ثم تعديله.','This preview is not saved. Keep your current draft or accept the proposed text and edit it.')),
    h('div',{class:'cover-compare'},
      h('div',{},h('h4',{},say('المسودة الحالية','Current draft')),oldText),
      h('div',{},h('h4',{},say('المقترح المحلي','Local proposal')),newText)),
    reviewStatus,
    h('div',{class:'cover-actions'},
      h('button',{class:'primary',type:'button',id:'cover-accept-preview',onclick:accept},say('اعتمد المقترح','Accept proposal')),
      h('button',{class:'ghost',type:'button',id:'cover-discard-preview',onclick:()=>{clearProposal();feedback.textContent=say('احتفظنا بمسودتك زي ما هي.','Your existing draft is unchanged.');host.querySelector('#cover-generate')?.focus();}},say('احتفظ بمسودتي','Keep my draft'))));
  function clearProposal(){pending=null;reviewPanel.hidden=true;oldText.textContent='';newText.textContent='';reviewStatus.textContent='';}
  function capture(facts){return {cvId:cv.id,facts,locale,role:role.value,company:company.value,includeSummary:summary.checked,includeExample:example.checked,includeMatches:matches.checked,previousText:out.value,confirmed:confirm.checked};}
  confirm.addEventListener('change',()=>{if(!confirm.checked)clearProposal();feedback.textContent=confirm.checked?say('جاهز للمعاينة. النص مش هيتحفظ إلا لما تعتمده.','Ready to preview. Nothing is saved until you accept.'):'';});
  previewFacts();
  const save = () => {
    state.posting = posting.value;
    state.role = role.value;
    state.company = company.value;
    state.text = out.value;
    saveLocalPacketCover(doc,state,cv.id);onChange();
  };
  for (const el of [posting, role, company, out]) el.addEventListener('input',()=>{clearProposal();save();});

  const generate = () => {
    if(!confirm.checked){feedback.textContent=say('راجع الحقائق الظاهرة وأكد اختيارك أولًا.','Review the visible facts and confirm your choices first.');confirm.focus();return;}
    let r;try{r=currentFacts()}catch{previewFacts();return}if(JSON.stringify(r)!==reviewed){previewFacts();feedback.textContent=say('حقائق النسخة اتغيّرت. راجعها من جديد.','Visible facts changed. Review them again.');confirm.focus();return;}
    pending=prepareLocalCoverPreview(capture(r));
    if(!pending)return;
    oldText.textContent=pending.before||say('لا توجد مسودة حالية.','No current draft.');
    newText.textContent=pending.after;
    reviewStatus.textContent=pending.changed?say('تغيير مقترح للنص، بدون أي تعديل محفوظ.','Proposed text change; nothing saved.'):say('النص مطابق للمسودة الحالية.','Identical to your current draft.');
    reviewPanel.hidden=false;
    const title=reviewPanel.querySelector('h3');title.focus({preventScroll:true});title.scrollIntoView({block:'start'});
  };
  function accept(){
    if(!pending)return;
    let r;try{r=currentFacts()}catch{clearProposal();return;}
    const result=acceptLocalCoverPreview(pending,capture(r));
    if(!result.ok){previewFacts();feedback.textContent=say('اتغيّرت المسودة أو الحقائق. اعمل معاينة جديدة.','The draft or source facts changed. Create a new preview.');confirm.focus();return;}
    out.value=result.text;clearProposal();save();
    notes.replaceChildren(
      r.matched.length
        ? h('p', { class: 'cover-note' }, h('strong', {}, t('coverMatched')), ' ', r.matched.join(' · '))
        : h('p', { class: 'cover-note' }, t('coverNoMatch')),
      r.missing.length
        ? h('p', { class: 'cover-note missing' }, h('strong', {}, t('coverMissing')), ' ', r.missing.slice(0, 8).join(' · '))
        : null,
      h('p', { class: 'cover-note' }, t('coverHonest')),
    );
    status.textContent = `${out.value.split(/\s+/).filter(Boolean).length} ${t('coverWords')}`;
    out.focus({preventScroll:true});out.scrollIntoView({block:'nearest'});
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(out.value);
      status.textContent = t('coverCopied');
    } catch {
      out.select();
      status.textContent = t('coverSelect');
    }
  };

  const productPanel=mountProductCoverPanel({client:ctx.productCoverClient,currentFacts,locale,uiLang,getPrivateTerms:()=>localCoverPrivateTerms(doc.profile),getDraft:()=>out.value,applyDraft:(text,expected)=>{
    if(ctx.productCoverClient?.configured?.()!==true||out.value!==expected||!out.isConnected)return false;
    out.value=text;clearProposal();save();out.focus({preventScroll:true});out.scrollIntoView({block:'nearest'});return true;
  }});
  host.replaceChildren(...[
    h('header',{class:'cover-work-head'},
      h('div',{},h('p',{class:'work-kicker'},say('حزمة التقديم','Application workspace')),h('h1',{},t('coverTitle'))),
      h('p',{class:'cover-mode'},productPanel?say('المسودة المحلية بقواعد ثابتة مجانية، وتخصيص AI يحتاج موافقة وإتاحة من الخادم.','Local rules-based drafting is free; AI tailoring requires separate consent and server availability.'):say('مسودة محلية بقواعد ثابتة، مش ذكاء اصطناعي. بتستخدم الحقائق الظاهرة بس، بدون رصيد أو إرسال نص إلى نموذج. الذكاء الاصطناعي المتصل غير متاح حاليًا.','Local rules-based draft, not AI. Uses only visible facts, with no credits or text sent to a model. Connected AI is currently unavailable.'))),
    h('section', { class: 'card cover-compose' },
      h('h2',{},say('1. حدّد الوظيفة','1. Target the role')),
      h('p',{class:'import-hint'},say('إعلان الوظيفة والشركة اختياريين. راجع أي مسمى قبل استخدامه.','Company and job posting are optional. Check the target before using it.')),
      h('div', { class: 'pair' },
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('appRole')), role),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('appCompany')), company)),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('coverPosting')), posting),
      h('section',{class:'cover-notes cover-source'},h('h2',{},say('2. راجع الحقائق','2. Review source facts')),sourceNotes,toggle(summary,say('استخدم النبذة','Include summary')),toggle(example,say('استخدم مثال الخبرة','Include experience example')),toggle(matches,say('اذكر كلمات الإعلان المشتركة فقط','Mention literal posting overlap')),toggle(confirm,say('راجعت الحقائق والاختيارات','I reviewed the facts and choices'))),
      feedback,
      h('div', { class: 'cover-actions cover-preview-action' },
        h('button', { class: 'primary', id: 'cover-generate','aria-describedby':'cover-feedback',type:'button', onclick: generate }, say('عاين المسودة المحلية','Preview local draft')))),
    reviewPanel,
    aiPanel,
    productPanel,
    h('section', { class: 'card cover-document' },
      h('div',{class:'tracker-head'},h('h2',{},say('3. المسودة المحفوظة','3. Saved draft')),h('div',{class:'tracker-counts'},status)),
      h('p',{class:'import-hint'},say('تقدر تكتب أو تعدّل بنفسك. المعاينة الجديدة مش هتستبدل نصك إلا لما تعتمدها.','Write or edit freely. A new preview never replaces your text until you accept.')),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('coverLetter')), out),
      notes,
      h('div',{class:'cover-actions'},
        h('button', { class: 'ghost', id: 'cover-copy',type:'button', onclick: copy }, say('انسخ المسودة المحفوظة','Copy saved draft')),
        state.packetId?null:h('button',{class:'secondary',id:'cover-save-packet',type:'button',onclick:()=>{if(!role.value.trim()||!out.value.trim()){status.textContent=say('اكتب الوظيفة وراجع خطابك أولًا.','Enter the target role and review your letter first.');return;}if(!window.confirm(say('نعمل نسخة سيرة مستقلة ومسودة طلب محلية؟ الملف الشخصي مشترك، ومفيش تقديم تلقائي.','Create a separate CV version and a local application draft? The profile stays shared; nothing is submitted.')))return;save();if(!onCreatePacket?.(state))status.textContent=say('تعذّر إنشاء الحزمة.','Could not create the packet.');}},say('احفظ حزمة التقديم','Save application packet'))),
      h('p',{class:'import-hint'},say('حزمة التقديم بتِتحفظ على الجهاز: نسخة السيرة، الخطاب، إعلان الوظيفة والحالة. لا يُرسل طلب، والملف الشخصي مشترك بين النسخ.','The packet is stored on this device: CV version, letter, posting and status. Nothing is submitted; the profile is shared across versions.'))),
  ].filter(Boolean));
  if (state.text) status.textContent = `${state.text.split(/\s+/).filter(Boolean).length} ${t('coverWords')}`;
}
