import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf, probeFit } from './engine.mjs';
const C='/downloads/cvapp/contracts/corpus/expected/', A='/tmp/adv2/';
for (const [f,tpl,target] of [[C+'06-ar-multi-page.resolved.json','clean-1',3],[C+'06-ar-multi-page.resolved.json','clean-1',2],[A+'H06-en-three-pages.resolved.json','clean-1',2],[A+'H06-ar-three-pages.resolved.json','compact-1',2],[A+'H09-ar-two-pages.resolved.json','clean-1',1]]) {
  const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=tpl;
  const p=await probeFit(cv,{target});
  const r=await renderPdf(cv,{fit:'auto',target});
  console.log(f.split('/').pop(),tpl,'target',target,'levels',p.levels.map(l=>l.pageCount).join(','),'chosen',p.chosen,'reached',p.fitReached,'| ship',r.pageCount,'level',r.fitLevel,'natural',r.naturalPages);
  if (f.includes('06-ar')) { fs.writeFileSync('/tmp/06ar.pdf',r.pdf);
    const bb=execFileSync('pdftotext',['-bbox','-f',String(r.pageCount),'-l',String(r.pageCount),'/tmp/06ar.pdf','-'],{encoding:'utf8'});
    const h=+/page height="([\d.]+)"/.exec(bb)[1]; const ys=[...bb.matchAll(/yMax="([\d.]+)"/g)].map(m=>+m[1]);
    console.log('   last page',r.pageCount,'height',h.toFixed(1),'lowest text yMax',Math.max(...ys).toFixed(1),'-> bottom gap',(h-Math.max(...ys)).toFixed(1),'pt');
  }
}
