import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
const cv=JSON.parse(fs.readFileSync('/tmp/adv2/H09-ar-personal-details.resolved.json','utf8')); cv.templateId='cards-1';
const o=await renderLevel(cv,0); fs.writeFileSync('/tmp/v.pdf',o.pdf);
const bb=execFileSync('pdftotext',['-bbox','-f','1','-l','1','/tmp/v.pdf','-'],{encoding:'utf8'});
const ys=[...bb.matchAll(/yMax="([\d.]+)"/g)].map(m=>+m[1]);
console.log(process.env.V,'pages',o.pageCount,'p1 last text y',Math.max(...ys).toFixed(1));
