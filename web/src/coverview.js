// The cover letter screen: paste the posting, get a letter built from the CV, edit it, copy it.
//
// The letter is never presented as finished prose from a machine. The screen shows the two lists that matter — the
// posting's words the CV backs up, and the ones it does not — so the person can see exactly what the letter is built on
// and what they still have to say themselves.
import { reviewedCoverFacts,buildReviewedCoverLetter } from './cover.js';
import { visibleCoverProfile } from './local-coach.js';
import { resolve } from './resolve.generated.js';
import { saveLocalPacketCover } from './local-packet.js';
import { mountCoverAiPanel } from './cover-ai-panel.js';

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

  const posting = h('textarea', { class: 'field-input cover-posting', maxlength:10000, dir: 'auto', rows: 6, placeholder: t('coverPaste'), value: state.posting || '' });
  const role = h('input', { class: 'field-input', maxlength:140, dir: 'auto', value: state.role || (latest && latest.role) || '', placeholder: t('appRole') });
  const company = h('input', { class: 'field-input', maxlength:140, dir: 'auto', value: state.company || (latest && latest.company) || '', placeholder: t('appCompany') });
  const out = h('textarea', { class: 'field-input cover-text', dir: locale === 'ar' ? 'rtl' : 'ltr', rows: 14, maxlength:20000, value: state.text || '' });
  const notes = h('div', { class: 'cover-notes' });
  const say=(a,b)=>ar?a:b;let reviewed=null;
  const currentFacts=()=>reviewedCoverFacts(visibleCoverProfile(resolve(doc,cv.id)),locale,posting.value);
  const sourceNotes=h('div',{id:'cover-facts-preview','aria-live':'polite'});
  const confirm=h('input',{type:'checkbox',id:'cover-confirm-facts'});
  const summary=h('input',{type:'checkbox',checked:true}),example=h('input',{type:'checkbox',checked:true}),matches=h('input',{type:'checkbox',checked:true});
  const toggle=(box,label)=>h('label',{class:'toggle'},box,h('span',{},label));
  const previewFacts=()=>{let f;try{f=currentFacts()}catch{reviewed=null;confirm.checked=false;sourceNotes.textContent=say('نسخة السيرة غير متاحة الآن.','This CV version is unavailable.');return}reviewed=JSON.stringify(f);sourceNotes.replaceChildren(
    h('p',{},say('النبذة الظاهرة: ','Visible summary: '),f.summary||'—'),
    h('p',{},say('مثال خبرة ظاهر: ','Visible experience example: '),f.example||'—'),
    h('p',{},say('كلمات مشتركة فقط: ','Literal overlapping terms: '),f.matched.join(' · ')||'—'),
    h('p',{},say('كلمات لا تظهر في النسخة؛ ليست مؤهلات مفقودة مؤكدة: ','Terms not found in this version; not proof of missing qualifications: '),f.missing.join(' · ')||'—'));confirm.checked=false;};
  for(const el of [posting,role,company,summary,example,matches])el.addEventListener(el.type==='checkbox'?'change':'input',previewFacts);
  previewFacts();
  const status = h('span', { class: 'cover-status',role:'status','aria-live':'polite' });
  // No product build supplies aiCoverClient yet; no fake/disabled feature is advertised.
  const aiPanel = mountCoverAiPanel({client:ctx.aiCoverClient,currentFacts,locale,uiLang});

  const save = () => {
    state.posting = posting.value;
    state.role = role.value;
    state.company = company.value;
    state.text = out.value;
    saveLocalPacketCover(doc,state,cv.id);onChange();
  };
  for (const el of [posting, role, company, out]) el.addEventListener('input', save);

  const generate = () => {
    if(!confirm.checked){status.textContent=say('راجع الحقائق الظاهرة وأكد اختيارك أولًا.','Review the visible facts and confirm your choices first.');return;}
    let r;try{r=currentFacts()}catch{previewFacts();return}if(JSON.stringify(r)!==reviewed){previewFacts();status.textContent=say('حقائق النسخة اتغيّرت. راجعها من جديد.','Visible facts changed. Review them again.');return;}
    if(out.value.trim()&&!window.confirm(say('استبدال مسودة الخطاب الحالية؟','Replace your current letter draft?')))return;
    r.text=buildReviewedCoverLetter({facts:r,locale,role:role.value,company:company.value,includeSummary:summary.checked,includeExample:example.checked,includeMatches:matches.checked});
    out.value = r.text;
    save();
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
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(out.value);
      status.textContent = t('coverCopied');
    } catch {
      out.select();
      status.textContent = t('coverSelect');
    }
  };

  host.replaceChildren(
    h('section', { class: 'card' },
      h('div', { class: 'tracker-head' },
        h('h2', {}, t('coverTitle')),
        h('div', { class: 'tracker-counts' }, status)),
      h('p', { class: 'import-hint' }, say('مسودة محلية بقواعد ثابتة، مش ذكاء اصطناعي. بتستخدم الحقائق الظاهرة في نسخة السيرة المختارة بس. الخطاب قابل للتعديل والمراجعة. عند تفعيل الذكاء الاصطناعي لاحقًا، تجربة خطاب ناجحة واحدة للحساب ثم Pro؛ المسودة المحلية والتحرير اليدوي مجانًا.','Local rules-based draft, not AI. Uses only facts visible in the selected CV. Review and edit before sending. When online AI is available, one successful AI letter trial per account, then Pro; local drafts and editing remain free.')),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('coverPosting')), posting),
      h('div', { class: 'pair' },
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('appRole')), role),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('appCompany')), company)),
      h('section',{class:'cover-notes'},h('h3',{},say('راجع الحقائق قبل إنشاء الخطاب','Review the source facts')),sourceNotes,toggle(summary,say('استخدم النبذة','Include summary')),toggle(example,say('استخدم مثال الخبرة','Include experience example')),toggle(matches,say('اذكر كلمات الإعلان المشتركة فقط','Mention literal posting overlap')),toggle(confirm,say('راجعت الحقائق والاختيارات','I reviewed the facts and choices'))),
      h('div', { class: 'cover-actions' },
        h('button', { class: 'primary', id: 'cover-generate', onclick: generate }, t('coverGenerate')),
        h('button', { class: 'ghost', id: 'cover-copy', onclick: copy }, t('coverCopy')),
        state.packetId?null:h('button',{class:'secondary',id:'cover-save-packet',type:'button',onclick:()=>{if(!role.value.trim()||!out.value.trim()){status.textContent=say('اكتب الوظيفة وراجع خطابك أولًا.','Enter the target role and review your letter first.');return;}if(!window.confirm(say('نعمل نسخة سيرة مستقلة ومسودة طلب محلية؟ الملف الشخصي مشترك، ومفيش تقديم تلقائي.','Create a separate CV version and a local application draft? The profile stays shared; nothing is submitted.')))return;save();if(!onCreatePacket?.(state))status.textContent=say('تعذّر إنشاء الحزمة.','Could not create the packet.');}},say('احفظ حزمة التقديم','Save application packet'))),
      h('p',{class:'import-hint'},say('حزمة التقديم بتِتحفظ على الجهاز: نسخة السيرة، الخطاب، إعلان الوظيفة والحالة. لا يُرسل طلب، والملف الشخصي مشترك بين النسخ.','The packet is stored on this device: CV version, letter, posting and status. Nothing is submitted; the profile is shared across versions.'))),
    aiPanel,
    h('section', { class: 'card' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('coverLetter')), out),
      notes,
      ar ? null : null),
  );
  if (state.text) status.textContent = `${state.text.split(/\s+/).filter(Boolean).length} ${t('coverWords')}`;
}
