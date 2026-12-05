import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
const f='/tmp/adv2/H09-ar-personal-details.resolved.json';
for (const lvl of [0,3]) { const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId='cards-1';
  const o=await renderLevel(cv,lvl); fs.writeFileSync('/tmp/c'+lvl+'.pdf',o.pdf);
  execFileSync('pdftoppm',['-png','-r','110','-f','1','-l','1','/tmp/c'+lvl+'.pdf','/tmp/c'+lvl]); console.log('lvl',lvl,o.pageCount); }
