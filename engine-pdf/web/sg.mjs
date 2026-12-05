import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
for (const f of ['10-en-skill-groups','11-ar-skill-groups']) {
  const cv=JSON.parse(fs.readFileSync('/downloads/cvapp/contracts/corpus/expected/'+f+'.resolved.json','utf8')); cv.templateId='clean-1';
  fs.writeFileSync('/tmp/sg.pdf',(await renderPdf(cv,{fit:'none'})).pdf);
  const t=execFileSync('pdftotext',['/tmp/sg.pdf','-'],{encoding:'utf8'}).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'');
  const i=t.indexOf('Excel')>0?0:0;
  const lines=t.split('\n').filter(x=>x.trim());
  const k=lines.findIndex(x=>/مهارات|Skills/.test(x));
  console.log('==',f, JSON.stringify(lines.slice(k,k+6)));
}
