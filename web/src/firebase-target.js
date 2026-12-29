/** Build/runtime boundary: a preview must never fall back to the real CV account project. */
export const PRODUCTION_ORIGIN = 'https://cv-studio-0i4.pages.dev';
const PRODUCTION_PROJECT = 'rafeeq-cv';
const PRODUCTION_SENDER = '32466981374';
const fields = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
const required = fields.filter(k => k !== 'storageBucket');
const disabled = (target='disabled',reason='target-not-selected') => Object.freeze({target,origin:null,config:null,reason});
const isStagingId = id => typeof id==='string' && id.length<=30 && /^(?:cvlineo-staging(?:-[a-z0-9]+)*|cvlineo(?:-[a-z0-9]+)*-staging)$/.test(id);

export function validStagingOrigin(value) {
  if(typeof value!=='string')return false;
  try {
    const u=new URL(value), host=u.hostname;
    if(u.origin!==value||u.username||u.password||u.pathname!=='/'||u.search||u.hash)return false;
    if (host==='cv-studio-0i4.pages.dev'||host.endsWith('.cv-studio-0i4.pages.dev')||host==='rafeeq-cv.firebaseapp.com'||host==='rafeeq-cv.web.app')return false;
    return u.protocol==='https:' || (u.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(host));
  } catch { return false; }
}

function cleanStagingConfig(c) {
  if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).some(k=>!fields.includes(k))||required.some(k=>typeof c[k]!=='string'||!c[k]))return null;
  if(!isStagingId(c.projectId)||c.authDomain!==`${c.projectId}.firebaseapp.com`||!/^\d{6,20}$/.test(c.messagingSenderId)||c.messagingSenderId===PRODUCTION_SENDER)return null;
  if(!/^AIza[A-Za-z0-9_-]{35}$/.test(c.apiKey)||!new RegExp(`^1:${c.messagingSenderId}:web:[a-f0-9]+$`).test(c.appId))return null;
  if(c.storageBucket!==undefined && ![`${c.projectId}.firebasestorage.app`,`${c.projectId}.appspot.com`].includes(c.storageBucket))return null;
  return Object.freeze(Object.fromEntries(fields.filter(k=>c[k]!==undefined).map(k=>[k,c[k]])));
}

/** Invoked only in Vite config / build preflight. Existing production config is not emitted to staging or disabled builds. */
export function selectFirebaseBuild(env={},productionConfig=null) {
  const target=env.CV_WEB_TARGET;
  if(target==='disabled')return disabled('disabled','explicitly-disabled');
  if(target==='production'){
    // A mixed configuration is a deployment mistake, never silently choose one project.
    if(env.CV_WEB_STAGING_FIREBASE_CONFIG||env.CV_WEB_STAGING_ORIGIN)return disabled('production','mixed-target-config');
    if(!productionConfig||productionConfig.projectId!==PRODUCTION_PROJECT||productionConfig.messagingSenderId!==PRODUCTION_SENDER||required.some(k=>typeof productionConfig[k]!=='string'||!productionConfig[k]))return disabled('production','production-config-invalid');
    return Object.freeze({target,origin:PRODUCTION_ORIGIN,config:Object.freeze({...productionConfig}),reason:null});
  }
  if(target!=='staging')return disabled('disabled','target-not-selected');
  const origin=env.CV_WEB_STAGING_ORIGIN;
  if(!validStagingOrigin(origin))return disabled('staging','staging-origin-invalid');
  let raw;try{raw=JSON.parse(env.CV_WEB_STAGING_FIREBASE_CONFIG||'');}catch{return disabled('staging','staging-config-invalid');}
  const config=cleanStagingConfig(raw);
  if(!config || !productionConfig || ['apiKey','appId','messagingSenderId'].some(k=>config[k]===productionConfig[k]))return disabled('staging','staging-config-invalid');
  return Object.freeze({target,origin,config,reason:null});
}

/** The same built artifact is safe if opened on a wrong hostname. No browser-controlled project selection. */
export function selectFirebaseRuntime(built,origin) {
  if(!built?.config)return disabled(['production','staging'].includes(built?.target)?built.target:'disabled',built?.reason||'target-not-selected');
  if(origin!==built.origin)return disabled(built.target,'origin-mismatch');
  if(built.target==='production' && origin===PRODUCTION_ORIGIN && built.config.projectId===PRODUCTION_PROJECT && built.config.messagingSenderId===PRODUCTION_SENDER)return built;
  const config=built.target==='staging' && validStagingOrigin(origin) && cleanStagingConfig(built.config);
  if(config)return Object.freeze({target:'staging',origin,config,reason:null});
  return disabled('disabled','runtime-config-invalid');
}
