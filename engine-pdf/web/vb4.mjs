import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
for (const [f,t,acc,out] of [['/tmp/adv2/06-ar-multi-page.resolved.json','bandcolour-1','#1F3A5F','fc'],['/tmp/adv2/02-en-experienced.resolved.json','band-1',null,'fb']]){
  const r=JSON.parse(fs.readFileSync(f,'utf8')); r.templateId=t; if(acc) r.style.accent=acc;
  const o=await renderPdf(r,{fit:'none'}); fs.writeFileSync('/tmp/'+out+'.pdf',o.pdf);
  execFileSync('pdftoppm',['-png','-r','150','-f','1','-l','1','/tmp/'+out+'.pdf','/tmp/'+out]); console.log(out,'pages',o.pageCount);
}
