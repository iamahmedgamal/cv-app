import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {layoutRoute} from './route.mjs'
const manifest = JSON.parse(readFileSync(new URL('manifest.json',import.meta.url)));
let count=0;
const eq=(a,b)=>{assert.deepEqual(a,b);count++};
for(const [v,m] of Object.entries(manifest.versions)){
  eq(createHash('sha256').update(readFileSync(new URL(m.template,import.meta.url))).digest('hex'),m.sha256);
  for(const locale of ['ar','en']) for(const variant of m.variants){
    const doc={locale,templateId:'clean-1',style:{layoutVersion:v,variant}};
    const before=JSON.stringify(doc);
    eq(layoutRoute(doc,'unknown'),{status:'ok',version:v,variant,sha256:m.sha256});
    eq(layoutRoute({...doc,render:{templateId:'clean-1',templateHash:m.sha256.slice(0,12)}},'web-local'),{status:'ok',version:v,variant,sha256:m.sha256});
    eq(JSON.stringify(doc),before);
  }
}
for(const locale of ['ar','en']){
  const doc={locale,templateId:'clean-1'};
  eq(layoutRoute(doc,'native-local').variant,'a');eq(layoutRoute(doc,'web-local').variant,'b');
  eq(layoutRoute(doc,'unknown').status,'choice-required');
  eq(layoutRoute({...doc,style:{variant:'a'}},'unknown').version,'web-legacy');
  eq(layoutRoute({...doc,style:{variant:'b'}},'unknown').variant,'b');
  const legacy={...doc,render:{templateId:'clean-1',templateHash:manifest.versions['native-legacy'].sha256.slice(0,12)}};
  eq(layoutRoute(legacy,'web-local').version,'native-legacy');
  eq(layoutRoute({...legacy,style:{variant:'b'}},'web-local').reason,'snapshot-variant-conflict');
  eq(layoutRoute({...legacy,style:{layoutVersion:'ats-v2',variant:'a'}},'web-local').reason,'snapshot-version-conflict');
  eq(layoutRoute({...legacy,templateId:'band-1'}).reason,'snapshot-template-conflict');
  eq(layoutRoute({...legacy,render:{...legacy.render,templateHash:'000000000000'}}).reason,'unknown-snapshot-hash');
  eq(layoutRoute({...doc,style:{layoutVersion:'ats-v2'}}).reason,'variant-required');
  eq(layoutRoute({...doc,style:{layoutVersion:'future'}}).reason,'unsupported-layout');
}
console.log('versioned layout routing + asset integrity: '+count+'/'+count+' PASS');
