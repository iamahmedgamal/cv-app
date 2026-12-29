// Deliberate fake transport boundary. No real SDK or network; used only to execute actual firebase.js app code.
const values=new Map(),auth={currentUser:null};let listener;
export const lab={values,auth,transactions:0,sets:0,reads:0,authAs(uid){auth.currentUser=uid?{uid}:null;listener?.(auth.currentUser)}};
export function initializeApp(){return {}}
export function getAuth(){return auth}
export function getFirestore(){return {}}
export function onAuthStateChanged(a,fn){listener=fn;return ()=>{listener=null}}
export function doc(db,...parts){return parts.join('/')}
export function collection(db,...parts){return parts.join('/')}
function snap(path){const v=values.get(path);return {exists:()=>v!==undefined,data:()=>structuredClone(v),metadata:{hasPendingWrites:false,fromCache:false}}}
export async function getDocFromServer(path){lab.reads++;return snap(path)}
export async function getDocsFromServer(path){const docs=[];for(const k of values.keys())if(k.startsWith(path+'/')&&k.split('/').length===path.split('/').length+1)docs.push({id:k.split('/').pop(),data:()=>structuredClone(values.get(k))});return {docs}}
export async function runTransaction(db,callback){lab.transactions++;const pending=[];let writePhase=false;
 await callback({get:async path=>{if(writePhase)throw Error('all reads before writes');lab.reads++;return snap(path)},set:(path,fields)=>{writePhase=true;pending.push([path,structuredClone(fields)])}});
 for(const [path,f] of pending){values.set(path,f);lab.sets++}
}
export async function setDoc(path,fields){throw Error('unguarded write used')}
export async function deleteDoc(path){throw Error('not part of this test')}
export function onSnapshot(){return ()=>{}}
export class GoogleAuthProvider{}
export async function signInWithPopup(){throw Error('not allowed')}
export async function getRedirectResult(){}
export async function signOut(){lab.authAs(null)}
export async function deleteUser(){}
export async function reauthenticateWithPopup(){throw Error('not allowed')}
