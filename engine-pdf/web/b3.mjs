import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
for (const [f,tpl] of [['/downloads/cvapp/contracts/corpus/expected/06-ar-multi-page.resolved.json','clean-1'],['/tmp/adv2/H06-ar-three-pages.resolved.json','compact-1'],['/tmp/adv2/H06-en-three-pages.resolved.json','clean-1']]) {
  const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=tpl; const r=await renderPdf(cv,{fit:'none'});
  console.log('KEEP1', f.split('/').pop(), tpl, 'pages', r.pageCount);
}
