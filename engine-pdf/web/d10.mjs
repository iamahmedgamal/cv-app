import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
const f='/tmp/adv2/H09-ar-personal-details.resolved.json';
for (const t of ['cards-1','magazine-1']) { const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=t;
  const o=await renderLevel(cv,3); fs.writeFileSync('/tmp/lvl3-'+t+'.pdf',o.pdf);
  execFileSync('pdftoppm',['-png','-r','110','/tmp/lvl3-'+t+'.pdf','/tmp/lvl3-'+t]); console.log(t,o.pageCount); }
