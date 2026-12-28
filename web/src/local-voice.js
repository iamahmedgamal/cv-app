// Experimental browser-only dictation. No remote recognition fallback,
// downloads, network calls, persistence, or app AI/credit usage.
export const LOCAL_VOICE_REVIEW_ENABLED=false;
export const VOICE_MAX_CHARS=1000;
const languages={ar:'ar-EG',en:'en-US'};
const permittedLocale=locale=>Object.hasOwn(languages,locale);
export function voiceAvailability({enabled,Recognition,secure,locale}){
 if(!enabled)return 'disabled';
 if(!secure||!permittedLocale(locale)||typeof Recognition!=='function'||typeof Recognition.available!=='function'||!('processLocally' in Recognition.prototype))return 'unsupported';
 return 'check-required';
}
export function reviewedAppend(original,transcript){
 if(typeof original!=='string'||typeof transcript!=='string'||Array.from(transcript).length>VOICE_MAX_CHARS||!transcript.trim())return null;
 // The user manually reviews every word. Preserve existing content and
 // exact reviewed words; no generated claims or inferred profile fields.
 if(original.length+transcript.length+1>10000)return null;
 return original?original+'\n'+transcript:transcript;
}
export function createLocalSpeechCapture({Recognition,enabled,secure,locale,onText,onState,stillAllowed,timeoutMs=60000}){
 let generation=0,recognition=null,timer=null;
 const release=()=>{clearTimeout(timer);timer=null;const r=recognition;recognition=null;if(r){r.onresult=r.onerror=r.onend=null;try{r.abort()}catch{}}};
 const cancel=()=>{generation++;release()};
 const stop=()=>{try{recognition?.stop()}catch{cancel();onState('ended')}};
 const begin=async()=>{
  cancel();const token=generation;
  const valid=()=>token===generation&&stillAllowed();
  const availability=voiceAvailability({enabled,Recognition,secure,locale});
  if(availability!=='check-required'||!valid()){onState(availability);return}
  onState('checking');
  try{
   // Only an installed local language pack qualifies. Never install a
   // pack or switch to browser/server recognition on failure.
   const available=await Recognition.available({langs:[languages[locale]],processLocally:true});
   if(!valid())return;
   if(available!=='available'){onState('pack-unavailable');return}
   const r=new Recognition();
   if(!('processLocally' in r)){onState('unsupported');return}
   r.processLocally=true;
   if(r.processLocally!==true){onState('unsupported');return}
   r.lang=languages[locale];r.continuous=true;r.interimResults=false;
   recognition=r;
   r.onresult=e=>{
    if(!valid()||recognition!==r){cancel();return}
    const finals=[];
    for(let i=0;i<e.results.length;i++)if(e.results[i]?.isFinal===true&&typeof e.results[i][0]?.transcript==='string')finals.push(e.results[i][0].transcript.trim());
    const text=finals.filter(Boolean).join(' ');
    if(Array.from(text).length>VOICE_MAX_CHARS){stop();onState('too-long');return}
    if(text)onText(text);
   };
   r.onerror=()=>{if(recognition!==r)return;if(!valid()){cancel();return}cancel();onState('error')};
   r.onend=()=>{if(recognition!==r)return;if(!valid()){cancel();return}cancel();onState('ended')};
   onState('listening');r.start();timer=setTimeout(stop,timeoutMs);
  }catch{if(valid()){cancel();onState('error')}}
 };
 return Object.freeze({begin,stop,cancel});
}
