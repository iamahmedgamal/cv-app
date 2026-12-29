import fs from 'node:fs'
import path from 'node:path'
import {createServer} from 'vite'
import {templateIds} from '../../contracts/layout-versions/route.mjs'
import {projectForRender} from '../../contracts/layout-versions/project.mjs'
const out=path.resolve(process.argv[2]);
fs.mkdirSync(out,{recursive:true});
const dir=new URL('../../contracts/corpus/cases/',import.meta.url);
const s=await createServer({root:new URL('../',import.meta.url).pathname,server:{middlewareMode:true},appType:'custom'});
try {
 const {resolveVersioned}=await s.ssrLoadModule('/src/layout-resolve.js');
 let count=0;
 for(const file of fs.readdirSync(dir).filter(x=>x.endsWith('.json'))){
  const o=JSON.parse(fs.readFileSync(new URL(file,dir)));const source=o.doc||o;
  for(const [version,variant] of [['native-legacy','a'],['web-legacy','a'],['web-legacy','b'],['ats-v3','a'],['ats-v3','b']]){
   const doc=structuredClone(source),cv=doc.cvs[0];
   cv.style={...cv.style,layoutVersion:version,variant};delete cv.render;
   const resolved=resolveVersioned(doc,cv.id,'unknown');
   const name=file.replace('.json','')+'-'+version+'-'+variant;
   fs.writeFileSync(path.join(out,name+'.doc.json'),JSON.stringify(doc));
   fs.writeFileSync(path.join(out,name+'.web.json'),JSON.stringify(version==='web-legacy'?resolved:projectForRender(resolved)));
   count++;
  }
 }
 for(const lang of ['ar','en']){
  const name=lang==='ar'?'01-ar-experienced.json':'02-en-experienced.json';
  const f=JSON.parse(fs.readFileSync(new URL(name,dir)));const source=f.doc||f;
  for(const templateId of templateIds) for(const variant of ['a','b']){
   const doc=structuredClone(source),cv=doc.cvs[0];
   cv.templateId=templateId;cv.style={...cv.style,layoutVersion:'ats-v3',variant};delete cv.render;
   const resolved=resolveVersioned(doc,cv.id,'unknown');const name='style-'+lang+'-'+templateId+'-'+variant;
   fs.writeFileSync(path.join(out,name+'.doc.json'),JSON.stringify(doc));
   fs.writeFileSync(path.join(out,name+'.web.json'),JSON.stringify(projectForRender(resolved)));count++;
  }
 }
 console.log('versioned cross-platform input cases',count)
}finally{await s.close()}
