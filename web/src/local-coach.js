// Deterministic on-device writing feedback, not a model. The only proposed
// edit is whitespace cleanup; all non-whitespace characters and numbers stay
// in order. Advice is phrased as questions, never invented achievements.
const clean=s=>s.replace(/\r\n?/g,'\n').split('\n').map(line=>line.trim().replace(/[ \t]+/g,' ')).join('\n').trim();
export function reviewText(kind,source,lang) {
 if(!['headline','summary','experience','skill'].includes(kind)||!['ar','en'].includes(lang)||typeof source!=='string')throw Error('Unsupported writing input');
 const ar=lang==='ar',say=(a,b)=>ar?a:b,s=clean(source),findings=[];
 if(Array.from(source).length>1000)return {ok:false,suggestion:null,findings:[say('اختار فقرة أقصر من 1000 حرف.','Choose a shorter field (up to 1000 characters).')]};
 if(!s)return {ok:false,suggestion:null,findings:[say('اكتب معلومة حقيقية أولًا، وبعدها نراجع الصياغة.','Write a true detail first, then review the wording.')]};
 const words=s.split(/\s+/u).length;
 if(s!==source)findings.push(say('اقتراح تنظيم المسافات فقط؛ الكلمات والأرقام كما كتبتها.','Whitespace cleanup only; your words and numbers stay exactly as written.'));
 if(kind==='headline'){findings.push(say('خلّي العنوان يوضح الوظيفة أو التخصص الحقيقي، مش قائمة إنجازات.','Use a specific, truthful role or specialty, not a list of accomplishments.'));if(words>12)findings.push(say('العنوان طويل؛ راجع هل كل كلمة لازمة.','Long headline: check whether every word earns its place.'))}
 if(kind==='summary'){findings.push(say('اذكر مجال خبرتك ونوع الشغل اللي بتعمله فعلًا؛ راجع التكرار والمبالغة.','Describe your real area of expertise and the work you do; remove repetition or exaggeration.'));if(words>65)findings.push(say('راجع إمكانية تقصير النبذة بدون فقد تفاصيل مهمة.','Consider shortening the summary without losing important facts.'))}
 if(kind==='experience'){findings.push(say('هل واضح إنت عملت إيه، وفي أي سياق؟ أضف نتيجة أو رقم بس لو متأكد منه.','Is your action and context clear? Add a result or number only if you can verify it.'));if(words>35)findings.push(say('راجع تقسيم النقطة الطويلة لنقط أقصر بنفس المعنى.','Consider splitting this long bullet without changing its meaning.'))}
 if(kind==='skill'){findings.push(say('اكتب اسم المهارة أو الأداة الفعلية، ومستوى خبرتك لو مناسب ومؤكد.','Name the actual skill or tool; state proficiency only if accurate.'));if(/[,،;]/u.test(s))findings.push(say('في أكتر من عنصر؛ راجع وضع كل مهارة في صف مستقل.','More than one item may be present; consider one skill per row.'))}
 return {ok:true,suggestion:s,changed:s!==source,findings};
}
// Reconstruct only the facts the selected CV actually renders; never read
// hidden raw profile fields, contacts, unpublished versions or other locales.
const joinRuns=runs=>(runs??[]).map(r=>r.text).join('');
export function visibleCoverProfile(resolved){
 const locale=resolved.locale==='ar'?'ar':'en',lt=s=>({[locale]:s}),p={personal:{fullName:lt(joinRuns(resolved.header?.name)),headline:lt(joinRuns(resolved.header?.headline))},summary:lt(''),experience:[],skills:[],education:[],courses:[]};
 for(const section of resolved.sections??[])for(const item of section.items??[]){
  const role=r=>item.lines.filter(l=>l.role===r).map(l=>joinRuns(l.runs)).filter(Boolean);
  if(section.kind==='summary')p.summary=lt([p.summary[locale],...role('body')].filter(Boolean).join('\n'));
  if(section.kind==='experience')p.experience.push({title:lt(role('title').join(' ')),company:{und:''},bullets:role('bullet').map(text=>({text:lt(text)}))});
  if(section.kind==='skills')for(const name of role('tag'))p.skills.push({name:{und:name}});
  if(section.kind==='education')for(const x of role('title'))p.education.push({degree:lt(x)});
  if(section.kind==='courses')for(const x of role('title'))p.courses.push({name:lt(x)});
 }
 return p;
}
