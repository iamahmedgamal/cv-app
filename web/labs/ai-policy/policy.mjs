export const ACTIONS=['paragraph','bullets','draft','tailor','cover_letter','interview'];
const int=(n,min,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export function readStatus(x){
 if(!obj(x)||x.lab!==true||x.local_core_free!==true||!int(x.version,1)||!int(x.balance,0)||typeof x.trial_claimed!=='boolean')return null;
 if(!obj(x.actions)||ACTIONS.some(k=>!obj(x.actions[k])||!int(x.actions[k].cost,1,100)||typeof x.actions[k].enabled!=='boolean'))return null;
 const r=x.reward,p=x.provider,o=x.offers;
 if(!obj(r)||typeof r.enabled!=='boolean'||typeof r.web_available!=='boolean'||!int(r.remaining_today,0,100)||!int(r.credit_amount,1,100)||typeof r.reset_at!=='string'||!Number.isFinite(Date.parse(r.reset_at)))return null;
 if(!obj(p)||typeof p.available!=='boolean'||!obj(o)||!obj(o.pack)||!obj(o.pass)||!int(o.pack.credits,1)||!int(o.pass.credits,1)||!int(o.pass.days,1)||!int(o.pack.price_hypothesis_egp,0)||!int(o.pass.price_hypothesis_egp,0))return null;
 return x;
}
export function eligibility(s,action,{verified,fresh}){
 if(!verified)return 'sign_in';
 if(!fresh||!readStatus(s))return 'stale';
 if(!s.provider.available||!s.actions[action]?.enabled)return 'disabled';
 if(s.balance<s.actions[action].cost)return 'low';
 return 'eligible';
}
export function scenario(status,state){
 const verified=!['sign_in','loading','legacy'].includes(state),fresh=!['offline','loading'].includes(state);
 const s=readStatus(status);if(!s)return {verified,fresh:false,status:null};
 const data=structuredClone(s);
 if(state==='ready'){data.balance=8;data.provider={available:true,reason:null};}
 if(state==='low'){data.balance=1;data.provider={available:true,reason:null};}
 return {verified,fresh,status:data};
}
