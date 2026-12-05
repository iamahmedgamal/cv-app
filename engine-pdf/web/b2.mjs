import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const f='/downloads/cvapp/contracts/corpus/expected/06-ar-multi-page.resolved.json';
const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId='clean-1';
const r=await renderPdf(cv,{fit:'none'}); fs.writeFileSync('/tmp/06ar.pdf',r.pdf);
console.log('pages',r.pageCount);
const bb=execFileSync('pdftotext',['-bbox','-f','3','-l','3','/tmp/06ar.pdf','-'],{encoding:'utf8'});
const lines=[...bb.matchAll(/<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"/g)].map(m=>({y0:+m[2],y1:+m[4]}));
lines.sort((a,b)=>a.y0-b.y0);
console.log('page3 lines',lines.length); console.log(lines.slice(-6).map(l=>l.y0.toFixed(1)+'-'+l.y1.toFixed(1)).join('  '));
console.log('content bottom limit (15mm) =',(841.9-42.5).toFixed(1));
// height of the block that starts page 4: bullets 3 and 4
const b4=execFileSync('pdftotext',['-bbox','-f','4','-l','4','/tmp/06ar.pdf','-'],{encoding:'utf8'});
const l4=[...b4.matchAll(/<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"/g)].map(m=>({y0:+m[2],y1:+m[4]})).sort((a,b)=>a.y0-b.y0);
console.log('page4 first lines',l4.slice(0,6).map(l=>l.y0.toFixed(1)+'-'+l.y1.toFixed(1)).join('  '));
