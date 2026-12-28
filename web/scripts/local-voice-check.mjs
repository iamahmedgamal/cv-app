import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLocalSpeechCapture,reviewedAppend,voiceAvailability,LOCAL_VOICE_REVIEW_ENABLED} from '../src/local-voice.js';
function fake(){
 class Local{
  static calls=[];static instances=[];static availability='available';
  static async available(options){this.calls.push(options);return this.availability}
  get processLocally(){return this.local===true}
  set processLocally(value){this.local=value}
  constructor(){Local.instances.push(this);this.started=false;this.aborted=false}
  start(){assert.equal(this.processLocally,true);this.started=true}
  stop(){this.stopped=true}
  abort(){this.aborted=true}
 }
 return Local;
}
const collect=(Recognition,options={})=>{
 const states=[],texts=[];let allowed=true;
 const service=createLocalSpeechCapture({Recognition,enabled:true,secure:true,locale:'ar',onState:s=>states.push(s),onText:t=>texts.push(t),stillAllowed:()=>allowed,...options});
 return {service,states,texts,deny(){allowed=false}};
};
const result=(text,final=true)=>Object.assign([{transcript:text}],{isFinal:final});
test('gate off default; secure browser must expose local-only availability and property',()=>{
 assert.equal(LOCAL_VOICE_REVIEW_ENABLED,false);
 assert.equal(voiceAvailability({enabled:false,Recognition:fake(),secure:true,locale:'ar'}),'disabled');
 assert.equal(voiceAvailability({enabled:true,Recognition:fake(),secure:false,locale:'ar'}),'unsupported');
 assert.equal(voiceAvailability({enabled:true,Recognition:class Legacy{},secure:true,locale:'ar'}),'unsupported');
 assert.equal(voiceAvailability({enabled:true,Recognition:fake(),secure:true,locale:'fr'}),'unsupported');
 assert.equal(voiceAvailability({enabled:true,Recognition:fake(),secure:true,locale:'ar'}),'check-required');
});
test('disabled and unsupported never probe or start a microphone',async()=>{
 const R=fake(),{service,states}=collect(R,{enabled:false});await service.begin();
 assert.deepEqual(states,['disabled']);assert.equal(R.calls.length,0);assert.equal(R.instances.length,0);
});
test('missing local language pack never starts or downloads',async()=>{
 const R=fake();R.availability='downloadable';const {service,states}=collect(R);await service.begin();
 assert.deepEqual(states,['checking','pack-unavailable']);assert.deepEqual(R.calls,[{langs:['ar-EG'],processLocally:true}]);assert.equal(R.instances.length,0);
});
test('only final local speech; cancel invalidates later events and releases microphone',async()=>{
 const R=fake(),{service,states,texts}=collect(R);await service.begin();
 const r=R.instances[0];assert.equal(r.lang,'ar-EG');assert.equal(r.processLocally,true);assert.equal(r.interimResults,false);assert.equal(r.started,true);
 r.onresult({results:[result('fact'),result('not final',false)]});assert.deepEqual(texts,['fact']);
 r.onresult({results:[result('fact'),result('12 invoices')]});assert.deepEqual(texts,['fact','fact 12 invoices']);
 const old=r.onresult;service.cancel();old({results:[result('late')]});assert.deepEqual(texts,['fact','fact 12 invoices']);assert.equal(r.aborted,true);
 assert.deepEqual(states,['checking','listening']);
});
test('English on-device selection and error release',async()=>{
 const R=fake(),{service,states}=collect(R,{locale:'en'});await service.begin();const r=R.instances[0];assert.equal(r.lang,'en-US');r.onerror();assert.equal(r.aborted,true);assert.equal(states.at(-1),'error');
});
test('cancel while availability pending prevents microphone construction',async()=>{
 const R=fake();let resolve;R.available=()=>new Promise(r=>resolve=r);
 const {service}=collect(R);const pending=service.begin();service.cancel();resolve('available');await pending;assert.equal(R.instances.length,0);
});
test('identity/version guard cancels stale result, never emits',async()=>{
 const R=fake(),x=collect(R);await x.service.begin();x.deny();R.instances[0].onresult({results:[result('private')]});assert.deepEqual(x.texts,[]);assert.equal(R.instances[0].aborted,true);
});
test('reviewed append preserves all existing and manually reviewed text; rejects invalid and overlong',()=>{
 assert.equal(reviewedAppend('Old summary','  Twelve\ninvoices  '),'Old summary\n  Twelve\ninvoices  ');
 assert.equal(reviewedAppend('','تابعت 12 طلب'),'تابعت 12 طلب');
 assert.equal(reviewedAppend('old','  '),null);assert.equal(reviewedAppend('old','x'.repeat(1001)),null);assert.equal(reviewedAppend('x'.repeat(10000),'y'),null);
});
test('UI attaches only to staging gated summary with explicit confirmation and lifecycle cancellation',()=>{
 const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8'),panel=readFileSync(new URL('../src/local-voice-panel.js',import.meta.url),'utf8');
 assert.match(app,/LOCAL_VOICE_REVIEW_ENABLED&&authConfiguration.target==='staging'/);
 assert.match(app,/doc.profile.summary\[expected.locale\]=text;touch\(\);rerender\(\)/);
 assert.match(app,/if\(name!=='editor'\)localVoicePanel\?\.suspend/);
 assert.match(app,/visibilitychange/);assert.match(app,/localVoicePanel\?\.dispose/);
 assert.match(panel,/confirmation.checked\|\|!same\(session,current\)/);
 assert.match(panel,/Nothing is automatically generated or translated/);
 assert.doesNotMatch(panel,/\bfetch\(|localStorage|sessionStorage|webkitSpeechRecognition/);
});
