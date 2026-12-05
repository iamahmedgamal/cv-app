import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
for (const [t,acc] of [['bandcolour-1','#1F3A5F'],['clean-1',null],['band-1',null]]){
  const r=JSON.parse(fs.readFileSync('/tmp/adv2/06-ar-multi-page.resolved.json','utf8')); r.templateId=t; if(acc) r.style.accent=acc;
  fs.writeFileSync('/tmp/g.pdf',(await renderPdf(r,{fit:'none'})).pdf);
  execFileSync('pdftoppm',['-png','-r','200','-f','1','-l','1','/tmp/g.pdf','/tmp/g']);
  execFileSync('pdftotext',['-f','1','-l','1','-bbox','/tmp/g.pdf','/tmp/g.xhtml']);
  console.log(t, execFileSync('python3',['textcontrast.py','/tmp/g-1.png','/tmp/g.xhtml',t],{encoding:'utf8'}).trim());
}
