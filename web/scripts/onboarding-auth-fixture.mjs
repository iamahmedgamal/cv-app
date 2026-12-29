// Test-only provider replacement, never imported by production Vite config.
export const authConfiguration=Object.freeze({target:"synthetic-fixture",ready:true,reason:null});
let listener;
let writes=0;
const KEY='cv-onboarding-qa-provider';
const who=()=>{const id=localStorage.getItem(KEY);return id?{uid:id,displayName:'Synthetic QA',email:'synthetic@example.invalid'}:null;};
function emit(id){if(id)localStorage.setItem(KEY,id);else localStorage.removeItem(KEY);listener?.(who());}
globalThis.__cvSyntheticAuth={
  signInAs:emit,
  writes:()=>writes,
  offline:()=>sessionStorage.setItem('qa-offline','yes'),
  deleted:()=>sessionStorage.setItem('qa-deleted','yes'),
};
export function watchAuth(cb){listener=cb;queueMicrotask(()=>cb(who()));return()=>{listener=null;};}
export async function signIn(){if(!sessionStorage.getItem('qa-failed')){sessionStorage.setItem('qa-failed','yes');throw Error('synthetic cancelled');}emit('uid-qa-a');return who();}
export async function signOutNow(){emit(null);}
export async function finishRedirect(){return null;}
export async function loadRemote(){if(sessionStorage.getItem('qa-offline'))throw Error('synthetic offline');return sessionStorage.getItem('qa-deleted')?{deleted:true}:null;}
export async function saveRemote(){writes++;return {dropped:[]};}
export function watchRemote(){return()=>{};}
export async function deleteAccountData(){throw Error('synthetic deletion interrupted');}