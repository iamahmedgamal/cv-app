import fs from 'node:fs'; import { probeFit } from './engine.mjs';
const C='/downloads/cvapp/contracts/corpus/expected/', A='/tmp/adv2/';
for (const [f,tpl] of [[A+'H09-ar-two-pages.resolved.json','clean-1'],[C+'06-ar-multi-page.resolved.json','clean-1'],[A+'H06-ar-three-pages.resolved.json','compact-1']]) {
  if(!fs.existsSync(f)){console.log('MISSING',f);continue;}
  const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=tpl; const p=await probeFit(cv,{target:1});
  console.log(f.split('/').pop(),tpl,'levels',p.levels.map(l=>l.pageCount).join(','));
}
