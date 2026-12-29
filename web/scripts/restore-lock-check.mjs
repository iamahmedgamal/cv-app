import assert from 'node:assert/strict';
import { withLocalDocumentLock } from '../src/doc.js';
const original=Object.getOwnPropertyDescriptor(globalThis,'navigator');
let calls=0,tail=Promise.resolve();const order=[];
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request(name,opts,fn){
  assert.equal(name,'cv-studio.document.v1');assert.equal(opts.mode,'exclusive');calls++;
  const p=tail.then(fn);tail=p.catch(()=>{});return p;
}}}});
await Promise.all([withLocalDocumentLock(async()=>{order.push('start');await Promise.resolve();order.push('end');}),withLocalDocumentLock(()=>order.push('second'))]);
assert.deepEqual(order,['start','end','second']);assert.equal(calls,2);
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request(){return Promise.reject(Error('denied'));}}}});
let ran=false;await assert.rejects(withLocalDocumentLock(()=>{ran=true;}));assert.equal(ran,false);
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{}});assert.equal(await withLocalDocumentLock(()=>7),7);
if(original)Object.defineProperty(globalThis,'navigator',original);else delete globalThis.navigator;
console.log('3/3 Web Locks serial, denied and compatibility fallback assertions passed');
