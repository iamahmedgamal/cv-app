import test from 'node:test';
import assert from 'node:assert/strict';
import {coverTrialStatus,mountProductCoverPanel} from '../src/product-cover-panel.js';
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.events={};this.hidden=false;this.disabled=false;this.checked=false;this.value='';this.textContent='';this.isConnected=true}
 append(...kids){this.children.push(...kids)}
 replaceChildren(...kids){this.children=kids}
 setAttribute(){}
 addEventListener(name,handler){(this.events[name]??=[]).push(handler)}
 async fire(name){for(const h of this.events[name]??[])await h()}
 closest(){return null}
 focus(){}
 scrollIntoView(){}
 find(id){if(this.id===id)return this;for(const k of this.children){const found=k.find?.(id);if(found)return found}return null}
}
const doc={createElement:t=>new Element(t),visibilityState:'visible'};
const fixture=(overrides={})=>{
 let active=false,revokeCalls=0,previewCalls=0,cap=true,applied=0;
 const client={configured:()=>true,available:()=>cap,canAcknowledge:()=>false,canApply:()=>false,hasRevocableRequest:()=>active,
  check:async()=>({ok:true,available:cap,trialAvailable:cap,remainingToday:2}),
  preview:async()=>{previewCalls++;active=true;cap=false;return {ok:false,reason:'NO_VERIFIED_PREVIEW'}},
  revoke:async()=>{revokeCalls++;active=false;return {ok:true}},invalidate:()=>{active=false},...overrides};
 const mount=()=>mountProductCoverPanel({client,currentFacts:()=>({summary:'Prepared 3 reports',example:''}),getPrivateTerms:()=>[],getDraft:()=> 'original',applyDraft:()=>{applied++;return true},locale:'en',uiLang:'en'});
 return {mount,client,calls:()=>({revokeCalls,previewCalls,applied}),setActive:v=>{active=v},setCap:v=>{cap=v}};
};
const setup=async x=>{
 const panel=x.mount(),get=id=>panel.find('product-cover-'+id);
 await get('check').fire('click');get('fact-summary').checked=true;await get('fact-summary').fire('change');get('requirements').value='reporting';await get('requirements').fire('input');get('consent').checked=true;await get('consent').fire('change');
 return {panel,get};
};
test('trusted capability status distinguishes trial and attempts, unknown never assumes a balance',()=>{
 const good={ok:true,available:true,trialAvailable:true,remainingToday:2};
 assert.match(coverTrialStatus(good,'en'),/2\. Free trial available/);
 assert.match(coverTrialStatus({...good,available:false,remainingToday:0},'en'),/No attempt is currently available/);
 assert.match(coverTrialStatus({...good,available:false,trialAvailable:false},'en'),/previous request is unresolved/);
 assert.match(coverTrialStatus({...good,remainingToday:99},'en'),/status are currently unknown/);
 assert.match(coverTrialStatus({ok:false},'ar'),/غير معروفة/);
});
test('unknown preview keeps explicit discard outside availability-hidden form, never applies or retries',async()=>{
 globalThis.document=doc;
 const x=fixture(),{get}=await setup(x);
 assert.equal(get('request').disabled,false);
 await get('request').fire('click');
 assert.deepEqual(x.calls(),{revokeCalls:0,previewCalls:1,applied:0});
 assert.equal(get('requirements').disabled,true);
 await get('check').fire('click');
 assert.equal(get('revoke').hidden,false);
 await get('revoke').fire('click');
 assert.deepEqual(x.calls(),{revokeCalls:1,previewCalls:1,applied:0});
 assert.equal(get('requirements').disabled,false);
});
test('explicit withdrawal while a preview is pending invalidates stale reply without retry',async()=>{
 globalThis.document=doc;
 let finish,entered;const ready=new Promise(r=>entered=r),waiting=new Promise(r=>finish=r);
 const x=fixture({preview:async()=>{x.setActive(true);x.setCap(false);entered();return waiting;}}),{get}=await setup(x);
 const ongoing=get('request').fire('click');await ready;
 assert.equal(get('requirements').disabled,true);assert.equal(get('revoke').disabled,false);
 await get('revoke').fire('click');finish({ok:true,proposed:'stale',evidence:[],targetRequirements:[],expiresAt:Date.now()+1000});await ongoing;
 assert.equal(get('result').hidden,true);assert.equal(get('proposal').textContent,'');
 assert.match(get('status').textContent,/Consent withdrawn/);
 assert.deepEqual(x.calls(),{revokeCalls:1,previewCalls:0,applied:0});
});
test('a confirmed display can be discarded without pretending to refund the free trial',async()=>{
 globalThis.document=doc;
 let acknowledged=false;
 const x=fixture({
  preview:async()=>{x.setActive(true);x.setCap(false);return {ok:true,proposed:'Prepared 3 reports',evidence:[{text:'Prepared 3 reports'}],targetRequirements:[{text:'reporting'}],expiresAt:Date.now()+60000}},
  canAcknowledge:()=>!acknowledged,canApply:()=>acknowledged,
  acknowledgeDisplayed:async reviewed=>{assert.equal(reviewed,true);acknowledged=true;x.setActive(false);return {ok:true}}
 });
 const {get}=await setup(x);await get('request').fire('click');
 assert.equal(get('result').hidden,false);assert.equal(get('use').disabled,true);
 await get('ack').fire('click');assert.equal(get('use').disabled,false);assert.equal(x.calls().applied,0);
 await get('revoke').fire('click');assert.equal(get('result').hidden,true);assert.equal(x.calls().applied,0);
 assert.match(get('status').textContent,/server-confirmed trial is not restored/);
});
