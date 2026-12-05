import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
const f='/tmp/adv2/H09-ar-personal-details.resolved.json';
for (const t of ['cards-1','magazine-1']) { const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=t;
  const o=await renderLevel(cv,3); fs.writeFileSync('/tmp/d8.pdf',o.pdf);
  const p2=o.pageCount>1?execFileSync('pdftotext',['-f','2','-l','2','/tmp/d8.pdf','-'],{encoding:'utf8'}).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim().split('\n').filter(x=>x.trim()).length:0;
  console.log('EXPERIMENT no-card-pad',t,'pages',o.pageCount,'p2 lines',p2); }
