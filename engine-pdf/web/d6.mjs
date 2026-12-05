import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
const f='/tmp/adv2/H09-ar-personal-details.resolved.json';
for (const t of ['boldheaders-1','magazine-1','cards-1','clean-1']) {
  const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=t; const o=await renderLevel(cv,3);
  fs.writeFileSync('/tmp/d6.pdf',o.pdf);
  const pg=n=>execFileSync('pdftotext',['-f',String(n),'-l',String(n),'/tmp/d6.pdf','-'],{encoding:'utf8'}).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim().split('\n').filter(x=>x.trim());
  const bb=execFileSync('pdftotext',['-bbox','-f','1','-l','1','/tmp/d6.pdf','-'],{encoding:'utf8'});
  const ys=[...bb.matchAll(/yMax="([\d.]+)"/g)].map(m=>+m[1]);
  console.log(t.padEnd(13),'pages',o.pageCount,'p2',o.pageCount>1?JSON.stringify(pg(2)):'-','p1 last y',Math.max(...ys).toFixed(1));
}
