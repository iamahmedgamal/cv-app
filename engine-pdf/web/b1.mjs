import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const f='/downloads/cvapp/contracts/corpus/expected/06-ar-multi-page.resolved.json';
const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId='clean-1';
const r=await renderPdf(cv,{fit:'none'}); fs.writeFileSync('/tmp/06ar.pdf',r.pdf);
console.log('pages',r.pageCount,'natural',r.naturalPages);
const np=r.pageCount;
const pg=n=>execFileSync('pdftotext',['-f',String(n),'-l',String(n),'/tmp/06ar.pdf','-'],{encoding:'utf8'});
console.log('--- PAGE 3 tail ---\n'+pg(3).trim().split('\n').slice(-8).join('\n'));
console.log('--- PAGE 4 ---\n'+pg(4).trim());
const bb=execFileSync('pdftotext',['-bbox','-f','3','-l','4','/tmp/06ar.pdf','-'],{encoding:'utf8'});
const pages=[...bb.split('<page').slice(1)];
pages.forEach((p,i)=>{const h=+/height="([\d.]+)"/.exec(p)[1]; const ys=[...p.matchAll(/yMax="([\d.]+)"/g)].map(m=>+m[1]); const y0=[...p.matchAll(/yMin="([\d.]+)"/g)].map(m=>+m[1]); console.log('page',3+i,'height',h.toFixed(1),'first text yMin',Math.min(...y0).toFixed(1),'last yMax',Math.max(...ys).toFixed(1));});
// section structure
for (const s of cv.sections) console.log('SEC', s.type, '| title', s.title?.text, '| items', (s.items||[]).length, '| roles', (s.items||[]).map(it=>(it.roles||[]).length).join('/'));
