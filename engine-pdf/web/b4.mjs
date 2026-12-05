import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf, renderLevel } from './engine.mjs';
const lines = pdf => { fs.writeFileSync('/tmp/x.pdf',pdf);
  const bb=execFileSync('pdftotext',['-bbox','/tmp/x.pdf','-'],{encoding:'utf8'});
  const pages=bb.split('<page').slice(1).map(p=>{
    const h=+/height="([\d.]+)"/.exec(p)[1];
    const ws=[...p.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"/g)].map(m=>({y0:+m[2],y1:+m[4]}));
    const m=new Map(); for(const w of ws){const k=Math.round(w.y0); const c=m.get(k)||{y0:w.y0,y1:w.y1}; c.y0=Math.min(c.y0,w.y0); c.y1=Math.max(c.y1,w.y1); m.set(k,c);}
    return {h, ls:[...m.values()].sort((a,b)=>a.y0-b.y0)};});
  return pages; };
const f='/downloads/cvapp/contracts/corpus/expected/06-ar-multi-page.resolved.json';
const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId='clean-1';
for (const lvl of [0,3]) {
  const r=await renderLevel(cv,lvl); const pg=lines(r.pdf);
  const p1=pg[0]; const body=p1.ls.filter(l=>l.y0>60&&l.y0<760);
  const pitch=(body.at(-1).y0-body[0].y0)/(body.length-1);
  console.log('level',lvl,'pages',r.pageCount,'page1 body lines',body.length,'pitch',pitch.toFixed(2),'pt');
}
// free space on the second-to-last page and fill of the last page, at level 0
const r=await renderPdf(cv,{fit:'none'}); const pg=lines(r.pdf);
const np=r.pageCount;
for (const i of [np-2,np-1]) { const p=pg[i]; const body=p.ls.filter(l=>l.y1<790);
  console.log('page',i+1,'body lines',body.length,'last body yMax',body.at(-1).y1.toFixed(1),'content bottom',(p.h-42.5).toFixed(1),'free',(p.h-42.5-body.at(-1).y1).toFixed(1),'pt'); }
