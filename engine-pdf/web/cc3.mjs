import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const dir='/downloads/cvapp/contracts/corpus/expected/';
const pick=fs.readdirSync(dir).filter(x=>x.endsWith('.resolved.json')&&!x.startsWith('01-'))[0];
const r=JSON.parse(fs.readFileSync(dir+pick,'utf8')); r.templateId='magazine-1';
fs.writeFileSync('/tmp/cc3.pdf',(await renderPdf(r)).pdf);
const txt=execFileSync('pdftotext',['/tmp/cc3.pdf','-'],{encoding:'utf8'});
console.log('CASE',pick);
for(const s of r.sections){const t=s.title?.text; if(!t)continue; const i=txt.indexOf(t.split(' ')[0]); console.log(JSON.stringify(t),'->',JSON.stringify(txt.slice(Math.max(0,i-14),i+28)), 'substr:', txt.includes(t));}
