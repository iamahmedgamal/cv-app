import { APP_NAME, APP_NAME_AR, APP_VERSION, displayBrand } from './brand.js';
const TEXT = {
  ar:{
    title:APP_NAME_AR+' — CVLineo | سيرة ذاتية بالعربية والإنجليزية', eyebrow:'سيرة مهنية · بالعربية والإنجليزية',
    h1:'قدّم خبرتك في سيرة ذاتية تستحق القراءة.', lede:'أنشئ سيرتك الذاتية من الصفر أو استورد ملفك السابق. تحكّم في الحقول والقالب واللغة، وعاين الملف قبل تنزيله.',
    open:'افتح المحرر',hero:'ابدأ دون حساب',quiet:'مجاني · لا حساب إلزامي · الاستيراد على جهازك',lang:'English',navHow:'كيف يعمل؟',seeHow:'تعرّف على الخطوات',
    stageTitle:'معاينة توضيحية',stageFormat:'A4 · PDF',stageWidget:'قالب بعمود واحد',stageReady:'نص قابل للقراءة',
    sampleKicker:'السيرة المهنية',sampleName:'سارة أمين',sampleRole:'محللة أعمال',sampleContact:'القاهرة · مصر',
    sampleSummary:'نبذة مهنية',sampleDescription:'خبرة في تحليل البيانات وإعداد التقارير ودعم اتخاذ القرار.',sampleExperience:'الخبرة المهنية',sampleJob:'محللة أعمال',sampleSkills:'المهارات',
    howEyebrow:'خطوة بخطوة',howTitle:'من خبرتك إلى ملف جاهز للإرسال.',
    steps:[['ابدأ ببياناتك','اكتب بياناتك أو استورد ملف PDF أو Word. راجع كل حقل قبل إضافته.'],['اختر طريقة العرض','ستة قوالب مختلفة، منها عمود واحد ملائم لأنظمة فرز السير. اختر ما تُظهره لكل وظيفة.'],['عاين ونزّل','اطّلع على الصفحة قبل التصدير. نزّل PDF أو Word، أو احفظ نسخة JSON احتياطية.']],
    featureEyebrow:'أدوات عملية',featureTitle:'سيرتك لكل فرصة، دون البدء من جديد.',
    features:[['العربية والإنجليزية','احتفظ بالنص باللغتين واختر لغة كل نسخة. لا ترجمة آلية تخترع صياغتك.'],['نسخة لكل وظيفة','ملف شخصي مشترك وقالب وترتيب أقسام مستقلان لكل نسخة.'],['راجع قبل الإرسال','فحص وضوح السيرة، وعدد الصفحات، والكلمات المفتاحية الملائمة لوصف الوظيفة.'],['خطاب تقديم وتتبع الوظائف','أنشئ خطابًا من معلوماتك الفعلية، وسجّل حالة كل طلب توظيف.']],
    privacyEyebrow:'الخصوصية أولًا',bandTitle:'بياناتك تبقى معك.',bandText:'تُحفظ السيرة على جهازك ويُقرأ الملف داخل المتصفح. المزامنة اختيارية، ولا تُرفع سيرتك إلى حساب آخر من دون اختيارك.',privacy:'الخصوصية',note:'v'+APP_VERSION,
  },
  en:{
    title:APP_NAME+' — Build a CV in Arabic and English',eyebrow:'Your professional story · Arabic and English',
    h1:'Put your experience on a page worth reading.',lede:'Start fresh or import an existing CV. Decide what to show, choose a layout and language, and preview the file before you download.',
    open:'Open editor',hero:'Start without an account',quiet:'Free · no account required · files imported on device',lang:'العربية',navHow:'How it works',seeHow:'See the three steps',
    stageTitle:'Illustrative preview',stageFormat:'A4 · PDF',stageWidget:'Clean single-column layout',stageReady:'Readable text',
    sampleKicker:'Curriculum vitae',sampleName:'Sara Amin',sampleRole:'Business analyst',sampleContact:'Cairo · Egypt',
    sampleSummary:'Profile',sampleDescription:'Experienced in data analysis, reporting and decision support.',sampleExperience:'Experience',sampleJob:'Business analyst',sampleSkills:'Skills',
    howEyebrow:'Step by step',howTitle:'Your experience, ready to send.',
    steps:[['Start with your details','Type your information or import PDF and Word. Review every field before adding it.'],['Choose what to show','Six distinct layouts, including one-column for screening systems. Tailor which content appears for each role.'],['Preview and download','Check the page before export. Download a PDF or Word file, or save a JSON backup.']],
    featureEyebrow:'Practical tools',featureTitle:'A CV for each opportunity, without starting over.',
    features:[['Arabic and English','Keep your own text in both languages. Pick a language per version without an invented machine translation.'],['A version for each job','One shared profile with independent layouts and section choices for each version.'],['Check before you send','Review clarity, page count and the keywords that match a job description.'],['Cover letter and applications','Build a letter from your actual experience and keep track of application status.']],
    privacyEyebrow:'Privacy first',bandTitle:'Your data stays with you.',bandText:'Your CV is saved on your device and imports are read in the browser. Sync is optional, and your CV is never uploaded to another account without your choice.',privacy:'Privacy',note:'v'+APP_VERSION,
  },
};
const remembered=(()=>{try{return localStorage.getItem('cv-studio.landing')}catch{return null}})();
let lang=['ar','en'].includes(remembered)?remembered:((navigator.language||'').toLowerCase().startsWith('ar')?'ar':'en');
const byId=id=>document.getElementById(id);
function renderList(id, items, numbered){
  byId(id).replaceChildren(...items.map(([title,body],i)=>{
    const row=document.createElement('article'); row.className=numbered?'step':'feature';
    const n=document.createElement('span');n.className='list-index';n.textContent=numbered?String(i+1).padStart(2,'0'):'—';n.setAttribute('aria-hidden','true');
    const content=document.createElement('div');const h=document.createElement('h3');h.textContent=title;const p=document.createElement('p');p.textContent=body;
    content.append(h,p);row.append(n,content);return row;
  }));
}
function paint(){
  const x=TEXT[lang];
  document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';document.title=x.title;
  byId('brand-name').textContent=displayBrand(lang);byId('foot-brand').textContent=displayBrand(lang);byId('brand-link').setAttribute('aria-label',displayBrand(lang));byId('brand-lockup').src='./brand/wordmark-'+lang+'-forest.svg';
  for(const [id,key] of [['eyebrow','eyebrow'],['h1','h1'],['lede','lede'],['open-top','open'],['open-hero','hero'],['open-band','open'],['quiet','quiet'],['lang','lang'],['nav-how','navHow'],['see-how','seeHow'],['stage-title','stageTitle'],['stage-format','stageFormat'],['stage-widget','stageWidget'],['stage-ready','stageReady'],['sample-kicker','sampleKicker'],['sample-name','sampleName'],['sample-role','sampleRole'],['sample-contact','sampleContact'],['sample-summary','sampleSummary'],['sample-description','sampleDescription'],['sample-experience','sampleExperience'],['sample-job','sampleJob'],['sample-skills','sampleSkills'],['how-eyebrow','howEyebrow'],['how-title','howTitle'],['feature-eyebrow','featureEyebrow'],['feature-title','featureTitle'],['privacy-eyebrow','privacyEyebrow'],['band-title','bandTitle'],['band-text','bandText'],['foot-privacy','privacy'],['foot-note','note']]) byId(id).textContent=x[key];
  for(const id of ['open-top','open-hero','open-band'])byId(id).href='./app.html?lang='+lang;
  byId('lang').lang=lang==='ar'?'en':'ar';
  renderList('steps',x.steps,true);renderList('features',x.features,false);
}
byId('lang').addEventListener('click',()=>{lang=lang==='ar'?'en':'ar';try{localStorage.setItem('cv-studio.landing',lang)}catch{}paint()});
paint();
