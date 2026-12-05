import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
const f='/tmp/adv2/H09-ar-personal-details.resolved.json';
for (const t of ['clean-1','compact-1','minimal-1','executive-1','boldheaders-1','magazine-1','cards-1','marker-1','framed-1']) {
  const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=t;
  const out=[];
  for (const lvl of [0,1,2,3]) { const o=await renderLevel(cv,lvl); out.push(o.pageCount);
    if (lvl===3) { fs.writeFileSync('/tmp/d3.pdf',o.pdf);
      const pg=n=>execFileSync('pdftotext',['-f',String(n),'-l',String(n),'/tmp/d3.pdf','-'],{encoding:'utf8'}).trim().split('\n').filter(x=>x.trim());
      const p2=o.pageCount>1?pg(2).length:0; const bb=execFileSync('pdftotext',['-bbox','-f','1','-l','1','/tmp/d3.pdf','-'],{encoding:'utf8'});
      const ys=[...bb.matchAll(/yMax="([\d.]+)"/g)].map(m=>+m[1]);
      console.log(t.padEnd(13),'levels',out.join(','),'| lvl3 p2 lines',p2,'p1 last y',Math.max(...ys).toFixed(1)); } }
}
