import {projectForRender} from '../../contracts/layout-versions/project.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {layoutRoute} from '../../contracts/layout-versions/route.mjs'
import {createServer} from 'vite'
const server=await createServer({root:new URL('../',import.meta.url).pathname,server:{middlewareMode:true},appType:'custom'});
try {
const {resolveVersioned,markAmbiguousLayouts,releaseSnapshotForEdit}=await server.ssrLoadModule('/src/layout-resolve.js');
const root=new URL('../../contracts/corpus/cases/',import.meta.url);
let count=0;
const eq=(a,b)=>{assert.deepEqual(a,b);count++};
for(const name of ['01-ar-experienced.json','05-ar-minimal.json','12-en-skill-label-repeat.json']){
  const f=JSON.parse(fs.readFileSync(new URL(name,root)));const doc=f.doc||f;
  const cv=doc.cvs[0], id=cv.id;
  delete cv.render;cv.style={...(cv.style||{})};delete cv.style.variant;delete cv.style.layoutVersion;
  const serialized=JSON.stringify(doc);
  const native=resolveVersioned(doc,id,'native-local'), web=resolveVersioned(doc,id,'web-local');
  eq(native.style.variant,'a');eq(web.style.variant,'b');eq(JSON.stringify(doc),serialized);
  assert.throws(()=>resolveVersioned(doc,id,'unknown'),/Choose/);count++;
  const imported=markAmbiguousLayouts(structuredClone(doc));
  eq(layoutRoute(imported.cvs[0],'web-local').status,'choice-required');
  assert.throws(()=>resolveVersioned(imported,id,'web-local'),/Choose/);count++;
  imported.cvs[0].style.layoutVersion='ats-v2';imported.cvs[0].style.variant='b';
  eq(resolveVersioned(imported,id,'unknown').style.layoutVersion,'ats-v2');
  eq(projectForRender({text:'حسابًا'}).text,'حسابا');
  const saved=structuredClone(doc);saved.cvs[0].templateId='clean-1';saved.cvs[0].render={templateId:'clean-1',templateHash:'b6ae604db388',fitLevel:2};
  eq(releaseSnapshotForEdit(saved.cvs[0]),true);eq(saved.cvs[0].style.layoutVersion,'native-legacy');eq(saved.cvs[0].style.variant,'a');eq(saved.cvs[0].render,undefined);
  const unknown=structuredClone(doc);unknown.cvs[0].render={templateId:cv.templateId,templateHash:'000000000000'};
  eq(releaseSnapshotForEdit(unknown.cvs[0]),false);eq(unknown.cvs[0].render.templateHash,'000000000000');
  const creative=structuredClone(doc);creative.cvs[0].templateId='creative-1';delete creative.cvs[0].style.accent;
  eq(resolveVersioned(creative,id,'native-local').style.accent,'#141414');eq(resolveVersioned(creative,id,'web-local').style.accent,'#5B2333');
}
console.log('layout resolve + provenance: '+count+'/'+count+' PASS');

} finally { await server.close(); }
