import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const r=JSON.parse(fs.readFileSync('/tmp/adv2/06-ar-multi-page.resolved.json','utf8')); r.templateId='bandcolour-1'; r.style.accent='#1F3A5F';
fs.writeFileSync('/tmp/m1.pdf',(await renderPdf(r,{fit:'none'})).pdf);
execFileSync('pdftoppm',['-png','-r','200','-f','1','-l','1','/tmp/m1.pdf','/tmp/m1']);
execFileSync('pdftotext',['-f','1','-l','1','-bbox','/tmp/m1.pdf','/tmp/m1.xhtml']);
console.log(execFileSync('python3',['textcontrast.py','/tmp/m1-1.png','/tmp/m1.xhtml','mut'],{encoding:'utf8'}).trim());
