import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const cv=JSON.parse(fs.readFileSync('/downloads/cvapp/contracts/corpus/expected/06-ar-multi-page.resolved.json','utf8')); cv.templateId='clean-1';
const r=await renderPdf(cv,{fit:'none'}); fs.writeFileSync('/tmp/k1.pdf',r.pdf);
console.log('keep=1 pages',r.pageCount);
const pg=n=>execFileSync('pdftotext',['-f',String(n),'-l',String(n),'/tmp/k1.pdf','-'],{encoding:'utf8'}).trim().split('\n').filter(x=>x.trim());
const p3=pg(3), p4=pg(4);
console.log('page3 lines',p3.length,'tail:',JSON.stringify(p3.slice(-4)));
console.log('page4 lines',p4.length,'head:',JSON.stringify(p4.slice(0,2)));
