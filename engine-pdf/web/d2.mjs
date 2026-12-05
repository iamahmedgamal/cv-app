import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const f='/tmp/adv2/H09-ar-personal-details.resolved.json';
for (const t of ['executive-1','boldheaders-1','magazine-1','cards-1','marker-1','framed-1','minimal-1','clean-1']) {
  const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=t;
  const o=await renderPdf(cv,{fit:'none',level:3}); fs.writeFileSync('/tmp/d2.pdf',o.pdf);
  const pg=n=>execFileSync('pdftotext',['-f',String(n),'-l',String(n),'/tmp/d2.pdf','-'],{encoding:'utf8'}).trim().split('\n').filter(x=>x.trim());
  const p1=pg(1), p2=o.pageCount>1?pg(2):[];
  const bb=execFileSync('pdftotext',['-bbox','-f','1','-l','1','/tmp/d2.pdf','-'],{encoding:'utf8'});
  const ys=[...bb.matchAll(/yMax="([\d.]+)"/g)].map(m=>+m[1]);
  console.log(t.padEnd(13),'pages',o.pageCount,'p1 lines',p1.length,'p2 lines',p2.length,'p1 last ink y',Math.max(...ys).toFixed(1),'content bottom',(841.9-42.5).toFixed(1),'| p2:',JSON.stringify(p2.slice(0,4)));
}
