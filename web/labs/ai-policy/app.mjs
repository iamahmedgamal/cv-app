import {ACTIONS,readStatus,eligibility,scenario} from './policy.mjs';
const resp=await Promise.all([fetch('./status.json'),fetch('./strings.json')]);
const fixture=readStatus(await resp[0].json()), strings=await resp[1].json();
const apiMode=new URLSearchParams(location.search).get('source')==='api' && ['127.0.0.1','localhost'].includes(location.hostname);
let status=fixture, token=null, apiFresh=false, apiVerified=false, apiBusy=false, requestResult=null;
async function apiRefresh(){
 if(!apiMode)return;
 try{
  if(!token){const s=await fetch('/lab/client-session',{cache:'no-store'});if(!s.ok)throw Error('session');const j=await s.json();if(j.lab!==true||typeof j.token!=='string')throw Error('session shape');token=j.token;}
  const r=await fetch('/v2/ai/status',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  if(!r.ok)throw Error('status');
  status=readStatus(await r.json());apiVerified=true;apiFresh=!!status;
 }catch(e){status=null;apiFresh=false;apiVerified=false;token=null}
}
async function runMock(action){
 if(!apiMode||apiBusy||!token||eligibility(status,action,{verified:apiVerified,fresh:apiFresh})!=='eligible')return;
 apiBusy=true;requestResult=null;render();
 const idempotency_key=crypto.randomUUID();
 try{
  const r=await fetch('/v2/ai/run',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,idempotency_key})});
  const j=await r.json();requestResult=r.ok&&j.mock===true&&j.status==='committed'?'mock_committed':'mock_released';
 }catch(e){requestResult='mock_released'}finally{await apiRefresh();apiBusy=false;render();}
}
let lang='en',dark=false,scene='off',note='';
const el=id=>document.getElementById(id), t=k=>strings[lang]?.[k]??strings.en[k]??k;
const dom=(tag,cls,text)=>{let n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
function button(text,enabled,fn){const b=dom('button','secondary',text);b.type='button';b.disabled=!enabled;if(enabled)b.addEventListener('click',fn);return b}
function credit(n){return n+' '+t(n===1?'credit_one':'credit_many')}
function render(){
 document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';
 document.documentElement.dataset.theme=dark?'dark':'light';
 el('locale').textContent=lang==='ar'?'English':'العربية';el('theme').textContent=t(dark?'theme_light':'theme_dark');
 el('locale').setAttribute('aria-label',lang==='ar'?'English':'العربية');el('theme').setAttribute('aria-label',t(dark?'theme_light':'theme_dark'));
 el('title').textContent=t('title');el('notice').textContent=t('preview');el('scene-label').textContent=t('scenario');el('footer-note').textContent=t('working');
 const select=el('scene');select.replaceChildren();for(const s of ['sign_in','loading','offline','ready','low','off','legacy']){let o=dom('option','',t(s));o.value=s;select.append(o)}select.value=scene;
 const {verified,fresh,status:s}=apiMode?{verified:apiVerified,fresh:apiFresh,status}:scenario(status,scene), c=el('content');c.replaceChildren();
 select.disabled=apiMode;
 if(apiMode){const row=dom('p','lab-message',t('server_read'));row.append(' ');row.append(button(t('retry'),!apiBusy,async()=>{await apiRefresh();render()}));c.append(row)}
 if(!verified){
  const a=dom('section','auth-panel');a.append(dom('h2','',t(scene)),dom('p','muted',t(scene==='legacy'?'legacy_hint':scene==='loading'?'loading':'sign_in_hint')));
  if(scene==='loading')a.append(button(t('retry'),true,()=>{note='loading';render()}));
  else a.append(button(t('google'),false),button(t('linkedin'),false),dom('p','muted',t('not_configured')));
  if(scene==='legacy')a.append(dom('p','muted',t('migration')));c.append(a);
 }else{
  const balance=dom('section','balance'), hero=dom('div'), detail=dom('div','detail');
  hero.append(dom('p','muted',t('balance')),dom('div','count',fresh&&s?String(s.balance):'—'),dom('p','status',!fresh||!s?t('no_data'):!s.provider.available?t('off'):t('mock')));
  detail.append(dom('p','',t('free')),dom('p','muted',scene==='offline'?t('offline_hint'):t('same_quality')));balance.append(hero,detail);c.append(balance);
  const a=dom('section','section');a.append(dom('h2','',t('actions')));const list=dom('div','actions');
  for(const id of ACTIONS){const row=dom('div','action'),e=eligibility(s,id,{verified,fresh});row.append(dom('h3','',t(id)),dom('span','cost',fresh&&s?credit(s.actions[id].cost):'—'));
   if(e==='eligible')row.append(button(apiMode?t('mock_run'):t(id),!apiBusy,()=>{if(apiMode)void runMock(id);else{note=e;render()}}));else row.append(dom('small','',t(e)));list.append(row);
  }a.append(list);c.append(a);
  if(s){const options=dom('section','options'), rewards=dom('article','option'),offers=dom('article','option');
   rewards.append(dom('h2','',t('trial')),dom('p','muted',t(s.trial_claimed?'trial_claimed':'trial_available')),dom('h2','',t('reward')),dom('p','muted',t('reward_hint_web')),button(t('reward'),false));
   offers.append(dom('h2','',t('offers')),dom('p','muted',t('price_note')));
   for(const k of ['pack','pass']){const m=s.offers[k],x=dom('div','offer');x.append(dom('strong','',t(k)),dom('p','',credit(m.credits)+' · '+m.price_hypothesis_egp+' '+t('currency')));offers.append(x)}
   options.append(rewards,offers);c.append(options);
  }
 }
 if(note)c.append(dom('p','lab-message',t(note)));
 if(requestResult)c.append(dom('p','lab-message',t(requestResult)));
 document.documentElement.dataset.qaReady='true';
 document.documentElement.dataset.qaWidth=String(innerWidth);document.documentElement.dataset.qaOverflow=String(document.documentElement.scrollWidth>innerWidth+1);document.documentElement.dataset.qaBalance=apiMode&&apiFresh&&status?String(status.balance):'fixture';
}
el('locale').onclick=()=>{lang=lang==='ar'?'en':'ar';render()};el('theme').onclick=()=>{dark=!dark;render()};
el('scene').onchange=e=>{scene=e.target.value;note='';render()};
const q=new URLSearchParams(location.search);
if(q.get('lang')==='ar')lang='ar';if(q.get('theme')==='dark')dark=true;if(['sign_in','loading','offline','ready','low','off','legacy'].includes(q.get('scene')))scene=q.get('scene');
if(apiMode){await apiRefresh();scene=apiVerified?(status?.provider.available?'ready':'off'):'sign_in';}
render();
