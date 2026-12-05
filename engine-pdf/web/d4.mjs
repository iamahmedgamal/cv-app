import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
const f='/tmp/adv2/H09-ar-personal-details.resolved.json';
for (const t of ['clean-1','executive-1']) {
  const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=t;
  const o=await renderLevel(cv,3); fs.writeFileSync('/tmp/d4-'+t+'.pdf',o.pdf);
  const pg=n=>execFileSync('pdftotext',['-f',String(n),'-l',String(n),'/tmp/d4-'+t+'.pdf','-'],{encoding:'utf8'}).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim().split('\n').filter(x=>x.trim());
  console.log('==',t,'pages',o.pageCount,'p1 lines',pg(1).length);
  console.log(JSON.stringify(pg(1).slice(0,9)));
}
