import { APP_NAME, APP_VERSION, displayBrand } from './brand.js';
const TEXT = {
  ar:{
    title:APP_NAME+' | سيرة ذاتية بالعربية والإنجليزية', eyebrow:'سيرة مهنية · بالعربية والإنجليزية',
    h1:'قدّم خبرتك في سيرة ذاتية تستحق القراءة.', lede:'أنشئ سيرتك الذاتية من الصفر أو استورد ملفك السابق. تحكّم في الحقول والقالب واللغة، وعاين الملف قبل تنزيله.',
    open:'افتح المحرر',hero:'ابدأ مجانًا',quiet:'مجاني 100% · ابدأ فوراً بدون حساب · ملفاتك على جهازك',lang:'English',navHow:'كيف يعمل؟',seeHow:'تعرّف على الخطوات',
    stageTitle:'معاينة توضيحية',stageFormat:'A4 · PDF',stageWidget:'قالب بعمود واحد',stageReady:'نص قابل للقراءة',
    sampleKicker:'السيرة المهنية',sampleName:'سارة أمين',sampleRole:'محللة أعمال',sampleContact:'القاهرة · مصر',
    sampleSummary:'نبذة مهنية',sampleDescription:'خبرة في تحليل البيانات وإعداد التقارير ودعم اتخاذ القرار.',sampleExperience:'الخبرة المهنية',sampleJob:'محللة أعمال',sampleSkills:'المهارات',
    howEyebrow:'خطوة بخطوة',howTitle:'من خبرتك إلى ملف جاهز للإرسال.',
    steps:[['ابدأ فوراً بدون حساب','اكتب بياناتك أو استورد ملف PDF أو Word أو JSON Resume، واستعن بالمساعد الذكي المجاني لتحسين الصياغة.'],['اختر طريقة العرض','قوالب واضحة وملائمة لأنظمة ATS مع تحكم كامل في الألوان والهوامش وترتيب الأقسام.'],['عاين ونزّل','اطّلع على الصفحة قبل التصدير. نزّل PDF أو Word أو Markdown، أو احفظ لقطة (Snapshot) للرجوع إليها.']],
    featureEyebrow:'أدوات عملية',featureTitle:'سيرتك لكل فرصة، دون البدء من جديد.',
    features:[['مساعد ذكي مجاني (Fact-Guard)','يحسّن نقاط الخبرة ويلخّص سيرتك ويطابقها مع إعلان الوظيفة بدون اختلاق أي أرقام أو خبرات.'],['العربية والإنجليزية','احتفظ بالنص باللغتين واختر لغة كل نسخة، مع ترجمة مهنية مقترحة تراجعها بنفسك قبل التطبيق.'],['نسخة لكل وظيفة + لقطات محفوظة','ملف شخصي مشترك، قوالب وألوان وهوامش مستقلة، ولقطات محفوظة (Snapshots) مع سلة استرجاع.'],['خطاب تقديم وتتبع الوظائف','أنشئ خطابًا من معلوماتك الفعلية، وسجّل حالة كل طلب توظيف في نفس المساحة.']],
    privacyEyebrow:'الخصوصية أولًا',bandTitle:'بياناتك تحت تحكمك.',bandText:'تعمل كل الأدوات الأساسية على جهازك مجاناً بدون حساب إجباري؛ ولا تُرفع مسوداتك لأي حساب سحابي إلا باختيارك الصريح.',privacy:'الخصوصية',note:'v'+APP_VERSION,
  },
  en:{
    title:APP_NAME+' — Build a CV in Arabic and English',eyebrow:'Your professional story · Arabic and English',
    h1:'Put your experience on a page worth reading.',lede:'Start fresh or import an existing CV. Decide what to show, polish wording with free Fact-Guard AI, and preview the exact PDF before you download.',
    open:'Open editor',hero:'Start free',quiet:'100% Free · No account required · Files stay on your device',lang:'العربية',navHow:'How it works',seeHow:'See the three steps',
    stageTitle:'Illustrative preview',stageFormat:'A4 · PDF',stageWidget:'Clean single-column layout',stageReady:'Readable text',
    sampleKicker:'Curriculum vitae',sampleName:'Sara Amin',sampleRole:'Business analyst',sampleContact:'Cairo · Egypt',
    sampleSummary:'Profile',sampleDescription:'Experienced in data analysis, reporting and decision support.',sampleExperience:'Experience',sampleJob:'Business analyst',sampleSkills:'Skills',
    howEyebrow:'Step by step',howTitle:'Your experience, ready to send.',
    steps:[['Start free, no sign-in needed','Type your details or import PDF, Word, or JSON Resume, and polish phrasing with free Fact-Guard AI.'],['Choose what to show','Clean ATS-friendly layouts with full accent color, margin, and section visibility controls.'],['Preview and download','Verify the exact page, then download PDF, Word, Markdown, or JSON Resume, and save Snapshots.']],
    featureEyebrow:'Practical tools',featureTitle:'A CV for each opportunity, without starting over.',
    features:[['Free AI Studio with Fact-Guard','Improves bullets, drafts summaries, matches job keywords, and translates AR ↔ EN without inventing facts.'],['Arabic and English','Keep your own text in both languages, with optional AI translation you review before applying.'],['A version for each job + Snapshots','One shared profile with independent layouts, colors, margins, and named Snapshots with Trash recovery.'],['Cover letter and applications','Build a letter from your actual experience and keep track of application status in one place.']],
    privacyEyebrow:'Privacy first',bandTitle:'You control your CV.',bandText:'Core editing, AI assist, and exports work free without an account. Local drafts are never uploaded until you choose to sign in and sync.',privacy:'Privacy',note:'v'+APP_VERSION,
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
