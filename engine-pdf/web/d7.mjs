import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
const f='/tmp/adv2/H09-ar-personal-details.resolved.json';
const titles=['البيانات الشخصية','الخبرة العملية','التعليم','المهارات','اللغات','الدورات'];
for (const t of ['clean-1','magazine-1','boldheaders-1','cards-1']) {
  const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=t; const o=await renderLevel(cv,3);
  fs.writeFileSync('/tmp/d7.pdf',o.pdf);
  const bb=execFileSync('pdftotext',['-bbox','-f','1','-l','1','/tmp/d7.pdf','-'],{encoding:'utf8'});
  const ws=[...bb.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</g)].map(m=>({y:+m[2], t:m[5]}));
  const pos=titles.map(tt=>{const w=ws.find(x=>x.t.includes(tt)); return w?+w.y.toFixed(1):null;});
  console.log(t.padEnd(13),'title tops',JSON.stringify(pos));
  console.log('   last y on p1', Math.max(...ws.map(w=>w.y)).toFixed(1));
}
