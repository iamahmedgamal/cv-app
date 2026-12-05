import fs from 'node:fs'; import { renderPdf } from './engine.mjs';
fs.mkdirSync('tpl-out',{recursive:true});
const base='/downloads/cvapp/contracts/corpus/expected/';
for (const f of ['01-ar-experienced','02-en-experienced','06-ar-multi-page','05-ar-minimal']) for (const t of ['clean-1','classic-1','compact-1']) {
  const r=JSON.parse(fs.readFileSync(base+f+'.resolved.json','utf8')); r.templateId=t;
  if (t==='compact-1') { r.style.margins='compact'; r.style.fontSizeScale=1.1; }
  const o=await renderPdf(r,{fit:'none'}); fs.writeFileSync(`tpl-out/${f}-${t}.pdf`,o.pdf); console.log(f,t,o.pageCount);
}
