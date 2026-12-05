import fs from 'node:fs'; import { renderLevel } from './engine.mjs';
const f='/tmp/adv2/H09-ar-personal-details.resolved.json';
for (const t of ['clean-1','magazine-1']) { const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=t;
  const o=await renderLevel(cv,3); fs.writeFileSync('/tmp/d9-'+t+'.pdf',o.pdf); console.log(t,o.pageCount); }
