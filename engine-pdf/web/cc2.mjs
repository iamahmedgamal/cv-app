import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const f='/downloads/cvapp/contracts/corpus/expected/H01-en-two-page.resolved.json';
const files=fs.existsSync(f)?[f]:[];
const dir='/downloads/cvapp/contracts/corpus/expected/';
const pick=fs.existsSync(dir)?fs.readdirSync(dir).filter(x=>x.endsWith('.resolved.json'))[0]:null;
const use=files.length?f:dir+pick;
const r=JSON.parse(fs.readFileSync(use,'utf8')); r.templateId='magazine-1';
fs.writeFileSync('/tmp/cc2.pdf',(await renderPdf(r)).pdf);
const txt=execFileSync('pdftotext',['/tmp/cc2.pdf','-'],{encoding:'utf8'});
console.log('CASE',use);
for(const s of r.sections){const t=s.title?.text; if(!t)continue; const i=txt.indexOf(t.split(' ')[0]); console.log(JSON.stringify(t),'->',JSON.stringify(txt.slice(Math.max(0,i-14),i+30)));}
