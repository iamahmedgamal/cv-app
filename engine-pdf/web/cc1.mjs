import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const f='/tmp/adv2/H11-ar-indic-pages.resolved.json';
const r=JSON.parse(fs.readFileSync(f,'utf8')); r.templateId='magazine-1';
fs.writeFileSync('/tmp/cc1.pdf',(await renderPdf(r)).pdf);
const txt=execFileSync('pdftotext',['/tmp/cc1.pdf','-'],{encoding:'utf8'});
const i=txt.indexOf('المهارات'); console.log('idx',i);
console.log(JSON.stringify(txt.slice(Math.max(0,i-120),i+80)));
const words=new Set(txt.split(/\s+/));
for(const s of r.sections){const t=s.title?.text; if(!t)continue; const miss=t.split(/\s+/).filter(w=>!words.has(w)); if(miss.length) console.log('MISS',JSON.stringify(t),JSON.stringify(miss),JSON.stringify(txt.split(/\s+/).filter(w=>w.includes(miss[0].slice(0,4)))));}
